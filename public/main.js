
(() => {
  const input = document.getElementById("imageUpload");
  const preview = document.getElementById("preview");
  const sendBtn = document.getElementById("sendBtn");
  const result = document.getElementById("result");
  const previewHint = document.getElementById("previewHint");
  const topbar = document.getElementById("topbar");
  const canvas = document.getElementById("overlay");
  const ctx = canvas?.getContext("2d");

  const API_BASE = "https://helmet-ai-web-backend.onrender.com";

  const onScroll = () => {
    topbar?.classList.toggle("scrolled", window.scrollY > 80);
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  document.querySelectorAll("[data-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const modal = document.getElementById(btn.dataset.modal);
      if (modal) modal.classList.add("active");
    });
  });

  document.querySelectorAll(".close").forEach((btn) => {
    btn.addEventListener("click", () => {
      const modal = btn.closest(".modal");
      if (modal) modal.classList.remove("active");
    });
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal").forEach((m) => {
        m.classList.remove("active");
      });
    }
  });

  function fileToObjectURL(file) {
    return URL.createObjectURL(file);
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = fileToObjectURL(file);
      const img = new Image();

      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("No se pudo leer la imagen."));
      };

      img.src = url;
    });
  }

  async function convertImageToJpeg(file, quality = 0.92) {
    const img = await loadImageFromFile(file);

    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = img.naturalWidth || img.width;
    tempCanvas.height = img.naturalHeight || img.height;

    const tempCtx = tempCanvas.getContext("2d");

    if (!tempCtx) {
      throw new Error("No se pudo procesar la imagen.");
    }

    tempCtx.fillStyle = "#ffffff";
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.drawImage(img, 0, 0);

    const blob = await new Promise((resolve) => {
      tempCanvas.toBlob(resolve, "image/jpeg", quality);
    });

    if (!blob) {
      throw new Error("No se pudo convertir la imagen a JPEG.");
    }

    const baseName = (file.name || "imagen")
      .replace(/\.[^.]+$/, "")
      .replace(/\s+/g, "_");

    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg"
    });
  }

  function getThresholds(data) {
    return {
      hardhat: Number(data.thresholds?.hardhat ?? 0.85),
      no_hardhat: Number(data.thresholds?.no_hardhat ?? 0.85)
    };
  }

  function getAcceptedDetections(data) {
    if (Array.isArray(data.accepted_detections)) {
      return data.accepted_detections;
    }

    const thresholds = getThresholds(data);
    const detections = Array.isArray(data.all_detections)
      ? data.all_detections
      : Array.isArray(data.detections)
        ? data.detections
        : [];

    return detections.filter((d) => {
      const cls = (d.class_name || d.class || "").toLowerCase();
      const confidence = Number(d.confidence ?? 0);

      if (cls === "hardhat") {
        return confidence >= thresholds.hardhat;
      }

      if (cls === "no_hardhat") {
        return confidence >= thresholds.no_hardhat;
      }

      return false;
    });
  }

  function getResultStatus(data, accepted) {
    if (
      ["compliant", "non_compliant", "inconclusive"].includes(data.status)
    ) {
      return data.status;
    }

    const violations = accepted.filter((d) => {
      const cls = (d.class_name || d.class || "").toLowerCase();
      return cls === "no_hardhat";
    });

    const hardhats = accepted.filter((d) => {
      const cls = (d.class_name || d.class || "").toLowerCase();
      return cls === "hardhat";
    });

    if (violations.length > 0) return "non_compliant";
    if (hardhats.length > 0) return "compliant";

    return "inconclusive";
  }

  function clearBoxes() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function syncCanvasToImage() {
    if (!canvas || !preview) return;

    canvas.width = preview.clientWidth || 0;
    canvas.height = preview.clientHeight || 0;
  }

  function drawBoxes(detections) {
    if (!canvas || !ctx || !preview.naturalWidth || !preview.naturalHeight) {
      return;
    }

    syncCanvasToImage();
    clearBoxes();

    const scaleX = preview.clientWidth / preview.naturalWidth;
    const scaleY = preview.clientHeight / preview.naturalHeight;

    detections.forEach((d) => {
      const xCenter = Number(d.x);
      const yCenter = Number(d.y);
      const width = Number(d.width);
      const height = Number(d.height);
      const confidence = Number(d.confidence);

      if (
        !Number.isFinite(xCenter) ||
        !Number.isFinite(yCenter) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        !Number.isFinite(confidence) ||
        width <= 0 ||
        height <= 0
      ) {
        return;
      }

      const x = (xCenter - width / 2) * scaleX;
      const y = (yCenter - height / 2) * scaleY;
      const w = width * scaleX;
      const h = height * scaleY;

      const label = (d.class_name || d.class || "unknown").toLowerCase();

      let color = "#9ca3af";

      if (label === "hardhat") {
        color = "#7c3aed";
      } else if (label === "no_hardhat") {
        color = "#ef4444";
      }

      const text = `${label} ${(confidence * 100).toFixed(1)}%`;

      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      ctx.font = "bold 14px Arial, sans-serif";

      const textWidth = ctx.measureText(text).width + 12;
      const textHeight = 22;
      const textX = x;
      const textY = Math.max(0, y - textHeight);

      ctx.fillStyle = color;
      ctx.fillRect(textX, textY, textWidth, textHeight);

      ctx.fillStyle = "#fff";
      ctx.fillText(text, textX + 6, textY + 15);
    });
  }

  function displayResult(data) {
    if (!result) return;

    const accepted = getAcceptedDetections(data);
    const status = getResultStatus(data, accepted);

    const hardhatCount = accepted.filter((d) => {
      return (d.class_name || d.class || "").toLowerCase() === "hardhat";
    }).length;

    const violationCount = accepted.filter((d) => {
      return (d.class_name || d.class || "").toLowerCase() === "no_hardhat";
    }).length;

    if (status === "compliant") {
      result.textContent =
        `🟢 Cumplimiento: ${hardhatCount} detección(es) de casco.`;
      return;
    }

    if (status === "non_compliant") {
      result.textContent =
        `🔴 Incumplimiento: ${violationCount} detección(es) sin casco. ` +
        `Cascos detectados: ${hardhatCount}.`;
      return;
    }

    result.textContent =
      "🟡 Resultado inconcluso: no hay detecciones aceptadas.";
  }

  function displayError(message) {
    if (!result) return;
    result.textContent = message;
  }

  let currentPreviewUrl = null;

  input?.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file || !preview) return;

    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
    }

    preview.onload = () => {
      syncCanvasToImage();
      clearBoxes();
    };

    currentPreviewUrl = URL.createObjectURL(file);
    preview.src = currentPreviewUrl;
    preview.style.display = "block";

    if (previewHint) {
      previewHint.style.display = "none";
    }

    clearBoxes();
    displayError("Imagen cargada. Lista para analizar.");
  });

  window.addEventListener("resize", () => {
    syncCanvasToImage();
    clearBoxes();
  });

  sendBtn?.addEventListener("click", async () => {
    const file = input?.files?.[0];

    if (!file) {
      alert("Sube una imagen");
      return;
    }

    sendBtn.disabled = true;

    const oldText = sendBtn.textContent;
    sendBtn.textContent = "Analizando...";

    try {
      const fileJpg = await convertImageToJpeg(file);

      const formData = new FormData();
      formData.append("image", fileJpg);

      const resp = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        body: formData
      });

      let data;

      try {
        data = await resp.json();
      } catch {
        throw new Error("El servidor devolvió una respuesta inválida.");
      }

      if (!resp.ok || data.ok === false) {
        throw new Error(
          data.error || data.message || `Error del servidor (${resp.status}).`
        );
      }

      const detections = Array.isArray(data.all_detections)
        ? data.all_detections
        : Array.isArray(data.detections)
          ? data.detections
          : [];

      drawBoxes(detections);
      displayResult(data);

    } catch (error) {
      displayError(`🔴 Error: ${error.message || "No se pudo analizar la imagen."}`);
      clearBoxes();

    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = oldText || "Detectar cascos";
    }
  });

  // =======================
  // SLIDER PROYECTO
  // =======================

  let currentSlide = 0;

  const slides = document.querySelectorAll(".project-slide");
  const dots = document.querySelectorAll(".slider-dot");

  function showSlide(index) {
    if (!slides.length) return;

    if (index < 0) index = slides.length - 1;
    if (index >= slides.length) index = 0;

    slides.forEach((s) => s.classList.remove("active"));
    dots.forEach((d) => d.classList.remove("active"));

    slides[index].classList.add("active");
    dots[index]?.classList.add("active");

    currentSlide = index;
  }

  window.changeProjectSlide = (dir) => {
    showSlide(currentSlide + dir);
  };

  window.goToProjectSlide = (i) => {
    showSlide(i);
  };

  window.addEventListener("keydown", (e) => {
    const modal = document.getElementById("modalProyecto");

    if (!modal || !modal.classList.contains("active")) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      showSlide(currentSlide - 1);
    }

    if (e.key === "ArrowRight") {
      e.preventDefault();
      showSlide(currentSlide + 1);
    }
  });

  document.querySelectorAll('[data-modal="modalProyecto"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      setTimeout(() => showSlide(0), 100);
    });
  });
})();
