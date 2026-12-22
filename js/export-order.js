import { calculateCabinetMetrics, calculateWorkshopSpecs } from "./carpentry-validator.js";
import { buildShareUrl, computeDespiece } from "./configurator.js";
import {
  canvasToWebpBlob,
  getSupabaseBuckets,
  insertLeadRecord,
  isSupabaseEnabled,
  uploadStorageObject,
} from "./supabase-lite.js";

function digits(e164) {
  return String(e164 || "").replace(/\D/g, "");
}

export function isPending(value) {
  return !value || String(value).includes("[PENDIENTE");
}

export function whatsappHref(e164, text) {
  if (isPending(e164)) return "";
  const phone = digits(e164);
  if (!phone) return "";
  const base = `https://wa.me/${phone}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

function hardwareLine(state) {
  const specs = state.specs || calculateWorkshopSpecs(state);
  return `Herrajes: ${specs.totalBisagras} bisagras · ${specs.guiasCajon} guías de cajón · trasera ${specs.traseraMm} mm`;
}

function desplomeLine(state) {
  const dw = Number(state.desplomeAnchoCm) || 0;
  const dh = Number(state.desplomeAltoCm) || 0;
  if (dw <= 0 && dh <= 0) return "";
  return `Desplome: ancho ${dw} cm · alto ${dh} cm`;
}

function tiradorLabel(id) {
  if (id === "push") return "Apertura Push limpia";
  if (id === "madera") return "Tirador lineal en madera";
  if (id === "unero") return "Uñero fresado integrado";
  return "sin tirador";
}

function frenteLabel(doors) {
  if (doors === "correderas") return "Corredera";
  if (doors === "abierto") return "Abierto";
  if (doors === "mixto") return "Mixto";
  return "Abatible";
}

function cajonesLabel(state) {
  if (!(Number(state.drawers) > 0)) return "";
  return state.cajonesTipo === "vistos" ? "Vistos exteriores" : "Interiores ocultos";
}

function regletaLabel(state) {
  const metrics = calculateCabinetMetrics(state);
  if (!metrics.regletasCm) return "";
  return `2 × ${metrics.regletaPorLadoCm} cm`;
}

function medidasLabel(state) {
  const unit = state.unidadMedida === "mm" ? "mm" : "cm";
  const fmt = (value) => (unit === "mm" ? Math.round(Number(value) * 10) : value);
  const alto = state.techoInclinado && state.altoMenor ? `${fmt(state.height)}/${fmt(state.altoMenor)}` : fmt(state.height);
  return {
    unit,
    text: `${fmt(state.width)} × ${alto} × ${fmt(state.depth)}`,
  };
}

export function buildOrderMessage(state, config, includePrompt) {
  const obstacles = (state.obstacles || []).join(", ") || "ninguno indicado";
  const despiece = state.despiece || computeDespiece(state);
  const medidasInfo = medidasLabel(state);
  const medidas = medidasInfo.text;
  const cajones = cajonesLabel(state);
  const regleta = regletaLabel(state);
  const acabado = state.bicolor
    ? `${state.finishName || state.finish} · interior ${state.acabadoInteriorName || state.acabadoInterior}`
    : state.finishName || state.finish;
  const lines = [
    `Hola, vengo de la web de ${config.brand.name} y quiero enviar una ficha preliminar de mueble a medida.`,
    "",
    `Tipología: ${state.category}`,
    `Encaje: ${state.fit}`,
    `Medidas (${medidasInfo.unit}): ${medidas}`,
    despiece.line,
    `Obstáculos: ${obstacles}`,
    `Cuerpos: ${state.bodies} · Baldas: ${state.shelves} · Cajones: ${state.drawers} · Barras: ${state.rods}`,
    `Frente: ${frenteLabel(state.doors)}`,
    cajones ? `Cajones: ${cajones}` : "",
    regleta ? `Regleta lateral: ${regleta}` : "",
    `Acabado: ${acabado}`,
    `Tirador: ${tiradorLabel(state.tirador)}`,
    hardwareLine(state),
    `Acceso de montaje: ${state.accesoMontaje || "estandar"}`,
    desplomeLine(state),
    "",
    "Adjunta la lámina PNG y, si quieres una recreación con IA, la foto original del hueco.",
    `Abrir diseño editable: ${buildShareUrl(state)}`,
    config.legalDisclaimerPlano,
  ];

  if (includePrompt) {
    lines.push(
      "",
      "--- PROMPT IA (EBANISTERÍA) ---",
      `Recreación fotorrealista del mueble sobre la foto real del hueco, respetando perspectiva, luz, suelo y paredes. ${state.category}, encaje ${state.fit}, medidas ${medidas} ${medidasInfo.unit}, ${despiece.line}. Acabado exterior ${state.finishName || state.finish}${state.bicolor ? `, interior ${state.acabadoInteriorName || state.acabadoInterior}` : ""}. Tirador: ${tiradorLabel(state.tirador)}. Frente ${frenteLabel(state.doors)}${state.doors === "mixto" ? ": zona baja cerrada y estantería superior abierta" : ""}${state.cajonesTipo === "vistos" && Number(state.drawers) > 0 ? ". Cajonera exterior vista" : ""}. Croquis orientativo, no plano de fabricación.`
    );
  }

  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n");
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function drawContained(ctx, image, x, y, w, h) {
  const scale = Math.min(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let current = "";
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });
  if (current) lines.push(current);
  return lines;
}

async function renderWorkshopCanvas(svgMarkup, state = null) {
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const svgImage = await loadImage(url);
  URL.revokeObjectURL(url);

  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1050;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FAF7F2";
  ctx.fillRect(0, 0, 1600, 1050);
  ctx.strokeStyle = "#E2D9C8";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 1568, 1018);

  drawContained(ctx, svgImage, 40, 40, 990, 840);

  const despiece = state?.despiece || (state ? computeDespiece(state) : null);
  const metrics = state ? calculateCabinetMetrics(state) : null;
  const photo = window.__crealoHolePhoto;
  ctx.fillStyle = "#F2ECE1";
  ctx.fillRect(1060, 40, 500, 840);
  ctx.fillStyle = "#231F1D";
  ctx.font = "600 22px Georgia, serif";

  let textTop = 78;
  if (photo?.dataUrl) {
    ctx.fillText("Hueco real aportado", 1084, 78);
    const photoImage = await loadImage(photo.dataUrl);
    drawContained(ctx, photoImage, 1084, 98, 452, 430);
    textTop = 560;
  } else {
    ctx.fillText("Tabla de despiece", 1084, 78);
    textTop = 120;
  }

  ctx.font = "16px Georgia, serif";
  const detail = [
    despiece?.line || "",
    metrics ? `Luz útil: ${metrics.luzUtilCuerpoCm} cm · tablero ${metrics.espesorMm} mm` : "",
    state ? `Acabado exterior: ${state.finishName || state.finish || ""}` : "",
    state ? `Acabado interior: ${state.acabadoInteriorName || state.finishName || ""}` : "",
    state ? `Frente: ${frenteLabel(state.doors)}` : "",
    state && cajonesLabel(state) ? `Cajones: ${cajonesLabel(state)}` : "",
    state && regletaLabel(state) ? `Regleta lateral: ${regletaLabel(state)}` : "",
    state ? `Tirador: ${tiradorLabel(state.tirador)}` : "",
    state ? hardwareLine(state) : "",
    state ? `Acceso: ${state.accesoMontaje || "estandar"}` : "",
    state ? desplomeLine(state) : "",
  ].filter(Boolean);
  detail.forEach((line) => {
    wrapText(ctx, line, 452).forEach((part) => {
      ctx.fillText(part, 1084, textTop);
      textTop += 24;
    });
    textTop += 8;
  });

  ctx.strokeStyle = "#9A5B25";
  ctx.beginPath();
  ctx.moveTo(40, 905);
  ctx.lineTo(1560, 905);
  ctx.stroke();
  ctx.fillStyle = "#231F1D";
  ctx.font = "18px Georgia, serif";
  ctx.fillText("CRÉALO · Muebles a medida en madera — Resp. Alexander Olaya Tamayo · Tel/WhatsApp 652 391 831", 40, 940);
  ctx.font = "15px Georgia, serif";
  ctx.fillStyle = "#5c534c";
  const fecha = new Date().toLocaleDateString("es-ES");
  ctx.fillText(`${fecha} · Croquis preliminar. La medición final se hace en taller.`, 40, 972);
  return canvas;
}

export async function exportSvgPng(svgMarkup, filename = "crealo-ficha-taller.png", state = null) {
  const canvas = await renderWorkshopCanvas(svgMarkup, state);
  const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  const pngFile = new File([png], filename, { type: "image/png" });

  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(png);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (navigator.canShare?.({ files: [pngFile] })) {
    try {
      await navigator.share({ files: [pngFile], title: "Ficha de taller Créalo" });
      return;
    } catch {
      download();
      return;
    }
  }
  download();
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[;"\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildCutlistCsv(state) {
  const specs = state.specs || calculateWorkshopSpecs(state);
  const header = ["Pieza", "Cantidad", "Largo cm", "Ancho cm", "Espesor mm", "Notas"];
  const rows = (specs.cutlistRows || []).map((row) =>
    [row.pieza, row.cantidad, row.largoCm, row.anchoCm, row.espesorMm, row.notas].map(csvCell).join(";")
  );
  const extra = [
    ["Frente", frenteLabel(state.doors), "", "", "", ""].map(csvCell).join(";"),
  ];
  if (cajonesLabel(state)) extra.push(["Cajones", cajonesLabel(state), "", "", "", ""].map(csvCell).join(";"));
  if (regletaLabel(state)) extra.push(["Regleta lateral", regletaLabel(state), "", "", "", ""].map(csvCell).join(";"));
  return `\uFEFF${[header.join(";"), ...rows, ...extra].join("\n")}\n`;
}

function downloadCsv(state) {
  const blob = new Blob([buildCutlistCsv(state)], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "crealo-predespiece-orientativo.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function readStorageJson(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (raw == null || raw === "") return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorageJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function savedVariants() {
  try {
    const data = readStorageJson(localStorage, "crealo-saved-variants", {}) || {};
    return ["A", "B", "C"].map((slot) => data[slot]).filter((item) => item?.url);
  } catch {
    return [];
  }
}

function ensureLeadFields() {
  const host = document.querySelector('[data-step="5"]') || document.querySelector(".viewer-actions")?.parentElement;
  if (!host || host.querySelector("[data-lead-fields]")) return;
  const box = document.createElement("div");
  box.dataset.leadFields = "";
  box.className = "lead-fields";
  box.innerHTML = `
    <div class="field">
      <label for="cliente_nombre">Nombre</label>
      <input id="cliente_nombre" name="cliente_nombre" type="text" autocomplete="name" />
    </div>
    <div class="field">
      <label for="cliente_telefono">Teléfono</label>
      <input id="cliente_telefono" name="cliente_telefono" type="tel" autocomplete="tel" />
    </div>
    <div class="field">
      <label for="cliente_zona">Ciudad o C.P.</label>
      <input id="cliente_zona" name="cliente_zona" type="text" autocomplete="postal-code" />
    </div>
    <label class="check">
      <input type="checkbox" name="consentimiento_rgpd" />
      Acepto el envío de mis medidas y foto del hueco a Créalo únicamente para estudiar mi presupuesto a medida.
    </label>
    <input class="hp-field" type="text" name="website_url" id="crealo-hp-field" tabindex="-1" autocomplete="off" aria-hidden="true" />`;
  const actions = host.querySelector(".viewer-actions");
  if (actions) actions.before(box);
  else host.append(box);
}

function readLeadContact() {
  return {
    cliente_nombre: document.querySelector("#cliente_nombre")?.value.trim() || "",
    cliente_telefono: document.querySelector("#cliente_telefono")?.value.trim() || "",
    cliente_zona: document.querySelector("#cliente_zona")?.value.trim() || "",
    consentimiento_rgpd: Boolean(document.querySelector("[name=consentimiento_rgpd]")?.checked),
    website_url: document.querySelector("#crealo-hp-field")?.value.trim() || "",
  };
}

function leadFingerprint(state, contact) {
  return JSON.stringify({
    shareUrl: buildShareUrl(state),
    clienteNombre: contact.cliente_nombre,
    clienteTelefono: contact.cliente_telefono,
    clienteZona: contact.cliente_zona,
    hasPhoto: Boolean(window.__crealoHolePhoto?.dataUrl),
  });
}

function readLastLead() {
  return readStorageJson(sessionStorage, "crealo-last-lead", null);
}

function writeLastLead(entry) {
  writeStorageJson(sessionStorage, "crealo-last-lead", entry);
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("timeout")), ms);
    }),
  ]);
}

async function prepareCloudLead(state, config, svg, contact, includePrompt) {
  const leadId = crypto.randomUUID();
  const codigoCorto = `CR-${leadId.slice(0, 4).toUpperCase()}`;
  const buckets = getSupabaseBuckets();
  const canvas = await renderWorkshopCanvas(svg, state);
  const lamina = await canvasToWebpBlob(canvas, 1600, 0.82);
  const laminaPath = `pedidos/${leadId}/lamina.webp`;
  if (!lamina || !(await uploadStorageObject(buckets.leads, laminaPath, lamina))) {
    throw new Error("lamina");
  }

  let huecoPath = "";
  if (window.__crealoHolePhoto?.dataUrl) {
    const hueco = await canvasToWebpBlob(window.__crealoHolePhoto.dataUrl, 1200, 0.82);
    huecoPath = `pedidos/${leadId}/hueco.webp`;
    if (!hueco || !(await uploadStorageObject(buckets.leads, huecoPath, hueco))) {
      throw new Error("hueco");
    }
  }

  const acabadoExt = state.finishName || state.finish || "";
  const saved = await insertLeadRecord({
    id: leadId,
    codigo_corto: codigoCorto,
    categoria: state.category || "",
    encaje: state.fit || "",
    ancho_cm: Number(state.width) || null,
    alto_cm: Number(state.height) || null,
    alto_menor_cm: state.techoInclinado && state.altoMenor ? Number(state.altoMenor) : null,
    fondo_cm: Number(state.depth) || null,
    acabado_ext: acabadoExt,
    acabado_int: state.bicolor
      ? state.acabadoInteriorName || state.acabadoInterior || acabadoExt
      : acabadoExt,
    frente: state.doors || "",
    tirador: state.tirador || "",
    config_json: state,
    share_url: buildShareUrl(state),
    foto_hueco_path: huecoPath,
    lamina_path: laminaPath,
    quiere_ia: Boolean(includePrompt),
    consentimiento_rgpd: true,
    cliente_nombre: contact.cliente_nombre,
    cliente_telefono: contact.cliente_telefono,
    cliente_zona: contact.cliente_zona,
    estado: "nuevo",
    notas_taller: "",
  });
  if (!saved) throw new Error("insert");
  return { leadId, codigoCorto };
}

function isWorkshopMode() {
  try {
    return (
      new URLSearchParams(window.location.search).get("modo") === "taller" ||
      Boolean(localStorage.getItem("crealo-sb-auth"))
    );
  } catch {
    return new URLSearchParams(window.location.search).get("modo") === "taller";
  }
}

function showPostSendGuide() {
  const host = document.querySelector('[data-step="5"]') || document.querySelector(".viewer-actions")?.parentElement;
  if (!host) return;
  let guide = host.querySelector(".post-send-guide");
  if (!guide) {
    guide = document.createElement("div");
    guide.className = "post-send-guide";
    guide.innerHTML = `
      <p>1. Ficha lista: ya hemos abierto tu chat con el taller (sin compromiso ni pago online).</p>
      <p>2. Último gesto: pulsa Enviar en WhatsApp y, si tienes a mano la foto del rincón en tu galería, adjúntala en el chat para que Alexander valide el encaje.</p>`;
    const actions = host.querySelector(".viewer-actions");
    if (actions) actions.after(guide);
    else host.append(guide);
  }
  guide.hidden = false;
}

function ensureExportButtons() {
  ensureLeadFields();
  const actions = document.querySelector(".viewer-actions");
  if (!actions) return;
  if (!actions.querySelector(".btn-csv")) {
    const csv = document.createElement("button");
    csv.type = "button";
    csv.className = "btn btn--ghost btn-csv";
    csv.textContent = "Pre-despiece taller (.csv)";
    csv.hidden = !isWorkshopMode();
    csv.style.display = isWorkshopMode() ? "" : "none";
    actions.append(csv);
  } else {
    const csv = actions.querySelector(".btn-csv");
    csv.hidden = !isWorkshopMode();
    csv.style.display = isWorkshopMode() ? "" : "none";
  }
  if (!actions.querySelector(".btn-compare-wa")) {
    const compare = document.createElement("button");
    compare.type = "button";
    compare.className = "btn btn--ghost btn-compare-wa";
    compare.textContent = "Comparar variantes por WhatsApp";
    actions.append(compare);
  }
}

export function bindExportActions({ getState, getConfig, getSvg, getIncludePrompt, validate }) {
  ensureExportButtons();
  const pngBtn = document.querySelector("[data-export-png]");
  const waBtn = document.querySelector("[data-send-whatsapp]");
  const csvBtn = document.querySelector(".btn-csv");
  const compareBtn = document.querySelector(".btn-compare-wa");
  const status = document.querySelector("[data-send-status]");
  if (csvBtn) {
    csvBtn.hidden = !isWorkshopMode();
    csvBtn.style.display = isWorkshopMode() ? "" : "none";
  }

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  pngBtn?.addEventListener("click", async () => {
    const result = validate?.();
    if (result && !result.ok) {
      setStatus("Completa ancho, alto y fondo antes de descargar el PNG.");
      return;
    }
    const svg = getSvg();
    if (!svg) return;
    await exportSvgPng(svg, "crealo-ficha-taller.png", getState());
    setStatus("PNG descargado. Adjúntalo en WhatsApp junto con la foto del hueco.");
  });

  waBtn?.addEventListener("click", async () => {
    const originalLabel = waBtn.textContent;
    const originalDisabled = waBtn.disabled;
    const openWhatsapp = (message) => {
      const href = whatsappHref("34652391831", message) || `https://wa.me/34652391831?text=${encodeURIComponent(message || "")}`;
      window.open(href, "_blank", "noopener,noreferrer");
    };
    try {
      const result = validate?.();
      if (result && !result.ok) {
        setStatus("Completa las medidas antes de enviar la ficha.");
        document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
        return;
      }
      const config = getConfig();
      const state = getState();
      const contact = readLeadContact();
      let message = buildOrderMessage(state, config, getIncludePrompt());

      const honeypotFilled = Boolean(contact.website_url);
      if (honeypotFilled) {
        setStatus("No se pudo enviar la ficha.");
        return;
      }
      if (!contact.consentimiento_rgpd) {
        setStatus("Marca el consentimiento de privacidad antes de enviar la ficha.");
        document.querySelector("[name=consentimiento_rgpd]")?.focus();
        return;
      }
      const ordersPhone = config.brand?.whatsappOrdersE164 || config.brand?.whatsappPublicE164 || "34652391831";
      try {
        const lastSend = readStorageJson(sessionStorage, "crealo-last-whatsapp", null);
        const fingerprint = leadFingerprint(state, contact);
        if (lastSend?.fingerprint === fingerprint && Date.now() - Number(lastSend.at || 0) < 20000) {
          setStatus("La ficha ya se abrió hace un momento. Revisa WhatsApp.");
          return;
        }
        writeStorageJson(sessionStorage, "crealo-last-whatsapp", { fingerprint, at: Date.now() });
      } catch {
        /* sessionStorage puede estar bloqueado */
      }
      if (isSupabaseEnabled() && contact.consentimiento_rgpd) {
        const fingerprint = leadFingerprint(state, contact);
        const lastLead = readLastLead();
        const reuse =
          lastLead &&
          lastLead.fingerprint === fingerprint &&
          lastLead.leadId &&
          lastLead.codigoCorto &&
          Date.now() - Number(lastLead.at || 0) <= 120000;
        if (reuse) {
          message = `Ref. Taller: ${lastLead.codigoCorto}\n${message}\nFicha privada taller: ${window.location.origin}/taller.html#pedido=${lastLead.leadId}`;
        } else {
          waBtn.disabled = true;
          waBtn.textContent = "Preparando ficha de taller...";
          try {
            const cloud = await withTimeout(
              prepareCloudLead(state, config, getSvg(), contact, getIncludePrompt()),
              6500
            );
            writeLastLead({
              fingerprint,
              leadId: cloud.leadId,
              codigoCorto: cloud.codigoCorto,
              at: Date.now(),
            });
            message = `Ref. Taller: ${cloud.codigoCorto}\n${message}\nFicha privada taller: ${window.location.origin}/taller.html#pedido=${cloud.leadId}`;
          } catch {
            message = `${buildOrderMessage(state, config, getIncludePrompt())}\n${buildShareUrl(state)}`;
          }
        }
      }

      const href = whatsappHref(ordersPhone, message);
      if (!href) {
        setStatus("El WhatsApp de pedidos aún no está publicado.");
        return;
      }
      window.open(href, "_blank", "noopener,noreferrer");
      setStatus("Se abrió WhatsApp. Adjunta la foto original del hueco y, si puedes, el PNG del croquis.");
      showPostSendGuide();
    } catch {
      try {
        const state = getState();
        const config = getConfig();
        const message = `${buildOrderMessage(state, config, getIncludePrompt())}\n${buildShareUrl(state)}`;
        const fallbackPhone = getConfig()?.brand?.whatsappOrdersE164 || "34652391831";
        const fallbackHref = whatsappHref(fallbackPhone, message);
        if (fallbackHref) window.open(fallbackHref, "_blank", "noopener,noreferrer");
        else openWhatsapp(message);
        setStatus("Se abrió WhatsApp con la ficha. Adjunta la foto original del hueco y, si puedes, el PNG del croquis.");
      } catch {
        window.open("https://wa.me/34652391831", "_blank", "noopener,noreferrer");
      }
    } finally {
      waBtn.disabled = originalDisabled;
      waBtn.textContent = originalLabel;
    }
  });

  const syncCompare = () => {
    if (!compareBtn) return;
    compareBtn.hidden = savedVariants().length < 2;
  };
  syncCompare();
  const initial = validate?.();
  if (csvBtn) csvBtn.disabled = Boolean(initial && !initial.ok);

  csvBtn?.addEventListener("click", () => {
    const result = validate?.();
    if (result && !result.ok) {
      csvBtn.disabled = true;
      setStatus("Completa las medidas antes de descargar el pre-despiece.");
      return;
    }
    downloadCsv(getState());
    setStatus("CSV descargado. Ábrelo en Excel con separador punto y coma.");
    syncCompare();
  });

  compareBtn?.addEventListener("click", () => {
    const variants = savedVariants();
    if (variants.length < 2) {
      syncCompare();
      return;
    }
    const lines = ["Hola, quiero comparar estas variantes del mueble:", ""];
    variants.forEach((item, index) => {
      const state = item.state || {};
      lines.push(`Opción ${index + 1}: ${state.category || "mueble"} · ${state.width} × ${state.height} × ${state.depth} cm`);
      lines.push(item.url);
      lines.push("");
    });
    const href = whatsappHref(getConfig()?.brand?.whatsappOrdersE164 || "34652391831", lines.join("\n"));
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  });

  document.querySelector(".variants-bar")?.addEventListener("click", () => {
    window.setTimeout(syncCompare, 0);
  });
}
