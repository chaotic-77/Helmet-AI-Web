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
  const adminDashboard = $("#adminDashboard");
  const demoRole = sessionStorage.getItem("helmetaiDemoRole");

  // Demo-only route gate. Production authentication must be enforced by the backend.
  if (dashboard) {
    if (demoRole !== "company") {
      window.location.replace("/login");
    } else {
      loginScreen?.classList.add("hidden");
      dashboard.classList.remove("hidden");
    }
  }
  if (adminDashboard && demoRole !== "admin") {
    window.location.replace("/login");
  }

  const unifiedLogin = $("#unifiedLogin");
  unifiedLogin?.addEventListener("submit", event => {
    event.preventDefault();
    const email = $("#unifiedEmail")?.value.trim().toLowerCase();
    const password = $("#unifiedPassword")?.value;
    const message = $("#unifiedLoginMessage");
    const accounts = {
      "empresa@helmetai.demo": { password: "EmpresaDemo2026!", role: "company", destination: "/construcciones-del-valle" },
      "admin@helmetai.demo": { password: "AdminDemo2026!", role: "admin", destination: "/admin" }
    };
    const account = accounts[email];
    if (!account || account.password !== password) {
      if (message) message.textContent = "Correo o contraseña incorrectos. Utiliza una de las cuentas de demostración.";
      return;
    }
    sessionStorage.setItem("helmetaiDemoRole", account.role);
    window.location.assign(account.destination);
  });

  // Company identity is read from the clean /:company route for demo display only.
  if (dashboard) {
    const reserved = new Set(["admin", "checkout", "client", "index", "portal", "favicon"]);
    const slug = decodeURIComponent(window.location.pathname.split("/").filter(Boolean)[0] || "");
    if (slug && !reserved.has(slug.toLowerCase())) {
      const companyName = slug.split("-").filter(Boolean).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
      const sidebarName = $("#companyNameSidebar");
      const crumbName = $("#companyNameCrumb");
      if (sidebarName) sidebarName.textContent = companyName;
      if (crumbName) crumbName.textContent = companyName.toUpperCase();
      document.title = "Helmet AI | " + companyName;
    }
  }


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
    sessionStorage.removeItem("helmetaiDemoRole");
    window.location.assign("/login");
  });

  $("#adminLogout")?.addEventListener("click", () => {
    sessionStorage.removeItem("helmetaiDemoRole");
    window.location.assign("/login");
  });

  const adminOrClientNav = $("[data-section]");
  function showClientSection(name) {
    if (!dashboard) return;
    const target = $("#section-" + name);
    if (!target) return;
    $(".client-section", dashboard).forEach(section => section.classList.toggle("active", section === target));
    adminOrClientNav.forEach(item => item.classList.toggle("active", item.dataset.section === name));
    const title = target.dataset.title || target.querySelector("h1")?.textContent || name;
    if ($("#crumbSection")) $("#crumbSection").textContent = title.toUpperCase();
    $("#sidebar")?.classList.remove("open");
    if (window.location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function showAdminSection(name) {
    if (!adminDashboard) return;
    const target = $("#admin-section-" + name);
    if (!target) return;
    $(".admin-section", adminDashboard).forEach(section => section.classList.toggle("active", section === target));
    $(".side-nav [data-section]", adminDashboard).forEach(item => item.classList.toggle("active", item.dataset.section === name));
    const title = target.dataset.title || name;
    if ($("#adminCrumb")) $("#adminCrumb").textContent = title.toUpperCase();
    $("#sidebar")?.classList.remove("open");
    if (window.location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  adminOrClientNav.forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      const section = link.dataset.section;
      if (dashboard) showClientSection(section);
      else if (adminDashboard) showAdminSection(section);
      else {
        adminOrClientNav.forEach(item => item.classList.remove("active"));
        link.classList.add("active");
        toast(section === "overview" ? "Ya estás en el resumen general." : "Este módulo administrativo se desarrollará en su bloque correspondiente.");
        $("#sidebar")?.classList.remove("open");
      }
    });
  });
  $("[data-go]").forEach(button => button.addEventListener("click", () => showClientSection(button.dataset.go)));
  if (adminDashboard && window.location.hash) {
    const initial = window.location.hash.slice(1);
    if ($("#admin-section-" + initial)) showAdminSection(initial);
  }
  if (dashboard && window.location.hash) {
    const initial = window.location.hash.slice(1);
    if ($("#section-" + initial)) showClientSection(initial);
  }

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


  // Client workspace interactions: local-only visual prototype.
  const modalBackdrop = $("#modalBackdrop");
  const modalForm = $("#moduleForm");
  const modalFields = $("#modalFields");
  const modalTitle = $("#modalTitle");
  const modalConfigs = {
    buildingModal:{title:"Agregar edificio",fields:[["name","Nombre del edificio","text","Ej. Edificio C"],["address","Dirección o referencia","text","Ubicación física"],["floors","Cantidad de pisos","number","1"]]},
    locationModal:{title:"Agregar zona o ubicación",fields:[["name","Nombre de la zona","text","Ej. Taller norte"],["building","Edificio","select",["Edificio A · Principal","Centro logístico B"]],["floor","Piso","text","Ej. Piso 1"],["kind","Tipo de área","select",["Acceso","Pasillo","Producción","Bodega","Exterior","Otro"]]]},
    cameraModal:{title:"Registrar fuente de vídeo",fields:[["name","Nombre de la fuente","text","Ej. Cámara acceso sur"],["type","Tipo de fuente","select",["Cámara IP","Teléfono registrado como cámara"]],["location","Ubicación","select",["Acceso norte","Pasillo norte","Producción","Bodega central","Área de carga"]],["connection","Conexión","select",["Ethernet / PoE","Wi-Fi / LAN","Por configurar"]],["identifier","Identificador","text","Ej. CAM-015"]]},
    groupModal:{title:"Crear grupo de cobertura",fields:[["name","Nombre del grupo","text","Ej. Perímetro este"],["description","Descripción","text","Área que supervisa"],["cameras","Fuentes asociadas","text","IDs separados por coma"]]},
    monitorModal:{title:"Crear estación de monitoreo",fields:[["name","Nombre del monitor","text","Ej. Monitor 04 · Accesos"],["layout","Distribución inicial","select",["1 × 1","2 × 2","3 × 3","4 × 4"]],["purpose","Uso de la estación","text","Ej. Seguridad perimetral"]]},
    networkModal:{title:"Registrar dispositivo de red",fields:[["name","Nombre del dispositivo","text","Ej. SW-POE-03"],["type","Tipo de dispositivo","select",["Switch PoE","Switch de red","Router","Otro"]],["location","Ubicación física","text","Rack / edificio / piso"],["model","Fabricante y modelo","text","Pendiente de confirmar"],["ports","Puertos / capacidad PoE","text","Por confirmar"]]}
  };
  let activeModalKey = "";
  function openModuleModal(key) {
    const config = modalConfigs[key];
    if (!config || !modalBackdrop) return;
    activeModalKey = key;
    modalTitle.textContent = config.title;
    modalFields.innerHTML = config.fields.map(([name,label,type,placeholder]) => {
      let control = "";
      if (type === "select") control = "<select name='" + name + "' required>" + placeholder.map(option => "<option>" + option + "</option>").join("") + "</select>";
      else control = "<input name='" + name + "' type='" + type + "' placeholder='" + placeholder + "' " + (type === "number" ? "min='1' value='1'" : "") + " required>";
      return "<div class='modal-field'><label>" + label.toUpperCase() + "</label>" + control + "</div>";
    }).join("");
    modalBackdrop.classList.remove("hidden");
    const first = $("input,select", modalFields);
    first?.focus();
  }
  function closeModuleModal(){ modalBackdrop?.classList.add("hidden"); modalForm?.reset(); activeModalKey=""; }
  $("[data-open-modal]").forEach(button=>button.addEventListener("click",()=>openModuleModal(button.dataset.openModal)));
  $("#closeModal")?.addEventListener("click",closeModuleModal);
  $("#cancelModal")?.addEventListener("click",closeModuleModal);
  modalBackdrop?.addEventListener("click",event=>{if(event.target===modalBackdrop)closeModuleModal();});
  document.addEventListener("keydown",event=>{if(event.key==="Escape")closeModuleModal();});
  modalForm?.addEventListener("submit",event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(modalForm).entries());
    const clean=value=>String(value||"").replace(/[&<>"]/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[char]));
    if(activeModalKey==="cameraModal"){
      const body=$("#inventoryRows");
      if(body){
        const phone=values.type.includes("Teléfono");
        const id=values.identifier||("NEW-"+String(body.children.length+1).padStart(3,"0"));
        const row=document.createElement("tr");row.dataset.sourceType=phone?"phone":"ip";
        row.innerHTML="<td><b>"+clean(id)+"</b></td><td>"+clean(values.name)+"</td><td>"+(phone?"Teléfono registrado como cámara":"Cámara IP · "+clean(values.connection))+"</td><td>"+clean(values.location)+"</td><td><span class='status warn'>Pendiente de conexión</span></td><td><button class='table-action' data-config-camera>Configurar →</button></td>";
        body.prepend(row);
        if($("#cameraTotal"))$("#cameraTotal").textContent=String(Number($("#cameraTotal").textContent)+1);
      }
    } else if(activeModalKey==="buildingModal"){
      const list=$(".hierarchy-list");
      if(list){const article=document.createElement("article");article.innerHTML="<span class='tree-icon'>⌂</span><div><b>"+clean(values.name)+"</b><small>"+clean(values.address)+"</small><div class='tree-children'><span>▾ "+clean(values.floors)+" piso(s) · Sin zonas asignadas</span></div></div><span class='status warn'>Borrador</span>";list.append(article);}
    } else if(activeModalKey==="locationModal"){
      const grid=$(".zone-grid");
      if(grid){const article=document.createElement("article");article.innerHTML="<span>NEW</span><b>"+clean(values.name)+"</b><small>"+clean(values.building)+" · "+clean(values.floor)+" · "+clean(values.kind)+"</small>";grid.insertBefore(article,$(".zone-add",grid));}
    } else if(activeModalKey==="groupModal"){
      const grid=$(".coverage-grid");
      if(grid){const card=document.createElement("article");card.className="panel";card.innerHTML="<div class='coverage-head'><span class='coverage-icon'>⌖</span><span class='status warn'>Borrador</span></div><h3>"+clean(values.name)+"</h3><p>"+clean(values.description)+"</p><div class='coverage-cams'><span>"+clean(values.cameras||"Sin cámaras")+"</span></div><small>Asignaciones pendientes</small><button class='btn btn-ghost btn-sm' data-edit-group>Administrar grupo →</button>";grid.append(card);}
    } else if(activeModalKey==="monitorModal"){
      const grid=$(".monitor-cards");
      if(grid){const card=document.createElement("article");card.className="panel";const count=values.layout.startsWith("1")?1:values.layout.startsWith("2")?4:values.layout.startsWith("3")?9:16;card.innerHTML="<div class='monitor-preview "+(count===1?"monitor-preview-1":count===9?"monitor-preview-9":"")+"'>"+Array.from({length:count},(_,i)=>"<div>"+String(i+1).padStart(2,"0")+"</div>").join("")+"</div><h3>"+clean(values.name)+"</h3><p>"+clean(values.layout)+" · Sin canales asignados</p><button class='btn btn-ghost btn-sm' data-use-monitor='1'>Abrir monitor →</button>";grid.append(card);}
    } else if(activeModalKey==="networkModal"){
      const rows=$(".device-row")?.parentElement;
      if(rows){const device=document.createElement("div");device.className="device-row";device.innerHTML="<span class='device-icon'>▣</span><div><b>"+clean(values.name)+" · "+clean(values.type)+"</b><small>"+clean(values.location)+" · "+clean(values.model)+" · "+clean(values.ports)+"</small></div><span class='status warn'>Pendiente</span>";rows.append(device);}
    }
    closeModuleModal();
    toast("Registro agregado a la vista de demostración. Aún no se ha guardado en el servidor.");
  });
  $("[data-event-filter]").forEach(button=>button.addEventListener("click",()=>{
    $("[data-event-filter]").forEach(item=>item.classList.toggle("active",item===button));
    $("[data-event-status]",$("#eventRows")).forEach(row=>row.classList.toggle("hidden",button.dataset.eventFilter!=="all"&&row.dataset.eventStatus!==button.dataset.eventFilter));
  }));
  $("#eventRows")?.addEventListener("click",event=>{
    const button=event.target.closest("[data-review]");
    if(!button)return;
    const row=button.closest("tr");row.dataset.eventStatus="reviewed";
    const cells=row.querySelectorAll("td");cells[4].textContent="Revisado";
    const status=cells[3].querySelector(".status");if(status){status.classList.remove("warn");status.textContent="Revisado";}
    button.textContent="Revisado";button.removeAttribute("data-review");
    toast("Evento marcado como revisado en esta demostración.");
  });
  $("[data-camera-filter]").forEach(button=>button.addEventListener("click",()=>{
    $("[data-camera-filter]").forEach(item=>item.classList.toggle("active",item===button));
    $("[data-source-type]",$("#inventoryRows")).forEach(row=>row.classList.toggle("hidden",button.dataset.cameraFilter!=="all"&&row.dataset.sourceType!==button.dataset.cameraFilter));
  }));
  $("#inventoryRows")?.addEventListener("click",event=>{
    if(event.target.closest("[data-config-camera]"))toast("Configuración de cámara: dirección de red, protocolo, credenciales seguras, resolución y calibración se conectarán en el siguiente bloque técnico.");
  });
  document.addEventListener("click",event=>{
    const group=event.target.closest("[data-edit-group]");
    if(group)toast("El editor de asignación de cámaras por cobertura será el siguiente detalle de este módulo.");
    const monitor=event.target.closest("[data-use-monitor]");
    if(monitor){showClientSection("live");const target=$('[data-monitor="'+monitor.dataset.useMonitor+'"]');target?.click();}
  });

  const checkoutForm = $("#checkoutForm");
  if (checkoutForm) {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("flow") === "proposal" ? "proposal" : params.get("flow") === "trial" ? "trial" : params.get("plan");
    if (["proposal"].includes(requested)) {
      const radio = $('input[name="flow"][value="' + requested + '"]', checkoutForm);
      if (radio) radio.checked = true;
    }
    const updateSummary = () => {
      const selected = $('input[name="flow"]:checked', checkoutForm)?.value || "trial";
      const details = {
        trial: ["Evaluación Helmet AI", "Solicitud para iniciar una evaluación de la plataforma.", "Trial"],
        proposal: ["Propuesta comercial Helmet AI", "Solicitud para conversar sobre el alcance del servicio para mi empresa.", "Propuesta"]
      }[selected];
      $("#summaryTitle").textContent = details[0];
      $("#summaryDescription").textContent = details[1];
      $("#summaryPlan").textContent = details[2];
    };
    $$('input[name="flow"]', checkoutForm).forEach(input => input.addEventListener("change", updateSummary));
    updateSummary();
    checkoutForm.addEventListener("submit", event => {
      event.preventDefault();
      const result = $("#checkoutResult");
      const name = checkoutForm.elements.fullName.value.trim();
      const email = checkoutForm.elements.email.value.trim();
      const company = checkoutForm.elements.company.value.trim();
      const consent = $("#terms").checked;
      if (!name || !email || !company || !consent) {
        result.hidden = false;
        result.textContent = "Completa nombre, correo, empresa y aceptación para continuar con esta demostración.";
        result.style.background = "#fff5e9";
        result.style.borderColor = "#f0d2b2";
        result.style.color = "#74451f";
        return;
      }
      result.hidden = false;
      result.style.background = "#edf8f1";
      result.style.borderColor = "#cfe9d8";
      result.style.color = "#245b3b";
      result.textContent = "¡Vista previa completada! Los datos no se enviaron ni guardaron. Cuando conectemos el servicio, este paso creará la solicitud o iniciará el flujo de contratación correspondiente.";
    });
  }

  // Owner Control Center demo interactions (local-only; no server writes).
  const adminModal = $("#adminModal"), adminForm = $("#adminModalForm"), adminFields = $("#adminModalFields");
  const adminConfigs = {
    company:{title:"Registrar empresa cliente",fields:[["company","Nombre de empresa","text"],["contact","Correo de contacto","email"],["phone","Teléfono","tel"],["sites","Instalaciones estimadas","number"]]},
    lead:{title:"Registrar prospecto",fields:[["company","Empresa","text"],["contact","Persona de contacto","text"],["email","Correo","email"],["interest","Interés principal","text"]]},
    subscription:{title:"Registrar suscripción o trial",fields:[["company","Empresa","text"],["type","Modalidad","text"],["start","Fecha de inicio","date"],["end","Fecha de finalización","date"]]},
    team:{title:"Invitar miembro del equipo",fields:[["name","Nombre completo","text"],["email","Correo corporativo","email"],["role","Rol interno","text"]]}
  };
  const safeText = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function openAdminModal(key) {
    const config = adminConfigs[key]; if (!config || !adminModal) return;
    adminModal.dataset.kind = key;
    $("#adminModalTitle").textContent = config.title;
    adminFields.innerHTML = config.fields.map(([name,label,type]) => "<div class='modal-field'><label>"+safeText(label.toUpperCase())+"</label><input name='"+name+"' type='"+type+"' required></div>").join("");
    adminModal.classList.remove("hidden");
    $("input",adminFields)?.focus();
  }
  function closeAdminModal(){adminModal?.classList.add("hidden");adminForm?.reset();}
  $$("[data-admin-open]").forEach(button=>button.addEventListener("click",()=>openAdminModal(button.dataset.adminOpen)));
  $("#adminModalClose")?.addEventListener("click",closeAdminModal);
  $("#adminModalCancel")?.addEventListener("click",closeAdminModal);
  adminModal?.addEventListener("click",event=>{if(event.target===adminModal)closeAdminModal();});
  adminForm?.addEventListener("submit",event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(adminForm).entries()), kind=adminModal.dataset.kind;
    const row=document.createElement("tr");
    if(kind==="company"){
      row.dataset.state="pending";
      row.innerHTML="<td><b>"+safeText(values.company)+"</b><small>Nuevo registro demo</small></td><td>"+safeText(values.contact)+"</td><td><span class='status off'>Pendiente</span></td><td>"+safeText(values.sites)+"</td><td>Por configurar</td><td><button class='table-action' data-admin-action='company-detail'>Ver cuenta →</button></td>";
      $("#customerRows")?.prepend(row);
    } else if(kind==="lead"){
      row.innerHTML="<td><b>"+safeText(values.company)+"</b><small>"+safeText(values.email)+"</small></td><td>"+safeText(values.interest)+"</td><td><span class='status off'>Nuevo</span></td><td>Hoy</td><td><button class='table-action' data-admin-action='seguimiento'>Registrar seguimiento →</button></td>";
      $("#leadRows")?.prepend(row);
    } else if(kind==="subscription"){
      row.innerHTML="<td><b>"+safeText(values.company)+"</b></td><td>"+safeText(values.type)+"</td><td>"+safeText(values.start)+"</td><td>"+safeText(values.end)+"</td><td><span class='status warn'>Borrador</span></td><td><button class='table-action' data-admin-action='subscription-detail'>Ver detalle →</button></td>";
      $("#subscriptionRows")?.prepend(row);
    } else if(kind==="team"){
      row.innerHTML="<td><b>"+safeText(values.name)+"</b></td><td>"+safeText(values.email)+"</td><td>"+safeText(values.role)+"</td><td>Según rol asignado</td><td><span class='status warn'>Invitación demo</span></td>";
      $("#teamRows")?.prepend(row);
    }
    closeAdminModal();toast("Registro agregado únicamente a la vista de demostración.");
  });
  $$("[data-admin-go]").forEach(button=>button.addEventListener("click",()=>showAdminSection(button.dataset.adminGo)));
  $$("[data-admin-filter]").forEach(button=>button.addEventListener("click",()=>{
    $$("[data-admin-filter][data-target='"+button.dataset.target+"']").forEach(item=>item.classList.toggle("active",item===button));
    $$("tr[data-state]",$("#"+button.dataset.target)).forEach(row=>row.classList.toggle("hidden",button.dataset.adminFilter!=="all"&&row.dataset.state!==button.dataset.adminFilter));
  }));
  $("#transactionFilter")?.addEventListener("change",event=>$$("tr[data-state]",$("#transactionRows")).forEach(row=>row.classList.toggle("hidden",event.target.value!=="all"&&row.dataset.state!==event.target.value)));
  $("#globalCameraFilter")?.addEventListener("change",event=>$$("tr[data-state]",$("#globalCameraRows")).forEach(row=>row.classList.toggle("hidden",event.target.value!=="all"&&row.dataset.state!==event.target.value)));
  $("#leadSearch")?.addEventListener("input",event=>$$("tr",$("#leadRows")).forEach(row=>row.classList.toggle("hidden",!row.textContent.toLowerCase().includes(event.target.value.toLowerCase()))));
  $("#installationSearch")?.addEventListener("input",event=>$$("tr",$("#installationRows")).forEach(row=>row.classList.toggle("hidden",!row.textContent.toLowerCase().includes(event.target.value.toLowerCase()))));
  document.addEventListener("click",event=>{
    const action=event.target.closest("[data-admin-action]");if(!action)return;
    const messages={seguimiento:"Seguimiento comercial registrado en esta demostración.","company-detail":"Cuenta seleccionada. El detalle se conectará al registro real.","subscription-detail":"Detalle seleccionado. Las condiciones contractuales se definirán más adelante.","export-transactions":"La exportación se habilitará al conectar las transacciones reales.","export-report":"El informe se generará con datos reales al conectar la plataforma.","installation-map":"La distribución geográfica se habilitará al registrar ubicaciones reales.","camera-capacity":"La capacidad simultánea se calculará con métricas reales de infraestructura."};
    toast(messages[action.dataset.adminAction]||"Acción disponible en el flujo de demostración.");
  });

})();