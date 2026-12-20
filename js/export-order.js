import { calculateCabinetMetrics } from "./carpentry-validator.js";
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

function tiradorLabel(id) {
  if (id === "push") return "Apertura Push limpia";
  if (id === "madera") return "Tirador lineal en madera";
  if (id === "unero") return "Uñero fresado integrado";
  return "sin tirador";
}

export function buildOrderMessage(state, config, includePrompt) {
  const obstacles = (state.obstacles || []).join(", ") || "ninguno indicado";
  const despiece = state.despiece || computeDespiece(state);
  const medidas =
    state.techoInclinado && state.altoMenor
      ? `${state.width} × ${state.height}/${state.altoMenor} × ${state.depth}`
      : `${state.width} × ${state.height} × ${state.depth}`;
  const acabado = state.bicolor
    ? `${state.finishName || state.finish} · interior ${state.acabadoInteriorName || state.acabadoInterior}`
    : state.finishName || state.finish;
  const lines = [
    `Hola, vengo de la web de ${config.brand.name} y quiero enviar una ficha preliminar de mueble a medida.`,
    "",
    `Tipología: ${state.category}`,
    `Encaje: ${state.fit}`,
    `Medidas (cm): ${medidas}`,
    despiece.line,
    `Obstáculos: ${obstacles}`,
    `Cuerpos: ${state.bodies} · Baldas: ${state.shelves} · Cajones: ${state.drawers} · Barras: ${state.rods}`,
    `Puertas: ${state.doors}`,
    `Acabado: ${acabado}`,
    `Tirador: ${tiradorLabel(state.tirador)}`,
    "",
    "Adjunta la lámina PNG y, si quieres una recreación con IA, la foto original del hueco.",
    `Abrir diseño editable: ${buildShareUrl(state)}`,
    config.legalDisclaimerPlano,
  ];

  if (includePrompt) {
    lines.push(
      "",
      "--- PROMPT IA (EBANISTERÍA) ---",
      `Recreación fotorrealista del mueble sobre la foto real del hueco, respetando perspectiva, luz, suelo y paredes. ${state.category}, encaje ${state.fit}, medidas ${medidas} cm, ${despiece.line}. Acabado exterior ${state.finishName || state.finish}${state.bicolor ? `, interior ${state.acabadoInteriorName || state.acabadoInterior}` : ""}. Tirador: ${tiradorLabel(state.tirador)}. Puertas ${state.doors}. Croquis orientativo, no plano de fabricación.`
    );
  }

  return lines.join("\n");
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
    state ? `Tirador: ${tiradorLabel(state.tirador)}` : "",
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

export function bindExportActions({ getState, getConfig, getSvg, getIncludePrompt, validate }) {
  const pngBtn = document.querySelector("[data-export-png]");
  const waBtn = document.querySelector("[data-send-whatsapp]");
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
}
