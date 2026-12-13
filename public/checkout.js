
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const form = $("#checkoutForm");
  const overlay = $("#successOverlay");
  const selectedPlan = $("#selectedPlan");

  function updatePlan() {
    const selected = $('input[name="plan"]:checked');
    if (!selected) return;

    selectedPlan.textContent = selected.value;

    $$(".plan-option").forEach(option => {
      option.classList.toggle(
        "selected",
        $("input", option).checked
      );
    });
  }

  $$('input[name="plan"]').forEach(input => {
    input.addEventListener("change", updatePlan);
  });

  form.addEventListener("submit", event => {
    event.preventDefault();

    if (!form.reportValidity()) return;

    const data = new FormData(form);
    const plan = $('input[name="plan"]:checked')?.value || "Profesional";

    const consent = $("#contactConsent").checked;

    const request = {
      company: data.get("businessName"),
      contact: data.get("contactName"),
      email: data.get("email"),
      phone: data.get("phone"),
      industry: data.get("industry"),
      country: data.get("country"),
      plan,
      cameras: data.get("cameraCount"),
      locations: data.get("locations"),
      notes: data.get("notes"),
      contactConsent: consent
    };

    // Preparación de demostración.
    // La integración real enviará estos datos al backend.
    $("#successMessage").textContent =
      `La solicitud para ${request.company} con el plan ${request.plan} está preparada. Esta demostración no la ha enviado ni registrado.`;

    overlay.classList.add("open");
  });

  $("#successClose").addEventListener("click", () => {
    overlay.classList.remove("open");
    window.location.href = "./index.html";
  });

  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      overlay.classList.remove("open");
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      overlay.classList.remove("open");
    }
  });

  updatePlan();
})();
