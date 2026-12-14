
import io
import os
import uuid
import pathlib
import tempfile

from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.utils import secure_filename

from inference_engine import InferenceEngine, VALID_CLASSES

try:
    from inference_sdk import InferenceHTTPClient, InferenceConfiguration
except Exception:
    InferenceHTTPClient = None
    InferenceConfiguration = None

try:
    from PIL import Image, ImageOps
except Exception:
    Image = None
    ImageOps = None

try:
    from ultralytics import YOLO
except Exception:
    YOLO = None


# ============================================================
# CONFIGURACION GENERAL
# ============================================================

MAX_FILE_SIZE_MB = 8
MAX_IMAGE_PIXELS = 25_000_000

ALLOWED_EXT = {
    ".jpg", ".jpeg", ".png", ".webp", ".jfif",
    ".bmp", ".tif", ".tiff", ".gif", ".avif"
}

ALLOWED_MIMES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/jpg",
    "image/pjpeg",
    "image/bmp",
    "image/tiff",
    "image/gif",
    "image/avif",
}

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "models", "best.pt")

UPLOAD_DIR = os.getenv(
    "HELMET_UPLOAD_DIR",
    os.path.join(tempfile.gettempdir(), "helmet_ai_uploads")
)
os.makedirs(UPLOAD_DIR, exist_ok=True)

FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "*")

ROBOFLOW_API_KEY = os.getenv("ROBOFLOW_API_KEY")
ROBOFLOW_MODEL_ID = os.getenv("ROBOFLOW_MODEL_ID")


def load_threshold(variable_name: str, default: str = "0.85") -> float:
    """Lee y valida un umbral de confianza desde el entorno."""
    try:
        value = float(os.getenv(variable_name, default))
    except (TypeError, ValueError):
        raise ValueError(
            f"La variable {variable_name} debe ser un número."
        )

    if not 0.0 <= value <= 1.0:
        raise ValueError(
            f"La variable {variable_name} debe estar entre 0.0 y 1.0."
        )

    return value


MIN_HARDHAT_CONFIDENCE = load_threshold(
    "MIN_HARDHAT_CONFIDENCE"
)

MIN_NO_HARDHAT_CONFIDENCE = load_threshold(
    "MIN_NO_HARDHAT_CONFIDENCE"
)


# ============================================================
# FLASK
# ============================================================

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = (
    MAX_FILE_SIZE_MB * 1024 * 1024
)

if FRONTEND_ORIGIN == "*":
    CORS(app)
else:
    allowed_origins = [
        origin.strip()
        for origin in FRONTEND_ORIGIN.split(",")
        if origin.strip()
    ]

    CORS(
        app,
        resources={
            r"/*": {
                "origins": allowed_origins
            }
        }
    )


# ============================================================
# PROCESAMIENTO DE IMAGENES
# ============================================================

def is_allowed(
    filename: str,
    mimetype: str | None = None
) -> bool:
    ext = pathlib.Path(filename).suffix.lower()

    if ext in ALLOWED_EXT:
        return True

    if mimetype and mimetype.lower() in ALLOWED_MIMES:
        return True

    return False


def save_uploaded_image_as_jpg(file_storage) -> tuple[str, str]:
    """
    Convierte imágenes soportadas a JPG.

    Retorna:
        (ruta_temporal, nombre_original_seguro)
    """

    original_name = file_storage.filename or "upload"

    original_name = (
        secure_filename(original_name)
        or f"upload_{uuid.uuid4().hex}"
    )

    raw_bytes = file_storage.read()

    if not raw_bytes:
        raise ValueError("El archivo está vacío.")

    if Image is None:
        raise RuntimeError(
            "Pillow no está instalado. Instálalo con: pip install pillow"
        )

    temp_name = f"{uuid.uuid4().hex}.jpg"
    temp_path = os.path.join(UPLOAD_DIR, temp_name)

    try:
        img = Image.open(io.BytesIO(raw_bytes))

        if img.width * img.height > MAX_IMAGE_PIXELS:
            raise ValueError(
                "La imagen supera el límite de resolución permitido."
            )

        if ImageOps is not None:
            img = ImageOps.exif_transpose(img)

        # Carga la imagen antes de cerrar el flujo original.
        img.load()

        if img.mode != "RGB":
            img = img.convert("RGB")

        img.save(
            temp_path,
            format="JPEG",
            quality=95
        )

        return temp_path, original_name

    except ValueError:
        raise

    except Exception as e:
        raise ValueError(
            f"No se pudo convertir la imagen a JPG: {e}"
        )


