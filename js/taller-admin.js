import { calculateWorkshopSpecs } from "./carpentry-validator.js";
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

function csvCell(value) {
  const text = String(value ?? "");
  return /[;"\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadLeadCsv(lead) {
  const state = lead.config_json || {};
  const specs = calculateWorkshopSpecs(state);
  const header = ["Pieza", "Cantidad", "Largo cm", "Ancho cm", "Espesor mm", "Notas"];
  const rows = (specs.cutlistRows || []).map((row) =>
    [row.pieza, row.cantidad, row.largoCm, row.anchoCm, row.espesorMm, row.notas].map(csvCell).join(";")
  );
  const blob = new Blob([`\uFEFF${[header.join(";"), ...rows].join("\n")}\n`], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${lead.codigo_corto || "crealo"}-predespiece.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function waPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 9) return `34${digits}`;
  return digits;
}

function reviewedWhatsappHref(lead) {
  const tel = waPhone(lead.cliente_telefono);
  if (!tel) return "";
  const nombre = lead.cliente_nombre || "";
  const codigo = lead.codigo_corto || "";
  const ancho = lead.ancho_cm || lead.config_json?.width || "";
  const alto = lead.alto_cm || lead.config_json?.height || "";
  const fondo = lead.fondo_cm || lead.config_json?.depth || "";
  const text = `Hola ${nombre}, soy Alexander de Créalo. He revisado tu solicitud ${codigo} (${ancho}×${alto}×${fondo} cm). Aquí tienes el croquis interactivo sobre el que trabajamos: ${lead.share_url || ""}`;
  return `https://wa.me/${tel}?text=${encodeURIComponent(text)}`;
}

function canFreePhotos(lead) {
  const hasPaths = Boolean(lead.foto_hueco_path || lead.lamina_path);
  return hasPaths && (lead.estado === "descartado" || lead.estado === "instalado");
}

async function adminDeleteStorageObject(config, bucket, path) {
  const session = getAdminSession();
  if (!session?.access_token || !config?.supabase?.url || !bucket || !path) return false;
  try {
    const response = await fetch(`${String(config.supabase.url).replace(/\/$/, "")}/storage/v1/object/${bucket}/${path}`, {
      method: "DELETE",
      headers: {
        apikey: config.supabase.anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function cropCoverWebp(file, width = 1200, height = 900, quality = 0.8) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  canvas.getContext("2d").drawImage(bitmap, (width - dw) / 2, (height - dh) / 2, dw, dh);
  bitmap.close?.();
  return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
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
        <button class="btn btn--ghost btn--compact" type="button" data-lead-csv>Pre-despiece (.csv)</button>
        ${reviewedWhatsappHref(lead) ? `<a class="btn btn--ghost btn--compact" href="${reviewedWhatsappHref(lead)}" target="_blank" rel="noopener noreferrer">Responder con ficha revisada</a>` : ""}
        ${canFreePhotos(lead) ? `<button class="btn btn--ghost btn--compact" type="button" data-free-photos>Liberar fotos del almacén</button>` : ""}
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

function syncFilePickerNames(form) {
  form?.querySelectorAll(".file-picker").forEach((picker) => {
    const input = picker.querySelector('input[type="file"]');
    const name = picker.querySelector("[data-file-name]");
    if (name) name.textContent = input?.files?.[0]?.name || "Ningún archivo elegido";
  });
}

async function compressAndUpload(file, title, crop43) {
  const blob = crop43 ? await cropCoverWebp(file, 1200, 900, 0.8) : await canvasToWebpBlob(file, 1400, 0.8);
  if (!blob) throw new Error("No se pudo comprimir la foto.");
  const kb = Math.max(1, Math.round(blob.size / 1024));
  const bucket = getSupabaseBuckets().portfolio;
  const path = `obras/${Date.now()}-${slugify(title)}.webp`;
  const uploaded = await uploadStorageObject(bucket, path, blob);
  if (!uploaded) throw new Error("No se pudo subir la foto.");
  return {
    url: getPublicStorageUrl(bucket, path),
    kb,
  };
}

function ensureCropCheckbox(form) {
  if (!form || form.querySelector("[data-crop-43]")) return;
  const label = document.createElement("label");
  label.className = "check";
  label.innerHTML = `<input type="checkbox" data-crop-43 checked /> Igualar encuadre 4:3 (1200 × 900 px) para que el comparador encaje limpio`;
  const before = form.querySelector("[data-obra-before]");
  if (before) before.before(label);
  else form.append(label);
}

async function previewCropWeight(form) {
  const status = document.querySelector("[data-obra-status]");
  const crop43 = Boolean(form.querySelector("[data-crop-43]")?.checked);
  const files = [form.antes?.files?.[0], form.despues?.files?.[0]].filter(Boolean);
  if (!files.length || !status) return;
  const notes = [];
  for (const file of files) {
    const blob = crop43 ? await cropCoverWebp(file, 1200, 900, 0.8) : await canvasToWebpBlob(file, 1400, 0.8);
    if (blob) notes.push(`${Math.max(1, Math.round(blob.size / 1024))} KB`);
  }
  if (notes.length) status.textContent = `Peso previsto: ${notes.join(" · ")}.`;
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
    if (event.target.closest("[data-lead-csv]")) {
      const lead = (await fetchLeadRecord(card.dataset.leadId)) || {};
      downloadLeadCsv(lead);
    }
    if (event.target.closest("[data-free-photos]")) {
      const lead = (await fetchLeadRecord(card.dataset.leadId)) || {};
      if (!canFreePhotos(lead)) return;
      if (!window.confirm("¿Liberar las fotos de este pedido del almacén? Esta acción no se puede deshacer.")) return;
      const bucket = getSupabaseBuckets().leads;
      if (lead.foto_hueco_path) await adminDeleteStorageObject(config, bucket, lead.foto_hueco_path);
      if (lead.lamina_path) await adminDeleteStorageObject(config, bucket, lead.lamina_path);
      await adminUpdateLead(lead.id, { foto_hueco_path: null, lamina_path: null });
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
  if (obraForm) {
    syncObraFields(obraForm);
    ensureCropCheckbox(obraForm);
    obraForm.antes?.addEventListener("change", () => {
      syncFilePickerNames(obraForm);
      previewCropWeight(obraForm);
    });
    obraForm.despues?.addEventListener("change", () => {
      syncFilePickerNames(obraForm);
      previewCropWeight(obraForm);
    });
    obraForm.querySelector("[data-crop-43]")?.addEventListener("change", () => previewCropWeight(obraForm));
  }
  obraForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = $("[data-obra-status]");
    try {
      const tipo = obraForm.tipo.value;
      const crop43 = Boolean(obraForm.querySelector("[data-crop-43]")?.checked);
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
        const uploaded = await compressAndUpload(file, record.titulo, crop43);
        record.imagen_url = uploaded.url;
        notes.push(`${uploaded.kb} KB`);
      } else {
        const before = obraForm.antes.files?.[0];
        const after = obraForm.despues.files?.[0];
        if (!before || !after) throw new Error("Elige las dos fotos.");
        const upBefore = await compressAndUpload(before, `${record.titulo}-antes`, crop43);
        const upAfter = await compressAndUpload(after, `${record.titulo}-despues`, crop43);
        record.imagen_antes_url = upBefore.url;
        record.imagen_despues_url = upAfter.url;
        notes.push(`${upBefore.kb} KB`, `${upAfter.kb} KB`);
      }
      const saved = await insertPortfolioRecord(record);
      if (!saved) throw new Error("No se pudo guardar la obra.");
      if (status) status.textContent = notes.length ? `Publicada. Peso comprimido: ${notes.join(" · ")}.` : "Publicada.";
      obraForm.reset();
      const cropBox = obraForm.querySelector("[data-crop-43]");
      if (cropBox) cropBox.checked = true;
      syncObraFields(obraForm);
      syncFilePickerNames(obraForm);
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
