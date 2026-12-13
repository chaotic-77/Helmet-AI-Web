
(() => {
  const DEMO_SESSION_KEY = "helmetDemoSession";

  let demoSession = null;

  try {
    demoSession = JSON.parse(sessionStorage.getItem(DEMO_SESSION_KEY) || "null");
  } catch {
    demoSession = null;
  }

  if (!demoSession || demoSession.role !== "admin" || demoSession.mode !== "demo") {
    alert("Debes iniciar sesión como administrador para acceder a este portal.");
    window.location.replace("./index.html");
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const titles = {
    dashboard: "Dashboard",
    companies: "Empresas",
    clients: "Clientes",
    subscriptions: "Suscripciones",
    sales: "Ventas y transacciones",
    products: "Planes y productos",
    cameras: "Inventario de cámaras",
    users: "Usuarios y permisos",
    reports: "Reportes globales",
    settings: "Configuración"
  };

  let companies = [];

  try {
    companies = JSON.parse(localStorage.getItem("helmetAdminCompanies") || "[]");
    if (!Array.isArray(companies)) companies = [];
  } catch {
    companies = [];
  }

  let toastTimer;

  function toast(message) {
    const node = $("#toast");
    if (!node) return;

    node.textContent = message;
    node.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      node.classList.remove("show");
    }, 2800);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[character]);
  }

  function save() {
    localStorage.setItem("helmetAdminCompanies", JSON.stringify(companies));
  }

  function renderCompanies() {
    const companyCount = $("#companyCount");
    const totalCompanies = $("#totalCompanies");
    const tbody = $("#recentCompanies");

    if (companyCount) companyCount.textContent = companies.length;
    if (totalCompanies) totalCompanies.textContent = companies.length;
    if (!tbody) return;

    if (!companies.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty">Todavía no hay empresas registradas.</td></tr>';
      return;
    }

    tbody.innerHTML = companies.slice(-5).reverse().map(company => `
      <tr>
        <td><b>${escapeHTML(company.name)}</b></td>
        <td>${escapeHTML(company.email)}</td>
        <td>${escapeHTML(company.plan)}</td>
        <td><span class="status ${company.status === "Activa" ? "active" : ""}">${escapeHTML(company.status)}</span></td>
      </tr>
    `).join("");
  }

  function renderActivity(company) {
    const list = $("#activityList");
    if (!list) return;

    const item = document.createElement("div");
    item.className = "activity-row";

    item.innerHTML = `
      <span class="activity-icon">▣</span>
      <div>
        <b>Empresa registrada: ${escapeHTML(company.name)}</b>
        <small>${escapeHTML(company.email)} · ${escapeHTML(company.plan)}</small>
      </div>
      <span class="activity-time">Ahora</span>
    `;

    const empty = list.querySelector(".empty");
    if (empty) list.innerHTML = "";

    list.prepend(item);
  }

  function navigate(view) {
    if (!titles[view]) return;

    $$(".nav-link").forEach(button => {
      button.classList.toggle("active", button.dataset.view === view);
    });

    const pageTitle = $("#pageTitle");
    if (pageTitle) pageTitle.textContent = titles[view];

    $("#sidebar")?.classList.remove("open");

    if (view === "companies") {
      renderCompanies();
    } else if (view !== "dashboard") {
      toast(`${titles[view]}: sección pendiente de conectar con los servicios existentes.`);
    }
  }

  function openModal() {
    $("#companyModal")?.classList.add("open");
  }

  function closeModal() {
    $("#companyModal")?.classList.remove("open");
  }

  document.addEventListener("click", event => {
    const openButton = event.target.closest("[data-open]");

    if (openButton) {
      openModal();
      return;
    }

    const closeButton = event.target.closest("[data-close]");

    if (closeButton) {
      closeModal();
      return;
    }

    if (event.target === $("#companyModal")) {
      closeModal();
      return;
    }

    const navButton = event.target.closest("[data-view]");

    if (navButton) {
      navigate(navButton.dataset.view);
    }
  });

  $("#companyForm")?.addEventListener("submit", event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    const company = {
      id: `${Date.now()}`,
      name: String(form.get("name")).trim(),
      email: String(form.get("email")).trim(),
      plan: String(form.get("plan")),
      status: String(form.get("status")),
      createdAt: new Date().toISOString()
    };

    companies.push(company);
    save();
    renderCompanies();
    renderActivity(company);

    event.currentTarget.reset();
    closeModal();

    toast("Empresa registrada en la demostración local.");
  });

  $("#menuToggle")?.addEventListener("click", () => {
    $("#sidebar")?.classList.toggle("open");
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeModal();
      $("#sidebar")?.classList.remove("open");
    }
  });

  renderCompanies();
})();
