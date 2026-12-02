(() => {
  const params = new URLSearchParams(window.location.search);
  const trial = document.querySelector("#trial");
  const mode = document.querySelector("#summaryMode");
  const plan = document.querySelector("#summaryPlan");
  const message = document.querySelector("#checkoutMessage");
  const selectedPlan = params.get("plan");
  if (selectedPlan === "business") plan.textContent = "Plan empresarial";
  if (selectedPlan === "multi-site") plan.textContent = "Multiinstalación";
  if (params.get("flow") !== "trial" && selectedPlan) trial.checked = false;
  function refresh() {
    mode.textContent = trial.checked ? "Período de prueba" : "Contratación directa";
    if (trial.checked) plan.textContent = "Evaluación inicial";
    else if (!selectedPlan) plan.textContent = "Plan por seleccionar";
  }
  trial.addEventListener("change", refresh);
  refresh();
  document.querySelector("#checkoutForm").addEventListener("submit", event => {
    event.preventDefault();
    message.textContent = "Interfaz preparada, pero el registro y el pago aún no se procesan. No se envió ni almacenó ningún dato.";
  });
})();