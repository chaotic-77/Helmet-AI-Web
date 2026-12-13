
(() => {
  const modals = document.querySelectorAll(".modal");

  document.querySelectorAll("[data-modal]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      const modal = document.getElementById(button.dataset.modal);
      modal?.classList.add("open");
    });
  });

  document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => {
      button.closest(".modal")?.classList.remove("open");
    });
  });

  modals.forEach(modal => {
    modal.addEventListener("click", event => {
      if (event.target === modal) {
        modal.classList.remove("open");
      }
    });
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      modals.forEach(modal => modal.classList.remove("open"));
    }
  });

  const loginForm = document.getElementById("loginForm");

  loginForm?.addEventListener("submit", event => {
    event.preventDefault();
    alert("La autenticación todavía no está conectada al backend.");
  });

  const purchaseForm = document.getElementById("purchaseForm");

  purchaseForm?.addEventListener("submit", event => {
    event.preventDefault();
    alert("El formulario es una demostración visual. Todavía no envía solicitudes ni procesa pagos.");
  });
})();
