
(() => {
  const API_BASE = ["localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://127.0.0.1:5000" : "https://helmet-ai-web-backend.onrender.com";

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
  let cameraSearch = "";
  let editingCameraId = null;
  let toastTimer;
  let selectedImageUrl = null;
  let liveCameraStream = null;
  let liveCameraActive = false;
  let liveInferenceTimer = null;
  let liveInferenceInFlight = false;
  let liveCameraDeviceId = "";

  let cameraOrg = null;
  let cameraZones = [];
  let cameraCanWrite = false;
  let cameraBusy = false;

  const cameraDb = window.helmetSupabase;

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

  async function loadCameras() {
    if (cameraBusy) return;
    cameraBusy = true;

    try {
      const auth = await cameraDb.auth.getUser();
      if (auth.error) throw auth.error;
      if (!auth.data.user) throw new Error("Sesion requerida.");

      const userId = auth.data.user.id;

      const role = await cameraDb.from("user_roles")
        .select("role,organization_id")
        .eq("user_id", userId)
        .single();

      if (role.error) throw role.error;

      if (role.data.role !== "company" || !role.data.organization_id) {
        throw new Error("Empresa no autorizada.");
      }

      cameraOrg = role.data.organization_id;

      const member = await cameraDb.from("organization_members")
        .select("role,status")
        .eq("organization_id", cameraOrg)
        .eq("user_id", userId)
        .eq("status", "active")
        .single();

      if (member.error) throw member.error;

      cameraCanWrite = ["owner", "admin"].includes(member.data.role);

      const results = await Promise.all([
        cameraDb.from("buildings").select("id,name")
          .eq("organization_id", cameraOrg),
        cameraDb.from("floors").select("id,name")
          .eq("organization_id", cameraOrg),
        cameraDb.from("zones").select("id,name,building_id,floor_id")
          .eq("organization_id", cameraOrg),
        cameraDb.from("cameras").select("*")
          .eq("organization_id", cameraOrg)
          .order("created_at")
      ]);

      for (const result of results) {
        if (result.error) throw result.error;
      }

      const buildings = results[0].data;
      const floors = results[1].data;

      cameraZones = results[2].data.map(zone => ({
        id: zone.id,
        label: [
          buildings.find(b => b.id === zone.building_id)?.name,
          floors.find(f => f.id === zone.floor_id)?.name,
          zone.name
        ].filter(Boolean).join(" / ")
      })).sort((a,b) => a.label.localeCompare(b.label));

      const select = $("#cameraLocation");
      const previousZone = select.value;

      select.replaceChildren(
        new Option("Seleccionar ubicacion", "")
      );

      for (const zone of cameraZones) {
        select.add(new Option(zone.label, zone.id));
      }

      select.value = previousZone;

      const labels = {
        network: "Camara IP / RTSP",
        usb: "Camara USB",
        mobile: "Telefono"
      };

      cameras = results[3].data.map(row => ({
        id: row.id,
        zoneId: row.zone_id,
        name: row.name,
        location: cameraZones.find(z => z.id === row.zone_id)?.label || "Zona",
        type: row.connection_type,
        typeLabel: labels[row.connection_type],
        address: row.connection_address || "",
        enabled: row.enabled,
        status: "offline",
        createdAt: row.created_at
      }));

      renderCameras();
      return true;

    } catch (error) {
      cameraOrg = null;
      cameraCanWrite = false;
      cameraZones = [];
      cameras = [];
      $("#cameraLocation").replaceChildren(
        new Option("Ubicaciones no disponibles", "")
      );
      renderCameras();
      toast("Error al cargar camaras: " + error.message);
      return false;
    } finally {
      cameraBusy = false;
    }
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
      const inferenceStart = performance.now(); const response = await fetch(`${API_BASE}/predict`, {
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

  function renderInferenceResult(data, target = $("#inferenceResult")) {
    const result = target;
    if (!result) return;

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

  // PANEL DE MONITOREO EN VIVO: webcam USB local + inferencia remota
  function openMonitoringPanel(target = null) {
    closeMonitoringPanel();
    const panel = document.createElement("section");
    panel.id = "monitoringWorkspace";
    panel.className = "workspace-backdrop";
    panel.innerHTML = `
      <div class="workspace-panel" role="region" aria-labelledby="monitoringTitle">
        <header class="workspace-header">
          <div><p class="eyebrow">CENTRO DE MONITOREO</p><h2 id="monitoringTitle">Monitoreo en vivo</h2><p class="muted">Conecta una webcam USB a este equipo y analiza fotogramas con HELMET AI.</p></div>
          <button type="button" class="workspace-close" id="closeMonitoringPanel" aria-label="Cerrar panel">×</button>
        </header>
        <div class="monitoring-toolbar">
          <div class="monitoring-device"><label for="liveCameraDevice">Dispositivo de video</label><select id="liveCameraDevice"><option value="">Cámara predeterminada</option></select></div>
          <div class="monitoring-actions"><button type="button" class="button button-primary" id="startLiveCamera">▶ Iniciar cámara</button><button type="button" class="button button-secondary" id="stopLiveCamera" disabled>■ Detener</button></div>
        </div>
        <div class="monitoring-status-row"><span class="status-pill offline" id="liveCameraStatus">Cámara desconectada</span><span class="muted small" id="liveInferenceStatus">La IA está en espera.</span></div>
        <div class="monitoring-layout">
          <div class="monitoring-video-card"><div class="monitoring-video-wrap"><video id="liveCameraVideo" autoplay playsinline muted></video><div class="monitoring-video-placeholder" id="liveCameraPlaceholder"><span>◉</span><strong>Vista de cámara</strong><small>Inicia la webcam para mostrar la transmisión.</small></div></div><div class="monitoring-video-footer"><span>Transmisión local del dispositivo</span><span id="liveCameraResolution">—</span></div></div>
          <aside class="monitoring-analysis panel"><div class="panel-heading"><div><h3>Análisis de HELMET AI</h3><p class="muted">Clases objetivo: hardhat / no_hardhat</p></div></div><div id="liveInferenceResult" class="inference-result" aria-live="polite"><p class="muted">Al iniciar la cámara se enviarán fotogramas al motor de inferencia.</p></div></aside>
        </div>
        <p class="monitoring-footnote">La transmisión se muestra desde tu webcam. Se envía una imagen comprimida al backend al finalizar cada ciclo de inferencia; no se transmite audio ni se guarda video.</p>
      </div>`;
    const grid = document.querySelector(".camera-grid");
    if (target) {
      target.after(panel);
    } else if (grid) {
      grid.before(panel);
    } else {
      (document.querySelector(".content") || document.body).appendChild(panel);
    }

    if (!target) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#closeMonitoringPanel")?.addEventListener("click", closeMonitoringPanel);
    $("#startLiveCamera")?.addEventListener("click", startLiveCamera);
    $("#stopLiveCamera")?.addEventListener("click", stopLiveCamera);
    $("#liveCameraDevice")?.addEventListener("change", event => {
      liveCameraDeviceId = event.target.value;
      if (liveCameraActive) startLiveCamera();
    });
    panel.addEventListener("click", event => { if (event.target === panel) closeMonitoringPanel(); });
  }

  function closeMonitoringPanel() {
    const panel = $("#monitoringWorkspace");
    if (!panel) return;
    stopLiveCamera();
    panel.remove();
  }

  function setLiveCameraStatus(online, message) {
    const status = $("#liveCameraStatus");
    if (status) {
      status.textContent = message;
      status.classList.toggle("online", online);
      status.classList.toggle("offline", !online);
    }
    const metric = $("#onlineCameras");
    if (metric) metric.textContent = online ? "1" : "0";
  }

  async function populateCameraDevices() {
    const select = $("#liveCameraDevice");
    if (!select || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
      const selected = liveCameraDeviceId;
      select.innerHTML = '<option value="">Cámara predeterminada</option>' + devices.map((d, i) =>
        `<option value="${escapeHTML(d.deviceId)}">${escapeHTML(d.label || `Cámara ${i + 1}`)}</option>`).join("");
      select.value = selected;
      select.disabled = devices.length === 0;
    } catch { /* El selector es opcional. */ }
  }

  async function startLiveCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Este navegador no permite acceder a la cámara. Abre el portal mediante HTTPS.");
      return;
    }
    stopLiveCamera();
    const startButton = $("#startLiveCamera");
    if (startButton) { startButton.disabled = true; startButton.textContent = "Conectando..."; }
    try {
      const videoConstraints = liveCameraDeviceId
        ? { deviceId: { exact: liveCameraDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } };
      liveCameraStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      const video = $("#liveCameraVideo");
      if (!video) throw new Error("No se encontró el visor de cámara.");
      video.srcObject = liveCameraStream;
      await video.play();
      liveCameraActive = true;
      const settings = liveCameraStream.getVideoTracks()[0]?.getSettings?.() || {};
      $("#liveCameraResolution").textContent = settings.width && settings.height ? `${settings.width} × ${settings.height}` : "Resolución automática";
      $("#liveCameraPlaceholder")?.classList.add("hidden");
      $("#stopLiveCamera").disabled = false;
      setLiveCameraStatus(true, "Cámara conectada");
      $("#liveInferenceStatus").textContent = "Preparando análisis de IA...";
      await populateCameraDevices();
      liveCameraStream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (liveCameraActive) {
          stopLiveCamera();
          setLiveCameraStatus(false, "Cámara desconectada");
          if ($("#liveInferenceStatus")) $("#liveInferenceStatus").textContent = "La transmisión se interrumpió.";
        }
      });
      toast("Webcam conectada. Iniciando análisis de HELMET AI.");
      captureLiveFrame();
    } catch (error) {
      stopLiveCamera();
      setLiveCameraStatus(false, "No se pudo conectar");
      if ($("#liveInferenceStatus")) $("#liveInferenceStatus").textContent = error.name === "NotAllowedError"
        ? "Permiso denegado. Autoriza el acceso a la cámara en el navegador."
        : error.message || "No fue posible iniciar la cámara.";
      toast("No se pudo iniciar la webcam.");
    } finally {
      if (startButton) { startButton.disabled = false; startButton.textContent = "▶ Iniciar cámara"; }
    }
  }

  function stopLiveCamera() {
    document.getElementById("liveDetectionOverlay")?.remove();
    liveCameraActive = false;
    if (liveInferenceTimer) { clearTimeout(liveInferenceTimer); liveInferenceTimer = null; }
    if (liveCameraStream) { liveCameraStream.getTracks().forEach(track => track.stop()); liveCameraStream = null; }
    const video = $("#liveCameraVideo");
    if (video) video.srcObject = null;
    $("#stopLiveCamera")?.setAttribute("disabled", "");
    $("#startLiveCamera")?.removeAttribute("disabled");
    $("#liveCameraPlaceholder")?.classList.remove("hidden");
    if ($("#liveCameraStatus")) setLiveCameraStatus(false, "Cámara desconectada");
    if ($("#liveInferenceStatus")) $("#liveInferenceStatus").textContent = "La IA está en espera.";
  }


  function drawLiveBoxes(data, frame, video) {
    if (!video || !video.isConnected) return;

    const wrap = video.parentElement;
    wrap.style.position = "relative";

    let overlay = document.getElementById("liveDetectionOverlay");

    if (!overlay) {
      overlay = document.createElement("canvas");
      overlay.id = "liveDetectionOverlay";
      overlay.style.cssText =
        "position:absolute;pointer-events:none;z-index:10;";
      wrap.appendChild(overlay);
    }

    const vr = video.getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    const scale = Math.min(
      vr.width / frame.width,
      vr.height / frame.height
    );

    const w = frame.width * scale;
    const h = frame.height * scale;

    overlay.style.left = (vr.left - wr.left + (vr.width-w)/2) + "px";
    overlay.style.top = (vr.top - wr.top + (vr.height-h)/2) + "px";
    overlay.style.width = w + "px";
    overlay.style.height = h + "px";

    overlay.width = frame.width;
    overlay.height = frame.height;

    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.lineWidth = 3;
    ctx.font = "bold 15px Arial";

    for (const d of data.all_detections || []) {
      const name = d.class_name || d.class;
      const confidence = Number(d.confidence);

      if (!["hardhat", "no_hardhat"].includes(name)) continue;
      if (confidence < 0.50) continue;
      if (!Array.isArray(d.xyxy) || d.xyxy.length !== 4) continue;

      const [x1,y1,x2,y2] = d.xyxy.map(Number);
      const threshold = data.thresholds?.[name] ??
        (name === "hardhat" ? 0.75 : 0.70);

      const color = confidence < threshold
        ? "#f59e0b"
        : name === "hardhat" ? "#22c55e" : "#ef4444";

      const label = (name === "hardhat" ? "CASCO " : "SIN CASCO ")
        + Math.round(confidence * 100) + "%";

      ctx.strokeStyle = color;
      ctx.strokeRect(x1,y1,x2-x1,y2-y1);

      const labelY = Math.max(0,y1-22);
      ctx.fillStyle = color;
      ctx.fillRect(x1,labelY,ctx.measureText(label).width+10,22);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label,x1+5,labelY+16);
    }
  }

async function captureLiveFrame() {
    if (!liveCameraActive || liveInferenceInFlight) return;
    const video = $("#liveCameraVideo");
    const result = $("#liveInferenceResult");
    if (!video || !result || !video.videoWidth || !video.videoHeight) { scheduleNextLiveFrame(); return; }
    liveInferenceInFlight = true;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 768 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    $("#liveInferenceStatus").textContent = "Analizando fotograma...";
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.76));
      if (!blob) throw new Error("No se pudo preparar el fotograma.");
      const formData = new FormData();
      formData.append("image", blob, "webcam-frame.jpg");
      const inferenceStart = performance.now(); const response = await fetch(`${API_BASE}/predict`, { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || `Error HTTP ${response.status}`);
      if (!liveCameraActive || !video.isConnected || !video.srcObject) return;
      console.log("[HELMET AI] Latencia HTTP:", Math.round(performance.now() - inferenceStart), "ms"); console.log("[HELMET AI] Backend:", data.timings); drawLiveBoxes(data, canvas, video);
      renderInferenceResult(data, result);
      $("#liveInferenceStatus").textContent = `Último análisis: ${new Date().toLocaleTimeString("es-CR")}`;
    } catch (error) {
      document.getElementById("liveDetectionOverlay")?.remove();
      result.innerHTML = `<div class="inference-error"><strong>Error de inferencia</strong><p>${escapeHTML(error.message)}</p></div>`;
      if ($("#liveInferenceStatus")) $("#liveInferenceStatus").textContent = "No se pudo analizar el fotograma.";
    } finally {
      liveInferenceInFlight = false;
      scheduleNextLiveFrame();
    }
  }

  function scheduleNextLiveFrame() {
    if (liveCameraActive) liveInferenceTimer = setTimeout(captureLiveFrame, 50);
  }

  // CAMARAS
  // ==========================================================

  function updateMetrics() {
    const total = $("#totalCameras");
    const online = $("#onlineCameras");
    const navCount = $("#cameraNavCount");
    const resultCount = $("#cameraResultCount");

    if (total) total.textContent = cameras.length;
    if (online) online.textContent = liveCameraActive ? "1" : "0";
    if (navCount) navCount.textContent = cameras.length;

    if (resultCount) {
      resultCount.textContent =
        `${cameras.length} ${cameras.length === 1 ? "cámara" : "cámaras"}`;
    }
  }


  var activeCameraCard = null;
  var cameraStarting = false;

  function renderCameras() {
    if (activeCameraCard) stopInlineCamera();
    const grid = $("#cameraGrid");
    if (!grid) return;

    const filtered = cameras.filter(camera => {
      const searchable = [
        camera.name,
        camera.location,
        camera.typeLabel
      ].join(" ").toLowerCase();

      if (!searchable.includes(cameraSearch)) return false;
      if (activeFilter === "online") {
        return camera.status === "online";
      }

      if (activeFilter === "offline") {
        return camera.status !== "online";
      }

      return true;
    });

    updateMetrics();

    const count = $("#cameraResultCount");
    if (count) {
      count.textContent = `${filtered.length} de ${cameras.length} camaras`;
    }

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
            <button type="button"
              class="text-button"
              data-edit-camera="${escapeHTML(camera.id)}">
              Editar
            </button>

            <button
              class="camera-delete"
              data-delete-camera="${escapeHTML(camera.id)}"
              title="Eliminar cámara"
            >⋯</button>
          </div>

          <div class="camera-location">
            ⌖ ${escapeHTML(camera.location)}
          </div>


          <button type="button"
            class="button button-primary"
            data-monitor-camera="${escapeHTML(camera.id)}">
            Monitorear
          </button>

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

    window.helmetLocations?.hide();

    if (view === "locations") {
      window.helmetLocations?.show();
      return;
    }

    const cameraView = view === "cameras";

    [".welcome-row", ".metrics-grid", ".lower-grid"].forEach(selector => {
      const section = $(selector);
      if (section) section.style.display = cameraView ? "none" : "";
    });

    const allButton = $('[data-view-link="cameras"]');

    if (allButton) {
      allButton.dataset.viewLink = cameraView ? "overview" : "cameras";
      allButton.textContent = cameraView ? "Volver al resumen" : "Ver todas";
    } else if (!cameraView) {
      const backButton = $('.section-actions [data-view-link="overview"]');
      if (backButton) {
        backButton.dataset.viewLink = "cameras";
        backButton.textContent = "Ver todas";
      }
    }

    if (view === "monitoring") {
      openMonitoringPanel();
      return;
    }

    if (view !== "overview" && view !== "cameras") {
      toast(`${titles[view]}: módulo pendiente de integración.`);
    }
  }

  document.addEventListener("click", async event => {
    const editButton = event.target.closest("[data-edit-camera]");

    if (editButton) {
      const camera = cameras.find(item =>
        item.id === editButton.dataset.editCamera
      );

      if (!camera) return;

      editingCameraId = camera.id;
      $("#cameraName").value = camera.name;
      $("#cameraLocation").value = camera.zoneId;
      $("#cameraType").value = camera.type;
      $("#cameraAddress").value = camera.address || "";
      $("#cameraModal h2").textContent = "Editar camara";
      $('#cameraForm button[type="submit"]').textContent = "Guardar cambios";
      openModal("cameraModal");
      return;
    }

    const openButton = event.target.closest("[data-open-modal]");

    if (openButton?.dataset.openModal === "cameraModal") {
      if (cameraBusy) {
        toast("Espera a que termine la operacion actual.");
        return;
      }

      if (!(await loadCameras())) return;

      if (!cameraCanWrite) {
        toast("No tienes permisos para registrar camaras.");
        return;
      }

      if (!cameraZones.length) {
        toast("Primero registra una ubicacion en el modulo Ubicaciones.");
        return;
      }

      editingCameraId = null;
      $("#cameraForm").reset();
      $("#cameraModal h2").textContent = "Agregar camara";
      $('#cameraForm button[type="submit"]').textContent = "Registrar camara";
    }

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

      const selected = cameras.find(camera => camera.id === id);
      if (!selected) return;
      if (!confirm(`Eliminar la camara "${selected.name}"?`)) return;

      if (cameraBusy || !cameraOrg || !cameraCanWrite) {
        toast("Operacion no autorizada o en curso.");
        return;
      }

      cameraBusy = true;

      try {
        const result = await cameraDb.from("cameras")
          .delete()
          .eq("id", id)
          .eq("organization_id", cameraOrg)
          .select("id")
          .single();

        if (result.error) throw result.error;

        cameras = cameras.filter(camera => camera.id !== id);
        renderCameras();
        toast("Camara eliminada de Supabase.");

      } catch (error) {
        toast("No se pudo eliminar: " + error.message);
      } finally {
        cameraBusy = false;
      }
    }
  });

  // ==========================================================
  // REGISTRO LOCAL DE CAMARAS
  // ==========================================================

  $("#cameraForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (cameraBusy || !cameraOrg || !cameraCanWrite) {
      toast("Operacion no autorizada o en curso.");
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("cameraName") || "").trim();
    const zoneId = String(form.get("cameraLocation") || "");
    const type = String(form.get("cameraType") || "");
    const address = String(form.get("cameraAddress") || "").trim();

    if (!name || name.length > 60) {
      toast("Ingresa un nombre valido.");
      return;
    }

    if (!cameraZones.some(zone => zone.id === zoneId)) {
      toast("Selecciona una zona registrada.");
      return;
    }

    if (!["network", "usb", "mobile"].includes(type)) {
      toast("Tipo de conexion invalido.");
      return;
    }

    if (type === "network" && !address) {
      toast("Ingresa la direccion de la camara IP.");
      return;
    }

    if (address.includes("@") || /[?#]/.test(address)) {
      toast("No ingreses credenciales ni tokens en la direccion.");
      return;
    }

    const payload = {
      zone_id: zoneId,
      name: name,
      connection_type: type,
      connection_address: address || null
    };

    const id = editingCameraId;
    const submit = formElement.querySelector('[type="submit"]');

    cameraBusy = true;
    submit.disabled = true;
    let saved = false;

    try {
      let result;

      if (id) {
        result = await cameraDb.from("cameras")
          .update(payload)
          .eq("id", id)
          .eq("organization_id", cameraOrg)
          .select("id")
          .single();
      } else {
        result = await cameraDb.from("cameras")
          .insert({
            ...payload,
            organization_id: cameraOrg
          })
          .select("id")
          .single();
      }

      if (result.error) throw result.error;

      saved = true;
      editingCameraId = null;
      formElement.reset();
      closeModal($("#cameraModal"));

    } catch (error) {
      toast(error.code === "23505"
        ? "Ya existe una camara con ese nombre y zona."
        : "No se pudo guardar: " + error.message);
    } finally {
      cameraBusy = false;
      submit.disabled = false;
    }

    if (saved) {
      const loaded = await loadCameras();
      if (loaded) {
        toast(id ? "Cambios guardados." : "Camara registrada en Supabase.");
      }
    }
  });

  $("#cameraSearch")?.addEventListener("input", event => {
    cameraSearch = event.target.value.trim().toLowerCase();
    renderCameras();
  });

  $("#clearCameraSearch")?.addEventListener("click", () => {
    $("#cameraSearch").value = "";
    cameraSearch = "";
    activeFilter = "all";

    $$(".filter-tab").forEach(button => {
      button.classList.toggle("active", button.dataset.filter === "all");
    });

    renderCameras();
  });

  $("#refreshCameras")?.addEventListener("click", async () => {
    if (await loadCameras()) {
      toast("Registro actualizado desde Supabase.");
    }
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
  window.addEventListener("pagehide", stopLiveCamera);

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
  loadCameras();
  checkBackend();




  function updateInlineCamera() {
    const card = activeCameraCard;
    if (!card) return;

    const button = card.querySelector("[data-monitor-camera]");
    const status = card.querySelector(".camera-status");
    const meta = card.querySelector(".camera-meta");

    if (button) {
      button.textContent = liveCameraActive ? "Detener" : "Monitorear";
    }

    if (status) {
      status.textContent = liveCameraActive
        ? "EN VIVO"
        : "SIN TRANSMISION";
      status.classList.toggle("offline", !liveCameraActive);
      status.classList.toggle("online", liveCameraActive);
    }

    if (meta) {
      meta.textContent = liveCameraActive
        ? "Estado: conectado | IA activa"
        : "Estado: desconectado";
    }

    updateMetrics();
  }

  function stopInlineCamera() {
    const card = activeCameraCard;

    stopLiveCamera();
    updateInlineCamera();

    if (card) {
      const preview = card.querySelector(".camera-preview");
      preview?.querySelector("#liveCameraVideo")?.remove();
      preview?.classList.remove("inline-live");
    }

    activeCameraCard = null;
    closeMonitoringPanel();
  }

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-monitor-camera]");
    if (!button || cameraStarting) return;

    const camera = cameras.find(
      c => c.id === button.dataset.monitorCamera
    );

    if (!camera) return;

    if (camera.type !== "usb") {
      toast("Conexion de red o movil pendiente de integracion.");
      return;
    }

    const card = button.closest(".camera-card");
    const preview = card?.querySelector(".camera-preview");

    if (!preview) return;

    if (activeCameraCard === card && liveCameraActive) {
      stopInlineCamera();
      return;
    }

    cameraStarting = true;
    button.disabled = true;

    try {
      stopInlineCamera();

      liveCameraDeviceId = "";
      openMonitoringPanel(card);

      const panel = document.getElementById("monitoringWorkspace");
      const video = document.getElementById("liveCameraVideo");

      if (!panel || !video) {
        throw new Error("No se encontro el reproductor.");
      }

      panel.hidden = true;
      panel.style.display = "none";

      preview.appendChild(video);
      preview.classList.add("inline-live");

      activeCameraCard = card;

      await startLiveCamera();

      if (!liveCameraActive) {
        stopInlineCamera();
        return;
      }

      liveCameraStream.getVideoTracks()[0]?.addEventListener(
        "ended", stopInlineCamera, { once: true }
      );

      updateInlineCamera();

    } catch (error) {
      stopInlineCamera();
      toast(error.message);
    } finally {
      cameraStarting = false;
      button.disabled = false;
    }
  });

})();
