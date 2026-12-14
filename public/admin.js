
(() => {
  const slides = [
    {
      title: "HELMET AI",
      description: "Inteligencia artificial aplicada a la seguridad industrial.",
      items: [
        "Supervision del uso de cascos industriales.",
        "Monitoreo centralizado de instalaciones.",
        "Deteccion automatizada de incumplimientos."
      ]
    },
    {
      title: "Motor de inteligencia artificial",
      description: "Deteccion de objetos mediante YOLO26s y ONNX Runtime.",
      items: [
        "Clases: hardhat y no_hardhat.",
        "Procesamiento local de imagenes.",
        "Resultados: cumple, no cumple e indeterminado."
      ]
    },
    {
      title: "Empresas y ubicaciones",
      description: "Administracion independiente de cada organizacion.",
      items: [
        "Empresas, edificios, pisos y zonas.",
        "Registro y administracion de camaras.",
        "Autenticacion y permisos mediante Supabase."
      ]
    },
    {
      title: "Monitoreo inteligente",
      description: "Supervision visual con deteccion automatizada.",
      items: [
        "Monitoreo USB individual operativo.",
        "Visualizacion de recuadros de deteccion.",
        "Camaras IP, moviles y monitoreo simultaneo en integracion."
      ]
    },
    {
      title: "Registro comercial",
      description: "Control de solicitudes, contrataciones y accesos.",
      items: []
    }
  ];

  let current = 0;
  const $ = id => document.getElementById(id);

  async function loadCommercial(content, status) {
    status.textContent = "Consultando Supabase...";

    try {
      const db = window.helmetSupabase;
      if (!db) throw new Error("Supabase no disponible.");

      const { data: auth, error: authError } = await db.auth.getUser();
      if (authError || !auth.user) throw new Error("Sesion no disponible.");

      const role = await db.from("user_roles")
        .select("role")
        .eq("user_id", auth.user.id)
        .single();

      if (role.error || role.data?.role !== "admin") {
        throw new Error("Acceso no autorizado.");
      }

      const [contracts, accesses] = await Promise.all([
        db.from("contract_requests").select("*")
          .order("created_at", { ascending: false }).limit(100),
        db.from("company_access_logs").select("*")
          .order("created_at", { ascending: false }).limit(100)
      ]);

      if (contracts.error) throw contracts.error;
      if (accesses.error) throw accesses.error;
      if (current !== 4 || !status.isConnected) return;

      status.textContent = "Registro comercial conectado a Supabase.";

      function add(tag, text, parent = content) {
        const node = document.createElement(tag);
        node.textContent = text;
        parent.appendChild(node);
        return node;
      }

      add("h3", "Solicitudes recientes: " + contracts.data.length);

      for (const request of contracts.data) {
        const row = add("div", "");
        row.className = "presentation-item";

        add("strong", request.company_name, row);
        add("p", request.contact_name + " | " + request.email, row);
        add("p", "Plan: " + request.plan +
          " | Camaras: " + request.camera_count, row);
        add("p", new Date(request.created_at).toLocaleString(), row);

        const select = document.createElement("select");

        for (const [value, label] of [
          ["pending", "Pendiente"],
          ["approved", "Aprobada"],
          ["rejected", "Rechazada"]
        ]) {
          const option = add("option", label, select);
          option.value = value;
        }

        select.value = request.status;
        row.appendChild(select);

        const save = add("button", "Guardar estado", row);
        save.className = "secondary-button";

        save.addEventListener("click", async () => {
          save.disabled = true;
          try {
            const result = await db.from("contract_requests")
              .update({ status: select.value })
              .eq("id", request.id)
              .select("id")
              .single();

            if (result.error) throw result.error;
            render();
          } catch (error) {
            alert(error.message);
          } finally {
            save.disabled = false;
          }
        });
      }

      if (!contracts.data.length) {
        add("p", "No hay solicitudes registradas.");
      }

      add("h3", "Accesos empresariales recientes: " + accesses.data.length);

      for (const access of accesses.data) {
        const row = add("div", "");
        row.className = "presentation-item";
        add("strong", new Date(access.created_at).toLocaleString(), row);
        add("p", "Usuario: " + access.user_id, row);
        add("p", "Empresa: " + access.organization_id, row);
      }

      if (!accesses.data.length) {
        add("p", "No hay accesos registrados.");
      }

    } catch (error) {
      status.textContent = "Error: " + error.message;
    }
  }

  function render() {
    const slide = slides[current];
    $("slideNumber").textContent = "HELMET AI / 0" + (current + 1);
    $("slideTitle").textContent = slide.title;
    $("slideDescription").textContent = slide.description;
    $("slideCounter").textContent = (current + 1) + " / " + slides.length;
    $("pageTitle").textContent = slide.title;

    const content = $("slideContent");
    content.replaceChildren();

    for (const item of slide.items) {
      const row = document.createElement("div");
      row.className = "presentation-item";
      row.textContent = item;
      content.appendChild(row);
    }

    if (current === 4) {
      const status = document.createElement("p");
      status.id = "commercialStatus";
      status.textContent = "Conexion del registro comercial pendiente.";
      content.appendChild(status);
      loadCommercial(content, status);
    }

    document.querySelectorAll("[data-slide]").forEach(button => {
      button.classList.toggle("active", Number(button.dataset.slide) === current);
    });

    $("previousSlide").disabled = current === 0;
    $("nextSlide").disabled = current === slides.length - 1;
  }

  document.querySelectorAll("[data-slide]").forEach(button => {
    button.addEventListener("click", () => {
      current = Number(button.dataset.slide);
      render();
      $("sidebar")?.classList.remove("open");
    });
  });

  $("previousSlide").addEventListener("click", () => {
    if (current > 0) { current--; render(); }
  });

  $("nextSlide").addEventListener("click", () => {
    if (current < slides.length - 1) { current++; render(); }
  });

  $("menuToggle")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("open");
  });

  document.querySelector(".notification")?.remove();
  render();
})();
