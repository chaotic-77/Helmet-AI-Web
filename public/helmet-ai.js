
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

  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = loginForm.querySelector('button[type="submit"]');
    const message = document.getElementById("loginMessage");
    const email = document.getElementById("loginEmail")?.value.trim();
    const password = document.getElementById("loginPassword")?.value;
    if (!window.helmetSupabase) {
      if (message) message.textContent = "No se pudo inicializar la conexión segura.";
      return;
    }
    if (button) { button.disabled = true; button.textContent = "Verificando..."; }
    if (message) message.textContent = "Validando credenciales...";
    try {
      const { data, error } = await window.helmetSupabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data: roleData, error: roleError } = await window.helmetSupabase
        .from("user_roles").select("role, organization_id").eq("user_id", data.user.id).single();
      if (roleError || !roleData) {
        await window.helmetSupabase.auth.signOut();
        throw new Error("La cuenta todavía no tiene un rol asignado. Contacta al administrador.");
      }
      sessionStorage.setItem("helmetAuthRole", roleData.role);
      if (roleData.organization_id) sessionStorage.setItem("helmetOrganizationId", roleData.organization_id);
      window.location.replace(roleData.role === "admin" ? "./admin.html" : "./company.html");
    } catch (error) {
      if (message) message.textContent = error.message || "No se pudo iniciar sesión.";
    } finally {
      if (button) { button.disabled = false; button.textContent = "Continuar →"; }
    }
  });

  const purchaseForm = document.getElementById("purchaseForm");

  purchaseForm?.addEventListener("submit", event => {
    event.preventDefault();
    alert("El formulario es una demostración visual. Todavía no envía solicitudes ni procesa pagos.");
  });
})();
