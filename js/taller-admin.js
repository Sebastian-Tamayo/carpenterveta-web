import {
  adminUpdateLead,
  canvasToWebpBlob,
  deletePortfolioRecord,
  fetchLeadRecord,
  getAdminSession,
  getPublicStorageUrl,
  getSignedStorageUrl,
  getSupabaseBuckets,
  initSupabaseConfig,
  insertPortfolioRecord,
  isSupabaseEnabled,
  listAdminPortfolio,
  listLeadRecords,
  loginAdmin,
  logoutAdmin,
  updatePortfolioRecord,
  uploadStorageObject,
} from "./supabase-lite.js";

const ESTADOS = ["nuevo", "en_medicion", "presupuestado", "en_taller", "instalado", "descartado"];

function $(selector) {
  return document.querySelector(selector);
}

function slugify(value) {
  return String(value || "obra")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "obra";
}

function pedidoIdFromHash() {
  const hash = window.location.hash || "";
  const match = hash.match(/pedido=([0-9a-f-]{36})/i);
  return match ? match[1] : "";
}

function showApp(session) {
  $("#admin-login-view").hidden = Boolean(session);
  $("#admin-app-view").hidden = !session;
  const user = $("[data-admin-user]");
  if (user) user.textContent = session?.email || "";
}

function configSummary(lead) {
  const config = lead.config_json || {};
  const frente = lead.frente || config.doors || "";
  return `${lead.ancho_cm || config.width || "?"} × ${lead.alto_cm || config.height || "?"} × ${lead.fondo_cm || config.depth || "?"} cm · ${frente}`;
}

