
(() => {
  const db = window.helmetSupabase;
  let panel;
  let org;
  let busy = false;
  let canWrite = false;
  let records = {};

  const tables = ["buildings", "floors", "zones"];
  const labels = {
    buildings: "Edificios",
    floors: "Pisos",
    zones: "Zonas"
  };

  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function button(parent, text, action) {
    const b = element("button", text, parent);
    b.type = "button";
    b.className = "button button-secondary";
    b.addEventListener("click", action);
    return b;
  }

  function unwrap(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    panel.replaceChildren();
    element("p", "Consultando ubicaciones...", panel);

    try {
      if (!db) throw new Error("Supabase no disponible.");

      const user = unwrap(await db.auth.getUser()).user;
      if (!user) throw new Error("Sesion no disponible.");

      const portal = unwrap(await db.from("user_roles")
        .select("organization_id,role")
        .eq("user_id", user.id).single());

      if (portal.role !== "company" || !portal.organization_id) {
        throw new Error("Organizacion no disponible.");
      }

      org = portal.organization_id;

      const membership = unwrap(await db.from("organization_members")
        .select("role,status")
        .eq("organization_id", org)
        .eq("user_id", user.id)
        .eq("status", "active").single());

      canWrite = ["owner", "admin"].includes(membership.role);

      const results = await Promise.all(tables.map(table =>
        db.from(table).select("*")
          .eq("organization_id", org).order("name")
      ));

      tables.forEach((table, i) => {
        records[table] = unwrap(results[i]);
      });

      render();
    } catch (error) {
      panel.replaceChildren();
      element("p", error.message || "Error de conexion.", panel);
      button(panel, "Reintentar", refresh);
    } finally {
      busy = false;
    }
  }

  function render() {
    panel.replaceChildren();
    element("h2", "Edificios, pisos y zonas", panel);
    element("p", "Administracion de ubicaciones de la empresa", panel);
    button(panel, "Actualizar", refresh);

    for (const table of tables) {
      const section = element("section", undefined, panel);
      section.className = "panel";
      section.style.marginTop = "16px";
      section.style.padding = "16px";

      element("h3", labels[table] + " (" + records[table].length + ")", section);

      if (canWrite) {
        button(section, "Agregar", () => edit(table));
      }

      if (!records[table].length) {
        element("p", "Sin registros.", section);
      }

      for (const item of records[table]) {
        const row = element("div", undefined, section);
        row.style.cssText =
          "display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid #ffffff20";

        const building = records.buildings.find(b => b.id === item.building_id);
        const floor = records.floors.find(f => f.id === item.floor_id);

        const title = [
          building?.name,
          floor?.name,
          item.name
        ].filter(Boolean).join(" / ");

        element("strong", title, row).style.flex = "1";

        if (canWrite) {
          button(row, "Editar", () => edit(table, item));
          button(row, "Eliminar", () => remove(table, item));
        }
      }
    }
  }

  async function edit(table, item = null) {
    if (busy || !canWrite) return;

    const name = prompt("Nombre:", item?.name || "");
    if (name === null) return;
    if (!name.trim()) return alert("El nombre es obligatorio.");

    const data = {
      organization_id: org,
      name: name.trim()
    };

    if (table !== "buildings") {
      if (!records.buildings.length) {
        return alert("Primero registra un edificio.");
      }

      const options = records.buildings.map((b, i) =>
        `${i + 1}. ${b.name}`).join("\n");

      const defaultIndex = records.buildings.findIndex(
        b => b.id === item?.building_id
      );

      const choice = prompt(
        "Selecciona el numero del edificio:\n" + options,
        String(defaultIndex >= 0 ? defaultIndex + 1 : 1)
      );

      if (choice === null) return;

      const building = records.buildings[Number(choice) - 1];
      if (!building) return alert("Edificio invalido.");

      data.building_id = building.id;
    }

    if (table === "floors") {
      const level = prompt("Numero de piso:", String(item?.level_number ?? 1));
      if (level === null) return;

      if (!level.trim() || !Number.isInteger(Number(level))) {
        return alert("Numero de piso invalido.");
      }

      data.level_number = Number(level);
    }

    if (table === "zones") {
      const floors = records.floors.filter(
        f => f.building_id === data.building_id
      );

      const options = floors.map((f, i) =>
        `${i + 1}. ${f.name}`).join("\n");

      const index = floors.findIndex(f => f.id === item?.floor_id);

      const choice = prompt(
        "Selecciona el piso:\n0. Sin piso asignado\n" + options,
        String(index + 1)
      );

      if (choice === null) return;

      if (choice.trim() === "0") {
        data.floor_id = null;
      } else {
        const floor = floors[Number(choice) - 1];
        if (!floor) return alert("Piso invalido.");
        data.floor_id = floor.id;
      }
    }

    busy = true;

    try {
      const query = item
        ? db.from(table).update(data)
            .eq("id", item.id).eq("organization_id", org)
        : db.from(table).insert(data);

      unwrap(await query.select("id").single());
    } catch (error) {
      alert(error.message || "No se pudo guardar.");
    } finally {
      busy = false;
      await refresh();
    }
  }

  async function remove(table, item) {
    if (busy || !canWrite) return;

    const hasChildren =
      (table === "buildings" && (
        records.floors.some(f => f.building_id === item.id) ||
        records.zones.some(z => z.building_id === item.id)
      )) ||
      (table === "floors" &&
        records.zones.some(z => z.floor_id === item.id));

    if (hasChildren) {
      return alert("Elimina primero las ubicaciones dependientes.");
    }

    if (!confirm(`Eliminar "${item.name}"?`)) return;

    busy = true;

    try {
      unwrap(await db.from(table).delete()
        .eq("id", item.id)
        .eq("organization_id", org)
        .select("id").single());
    } catch (error) {
      alert(error.message || "No se pudo eliminar.");
    } finally {
      busy = false;
      await refresh();
    }
  }

  window.helmetLocations = {
    show() {
      const content = document.querySelector(".content");
      if (!content) return;

      if (!panel) {
        panel = element("section");
        panel.id = "locationsPanel";
        panel.className = "panel";
        panel.style.padding = "20px";
        content.appendChild(panel);
      }

      for (const child of content.children) {
        if (child === panel) continue;
        if (!child.hidden) {
          child.dataset.locationsHidden = "true";
          child.hidden = true;
        }
      }

      panel.hidden = false;
      refresh();
    },

    hide() {
      if (panel) panel.hidden = true;

      document.querySelectorAll("[data-locations-hidden]")
        .forEach(child => {
          child.hidden = false;
          delete child.dataset.locationsHidden;
        });
    }
  };
})();
