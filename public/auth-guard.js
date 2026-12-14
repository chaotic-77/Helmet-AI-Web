(() => {
  const supabase = window.helmetSupabase;
  const page = location.pathname.toLowerCase();
  const requiredRole = page.endsWith("/admin.html") ? "admin" : "company";
  const loginUrl = "./index.html";
  if (!supabase) { location.replace(loginUrl); return; }

  (async () => {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session) { location.replace(loginUrl); return; }

    const { data: roleData, error: roleError } = await supabase
      .from("user_roles")
      .select("role, organization_id")
      .eq("user_id", session.user.id)
      .single();

    if (roleError || !roleData || roleData.role !== requiredRole) {
      await supabase.auth.signOut();
      location.replace(loginUrl);
      return;
    }

    sessionStorage.setItem("helmetAuthRole", roleData.role);
    if (roleData.organization_id) {
      sessionStorage.setItem("helmetOrganizationId", roleData.organization_id);
    }
    const logout = document.createElement("button");
    logout.type = "button";
    logout.textContent = "Cerrar sesión";
    logout.setAttribute("aria-label", "Cerrar sesión");
    logout.style.cssText = "position:fixed;top:14px;right:18px;z-index:9999;padding:9px 14px;border:1px solid #ffffff30;border-radius:8px;background:#171421;color:#fff;cursor:pointer;font:600 12px sans-serif";
    logout.addEventListener("click", async () => {
      await supabase.auth.signOut();
      sessionStorage.removeItem("helmetAuthRole");
      sessionStorage.removeItem("helmetOrganizationId");
      location.replace(loginUrl);
    });
    const existingLogout = document.querySelector(".logout-link");

    if (existingLogout) {
      existingLogout.addEventListener("click", async event => {
        event.preventDefault();

        const { error } = await supabase.auth.signOut();

        if (error) {
          alert("No se pudo cerrar la sesion. Intenta nuevamente.");
          return;
        }

        sessionStorage.removeItem("helmetAuthRole");
        sessionStorage.removeItem("helmetOrganizationId");
        location.replace(loginUrl);
      });
    } else {
      document.body.appendChild(logout);
    }
  })();
})();
