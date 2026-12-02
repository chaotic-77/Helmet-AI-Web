
"""
Motor central de inferencia para Helmet AI.

Responsabilidades:
- Normalizar detecciones de YOLO y Roboflow.
- Reconocer las clases hardhat y no_hardhat.
- Aplicar umbrales de confianza independientes.
- Clasificar resultados como compliant, non_compliant o inconclusive.
- Mantener compatibilidad con el formato JSON del frontend.
"""

import math
import os
from typing import Any


HARDHAT_CLASS = "hardhat"
NO_HARDHAT_CLASS = "no_hardhat"

VALID_CLASSES = {
    HARDHAT_CLASS,
    NO_HARDHAT_CLASS,
}


def _safe_float(value: Any, default: float = 0.0) -> float:
    """Convierte un valor numérico y rechaza NaN e infinitos."""
    try:
        result = float(value)
        return result if math.isfinite(result) else default
    except (TypeError, ValueError, OverflowError):
        return default


def _canonical_class(value: Any) -> str:
    """Normaliza el nombre sin inventar equivalencias entre clases."""
    return str(value or "").strip().lower()


class InferenceEngine:
    """Normaliza y evalúa resultados de distintos proveedores."""

    def __init__(
        self,
        model: Any = None,
        hardhat_threshold: float | None = None,
        no_hardhat_threshold: float | None = None,
    ) -> None:
        self.model = model

        self.hardhat_threshold = (
            hardhat_threshold
            if hardhat_threshold is not None
            else _safe_float(
                os.getenv("MIN_HARDHAT_CONFIDENCE"),
                0.85,
            )
        )

        self.no_hardhat_threshold = (
            no_hardhat_threshold
            if no_hardhat_threshold is not None
            else _safe_float(
                os.getenv("MIN_NO_HARDHAT_CONFIDENCE"),
                0.85,
            )
        )

        for name, threshold in (
            ("hardhat_threshold", self.hardhat_threshold),
            ("no_hardhat_threshold", self.no_hardhat_threshold),
        ):
            if not math.isfinite(threshold) or not 0.0 <= threshold <= 1.0:
                raise ValueError(
                    f"{name} debe estar entre 0.0 y 1.0"
                )

    def normalize_yolo(self, result: Any) -> list[dict]:
        """Convierte un resultado Ultralytics al formato común."""
        detections = []

        names = getattr(result, "names", {}) or {}
        boxes = getattr(result, "boxes", None)

        if boxes is None:
            return detections

        for box in boxes:
            try:
                class_id = int(box.cls[0])
                confidence = _safe_float(box.conf[0])

                coordinates = [
                    _safe_float(value, float("nan"))
                    for value in box.xyxy[0]
                ]

                if len(coordinates) != 4:
                    continue

                if not all(math.isfinite(v) for v in coordinates):
                    continue

                x1, y1, x2, y2 = coordinates

                width = x2 - x1
                height = y2 - y1

                if width <= 0 or height <= 0:
                    continue

                if isinstance(names, dict):
                    original_name = names.get(
                        class_id,
                        str(class_id),
                    )
                elif (
                    isinstance(names, (list, tuple))
                    and 0 <= class_id < len(names)
                ):
                    original_name = names[class_id]
                else:
                    original_name = str(class_id)

                class_name = _canonical_class(original_name)

                detections.append({
                    "class_id": class_id,
                    "class": class_name,
                    "class_name": class_name,
                    "confidence": confidence,
                    "x": (x1 + x2) / 2.0,
                    "y": (y1 + y2) / 2.0,
                    "width": width,
                    "height": height,
                    "xyxy": [x1, y1, x2, y2],
                })

            except (TypeError, ValueError, IndexError, KeyError):
                continue

        return detections

    def normalize_roboflow(
        self,
        predictions: list[dict],
    ) -> list[dict]:
        """Convierte predicciones Roboflow al formato común."""
        detections = []

        for prediction in predictions or []:
            if not isinstance(prediction, dict):
                continue

            class_name = _canonical_class(
                prediction.get("class")
            )

            confidence = _safe_float(
                prediction.get("confidence"),
                -1.0,
            )

            x = _safe_float(prediction.get("x"), float("nan"))
            y = _safe_float(prediction.get("y"), float("nan"))
            width = _safe_float(
                prediction.get("width"),
                float("nan"),
            )
            height = _safe_float(
                prediction.get("height"),
                float("nan"),
            )

            if not class_name:
                continue

            if not 0.0 <= confidence <= 1.0:
                continue

            if not all(
                math.isfinite(value)
                for value in (x, y, width, height)
            ):
                continue

            if width <= 0 or height <= 0:
                continue

            x1 = x - width / 2.0
            y1 = y - height / 2.0
            x2 = x + width / 2.0
            y2 = y + height / 2.0

            detections.append({
                "class": class_name,
                "class_name": class_name,
                "confidence": confidence,
                "x": x,
                "y": y,
                "width": width,
                "height": height,
                "xyxy": [x1, y1, x2, y2],
            })

        return detections

    def evaluate(self, detections: list[dict]) -> dict:
        """
        Evalúa las detecciones aceptadas.

        Una ausencia de detecciones no demuestra incumplimiento.
        Si hay al menos una detección no_hardhat aceptada,
        el resultado general se considera non_compliant.
        """
        accepted_hardhats = []
        accepted_no_hardhats = []

        for detection in detections or []:
            if not isinstance(detection, dict):
                continue

            class_name = _canonical_class(
                detection.get("class_name")
                or detection.get("class")
            )

            confidence = _safe_float(
                detection.get("confidence"),
                -1.0,
            )

            if not 0.0 <= confidence <= 1.0:
                continue

            if (
                class_name == HARDHAT_CLASS
                and confidence >= self.hardhat_threshold
            ):
                accepted_hardhats.append(detection)

            elif (
                class_name == NO_HARDHAT_CLASS
                and confidence >= self.no_hardhat_threshold
            ):
                accepted_no_hardhats.append(detection)

        if accepted_no_hardhats:
            status = "non_compliant"
        elif accepted_hardhats:
            status = "compliant"
        else:
            status = "inconclusive"

        return {
            # Compatibilidad con el frontend anterior.
            "detected": bool(accepted_hardhats),
            "helmet_count": len(accepted_hardhats),
            "detections": accepted_hardhats,

            # Resultado completo del motor.
            "all_detections": detections or [],
            "accepted_detections": (
                accepted_hardhats + accepted_no_hardhats
            ),
            "violations": accepted_no_hardhats,
            "status": status,

            "thresholds": {
                HARDHAT_CLASS: self.hardhat_threshold,
                NO_HARDHAT_CLASS: self.no_hardhat_threshold,
            },
        }

    def predict(self, image_source: Any) -> dict:
        """Ejecuta YOLO y evalúa el primer resultado."""
        if self.model is None:
            raise RuntimeError(
                "No hay un modelo de inferencia cargado."
            )

        results = self.model(image_source)

        if results is None or len(results) == 0:
            return self.evaluate([])

        detections = self.normalize_yolo(results[0])

        return self.evaluate(detections)

    def process_roboflow(
        self,
        predictions: list[dict],
    ) -> dict:
        """Procesa predicciones recibidas desde Roboflow."""
        detections = self.normalize_roboflow(predictions)

        return self.evaluate(detections)
