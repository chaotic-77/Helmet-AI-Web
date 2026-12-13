
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const form = $("#checkoutForm");
  const overlay = $("#successOverlay");

  if (!form || !overlay) return;

  const selectedPlanLabel = $("#selectedPlan");

  function getSelectedPlan() {
    return $('input[name="plan"]:checked')?.value || "Profesional";
  }

  function updatePlan() {
    const plan = getSelectedPlan();

    if (selectedPlanLabel) {
      selectedPlanLabel.textContent = plan;
    }

    $$(".plan-option").forEach(option => {
      const input = $("input", option);
      option.classList.toggle("selected", Boolean(input?.checked));
    });
  }

  // Selección del plan
  $$('input[name="plan"]').forEach(input => {
    input.addEventListener("change", updatePlan);
  });

  // Sincronizar correo de facturación
  const email = $("#email");
  const billingEmail = $("#billingEmail");
  const sameBillingEmail = $("#sameBillingEmail");

  function syncBillingEmail() {
    if (sameBillingEmail?.checked && email && billingEmail) {
      billingEmail.value = email.value;
      billingEmail.readOnly = true;
      billingEmail.classList.add("readonly-field");
    } else if (billingEmail) {
      billingEmail.readOnly = false;
      billingEmail.classList.remove("readonly-field");
    }
  }

  sameBillingEmail?.addEventListener("change", syncBillingEmail);
  email?.addEventListener("input", syncBillingEmail);

  // Resumen de contratación
  const businessName = $("#businessName");
  const locations = $("#locations");
  const cameraCount = $("#cameraCount");

  function updateSummary() {
    $("#summaryCompany").textContent =
      businessName?.value.trim() || "Pendiente";

    $("#summaryLocations").textContent =
      locations?.value || "1";

    $("#summaryCameras").textContent =
      cameraCount?.value || "1 - 4";
  }

  [businessName, locations, cameraCount].forEach(field => {
    field?.addEventListener("input", updateSummary);
    field?.addEventListener("change", updateSummary);
  });

  // Formato visual del número de tarjeta.
  // El dato solo permanece en el campo mientras el usuario completa
  // la demostración. Nunca se envía ni se almacena.
  const cardNumber = $("#cardNumber");
  const cardExpiry = $("#cardExpiry");
  const cardCvc = $("#cardCvc");

  cardNumber?.addEventListener("input", () => {
    let digits = cardNumber.value.replace(/\D/g, "").slice(0, 19);
    cardNumber.value = digits.replace(/(.{4})/g, "$1 ").trim();
  });

  cardExpiry?.addEventListener("input", () => {
    let digits = cardExpiry.value.replace(/\D/g, "").slice(0, 4);

    if (digits.length > 2) {
      digits = digits.slice(0, 2) + "/" + digits.slice(2);
    }

    cardExpiry.value = digits;
  });

  cardCvc?.addEventListener("input", () => {
    cardCvc.value = cardCvc.value.replace(/\D/g, "").slice(0, 4);
  });

  // Validación básica del formato de vencimiento.
  cardExpiry?.addEventListener("change", () => {
    const value = cardExpiry.value.trim();
    const match = value.match(/^(\d{2})\/(\d{2})$/);

    if (!value) {
      cardExpiry.setCustomValidity("Introduce el vencimiento de la tarjeta.");
      return;
    }

    if (!match) {
      cardExpiry.setCustomValidity("Utiliza el formato MM/AA.");
      return;
    }

    const month = Number(match[1]);

    if (month < 1 || month > 12) {
      cardExpiry.setCustomValidity("El mes de vencimiento no es válido.");
      return;
    }

    cardExpiry.setCustomValidity("");
  });

  // Confirmación de la demostración.
  form.addEventListener("submit", event => {
    event.preventDefault();

    syncBillingEmail();

    if (!form.reportValidity()) return;

    const request = {
      company: businessName.value.trim(),
      commercialName: $("#commercialName").value.trim(),
      taxId: $("#taxId").value.trim(),
      industry: $("#industry").value,
      website: $("#website").value.trim(),

      contact: $("#contactName").value.trim(),
      position: $("#position").value.trim(),
      email: email.value.trim(),
      phone: $("#phone").value.trim(),

      billingAddress: $("#billingAddress").value.trim(),
      billingCity: $("#billingCity").value.trim(),
      postalCode: $("#postalCode").value.trim(),
      billingCountry: $("#billingCountry").value,
      billingEmail: billingEmail.value.trim(),

      plan: getSelectedPlan(),
      locations: locations.value,
      cameraCount: cameraCount.value,
      notes: $("#notes").value.trim(),

      termsAccepted: $("#terms").checked,
      accuracyConfirmed: $("#accuracy").checked,
      contactConsent: $("#contactConsent").checked,

      createdAt: new Date().toISOString(),
      status: "demo_pending"
    };

    // No se incluyen datos de tarjeta en el objeto.
    // No se envía ni almacena información en esta versión beta.

    console.info("Resumen de contratación de demostración:", request);

    $("#successMessage").textContent =
      `Se completó el formulario para ${request.company}. El plan seleccionado es ${request.plan}. La contratación queda pendiente de integración y validación administrativa.`;

    overlay.classList.add("open");
  });

  // Cerrar confirmación
  $("#successClose")?.addEventListener("click", () => {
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

  // Inicialización
  updatePlan();
  updateSummary();
  syncBillingEmail();

})();

