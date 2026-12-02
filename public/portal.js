(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  let toastTimer;
  function toast(message) {
    let node = $("#toast");
    if (!node) {
      node = document.createElement("div");
      node.id = "toast";
      node.style.cssText = "position:fixed;bottom:22px;right:22px;z-index:90;background:#241c32;border:1px solid rgba(255,255,255,.15);padding:13px 17px;border-radius:12px;box-shadow:0 24px 70px #0008;font-size:11px;max-width:320px;color:#fff";
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.add("hidden"), 3200);
  }

  $$("[data-menu-toggle]").forEach(button => {
    button.addEventListener("click", () => $("#sidebar")?.classList.toggle("open"));
  });

  $$("[data-toast]").forEach(button => {
    button.addEventListener("click", () => toast(button.dataset.toast));
  });

  const login = $("#clientLogin");
  const loginMessage = $("#loginMessage");
  const loginScreen = $("#loginScreen");
  const dashboard = $("#clientDashboard");

  login?.addEventListener("submit", event => {
    event.preventDefault();
    if (loginMessage) {
      loginMessage.textContent = "La autenticación todavía no está conectada. No se inició ninguna sesión.";
    }
  });

  $("#forgotLink")?.addEventListener("click", event => {
    event.preventDefault();
    if (loginMessage) loginMessage.textContent = "La recuperación de contraseña se habilitará con Supabase Auth.";
  });

  $("#demoAccess")?.addEventListener("click", () => {
    loginScreen?.classList.add("hidden");
    dashboard?.classList.remove("hidden");
    window.scrollTo(0, 0);
  });

  $("#exitDemo")?.addEventListener("click", () => {
    dashboard?.classList.add("hidden");
    loginScreen?.classList.remove("hidden");
    window.scrollTo(0, 0);
  });

  const adminOrClientNav = $$("[data-section]");
  adminOrClientNav.forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      adminOrClientNav.forEach(item => item.classList.remove("active"));
      link.classList.add("active");
      const section = link.dataset.section;
      if (section === "overview") {
        toast("Ya estás en el resumen general.");
      } else {
        toast("La sección «" + link.textContent.trim() + "» está contemplada en la arquitectura; su módulo funcional se implementará en la siguiente fase.");
      }
      $("#sidebar")?.classList.remove("open");
    });
  });

  const cameraGrid = $("#cameraGrid");
  if (cameraGrid) {
    const originalCards = $$(".camera-card", cameraGrid);
    const originalCount = originalCards.length;

    $$("[data-group]").forEach(button => {
      button.addEventListener("click", () => {
        $$("[data-group]").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        const group = button.dataset.group;
        originalCards.forEach(card => {
          card.classList.toggle("hidden", group !== "all" && card.dataset.cameraGroup !== group);
        });
      });
    });

    $$("[data-layout]").forEach(button => {
      button.addEventListener("click", () => {
        $$("[data-layout]").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        const count = Number(button.dataset.layout);
        const columns = count === 1 ? 1 : count === 4 ? 2 : count === 9 ? 3 : 4;
        cameraGrid.style.gridTemplateColumns = "repeat(" + columns + ",minmax(0,1fr))";
        originalCards.forEach((card, index) => card.classList.toggle("hidden", index >= count));
        $$(".camera-placeholder", cameraGrid).forEach(item => item.remove());
        for (let i = originalCount; i < count; i++) {
          const placeholder = document.createElement("div");
          placeholder.className = "camera-placeholder";
          placeholder.style.cssText = "min-height:220px;border:1px dashed rgba(255,255,255,.16);border-radius:15px;display:grid;place-items:center;text-align:center;color:#91899e;background:rgba(255,255,255,.015);font-size:11px";
          placeholder.innerHTML = "<div><div style='font-size:24px;margin-bottom:8px'>＋</div>Canal sin asignar<br><small style='color:#70697b'>Asigna una cámara a esta vista</small></div>";
          cameraGrid.appendChild(placeholder);
        }
        toast("Distribución visual seleccionada: " + columns + " columna(s).");
      });
    });

    $$("[data-monitor]").forEach(button => {
      button.addEventListener("click", () => {
        $$("[data-monitor]").forEach(item => item.classList.remove("active"));
        button.classList.add("active");
        toast("Vista de Monitor " + button.dataset.monitor + " seleccionada (demostración).");
      });
    });
  }
})();