async function renderLeads() {
  const host = $("[data-lead-list]");
  if (!host) return;
  const estado = $("[data-lead-estado]")?.value || "";
  const query = ($("[data-lead-search]")?.value || "").trim().toLowerCase();
  const target = pedidoIdFromHash();
  let leads = await listLeadRecords();
  if (target && !leads.some((lead) => lead.id === target)) {
    const one = await fetchLeadRecord(target);
    if (one) leads = [one, ...leads];
  }
  const filtered = leads.filter((lead) => {
    if (estado && lead.estado !== estado) return false;
    if (!query) return true;
    return [lead.codigo_corto, lead.cliente_nombre, lead.cliente_zona]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });
  host.replaceChildren();
  if (!filtered.length) {
    host.innerHTML = `<p class="taller-note">No hay solicitudes con ese filtro.</p>`;
    return;
  }
  filtered.forEach((lead) => {
    const card = document.createElement("article");
    card.className = `lead-card${lead.id === target ? " is-target" : ""}`;
    card.dataset.leadId = lead.id;
    const phone = String(lead.cliente_telefono || "").replace(/\D/g, "");
    card.innerHTML = `
      <h3>${lead.codigo_corto || "Sin código"}</h3>
      <p>${lead.created_at ? new Date(lead.created_at).toLocaleString("es-ES") : ""}</p>
      <p>${lead.cliente_nombre || "Sin nombre"} · ${lead.cliente_telefono || "sin teléfono"} · ${lead.cliente_zona || "sin zona"}</p>
      <p>${configSummary(lead)}</p>
      <p>Acabado: ${lead.acabado || lead.config_json?.finishName || "pendiente"}</p>
      <div class="field">
        <label>Estado
          <select data-lead-estado-edit>
            ${ESTADOS.map((estadoItem) => `<option value="${estadoItem}" ${lead.estado === estadoItem ? "selected" : ""}>${estadoItem}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="field">
        <label>Notas de taller
          <textarea data-lead-notas rows="3">${lead.notas_taller || ""}</textarea>
        </label>
      </div>
      <div class="btn-group">
        <button class="btn btn--compact" type="button" data-save-lead>Guardar cambios</button>
        <button class="btn btn--ghost btn--compact" type="button" data-show-photos>Ver fotos y lámina</button>
        ${lead.share_url ? `<a class="btn btn--ghost btn--compact" href="${lead.share_url}">Abrir diseño en configurador</a>` : ""}
        ${phone ? `<a class="btn btn--ghost btn--compact" href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">Responder por WhatsApp</a>` : ""}
      </div>
      <div class="lead-photos" data-lead-photos hidden></div>
    `;
    host.append(card);
  });
  if (target) host.querySelector(`[data-lead-id="${target}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function renderObras() {
  const host = $("[data-obra-list]");
  if (!host) return;
  const rows = await listAdminPortfolio();
  host.replaceChildren();
  rows.forEach((row) => {
    const card = document.createElement("article");
    card.className = "obra-card";
    card.innerHTML = `
      <h3>${row.titulo || "Obra"}</h3>
      <p>${row.tipo || ""} · ${row.categoria || ""} · ${row.visible === false ? "oculta" : "publicada"}</p>
      <div class="btn-group">
        <button class="btn btn--ghost btn--compact" type="button" data-hide-obra="${row.id}">Ocultar</button>
        <button class="btn btn--ghost btn--compact" type="button" data-delete-obra="${row.id}">Eliminar</button>
      </div>
    `;
    host.append(card);
  });
}

function syncObraFields(form) {
  const tipo = form.tipo.value;
  form.querySelector("[data-obra-before]").hidden = tipo === "reel";
  form.querySelector("[data-obra-after]").hidden = tipo !== "antes_despues";
  form.querySelector("[data-obra-reel]").hidden = tipo !== "reel";
}

async function compressAndUpload(file, title) {
  const blob = await canvasToWebpBlob(file, 1400, 0.8);
  if (!blob) throw new Error("No se pudo comprimir la foto.");
  const bucket = getSupabaseBuckets().portfolio;
  const path = `obras/${Date.now()}-${slugify(title)}.webp`;
  const uploaded = await uploadStorageObject(bucket, path, blob);
  if (!uploaded) throw new Error("No se pudo subir la foto.");
  return {
    url: getPublicStorageUrl(bucket, path),
    kb: Math.max(1, Math.round(blob.size / 1024)),
  };
}

async function boot() {
  const response = await fetch("data/site-config.json", { cache: "no-store" });
  const config = await response.json();
  initSupabaseConfig(config.supabase);
  const warning = $("[data-supabase-warning]");
  if (warning) warning.hidden = Boolean(config.supabase?.url);

  showApp(getAdminSession());
  if (getAdminSession() && isSupabaseEnabled()) {
    await renderLeads();
    await renderObras();
  }

  $("[data-admin-login]")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = $("[data-login-status]");
    if (!isSupabaseEnabled()) {
      if (status) status.textContent = "Falta la URL o la clave pública de Supabase.";
      return;
    }
    const session = await loginAdmin(form.email.value.trim(), form.password.value);
    if (!session) {
      if (status) status.textContent = "No se pudo iniciar sesión.";
      return;
    }
    showApp(session);
    await renderLeads();
    await renderObras();
  });

  $("[data-admin-logout]")?.addEventListener("click", async () => {
    await logoutAdmin();
    showApp(null);
  });

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      document.querySelectorAll("[data-tab]").forEach((node) => node.classList.toggle("is-active", node === btn));
      document.querySelectorAll("[data-panel]").forEach((panel) => {
        panel.hidden = panel.getAttribute("data-panel") !== tab;
      });
    });
  });

  $("[data-lead-estado]")?.addEventListener("change", renderLeads);
  $("[data-lead-search]")?.addEventListener("input", renderLeads);

  $("[data-lead-list]")?.addEventListener("click", async (event) => {
    const card = event.target.closest("[data-lead-id]");
    if (!card) return;
    if (event.target.closest("[data-save-lead]")) {
      await adminUpdateLead(card.dataset.leadId, {
        estado: card.querySelector("[data-lead-estado-edit]")?.value || "nuevo",
        notas_taller: card.querySelector("[data-lead-notas]")?.value || "",
      });
      await renderLeads();
    }
    if (event.target.closest("[data-show-photos]")) {
      const lead = (await fetchLeadRecord(card.dataset.leadId)) || {};
      const bucket = getSupabaseBuckets().leads;
      const photos = card.querySelector("[data-lead-photos]");
      const lamina = lead.lamina_path ? await getSignedStorageUrl(bucket, lead.lamina_path) : "";
      const hueco = lead.foto_hueco_path ? await getSignedStorageUrl(bucket, lead.foto_hueco_path) : "";
      photos.hidden = false;
      photos.innerHTML = `
        ${lamina ? `<a href="${lamina}" download>Descargar lámina</a><img src="${lamina}" alt="Lámina de taller" />` : "<p>Sin lámina.</p>"}
        ${hueco ? `<a href="${hueco}" download>Descargar foto del hueco</a><img src="${hueco}" alt="Foto del hueco" />` : "<p>Sin foto del hueco.</p>"}
      `;
    }
  });

  const obraForm = $("[data-obra-form]");
  obraForm?.tipo.addEventListener("change", () => syncObraFields(obraForm));
  if (obraForm) syncObraFields(obraForm);
  obraForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = $("[data-obra-status]");
    try {
      const tipo = obraForm.tipo.value;
      const record = {
        tipo,
        titulo: obraForm.titulo.value.trim(),
        categoria: obraForm.categoria.value.trim(),
        acabado: obraForm.acabado.value.trim(),
        medidas: obraForm.medidas.value.trim(),
        visible: true,
      };
      const notes = [];
      if (tipo === "reel") {
        record.reel_url = obraForm.reel_url.value.trim();
      } else if (tipo === "galeria") {
        const file = obraForm.antes.files?.[0];
        if (!file) throw new Error("Elige una foto.");
        const uploaded = await compressAndUpload(file, record.titulo);
        record.imagen_url = uploaded.url;
        notes.push(`${uploaded.kb} KB`);
      } else {
        const before = obraForm.antes.files?.[0];
        const after = obraForm.despues.files?.[0];
        if (!before || !after) throw new Error("Elige las dos fotos.");
        const upBefore = await compressAndUpload(before, `${record.titulo}-antes`);
        const upAfter = await compressAndUpload(after, `${record.titulo}-despues`);
        record.imagen_antes_url = upBefore.url;
        record.imagen_despues_url = upAfter.url;
        notes.push(`${upBefore.kb} KB`, `${upAfter.kb} KB`);
      }
      const saved = await insertPortfolioRecord(record);
      if (!saved) throw new Error("No se pudo guardar la obra.");
      if (status) status.textContent = notes.length ? `Publicada. Peso comprimido: ${notes.join(" · ")}.` : "Publicada.";
      obraForm.reset();
      syncObraFields(obraForm);
      await renderObras();
    } catch (error) {
      if (status) status.textContent = error.message || "No se pudo publicar.";
    }
  });

  $("[data-obra-list]")?.addEventListener("click", async (event) => {
    const hideId = event.target.getAttribute?.("data-hide-obra");
    const deleteId = event.target.getAttribute?.("data-delete-obra");
    if (hideId) {
      await updatePortfolioRecord(hideId, { visible: false });
      await renderObras();
    }
    if (deleteId) {
      await deletePortfolioRecord(deleteId);
      await renderObras();
    }
  });
}

boot().catch(() => {
  const warning = document.querySelector("[data-supabase-warning]");
  if (warning) warning.hidden = false;
});
