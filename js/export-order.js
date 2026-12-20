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

export function buildOrderMessage(state, config, includePrompt) {
  const obstacles = (state.obstacles || []).join(", ") || "ninguno indicado";
  const lines = [
    `Hola, vengo de la web de ${config.brand.name} y quiero enviar una ficha preliminar de mueble a medida.`,
    "",
    `Tipología: ${state.category}`,
    `Encaje: ${state.fit}`,
    `Medidas (cm): ${state.width} × ${state.height} × ${state.depth}`,
    `Obstáculos: ${obstacles}`,
    `Cuerpos: ${state.bodies} · Baldas: ${state.shelves} · Cajones: ${state.drawers} · Barras: ${state.rods}`,
    `Puertas: ${state.doors}`,
    `Acabado: ${state.finishName || state.finish}`,
    "",
    "Adjunta la foto original del hueco.",
    config.legalDisclaimerPlano,
  ];

  if (includePrompt) {
    lines.push(
      "",
      "--- PROMPT IA ---",
      `Describe un mueble de carpintería a medida: ${state.category}, encaje ${state.fit}, ${state.width}x${state.height}x${state.depth} cm, ${state.bodies} cuerpos, ${state.shelves} baldas, ${state.drawers} cajones, ${state.rods} barras, puertas ${state.doors}, acabado ${state.finishName || state.finish}. Croquis orientativo, no plano de fabricación.`
    );
  }

  return lines.join("\n");
}

export async function exportSvgPng(svgMarkup, filename = "crealo-croquis.png") {
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = "async";

  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
    image.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1040;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FAF7F2";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);

  const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(png);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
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
    await exportSvgPng(svg);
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
    const href = whatsappHref(
      config.brand.whatsappOrdersE164,
      buildOrderMessage(state, config, getIncludePrompt())
    );
    if (!href) {
      waBtn.setAttribute("disabled", "true");
      setStatus("El WhatsApp de pedidos aún no está publicado.");
      return;
    }
    window.open(href, "_blank", "noopener,noreferrer");
    setStatus("Se abrió WhatsApp. Adjunta la foto original del hueco y, si puedes, el PNG del croquis.");
  });
}
