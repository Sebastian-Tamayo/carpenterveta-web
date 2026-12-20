const LIMITS = {
  shelfSpanCm: 95,
  thicknessStdMm: 19,
  thicknessHeavyMm: 30,
};

const MIN_DEPTH = {
  "Armarios empotrados y vestidores": 55,
  "Librerías y estanterías de pared a pared": 28,
  "Muebles de salón y paneles TV": 35,
  "Armarios bajo escalera y buhardillas": 40,
  "Mesas macizas y escritorios a medida": 50,
  "Aparadores, recibidores y cabeceros": 35,
};

export function minUsefulDepthCm(category) {
  return MIN_DEPTH[category] ?? 30;
}

export function shelfSpanCm(width, bodies) {
  const count = Math.max(1, Number(bodies) || 1);
  return Number(width) / count;
}

export function recommendedThicknessMm(state) {
  const span = shelfSpanCm(state.width, state.bodies);
  const isTable = state.category === "Mesas macizas y escritorios a medida";
  if (isTable || span > 80) return LIMITS.thicknessHeavyMm;
  return LIMITS.thicknessStdMm;
}

export function validateDraft(state) {
  const errors = [];
  const warnings = [];

  const width = Number(state.width);
  const height = Number(state.height);
  const depth = Number(state.depth);

  if (!state.category) errors.push("Elige un tipo de mueble.");
  if (!width || !height || !depth) {
    errors.push("Indica ancho, alto y fondo en centímetros.");
  } else {
    if (width < 20 || height < 20 || depth < 15) {
      errors.push("Las medidas mínimas orientativas son 20 × 20 × 15 cm.");
    }
  }

  const span = width ? shelfSpanCm(width, state.bodies) : 0;
  if (width && Number(state.shelves) > 0 && span > LIMITS.shelfSpanCm) {
    warnings.push(
      `Luz de balda ${span.toFixed(1)} cm: por encima de 95 cm hay riesgo de pandeo. Añade un cuerpo o reduce el vano.`
    );
  }

  const minDepth = minUsefulDepthCm(state.category);
  if (depth && depth < minDepth) {
    warnings.push(
      `Fondo útil mínimo orientativo para esta tipología: ${minDepth} cm. El valor indicado es ${depth} cm.`
    );
  }

  const thicknessMm = recommendedThicknessMm(state);
  warnings.push(
    `Espesor de tablero orientativo: ${thicknessMm} mm (el taller usa 19 mm o 30 mm según vano y uso).`
  );

  if (state.obstacles?.includes("rodapie") && state.fit === "empotrado") {
    warnings.push("Hay rodapié: el taller comprobará el retranqueo en la medición.");
  }
  if (state.obstacles?.includes("enchufes")) {
    warnings.push("Hay enchufes en el hueco: se marcarán en la visita técnica.");
  }
  if (state.obstacles?.includes("vigas")) {
    warnings.push("Hay vigas: el croquis no resuelve el recorte; lo define la medición.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    spanCm: span,
    minDepthCm: minDepth,
    thicknessMm,
  };
}

export { LIMITS };
