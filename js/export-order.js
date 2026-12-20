import { calculateCabinetMetrics, calculateWorkshopSpecs } from "./carpentry-validator.js";
import { buildShareUrl, computeDespiece } from "./configurator.js";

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

export async function exportSvgPng(svgMarkup, filename = "crealo-ficha-taller.png", state = null) {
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

function savedVariants() {
  try {
    const data = JSON.parse(localStorage.getItem("crealo-saved-variants") || "{}") || {};
    return ["A", "B", "C"].map((slot) => data[slot]).filter((item) => item?.url);
  } catch {
    return [];
  }
}

function ensureExportButtons() {
  const actions = document.querySelector(".viewer-actions");
  if (!actions) return;
  if (!actions.querySelector(".btn-csv")) {
    const csv = document.createElement("button");
    csv.type = "button";
    csv.className = "btn btn--ghost btn-csv";
    csv.textContent = "Pre-despiece taller (.csv)";
    actions.append(csv);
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

  waBtn?.addEventListener("click", () => {
    const result = validate?.();
    if (result && !result.ok) {
      setStatus("Completa las medidas antes de enviar la ficha.");
      document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const config = getConfig();
    const state = getState();
    const href = whatsappHref("34652391831", buildOrderMessage(state, config, getIncludePrompt()));
    if (!href) {
      waBtn.setAttribute("disabled", "true");
      setStatus("El WhatsApp de pedidos aún no está publicado.");
      return;
    }
    window.open(href, "_blank", "noopener,noreferrer");
    setStatus("Se abrió WhatsApp. Adjunta la foto original del hueco y, si puedes, el PNG del croquis.");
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
    const href = whatsappHref("34652391831", lines.join("\n"));
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  });

  document.querySelector(".variants-bar")?.addEventListener("click", () => {
    window.setTimeout(syncCompare, 0);
  });
}
