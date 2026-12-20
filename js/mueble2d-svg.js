import { calculateCabinetMetrics, calculateWorkshopSpecs, doorLeafCount } from "./carpentry-validator.js";

const viewer = {
  mode: "interior",
  showScale: true,
  showGuides: true,
  host: null,
  state: null,
  disclaimer: "",
};

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function fmtDim(valCm, unit) {
  const value = Number(valCm) || 0;
  if (unit === "mm") return `${Math.round(value * 10)} mm`;
  return `${Number(value.toFixed(1))} cm`;
}

function wrapDisclaimer(text, maxChars = 52) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function bodyWSafe(boxW, t, bodies) {
  return Math.max(12, (boxW - 2 * t) / Math.max(1, bodies) - 12);
}

function hasValidMeasures(state) {
  return num(state?.width) >= 20 && num(state?.height) >= 20 && num(state?.depth) >= 15;
}

function hangerMarks(cx, cy) {
  return [-10, 0, 10]
    .map(
      (dx) =>
        `<path d="M${cx + dx} ${cy} v4 m-4 0 h8 l-2.2 7 h-3.6 z" fill="none" stroke="#3D5A45" stroke-width="0.9"/>`
    )
    .join("");
}

function humanSilhouette(x, floorY, scale, unit) {
  const h = 170 * scale;
  const head = 11 * scale;
  const top = floorY - h;
  return `
    <g opacity="0.42" stroke="#3D5A45" fill="none" stroke-width="1.4">
      <circle cx="${x}" cy="${top + head}" r="${head * 0.72}" />
      <path d="M${x} ${top + head * 1.7} v${h * 0.38} m0 0 l${-9 * scale} ${h * 0.28} m${9 * scale} ${-h * 0.28} l${9 * scale} ${h * 0.28}" />
      <path d="M${x - 12 * scale} ${top + h * 0.42} h${24 * scale}" />
    </g>
    <line x1="${x + 16}" y1="${top}" x2="${x + 16}" y2="${floorY}" stroke="#3D5A45" stroke-width="1"/>
    <text x="${x + 20}" y="${(top + floorY) / 2}" font-size="10" fill="#3D5A45">${fmtDim(170, unit)}</text>
  `;
}

function handleMark(tirador, lx, leafW, y, boxH, plinth) {
  if (tirador === "push") return "";
  if (tirador === "madera") {
    return `<rect x="${lx + leafW / 2 - 10}" y="${y + (boxH - plinth) * 0.46}" width="20" height="3.2" rx="1" fill="#9A5B25"/>`;
  }
  return `<line x1="${lx + leafW - 6}" y1="${y + boxH * 0.38}" x2="${lx + leafW - 6}" y2="${y + boxH * 0.52}" stroke="#231F1D" stroke-width="1.3"/>`;
}

