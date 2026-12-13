
(() => {
  // ==========================================================
  // VALIDACION DE ACCESO DE DEMOSTRACION
  // ==========================================================

  const DEMO_SESSION_KEY = "helmetDemoSession";

  let demoSession = null;

  try {
    demoSession = JSON.parse(
      sessionStorage.getItem(DEMO_SESSION_KEY) || "null"
    );
  } catch {
    demoSession = null;
  }

  if (
    !demoSession ||
    demoSession.role !== "company" ||
    demoSession.mode !== "demo" ||
    demoSession.email !== "empresa@helmetai.demo"
  ) {
    alert("Debes iniciar sesión con la cuenta empresarial para acceder a este portal.");
    window.location.replace("./index.html");
    return;
  }

  const API_BASE = "https://helmet-ai-web-backend.onrender.com";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const titles = {
    overview: "Resumen general",
    cameras: "Administración de cámaras",
    monitoring: "Monitoreo en vivo",
    incidents: "Incidentes",
    history: "Historial de actividad",
    reports: "Reportes",
    locations: "Edificios y zonas",
    users: "Usuarios",
    settings: "Configuración"
  };

  let cameras = [];
  let activeFilter = "all";
  let toastTimer;
  let selectedImageUrl = null;

  try {
    cameras = JSON.parse(
      localStorage.getItem("helmetCompanyCameras") || "[]"
    );

    if (!Array.isArray(cameras)) cameras = [];
  } catch {
    cameras = [];
  }

  // ==========================================================
  // UTILIDADES
  // ==========================================================

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[character]);
  }

  function formatConfidence(value) {
    const confidence = Number(value);

    if (!Number.isFinite(confidence)) {
      return "No informada";
    }

    const percentage = confidence <= 1
      ? confidence * 100
      : confidence;

    return `${percentage.toFixed(1)}%`;
  }

  function formatClass(className) {
    const labels = {
      hardhat: "Casco industrial",
      no_hardhat: "Sin casco industrial"
    };

    return labels[className] || className || "Clase desconocida";
  }

  function toast(message) {
    const node = $("#toast");
    if (!node) return;

    node.textContent = message;
    node.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      node.classList.remove("show");
    }, 3000);
  }

  function saveCameras() {
    localStorage.setItem(
      "helmetCompanyCameras",
      JSON.stringify(cameras)
    );
  }

  // ==========================================================
  // CONEXION CON BACKEND
  // ==========================================================

  function updateBackendStatus(status, message) {
    const card = $(".connection-card");
    if (!card) return;

    const dot = $(".connection-dot", card);
    const strong = $("strong", card);
    const small = $("small", card);

    if (dot) {
      dot.classList.toggle("connected", status === "online");
      dot.classList.toggle("disconnected", status === "offline");
    }

    if (strong) {
      strong.textContent =
        status === "online"
          ? "Backend conectado"
          : status === "checking"
            ? "Comprobando backend"
            : "Backend desconectado";
    }

    if (small) {
      small.textContent = message;
    }
  }

  async function checkBackend() {
    updateBackendStatus("checking", "Consultando servicio...");

    try {
      const response = await fetch(`${API_BASE}/health`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error(`Error HTTP ${response.status}`);
      }

      const data = await response.json();

      updateBackendStatus("online", "API disponible");

      const modelText = data.model_ready
        ? "YOLO local disponible"
        : "YOLO local no disponible";

      const roboflowText = data.roboflow_ready
        ? "Roboflow disponible"
        : "Roboflow no disponible";

      const engineText = data.inference_engine_ready
        ? "Motor de inferencia preparado"
        : "Motor de inferencia no disponible";

      const statusPanel = $("#backendDetails");

      if (statusPanel) {
        statusPanel.innerHTML = `
          <div class="integration-status">
            <span class="status-indicator ${data.model_ready ? "good" : "warning"}"></span>
            <span>${escapeHTML(modelText)}</span>
          </div>

          <div class="integration-status">
            <span class="status-indicator ${data.roboflow_ready ? "good" : "warning"}"></span>
            <span>${escapeHTML(roboflowText)}</span>
          </div>

          <div class="integration-status">
            <span class="status-indicator ${data.inference_engine_ready ? "good" : "warning"}"></span>
            <span>${escapeHTML(engineText)}</span>
          </div>

          <small class="integration-note">
            Clases: ${escapeHTML(
              (data.target_classes || []).join(", ") || "No informadas"
            )}
          </small>
        `;
      }

      return data;

    } catch (error) {
      updateBackendStatus("offline", "No se pudo contactar la API");

      const statusPanel = $("#backendDetails");

      if (statusPanel) {
        statusPanel.innerHTML = `
          <p class="integration-error">
            ${escapeHTML(error.message)}
          </p>
        `;
      }

      return null;
    }
  }

  // ==========================================================
  // PANEL DE INTEGRACION
  // ==========================================================

  function createIntegrationPanel() {
    if ($("#integrationPanel")) return;

    const metrics = $(".metrics-grid");
    if (!metrics) return;

    metrics.insertAdjacentHTML("afterend", `
      <section class="panel integration-panel" id="integrationPanel">

        <div class="panel-heading">
          <div>
            <h3>Conexión con Helmet AI</h3>
            <p class="muted">
              Estado del backend y motor de detección.
            </p>
          </div>

          <button class="button button-secondary" id="refreshBackend">
            ↻ Comprobar
          </button>
        </div>

        <div id="backendDetails">
          <p class="muted">Comprobando servicios...</p>
        </div>

        <div class="integration-divider"></div>

        <div class="panel-heading">
          <div>
            <h3>Probar detección de casco</h3>
            <p class="muted">
              Selecciona una imagen para enviarla al motor de inferencia.
            </p>
          </div>
        </div>

        <div class="inference-upload">

          <input
            type="file"
            id="inferenceImage"
            accept="image/*"
            hidden
          >

          <button
            type="button"
            class="button button-secondary"
            id="selectInferenceImage"
          >
            Seleccionar imagen
          </button>

          <span id="selectedImageName" class="muted small">
            Ninguna imagen seleccionada
          </span>

          <img
            id="inferencePreview"
            alt="Vista previa de imagen"
            hidden
          >

          <button
            type="button"
            class="button button-primary"
            id="runInference"
            disabled
          >
            Analizar imagen
          </button>

        </div>

        <div
          id="inferenceResult"
          class="inference-result"
          aria-live="polite"
        >
          <p class="muted">
            Los resultados de inferencia aparecerán aquí.
          </p>
        </div>

      </section>
    `);

    $("#refreshBackend")?.addEventListener("click", async () => {
      await checkBackend();
      toast("Estado del backend actualizado.");
    });

    $("#selectInferenceImage")?.addEventListener("click", () => {
      $("#inferenceImage")?.click();
    });

    $("#inferenceImage")?.addEventListener(
      "change",
      handleImageSelection
    );

    $("#runInference")?.addEventListener("click", runInference);
  }

  // ==========================================================
  // SELECCION DE IMAGEN
  // ==========================================================

  function handleImageSelection(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast("Selecciona un archivo de imagen válido.");
      event.target.value = "";
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      toast("La imagen supera el límite de 8 MB.");
      event.target.value = "";
      return;
    }

    if (selectedImageUrl) {
      URL.revokeObjectURL(selectedImageUrl);
    }

    selectedImageUrl = URL.createObjectURL(file);

    const preview = $("#inferencePreview");

    if (preview) {
      preview.src = selectedImageUrl;
      preview.hidden = false;
    }

    $("#selectedImageName").textContent = file.name;
    $("#runInference").disabled = false;

    $("#inferenceResult").innerHTML = `
      <p class="muted">Imagen lista para analizar.</p>
    `;
  }

  // ==========================================================
  // INFERENCIA
  // ==========================================================

  async function runInference() {
    const input = $("#inferenceImage");
    const button = $("#runInference");
    const result = $("#inferenceResult");

    const file = input?.files?.[0];

    if (!file) {
      toast("Primero selecciona una imagen.");
      return;
    }

    const formData = new FormData();
    formData.append("image", file, file.name);

    button.disabled = true;
    button.textContent = "Analizando...";

    result.innerHTML = `
      <p class="muted">
        Enviando imagen al motor de inferencia...
      </p>
    `;

    try {
      const response = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        body: formData
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || `Error HTTP ${response.status}`
        );
      }

      renderInferenceResult(data);
      toast("Análisis de imagen completado.");

    } catch (error) {
      result.innerHTML = `
        <div class="inference-error">
          <strong>No se pudo completar la detección.</strong>
          <p>${escapeHTML(error.message)}</p>
        </div>
      `;

      toast("Error al conectar con el servicio de inferencia.");

    } finally {
      button.disabled = false;
      button.textContent = "Analizar imagen";
    }
  }

  // ==========================================================
  // RESULTADOS DEL MOTOR DE INFERENCIA
  // ==========================================================

  function renderInferenceResult(data) {
    const result = $("#inferenceResult");

    const status = data.status || "inconclusive";
    const mode = data.mode || "desconocido";

    const statusLabels = {
      compliant: "CUMPLE",
      non_compliant: "NO CUMPLE",
      inconclusive: "INDETERMINADO"
    };

    const statusDescriptions = {
      compliant: "Se detectaron cascos industriales con confianza suficiente.",
      non_compliant: "Se detectaron personas sin casco industrial con confianza suficiente.",
      inconclusive: "No existen detecciones suficientes para determinar el cumplimiento."
    };

    const statusLabel =
      statusLabels[status] || "ESTADO DESCONOCIDO";

    const allDetections = Array.isArray(data.all_detections)
      ? data.all_detections
      : [];

    const acceptedDetections = Array.isArray(data.accepted_detections)
      ? data.accepted_detections
      : [];

    const violations = Array.isArray(data.violations)
      ? data.violations
      : [];

    const helmetCount = Number(data.helmet_count) || 0;
    const violationCount = violations.length;

    const thresholds = data.thresholds || {};

    const hardhatThreshold = thresholds.hardhat;
    const noHardhatThreshold = thresholds.no_hardhat;

    const detectionHTML = allDetections.length
      ? allDetections.map((item, index) => {
          const className = String(
            item.class_name || item.class || "unknown"
          ).toLowerCase();

          const accepted = acceptedDetections.some(acceptedItem =>
            acceptedItem === item ||
            (
              acceptedItem.class === item.class &&
              acceptedItem.confidence === item.confidence &&
              acceptedItem.x === item.x &&
              acceptedItem.y === item.y
            )
          );

          const isViolation = className === "no_hardhat" && accepted;

          const classification = accepted
            ? isViolation
              ? "Infracción aceptada"
              : "Detección aceptada"
            : "No supera el umbral";

          return `
            <article class="detection-item ${accepted ? "accepted" : "rejected"}">

              <div class="detection-main">
                <strong>
                  ${escapeHTML(formatClass(className))}
                </strong>

                <span class="detection-confidence">
                  ${escapeHTML(formatConfidence(item.confidence))}
                </span>
              </div>

              <div class="detection-meta">
                <span>${escapeHTML(classification)}</span>
                <span>Detección ${index + 1}</span>
              </div>

            </article>
          `;
        }).join("")
      : `
        <p class="muted">
          El motor no encontró objetos en la imagen.
        </p>
      `;

    const thresholdHTML = `
      <div class="threshold-details">
        <strong>Umbrales de confianza</strong>

        <div>
          <span>Casco industrial:</span>
          <strong>${hardhatThreshold != null
            ? escapeHTML(formatConfidence(hardhatThreshold))
            : "No informado"}</strong>
        </div>

        <div>
          <span>Sin casco:</span>
          <strong>${noHardhatThreshold != null
            ? escapeHTML(formatConfidence(noHardhatThreshold))
            : "No informado"}</strong>
        </div>
      </div>
    `;

    result.innerHTML = `
      <div class="inference-summary">

        <span class="inference-badge ${escapeHTML(status)}">
          ${escapeHTML(statusLabel)}
        </span>

        <div>
          <strong>Resultado de la evaluación</strong>
          <p class="muted">
            ${escapeHTML(statusDescriptions[status] || "")}
          </p>
        </div>

      </div>

      <div class="inference-details">

        <div class="inference-stat">
          <span>Cascos detectados</span>
          <strong>${helmetCount}</strong>
        </div>

        <div class="inference-stat">
          <span>Infracciones</span>
          <strong>${violationCount}</strong>
        </div>

        <div class="inference-stat">
          <span>Detecciones totales</span>
          <strong>${allDetections.length}</strong>
        </div>

        <div class="inference-stat">
          <span>Detecciones aceptadas</span>
          <strong>${acceptedDetections.length}</strong>
        </div>

      </div>

      <div class="inference-details">
        <p>
          <strong>Archivo:</strong>
          ${escapeHTML(data.filename || "Imagen enviada")}
        </p>

        <p>
          <strong>Motor utilizado:</strong>
          ${escapeHTML(mode.toUpperCase())}
        </p>

        <p>
          <strong>YOLO local:</strong>
          ${data.model_ready ? "Disponible" : "No disponible"}
        </p>

        <p>
          <strong>Roboflow:</strong>
          ${data.roboflow_ready ? "Disponible" : "No disponible"}
        </p>
      </div>

      <div class="detection-list">

        <div class="panel-heading">
          <strong>Detalle de detecciones</strong>
          <span class="muted small">
            ${allDetections.length} resultados
          </span>
        </div>

        ${detectionHTML}

      </div>

      ${thresholdHTML}

      ${data.message
        ? `<p class="muted">${escapeHTML(data.message)}</p>`
        : ""}
    `;
  }

  // ==========================================================
  // CAMARAS
  // ==========================================================

  function updateMetrics() {
    const total = $("#totalCameras");
    const online = $("#onlineCameras");
    const navCount = $("#cameraNavCount");
    const resultCount = $("#cameraResultCount");

    if (total) total.textContent = cameras.length;
    if (online) online.textContent = "0";
    if (navCount) navCount.textContent = cameras.length;

    if (resultCount) {
      resultCount.textContent =
        `${cameras.length} ${cameras.length === 1 ? "cámara" : "cámaras"}`;
    }
  }

  function renderCameras() {
    const grid = $("#cameraGrid");
    if (!grid) return;

    const filtered = cameras.filter(camera => {
      if (activeFilter === "online") {
        return camera.status === "online";
      }

      if (activeFilter === "offline") {
        return camera.status !== "online";
      }

      return true;
    });

    updateMetrics();

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">

          <div class="empty-icon">▣</div>

          <h3>
            ${cameras.length
              ? "No hay cámaras en esta categoría"
              : "Aún no hay cámaras registradas"}
          </h3>

          <p>
            ${cameras.length
              ? "Prueba seleccionando otro filtro."
              : "Agrega una cámara para comenzar a configurar tu sistema."}
          </p>

          ${cameras.length ? "" : `
            <button
              class="button button-primary"
              data-open-modal="cameraModal"
            >
              ＋ Registrar primera cámara
            </button>
          `}

        </div>
      `;

      return;
    }

    grid.innerHTML = filtered.map(camera => `
      <article
        class="camera-card"
        data-camera-id="${escapeHTML(camera.id)}"
      >

        <div class="camera-preview">
          <span class="camera-status offline">
            ● SIN CONEXIÓN VALIDADA
          </span>

          <span class="camera-placeholder">▣</span>

          <span class="camera-id">
            ${escapeHTML(camera.typeLabel)}
          </span>
        </div>

        <div class="camera-details">

          <div class="camera-title-row">
            <strong>${escapeHTML(camera.name)}</strong>

            <button
              class="camera-delete"
              data-delete-camera="${escapeHTML(camera.id)}"
              title="Eliminar cámara"
            >⋯</button>
          </div>

          <div class="camera-location">
            ⌖ ${escapeHTML(camera.location)}
          </div>

          <div class="camera-meta">
            <span>Estado: pendiente</span>
            <span>Sin transmisión</span>
          </div>

        </div>

      </article>
    `).join("");
  }

  // ==========================================================
  // MODALES Y NAVEGACION
  // ==========================================================

  function openModal(id) {
    document.getElementById(id)?.classList.add("open");
  }

  function closeModal(modal) {
    modal?.classList.remove("open");
  }

  function navigate(view) {
    if (!titles[view]) return;

    $$(".nav-item").forEach(item => {
      item.classList.toggle(
        "active",
        item.dataset.view === view
      );
    });

    const pageTitle = $("#pageTitle");
    const breadcrumb = $("#breadcrumbCurrent");
    const sidebar = $("#sidebar");

    if (pageTitle) pageTitle.textContent = titles[view];
    if (breadcrumb) breadcrumb.textContent = titles[view];

    sidebar?.classList.remove("open");

    if (view !== "overview" && view !== "cameras") {
      toast(`${titles[view]}: módulo pendiente de integración.`);
    }
  }

  document.addEventListener("click", event => {
    const openButton = event.target.closest("[data-open-modal]");

    if (openButton) {
      openModal(openButton.dataset.openModal);
      return;
    }

    const closeButton = event.target.closest("[data-close-modal]");

    if (closeButton) {
      closeModal(closeButton.closest(".modal-backdrop"));
      return;
    }

    if (event.target.classList.contains("modal-backdrop")) {
      closeModal(event.target);
      return;
    }

    const navButton = event.target.closest("[data-view]");

    if (navButton) {
      navigate(navButton.dataset.view);
      return;
    }

    const viewLink = event.target.closest("[data-view-link]");

    if (viewLink) {
      navigate(viewLink.dataset.viewLink);
      return;
    }

    const filterButton = event.target.closest("[data-filter]");

    if (filterButton) {
      activeFilter = filterButton.dataset.filter;

      $$(".filter-tab").forEach(button => {
        button.classList.toggle(
          "active",
          button === filterButton
        );
      });

      renderCameras();
      return;
    }

    const deleteButton = event.target.closest("[data-delete-camera]");

    if (deleteButton) {
      const id = deleteButton.dataset.deleteCamera;

      cameras = cameras.filter(camera => camera.id !== id);

      saveCameras();
      renderCameras();

      toast("Cámara eliminada del registro local.");
    }
  });

  // ==========================================================
  // REGISTRO LOCAL DE CAMARAS
  // ==========================================================

  $("#cameraForm")?.addEventListener("submit", event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const type = form.get("cameraType");

    const typeLabels = {
      network: "Cámara IP / RTSP",
      usb: "Cámara USB",
      mobile: "Teléfono"
    };

    const camera = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: String(form.get("cameraName")).trim(),
      location: String(form.get("cameraLocation")).trim(),
      type,
      typeLabel: typeLabels[type] || "Cámara",
      address: String(form.get("cameraAddress") || "").trim(),
      status: "offline",
      createdAt: new Date().toISOString()
    };

    cameras.push(camera);

    saveCameras();
    renderCameras();

    event.currentTarget.reset();
    closeModal($("#cameraModal"));

    toast(
      "Cámara registrada localmente. Falta integrar su conexión real."
    );
  });

  $("#refreshCameras")?.addEventListener("click", () => {
    renderCameras();
    toast("Registro local actualizado.");
  });

  $("#menuToggle")?.addEventListener("click", () => {
    $("#sidebar")?.classList.toggle("open");
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      $$(".modal-backdrop.open").forEach(closeModal);
      $("#sidebar")?.classList.remove("open");
    }
  });

  // ==========================================================
  // INICIALIZACION
  // ==========================================================

  const date = new Intl.DateTimeFormat("es-CR", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const dateElement = $("#currentDate");

  if (dateElement) {
    dateElement.textContent = date.format(new Date());
  }

  createIntegrationPanel();
  renderCameras();
  checkBackend();

})();
