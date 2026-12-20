function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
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
  return lines.slice(0, 3);
}

export function renderFurnitureSvg(state, disclaimer) {
  const width = num(state.width, 0);
  const height = num(state.height, 0);
  const depth = num(state.depth, 0);

  if (width < 20 || height < 20 || depth < 15) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" role="img" aria-label="Croquis pendiente de medidas">
  <rect width="360" height="220" fill="#FAF7F2"/>
  <text x="24" y="100" font-family="Georgia, serif" font-size="15" fill="#231F1D">Introduce ancho, alto y fondo</text>
  <text x="24" y="124" font-size="13" fill="#5c534c">para pintar el alzado y la mini-planta.</text>
</svg>`;
  }

  const bodies = Math.max(1, num(state.bodies, 2));
  const shelves = Math.max(0, num(state.shelves, 0));
  const drawers = Math.max(0, num(state.drawers, 0));
  const rods = Math.max(0, num(state.rods, 0));
  const doors = state.doors || "abatibles";
  const fill = state.finishHex || "#C89D6C";

  const padX = 58;
  const padY = 40;
  const elevW = 340;
  const elevH = 320;
  const scale = Math.min((elevW - padX - 24) / width, (elevH - padY - 28) / height);
  const boxW = width * scale;
  const boxH = height * scale;
  const x = padX;
  const y = padY;

  const bodyW = boxW / bodies;
  let interior = "";

  for (let i = 1; i < bodies; i += 1) {
    const bx = x + bodyW * i;
    interior += `<line x1="${bx}" y1="${y}" x2="${bx}" y2="${y + boxH}" stroke="#231F1D" stroke-width="1.4" />`;
  }

  if (shelves > 0) {
    for (let s = 1; s <= shelves; s += 1) {
      const sy = y + (boxH * s) / (shelves + 1);
      interior += `<line x1="${x + 3}" y1="${sy}" x2="${x + boxW - 3}" y2="${sy}" stroke="#3D5A45" stroke-width="1.2" />`;
    }
  }

  if (rods > 0) {
    const ry = y + boxH * 0.28;
    interior += `<line x1="${x + 10}" y1="${ry}" x2="${x + boxW - 10}" y2="${ry}" stroke="#9A5B25" stroke-width="2.4" />`;
  }

  if (drawers > 0) {
    const drawerH = Math.min(22, boxH / (drawers + 2));
    for (let d = 0; d < drawers; d += 1) {
      const dy = y + boxH - drawerH * (d + 1) - 4;
      interior += `<rect x="${x + 6}" y="${dy}" width="${boxW - 12}" height="${drawerH - 3}" fill="none" stroke="#231F1D" />`;
    }
  }

  let doorMarks = "";
  if (doors === "abatibles") {
    doorMarks = `<path d="M${x + 8} ${y + boxH - 8} Q ${x + boxW * 0.35} ${y + boxH * 0.55} ${x + boxW * 0.48} ${y + 12}" fill="none" stroke="#9A5B25" stroke-dasharray="3 3" />`;
  } else if (doors === "correderas") {
    doorMarks = `<line x1="${x + boxW * 0.5}" y1="${y + 6}" x2="${x + boxW * 0.5}" y2="${y + boxH - 6}" stroke="#9A5B25" stroke-width="2" />`;
  }

  const planY = elevH + 28;
  const planScale = Math.min(180 / width, 70 / depth);
  const planW = width * planScale;
  const planD = depth * planScale;
  const planX = padX;

  let swing = "";
  if (doors === "abatibles") {
    swing = `<path d="M${planX} ${planY + planD} A ${planD} ${planD} 0 0 1 ${planX + planD} ${planY}" fill="none" stroke="#9A5B25" />`;
  } else if (doors === "correderas") {
    swing = `<line x1="${planX}" y1="${planY + planD + 6}" x2="${planX + planW}" y2="${planY + planD + 6}" stroke="#9A5B25" />`;
  }

  const disclaimerLines = wrapDisclaimer(disclaimer)
    .map(
      (line, index) =>
        `<text x="20" y="${498 + index * 12}" font-size="9" fill="#5c534c">${escapeXml(line)}</text>`
    )
    .join("");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 540" role="img" aria-label="Croquis 2D del mueble">
  <rect width="380" height="540" fill="#FAF7F2"/>
  <text x="20" y="22" font-family="Georgia, serif" font-size="13" fill="#231F1D">Alzado frontal acotado</text>
  <rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" fill="${fill}" fill-opacity="0.55" stroke="#231F1D" stroke-width="2"/>
  ${interior}
  ${doorMarks}
  <text x="${x + boxW / 2}" y="${y + boxH + 18}" text-anchor="middle" font-size="12" fill="#1C1917">${width} cm</text>
  <text x="${x - 8}" y="${y + boxH / 2}" text-anchor="end" font-size="12" fill="#1C1917">${height} cm</text>
  <text x="20" y="${planY - 8}" font-family="Georgia, serif" font-size="13" fill="#231F1D">Mini-planta · fondo y apertura</text>
  <rect x="${planX}" y="${planY}" width="${planW}" height="${planD}" fill="${fill}" fill-opacity="0.4" stroke="#231F1D"/>
  ${swing}
  <text x="${planX + planW / 2}" y="${planY + planD + 20}" text-anchor="middle" font-size="12" fill="#1C1917">fondo ${depth} cm · ${doors}</text>
  ${disclaimerLines}
</svg>`;

  return svg;
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function mountSvg(host, state, disclaimer) {
  if (!host) return "";
  const svg = renderFurnitureSvg(state, disclaimer);
  host.innerHTML = svg.replace(/^<\?xml[^>]*>/, "");
  return svg;
}