# ============================================================
# CARGA DEL MODELO LOCAL
# ============================================================

model = None
model_ready = False
model_error = None

if YOLO is not None and os.path.exists(MODEL_PATH):

    try:
        model = YOLO(MODEL_PATH)
        model_ready = True

    except Exception as e:
        model_error = str(e)

elif YOLO is None:
    model_error = (
        "Ultralytics no está instalado en el entorno."
    )

else:
    model_error = (
        f"Modelo no encontrado en {MODEL_PATH}"
    )


# ============================================================
# MOTOR CENTRAL DE INFERENCIA
# ============================================================

inference_engine = InferenceEngine(
    model=model if model_ready else None,
    hardhat_threshold=MIN_HARDHAT_CONFIDENCE,
    no_hardhat_threshold=MIN_NO_HARDHAT_CONFIDENCE,
)


# ============================================================
# DISPONIBILIDAD DE ROBOFLOW
# ============================================================

roboflow_ready = bool(
    ROBOFLOW_API_KEY
    and ROBOFLOW_MODEL_ID
    and InferenceHTTPClient is not None
)

roboflow_client = None

if roboflow_ready:
    try:
        roboflow_client = InferenceHTTPClient(
            api_url="https://serverless.roboflow.com",
            api_key=ROBOFLOW_API_KEY,
        ).configure(
            InferenceConfiguration(api_key_transport="header")
        )
    except Exception as e:
        roboflow_ready = False
        app.logger.exception("No se pudo inicializar el cliente de Roboflow.")
        model_error = f"Roboflow SDK initialization failed: {e}"


# ============================================================
# INFORMACION COMUN DEL MOTOR
# ============================================================

def get_engine_info():
    return {
        "target_classes": sorted(VALID_CLASSES),
        "thresholds": {
            "hardhat": inference_engine.hardhat_threshold,
            "no_hardhat": inference_engine.no_hardhat_threshold,
        },
        "inference_engine_ready": True,
    }


# ============================================================
# RUTAS GENERALES
# ============================================================

@app.get("/")
def home():

    return jsonify({
        "message": "Helmet AI backend running",
        "health": "/health",
        "predict": "/predict",
        "model_ready": model_ready,
        "roboflow_ready": roboflow_ready,
        "model_error": model_error if not model_ready else None,
        **get_engine_info(),
    }), 200


@app.get("/health")
def health():

    return jsonify({
        "status": "ok",
        "model_ready": model_ready,
        "roboflow_ready": roboflow_ready,
        "model_error": model_error if not model_ready else None,
        **get_engine_info(),
    }), 200


# ============================================================
# ENDPOINT PRINCIPAL DE INFERENCIA
# ============================================================