export function renderFurnitureSvg(state, disclaimer) {
  const width = num(state.width, 0);
  const height = num(state.height, 0);
  const depth = num(state.depth, 0);

  if (!hasValidMeasures(state)) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" role="img" aria-label="Croquis pendiente de medidas">
  <rect width="360" height="220" fill="#FAF7F2"/>
  <text x="24" y="100" font-family="Georgia, serif" font-size="15" fill="#231F1D">Introduce ancho, alto y fondo</text>
  <text x="24" y="124" font-size="13" fill="#5c534c">para pintar el alzado y la mini-planta.</text>
</svg>`;
  }

  const bodies = Math.max(1, num(state.bodies ?? state.bays, 2));
  const shelves = Math.max(0, num(state.shelves, 0));
  const drawers = Math.max(0, num(state.drawers, 0));
  const rods = Math.max(0, num(state.rods ?? state.rails, 0));
  const doors = state.doors || "abatibles";
  const unit = state.unidadMedida === "mm" ? "mm" : "cm";
  const fill = state.finishHex || "#C89D6C";
  const fit = state.fit || "empotrado";
  const obstacles = state.obstacles || [];
  const metrics = calculateCabinetMetrics({ ...state, bodies });
  const thicknessMm = metrics.espesorMm;
  const thicknessCm = metrics.espesorCm;
  const leaves = Math.max(1, doorLeafCount({ ...state, bodies }));
  const leafCm = width / leaves;
  const frontsOpen = doors === "abatibles" || doors === "correderas" || doors === "mixto";
  const mode = frontsOpen ? viewer.mode : "interior";
  const showScale = viewer.showScale;
  const showGuides = viewer.showGuides && mode === "interior";
  const specs = calculateWorkshopSpecs({ ...state, bodies });
  const tirador = state.tirador || "unero";
  const altoMenor = num(state.altoMenor ?? state.heightMin, 0);
  const sloped = Boolean(state.techoInclinado || state.slopedCeiling || fit === "bajo-escalera");

  const figureSlot = showScale ? 52 : 0;
  const padX = 58 + figureSlot;
  const padY = 40;
  const elevW = 340;
  const elevH = 320;
  const scale = Math.min((elevW - 36) / width, (elevH - padY - 28) / Math.max(height, showScale ? 170 : height));
  const boxW = width * scale;
  const boxH = height * scale;
  const x = padX;
  const y = padY + (showScale ? Math.max(0, 170 * scale - boxH) : 0);
  const floorY = y + boxH;
  const t = Math.max(1.2, thicknessCm * scale);
  const plinth = 7 * scale;
  const joint = Math.max(0.8, 0.3 * scale);
  const fillerCm = fit === "empotrado" ? metrics.regletaPorLadoCm || 2.5 : 0;
  const filler = Math.max(fit === "empotrado" ? 1.2 : 0, fillerCm * scale);
  const usefulY = floorY + 16;
  const widthDimY = floorY + 36;
  const planTitleY = widthDimY + 28;

  let carcass = `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" fill="${fill}" fill-opacity="0.28" stroke="#231F1D" stroke-width="1.6"/>`;
  carcass += `<rect x="${x}" y="${floorY - plinth}" width="${boxW}" height="${plinth}" fill="#231F1D" fill-opacity="0.12" stroke="#231F1D" stroke-width="0.8"/>`;

  if (fit === "empotrado") {
    carcass = `
      <rect x="${x - filler}" y="${y}" width="${filler}" height="${boxH}" fill="url(#ajuste-hatch)" stroke="#9A5B25" stroke-opacity="0.45"/>
      <rect x="${x + boxW}" y="${y}" width="${filler}" height="${boxH}" fill="url(#ajuste-hatch)" stroke="#9A5B25" stroke-opacity="0.45"/>
      <text x="${x - 8}" y="${y - 6}" text-anchor="end" font-size="8" fill="#9A5B25">${fmtDim(fillerCm, unit)}</text>
      ${carcass}
    `;
  }

  if (sloped) {
    const dropCm = altoMenor > 0 && altoMenor < height ? height - altoMenor : height * 0.28;
    const drop = dropCm * scale;
    const x0 = x + boxW * (2 / 3);
    const minorLabel = altoMenor > 0 && altoMenor < height ? altoMenor : Math.round(height - dropCm);
    carcass += `
      <path d="M${x0} ${y} L${x + boxW} ${y + drop} L${x + boxW} ${y} Z" fill="#F2ECE1" stroke="#9A5B25" stroke-dasharray="3 3"/>
      <text x="${x + boxW - 4}" y="${y + drop + 12}" text-anchor="end" font-size="9" fill="#9A5B25">alto menor ${fmtDim(minorLabel, unit)}</text>
    `;
  }

  let drawing = "";
  if (mode === "interior") {
    drawing += `<rect x="${x + t}" y="${y + t}" width="${Math.max(0, boxW - 2 * t)}" height="${Math.max(0, boxH - plinth - 2 * t)}" fill="#FAF7F2" fill-opacity="0.55"/>`;
    const innerW = boxW - 2 * t;
    const bodyW = innerW / bodies;
    for (let i = 0; i <= bodies; i += 1) {
      const bx = x + t + bodyW * i;
      drawing += `<rect x="${bx - t / 2}" y="${y + t}" width="${t}" height="${Math.max(0, boxH - plinth - 2 * t)}" fill="#231F1D" fill-opacity="0.55"/>`;
    }
    for (let i = 0; i < bodies; i += 1) {
      const bx = x + t + bodyW * i;
      drawing += `<text x="${bx + bodyW / 2}" y="${usefulY}" text-anchor="middle" font-size="7" fill="#1C1917">${fmtDim(metrics.luzUtilCuerpoCm, unit)}</text>`;
      if (shelves > 0) {
        for (let s = 1; s <= shelves; s += 1) {
          const sy = y + t + ((boxH - plinth - 2 * t) * s) / (shelves + 1);
          drawing += `<rect x="${bx + 1}" y="${sy}" width="${Math.max(0, bodyW - 2)}" height="${Math.max(1.2, t * 0.7)}" fill="#3D5A45" fill-opacity="0.7"/>`;
        }
      }
      if (rods > 0 && i < rods) {
        const ry = y + t + (boxH - plinth) * 0.22;
        drawing += `<line x1="${bx + 6}" y1="${ry}" x2="${bx + bodyW - 6}" y2="${ry}" stroke="#9A5B25" stroke-width="2"/>`;
        drawing += hangerMarks(bx + bodyW / 2, ry);
      }
    }
    if (drawers > 0) {
      const drawerH = Math.min(20, (boxH - plinth) / (drawers + 3));
      for (let d = 0; d < drawers; d += 1) {
        const dy = floorY - plinth - drawerH * (d + 1) - 3;
        drawing += `<rect x="${x + t + 4}" y="${dy}" width="${boxW - 2 * t - 8}" height="${drawerH - 3}" fill="none" stroke="#231F1D"/>`;
        drawing += `<path d="M${x + boxW / 2 - 7} ${dy + 3} h14" stroke="#9A5B25" stroke-width="1.4"/>`;
      }
    }
    if (showGuides) {
      const guide = `fill="none" stroke="#3D5A45" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.45"`;
      const category = String(state.category || "").toLowerCase();
      if (category.includes("salón") || category.includes("tv")) {
        const tvW = width > 155 ? 145 : 123;
        const tvH = width > 155 ? 83 : 71;
        const gw = Math.min(boxW - 8, tvW * scale);
        const gh = Math.min(boxH - plinth - 8, tvH * scale);
        drawing += `<rect x="${x + (boxW - gw) / 2}" y="${y + 10}" width="${gw}" height="${gh}" ${guide}/>`;
      }
      if (rods > 0) {
        const hangH = height - 7 >= 130 ? 130 : height - 7 >= 100 ? 100 : 0;
        if (hangH) {
          const gw = Math.min(bodyWSafe(boxW, t, bodies), 46 * scale);
          const gh = hangH * scale;
          const ry = y + t + (boxH - plinth) * 0.22;
          drawing += `<rect x="${x + t + 8}" y="${ry + 8}" width="${gw}" height="${Math.min(gh, floorY - plinth - ry - 12)}" ${guide}/>`;
        }
      }
      if (shelves > 0) {
        const gapCm = (height - 7) / (shelves + 1);
        if (gapCm >= 32) {
          const aw = Math.min(32 * scale, Math.max(8, bodyW - 8));
          const ah = Math.min(24 * scale, gapCm * scale - 6);
          const sy = y + t + ((boxH - plinth - 2 * t) * 1) / (shelves + 1);
          drawing += `<rect x="${x + t + bodyW + 4}" y="${sy - ah - 2}" width="${aw}" height="${Math.max(6, ah)}" ${guide}/>`;
        }
      }
    }
  } else {
    const usefulH = Math.max(0, boxH - plinth);
    const usefulCm = Math.max(0, height - 7);
    const visibleDrawers = drawers > 0 && state.cajonesTipo === "vistos";
    const mixed = doors === "mixto";
    const drawerCapCm = mixed ? usefulCm * 0.42 : usefulCm * 0.5;
    const drawerStackCm = visibleDrawers ? Math.min(drawers * 20, drawerCapCm) : 0;
    const drawerStack = drawerStackCm * scale;
    const closedH = mixed ? usefulH * 0.42 : Math.max(0, usefulH - drawerStack);
    const closedTop = mixed ? floorY - plinth - closedH : y + joint;
    const doorBottom = floorY - plinth - drawerStack;

    if (mixed) {
      drawing += `<rect x="${x + t}" y="${y + t}" width="${Math.max(0, boxW - 2 * t)}" height="${Math.max(0, usefulH * 0.58 - t)}" fill="#FAF7F2" fill-opacity="0.55"/>`;
      const innerW = boxW - 2 * t;
      const bodyW = innerW / bodies;
      for (let i = 0; i <= bodies; i += 1) {
        const bx = x + t + bodyW * i;
        drawing += `<rect x="${bx - t / 2}" y="${y + t}" width="${t}" height="${Math.max(0, usefulH * 0.58 - t)}" fill="#231F1D" fill-opacity="0.55"/>`;
      }
      if (shelves > 0) {
        for (let i = 0; i < bodies; i += 1) {
          const bx = x + t + bodyW * i;
          for (let s = 1; s <= shelves; s += 1) {
            const sy = y + t + ((usefulH * 0.58 - t) * s) / (shelves + 1);
            drawing += `<rect x="${bx + 1}" y="${sy}" width="${Math.max(0, bodyW - 2)}" height="${Math.max(1.2, t * 0.7)}" fill="#3D5A45" fill-opacity="0.7"/>`;
          }
        }
      }
    }

    if (visibleDrawers) {
      const each = drawerStack / drawers;
      for (let d = 0; d < drawers; d += 1) {
        const dy = floorY - plinth - each * (d + 1);
        drawing += `<rect x="${x + joint}" y="${dy}" width="${boxW - 2 * joint}" height="${Math.max(2, each - 1)}" fill="${fill}" fill-opacity="0.9" stroke="#231F1D"/>`;
        drawing += handleMark(tirador, x + joint, boxW - 2 * joint, dy, each, 0);
      }
    }

    if (!(mixed && visibleDrawers)) {
      const leafTop = mixed ? closedTop : y + joint;
      const leafH = mixed ? closedH : Math.max(8, doorBottom - leafTop);
      if (!(visibleDrawers && leafH < 8)) {
        drawing += `<rect x="${x + joint}" y="${leafTop}" width="${boxW - 2 * joint}" height="${leafH}" fill="${fill}" fill-opacity="0.82" stroke="#231F1D" stroke-width="1.2"/>`;
        const leafW = (boxW - 2 * joint) / leaves;
        for (let i = 0; i < leaves; i += 1) {
          const lx = x + joint + leafW * i;
          drawing += `<rect x="${lx}" y="${leafTop}" width="${leafW}" height="${leafH}" fill="none" stroke="#231F1D" stroke-width="1"/>`;
          drawing += handleMark(tirador, lx, leafW, leafTop, leafH, 0);
          if (doors === "abatibles" || doors === "mixto") {
            const hingeLeft = i % 2 === 0;
            const hx = hingeLeft ? lx + 3 : lx + leafW - 3;
            const sx = hingeLeft ? lx + leafW - 4 : lx + 4;
            drawing += `<path d="M${sx} ${leafTop + leafH - 8} Q ${(lx + leafW / 2).toFixed(1)} ${leafTop + leafH * 0.45} ${hx} ${leafTop + 10}" fill="none" stroke="#9A5B25" stroke-dasharray="4 3"/>`;
          }
        }
      }
    }

    if (doors === "correderas") {
      const midY = y + (boxH - plinth) * 0.5;
      drawing += `<path d="M${x + 16} ${midY} h28 m-8 -5 l8 5 l-8 5" fill="none" stroke="#9A5B25" stroke-width="1.4"/>`;
      drawing += `<path d="M${x + boxW - 16} ${midY} h-28 m8 -5 l-8 5 l8 5" fill="none" stroke="#9A5B25" stroke-width="1.4"/>`;
    }
    if (height >= 240) {
      const altilloY = y + 45 * scale;
      drawing += `<line x1="${x + joint}" y1="${altilloY}" x2="${x + boxW - joint}" y2="${altilloY}" stroke="#231F1D" stroke-width="1.2"/>`;
      drawing += `<text x="${x + boxW + filler + 8}" y="${altilloY + 3}" font-size="8" fill="#3D5A45">altillo ${fmtDim(45, unit)}</text>`;
    }
  }

  const planY = Math.max(planTitleY, padY + (showScale ? 170 * scale : 0)) + 18;
  const planScale = Math.min(200 / width, 78 / depth);
  const planW = width * planScale;
  const planD = depth * planScale;
  const planX = padX;
  let plan = `<rect x="${planX}" y="${planY}" width="${planW}" height="${planD}" fill="${fill}" fill-opacity="0.35" stroke="#231F1D"/>`;

  if (obstacles.includes("rodapie")) {
    const notch = Math.max(4, 2.5 * planScale);
    plan += `<path d="M${planX} ${planY} h${notch} v${notch} h${-notch} z" fill="#FAF7F2" stroke="#9A5B25"/>`;
    plan += `<path d="M${planX + planW} ${planY} h${-notch} v${notch} h${notch} z" fill="#FAF7F2" stroke="#9A5B25"/>`;
  }

  let planNote = `fondo ${fmtDim(depth, unit)} · ${doors}`;
  if (doors === "abatibles" || doors === "mixto") {
    const leafPlan = planW / leaves;
    for (let i = 0; i < leaves; i += 1) {
      const hx = planX + leafPlan * i;
      const r = leafPlan;
      plan += `<path d="M${hx} ${planY + planD} A ${r} ${r} 0 0 1 ${hx + r} ${planY + planD - r}" fill="none" stroke="#9A5B25"/>`;
    }
    planNote = `apertura +${fmtDim(leafCm, unit)}`;
  } else if (doors === "correderas") {
    const rail = 8 * planScale;
    plan += `<line x1="${planX + 2}" y1="${planY + planD - rail}" x2="${planX + planW - 2}" y2="${planY + planD - rail}" stroke="#9A5B25"/>`;
    plan += `<line x1="${planX + 2}" y1="${planY + planD - rail / 2}" x2="${planX + planW - 2}" y2="${planY + planD - rail / 2}" stroke="#9A5B25"/>`;
    planNote = `carril interior ${fmtDim(8, unit)} · fondo ${fmtDim(depth, unit)}`;
  }

  if (drawers > 0) {
    const pull = 45 * planScale;
    plan += `<line x1="${planX}" y1="${planY + planD + 8}" x2="${planX + planW}" y2="${planY + planD + 8}" stroke="#9A5B25" stroke-dasharray="3 3"/>`;
    plan += `<line x1="${planX + planW / 2}" y1="${planY + planD}" x2="${planX + planW / 2}" y2="${planY + planD + pull}" stroke="#9A5B25" stroke-dasharray="3 3"/>`;
    planNote += ` · extracción +${fmtDim(45, unit)}`;
  }

  const legendX = x + boxW + filler + 16;
  const legend = [];
  if (mode === "interior") legend.push(`${thicknessMm} mm`);
  if (fillerCm) legend.push(`Regleta ${fmtDim(fillerCm, unit)}`);
  if (showGuides) {
    const category = String(state.category || "").toLowerCase();
    if (category.includes("salón") || category.includes("tv")) legend.push(width > 155 ? "Ref. TV 65" : "Ref. TV 55");
    if (rods > 0 && height - 7 >= 100) legend.push(height - 7 >= 130 ? "Ref. prenda 130" : "Ref. camisa 100");
    if (shelves > 0 && (height - 7) / (shelves + 1) >= 32) legend.push(`Ref. A4 ${fmtDim(32, unit)}`);
  }
  const vbW = Math.max(480, legendX + 108);
  const planNoteY = planY + planD + (drawers > 0 ? Math.max(62, 45 * planScale + 18) : 20);
  const cartelaTop = planNoteY + 22;
  const fecha = new Date().toLocaleDateString("es-ES");
  const altoTxt = sloped && altoMenor ? `${fmtDim(height, unit)}/${fmtDim(altoMenor, unit)}` : fmtDim(height, unit);
  const acabado = state.bicolor
    ? `${state.finishName || "acabado"} / interior ${state.acabadoInteriorName || state.acabadoInterior || ""}`
    : state.finishName || "acabado pendiente";
  const cartela = [
    state.category || "Mueble",
    `${fmtDim(width, unit)} × ${altoTxt} × ${fmtDim(depth, unit)}`,
    acabado,
    fecha,
  ];
  const disclaimerLines = wrapDisclaimer(disclaimer, 46);
  const vbH = cartelaTop + cartela.length * 14 + disclaimerLines.length * 13 + 16;

  const figure = showScale ? humanSilhouette(28, floorY, scale, unit) : "";
  const title = mode === "frentes" ? "Alzado · frentes" : "Alzado · interior";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" role="img" aria-label="Croquis 2D del mueble">
  <defs>
    <pattern id="ajuste-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="#9A5B25" stroke-opacity="0.25" stroke-width="1.4"/>
    </pattern>
  </defs>
  <rect width="${vbW}" height="${vbH}" fill="#FAF7F2"/>
  <text x="20" y="22" font-family="Georgia, serif" font-size="13" fill="#231F1D">${title}</text>
  ${figure}
  ${carcass}
  ${drawing}
  <text x="${x + boxW / 2}" y="${widthDimY}" text-anchor="middle" font-size="12" fill="#1C1917">${fmtDim(width, unit)}</text>
  <text x="${x - 10}" y="${y + boxH / 2}" text-anchor="end" font-size="12" fill="#1C1917">${fmtDim(height, unit)}</text>
  ${legend.map((line, index) => `<text x="${legendX}" y="${y + 14 + index * 13}" font-size="8" fill="#3D5A45">${escapeXml(line)}</text>`).join("")}
  <text x="20" y="${planY - 14}" font-family="Georgia, serif" font-size="13" fill="#231F1D">Mini-planta · fondo y apertura</text>
  ${plan}
  <text x="${planX + planW / 2}" y="${planNoteY}" text-anchor="middle" font-size="12" fill="#1C1917">${escapeXml(planNote)}</text>
  ${cartela
    .map(
      (line, index) =>
        `<text x="20" y="${cartelaTop + index * 14}" font-size="11" fill="#231F1D">${escapeXml(line)}</text>`
    )
    .join("")}
  ${disclaimerLines
    .map(
      (line, index) =>
        `<text x="20" y="${cartelaTop + cartela.length * 14 + 4 + index * 13}" font-size="9" fill="#5c534c">${escapeXml(line)}</text>`
    )
    .join("")}
</svg>`;
}

function toolbarMarkup(state) {
  const frontsDisabled = !["abatibles", "correderas", "mixto"].includes(state?.doors || "abatibles");
  if (frontsDisabled) viewer.mode = "interior";
  const interiorActive = viewer.mode === "interior" ? " is-active" : "";
  const frontsActive = viewer.mode === "frentes" ? " is-active" : "";
  const scaleActive = viewer.showScale && hasValidMeasures(state) ? " is-active" : "";
  const guidesOn = viewer.mode !== "frentes" && viewer.showGuides;
  const guidesActive = guidesOn ? " is-active" : "";
  return `<div class="cad-toolbar" role="toolbar" aria-label="Vistas del croquis">
    <button type="button" class="cad-toolbar__btn${interiorActive}" data-cad-mode="interior">Interior</button>
    <button type="button" class="cad-toolbar__btn${frontsActive}" data-cad-mode="frentes" ${frontsDisabled ? "disabled" : ""}>Frentes</button>
    <button type="button" class="cad-toolbar__btn cad-toolbar__scale${scaleActive}" data-cad-scale aria-pressed="${viewer.showScale && hasValidMeasures(state)}">Escala 1,70 m</button>
    <button type="button" class="cad-toolbar__btn${guidesActive}" data-cad-guides aria-pressed="${guidesOn}" ${viewer.mode === "frentes" ? "disabled" : ""}>Objetos guía</button>
  </div>`;
}

function bindToolbar(host) {
  host.querySelectorAll("[data-cad-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      viewer.mode = btn.getAttribute("data-cad-mode");
      if (viewer.mode === "frentes") viewer.showGuides = false;
      if (viewer.mode === "interior") viewer.showGuides = true;
      paint(host, viewer.state, viewer.disclaimer);
    });
  });
  host.querySelector("[data-cad-scale]")?.addEventListener("click", () => {
    viewer.showScale = !viewer.showScale;
    paint(host, viewer.state, viewer.disclaimer);
  });
  host.querySelector("[data-cad-guides]")?.addEventListener("click", () => {
    if (viewer.mode === "frentes") return;
    viewer.showGuides = !viewer.showGuides;
    paint(host, viewer.state, viewer.disclaimer);
  });
}

function paint(host, state, disclaimer) {
  const svg = renderFurnitureSvg(state, disclaimer);
  host.innerHTML = toolbarMarkup(state) + svg.replace(/^<\?xml[^>]*>/, "");
  bindToolbar(host);
  return svg;
}

export function mountSvg(host, state, disclaimer) {
  if (!host) return "";
  viewer.host = host;
  viewer.state = state;
  viewer.disclaimer = disclaimer;
  if (hasValidMeasures(state) && viewer.showScale == null) viewer.showScale = true;
  return paint(host, state, disclaimer);
}
