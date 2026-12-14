
(() => {
  "use strict";

  // Evitar inicializar los eventos más de una vez.
  if (window.helmetAIInitialized) return;
  window.helmetAIInitialized = true;

  const modals = document.querySelectorAll(".modal");

  // ==========================================
  // MODALES
  // ==========================================

  // Abrir modal de inicio de sesión.
  document.querySelectorAll('[data-modal="loginModal"]').forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();

      document.getElementById("loginModal")?.classList.add("open");
    });
  });

  // Cerrar modales.
  document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => {
      button.closest(".modal")?.classList.remove("open");
    });
  });

  // Cerrar al hacer clic fuera del contenido.
  modals.forEach(modal => {
    modal.addEventListener("click", event => {
      if (event.target === modal) {
        modal.classList.remove("open");
      }
    });
  });

  // Cerrar con Escape.
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      modals.forEach(modal => modal.classList.remove("open"));
    }
  });

  // ==========================================
  // AUTENTICACIÓN SUPABASE
  // ==========================================

  const loginForm = document.getElementById("loginForm");

  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const button = loginForm.querySelector('button[type="submit"]');
    const message = document.getElementById("loginMessage");

    const email = document.getElementById("loginEmail")?.value.trim();
    const password = document.getElementById("loginPassword")?.value;

    const supabase = window.helmetSupabase;

    if (!supabase) {
      if (message) {
        message.textContent =
          "No se pudo conectar con el servicio de autenticación. Recarga la página.";
      }
      return;
    }

    if (!email || !password) {
      if (message) {
        message.textContent = "Ingresa tu correo y contraseña.";
      }
      return;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "Verificando...";
    }

    if (message) {
      message.textContent = "Validando credenciales...";
    }

    try {
      // 1. Autenticar usuario.
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      if (!data.user) {
        throw new Error("No se pudo identificar la cuenta.");
      }

      // 2. Consultar el rol y la organización.
      const { data: roleData, error: roleError } = await supabase
        .from("user_roles")
        .select("role, organization_id")
        .eq("user_id", data.user.id)
        .single();

      if (roleError || !roleData) {
        await supabase.auth.signOut();

        throw new Error(
          "La cuenta no tiene un rol asignado. Contacta al administrador."
        );
      }

      // 3. Validar los roles permitidos.
      if (!["admin", "company"].includes(roleData.role)) {
        await supabase.auth.signOut();

        throw new Error("El rol de esta cuenta no es válido.");
      }

      // 4. Validar que las cuentas de empresa tengan organización.
      if (roleData.role === "company" && !roleData.organization_id) {
        await supabase.auth.signOut();

        throw new Error(
          "La cuenta empresarial no tiene una organización asignada."
        );
      }

      // 5. Limpiar datos anteriores de la sesión.
      sessionStorage.removeItem("helmetDemoSession");
      sessionStorage.setItem("helmetAuthRole", roleData.role);

      if (roleData.organization_id) {
        sessionStorage.setItem(
          "helmetOrganizationId",
          roleData.organization_id
        );
      } else {
        sessionStorage.removeItem("helmetOrganizationId");
      }

      // 6. Redirigir según el rol.
      const destination =
        roleData.role === "admin"
          ? "./admin.html"
          : "./company.html";

      if (message) {
        message.textContent = "Acceso autorizado. Redirigiendo...";
      }

      if (roleData.role === "company") {
        try {
          const { error: logError } = await supabase
            .from("company_access_logs")
            .insert({
              organization_id: roleData.organization_id
            });

          if (logError) console.error("Access log:", logError);
        } catch (logError) {
          console.error("Access log:", logError);
        }
      }

      window.location.replace(destination);

    } catch (error) {
      console.error("Helmet AI authentication error:", error);

      if (message) {
        message.textContent =
          error.message || "No se pudo iniciar sesión.";
      }

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Continuar →";
      }
    }
  });

})();