@app.post("/predict")
def predict():

    # --------------------------------------------------------
    # VALIDACION DE LA SOLICITUD
    # --------------------------------------------------------

    if "image" not in request.files:
        return jsonify({
            "ok": False,
            "error": "No se envió imagen (campo 'image').",
        }), 400

    file = request.files["image"]

    if not file.filename:
        return jsonify({
            "ok": False,
            "error": "Nombre de archivo vacío.",
        }), 400

    original_name = file.filename

    if not is_allowed(
        original_name,
        getattr(file, "mimetype", None)
    ):
        return jsonify({
            "ok": False,
            "error": "Formato no permitido.",
            "filename": original_name,
            "mimetype": getattr(file, "mimetype", None),
            "allowed_note": (
                "El backend intenta convertir imágenes "
                "soportadas a JPG antes de inferencia."
            ),
        }), 415

    temp_path = None

    try:

        # ----------------------------------------------------
        # CONVERSION DE IMAGEN
        # ----------------------------------------------------

        temp_path, safe_original_name = (
            save_uploaded_image_as_jpg(file)
        )

        # ----------------------------------------------------
        # MODO 1: YOLO LOCAL
        # ----------------------------------------------------

        if model_ready and model is not None:

            evaluation = inference_engine.predict(temp_path)

            return jsonify({
                "ok": True,
                "mode": "yolo",
                "model_ready": True,
                "roboflow_ready": roboflow_ready,
                "filename": safe_original_name,
                "normalized_input_format": "jpg",
                "min_hardhat_confidence": (
                    inference_engine.hardhat_threshold
                ),
                **get_engine_info(),
                **evaluation,
            }), 200

        # ----------------------------------------------------
        # MODO 2: ROBOFLOW HOSTED API
        # ----------------------------------------------------

        if roboflow_ready and roboflow_client is not None:

            # Inferencia directa del modelo alojado; no requiere Workflows.
            data = roboflow_client.infer(
                temp_path,
                model_id=ROBOFLOW_MODEL_ID,
            )

            if not isinstance(data, dict):
                raise RuntimeError(
                    "Roboflow devolvió una respuesta inesperada."
                )

            predictions = data.get("predictions", [])

            evaluation = inference_engine.process_roboflow(
                predictions
            )

            return jsonify({
                "ok": True,
                "mode": "roboflow",
                "model_ready": False,
                "roboflow_ready": True,
                "filename": safe_original_name,
                "normalized_input_format": "jpg",
                "min_hardhat_confidence": (
                    inference_engine.hardhat_threshold
                ),
                "raw": data,
                **get_engine_info(),
                **evaluation,
            }), 200

        # ----------------------------------------------------
        # MODO 3: DEMO
        # ----------------------------------------------------

        evaluation = inference_engine.evaluate([])

        return jsonify({
            "ok": True,
            "mode": "demo",
            "model_ready": False,
            "roboflow_ready": False,
            "filename": safe_original_name,
            "normalized_input_format": "jpg",
            "min_hardhat_confidence": (
                inference_engine.hardhat_threshold
            ),
            "message": (
                "DEMO: no hay best.pt local ni variables "
                "de Roboflow configuradas."
            ),
            **get_engine_info(),
            **evaluation,
        }), 200

    # --------------------------------------------------------
    # MANEJO DE ERRORES
    # --------------------------------------------------------

    except ValueError as e:

        return jsonify({
            "ok": False,
            "error": str(e),
        }), 400

    except Exception as e:

        app.logger.exception("Error durante la inferencia.")
        return jsonify({
            "ok": False,
            "error": "Falló la inferencia de Roboflow.",
            "details": str(e),
        }), 502

    except Exception as e:

        app.logger.exception(
            "Error interno durante la inferencia."
        )

        return jsonify({
            "ok": False,
            "error": f"Error interno en predict: {str(e)}",
        }), 500

    # --------------------------------------------------------
    # LIMPIEZA DE ARCHIVOS TEMPORALES
    # --------------------------------------------------------

    finally:

        if temp_path and os.path.exists(temp_path):

            try:
                os.remove(temp_path)

            except OSError:
                app.logger.warning(
                    "No se pudo eliminar el archivo temporal."
                )


# ============================================================
# INICIO LOCAL
# ============================================================

if __name__ == "__main__":

    port = int(os.getenv("PORT", "5000"))

    debug_mode = os.getenv(
        "FLASK_DEBUG",
        "false"
    ).strip().lower() in {
        "1", "true", "yes", "on"
    }

    app.run(
        host="0.0.0.0",
        port=port,
        debug=debug_mode
    )
