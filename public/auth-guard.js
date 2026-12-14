(() => {
  "use strict";

  const supabase = window.helmetSupabase;
  const path = window.location.pathname.toLowerCase();

  const requiredRole = document.body?.dataset.requiredRole ||
    (/(^|\/)admin(?:\.html)?\/?$/.test(path) ? "admin" : "company");

  const loginUrl = "/index.html";

  function clearSession() {
    sessionStorage.removeItem("helmetAuthRole");
    sessionStorage.removeItem("helmetOrganizationId");
  }

  if (!supabase) {
    clearSession();
    location.replace(loginUrl);
    return;
  }

  (async () => {
    const { data: { session }, error } =
      await supabase.auth.getSession();

    if (error || !session) {
      clearSession();
      location.replace(loginUrl);
      return;
    }

    const { data: roleData, error: roleError } = await supabase
      .from("user_roles")
      .select("role, organization_id")
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (
      roleError ||
      !roleData ||
      roleData.role !== requiredRole ||
      (requiredRole === "company" && !roleData.organization_id)
    ) {
      clearSession();
      await supabase.auth.signOut();
      location.replace(loginUrl);
      return;
    }

    sessionStorage.setItem("helmetAuthRole", roleData.role);

    if (roleData.organization_id) {
      sessionStorage.setItem(
        "helmetOrganizationId",
        roleData.organization_id
      );
    } else {
      sessionStorage.removeItem("helmetOrganizationId");
    }

    async function logout(event) {
      event?.preventDefault();

      const { error } = await supabase.auth.signOut();

      if (error) {
        alert("No se pudo cerrar la sesion. Intenta nuevamente.");
        return;
      }

      clearSession();
      location.replace(loginUrl);
    }

    const existingLogout = document.querySelector(".logout-link");

    if (existingLogout) {
      existingLogout.addEventListener("click", logout);
    } else {
      const button = document.createElement("button");

      button.type = "button";
      button.textContent = "Cerrar sesion";
      button.setAttribute("aria-label", "Cerrar sesion");

      button.style.cssText =
        "position:fixed;top:14px;right:18px;z-index:9999;padding:9px 14px;border:1px solid #ffffff30;border-radius:8px;background:#171421;color:#fff;cursor:pointer;font:600 12px sans-serif";

      button.addEventListener("click", logout);
      document.body.appendChild(button);
    }

  })().catch(error => {
    console.error("Error verificando el acceso:", error);
    clearSession();
    location.replace(loginUrl);
  });
})();
