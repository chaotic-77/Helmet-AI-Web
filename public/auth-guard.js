(() => {
  "use strict";
  const supabase = window.helmetSupabase;
  const path = window.location.pathname.toLowerCase();
  const requiredRole = document.body?.dataset.requiredRole ||
    (/(^|\/)admin(?:\.html)?\/?$/.test(path) ? "admin" : "company");
  const loginUrl = "./index.html";

  if (!supabase) {
    console.error("No se inicializó Supabase; se bloquea el acceso al portal.");
    window.location.replace(loginUrl);
    return;
  }

  (async () => {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session) {
      window.location.replace(loginUrl);
      return;
    }

    const { data: roleData, error: roleError } = await supabase
      .from("user_roles")
      .select("role, organization_id")
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (roleError) {
      console.error("No se pudo verificar el rol del usuario:", roleError);
      window.location.replace(loginUrl);
      return;
    }

    if (!roleData || roleData.role !== requiredRole) {
      console.warn("Acceso denegado. Rol requerido:", requiredRole, "Rol recibido:", roleData?.role);
      window.location.replace(loginUrl);
      return;
    }

    sessionStorage.setItem("helmetAuthRole", roleData.role);
    if (roleData.organization_id) {
      sessionStorage.setItem("helmetOrganizationId", roleData.organization_id);
    } else {
      sessionStorage.removeItem("helmetOrganizationId");
    }

    const logout = document.createElement("button");
    logout.type = "button";
    logout.textContent = "Cerrar sesión";
    logout.setAttribute("aria-label", "Cerrar sesión");
    logout.className = "auth-logout-button";
    logout.style.cssText = "position:fixed;top:14px;right:18px;z-index:9999;padding:9px 14px;border:1px solid #ffffff30;border-radius:8px;background:#171421;color:#fff;cursor:pointer;font:600 12px sans-serif";
    logout.addEventListener("click", async () => {
      await supabase.auth.signOut();
      sessionStorage.removeItem("helmetAuthRole");
      sessionStorage.removeItem("helmetOrganizationId");
      window.location.replace(loginUrl);
    });
    document.body.appendChild(logout);
  })().catch(error => {
    console.error("Error inesperado verificando el acceso:", error);
    window.location.replace(loginUrl);
  });
})();
