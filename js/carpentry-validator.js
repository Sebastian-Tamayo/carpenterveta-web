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

const WARDROBE_CATEGORIES = [
  "Armarios empotrados y vestidores",
  "Armarios bajo escalera y buhardillas",
];

export function minUsefulDepthCm(category) {
  return MIN_DEPTH[category] ?? 30;
}

export function shelfSpanCm(width, bodies) {
  const count = Math.max(1, Number(bodies) || 1);
  return Number(width) / count;
}

function isLibraryOrTable(category) {
  const value = String(category || "").toLowerCase();
  return value.includes("librer") || value.includes("mesa") || value.includes("escritorio") || value === "libreria" || value === "mesa";
}

export function calculateCabinetMetrics(state) {
  const ancho = Number(state.width) || 0;
  const cuerpos = Math.max(1, Number(state.bodies ?? state.bays) || 1);
  const encaje = state.fit || state.encaje || "empotrado";
  const regletasCm = encaje === "empotrado" ? 5.0 : 0;
  const vanoMedio = ancho / cuerpos;
  const espesorCm = vanoMedio > 95 || isLibraryOrTable(state.category) ? 3.0 : 1.9;
  const luzUtilCuerpoCm = Number(((ancho - regletasCm - (cuerpos + 1) * espesorCm) / cuerpos).toFixed(1));
  return {
    regletasCm,
    espesorCm,
    espesorMm: Math.round(espesorCm * 10),
    luzUtilCuerpoCm,
  };
}

export function recommendedThicknessMm(state) {
  return calculateCabinetMetrics(state).espesorMm;
}

export function doorLeafCount(state) {
  const bodies = Math.max(1, Number(state.bodies ?? state.bays) || 1);
  if (state.doors === "correderas") return Math.max(2, bodies);
  return bodies;
}

export function validateDraft(state) {
  const errors = [];
  const warnings = [];

  const width = Number(state.width);
  const height = Number(state.height);
  const depth = Number(state.depth);
  const metrics = calculateCabinetMetrics(state);

  if (!state.category) errors.push("Elige un tipo de mueble.");
  if (!width || !height || !depth) {
    errors.push("Indica ancho, alto y fondo en centímetros.");
  } else {
    if (width < 20 || height < 20 || depth < 15) {
      errors.push("Las medidas mínimas orientativas son 20 × 20 × 15 cm.");
    }
  }

  const span = width ? shelfSpanCm(width, state.bodies ?? state.bays) : 0;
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

  warnings.push(
    `Espesor de tablero orientativo: ${metrics.espesorMm} mm (el taller usa 19 mm o 30 mm según vano y uso).`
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

  if (width && height && depth && metrics.luzUtilCuerpoCm < 24) {
    errors.push(
      `Cuerpos demasiado estrechos: la luz útil es ${metrics.luzUtilCuerpoCm} cm. Reduce el número de columnas.`
    );
  }

  const altoMenor = Number(state.altoMenor ?? state.heightMin);
  if (state.techoInclinado || state.slopedCeiling) {
    if (state.altoMenor || state.heightMin) {
      if (altoMenor >= height || altoMenor < 40) {
        errors.push("El alto menor del techo inclinado debe ser inferior al alto y de al menos 40 cm.");
      }
    }
  }

  const rods = Number(state.rods ?? state.rails) || 0;
  const slidingTight =
    state.doors === "correderas" &&
    depth &&
    depth < 62 &&
    (WARDROBE_CATEGORIES.includes(state.category) || rods > 0);
  if (slidingTight) {
    warnings.push(
      "Puertas correderas con fondo justo: el doble carril consume 7-8 cm. Conviene un fondo total de 62-65 cm o pasar a puertas abatibles para que las perchas no rocen."
    );
  }

  if (state.doors === "abatibles" && width) {
    const leafCm = width / doorLeafCount(state);
    if (leafCm > 60) {
      warnings.push(
        `Ancho de hoja abatible ${leafCm.toFixed(1)} cm: supera 60 cm. Añade una hoja más (óptimo 45-55 cm por puerta) para proteger bisagras y reducir el radio de paso.`
      );
    }
  }

  if (Number(state.drawers) > 0 && depth && depth < 35) {
    warnings.push("Fondo justo para guías de cajón: con menos de 35 cm el cajón queda corto.");
  }

  if (height && height > 235) {
    warnings.push(
      "Altura elevada: conviene dividir con maletero o altillo superior, o montar 4-5 bisagras por hoja, para evitar alabeo y facilitar el acceso a la vivienda."
    );
  }

  const needsCableNote =
    state.category === "Muebles de salón y paneles TV" ||
    state.category === "Mesas macizas y escritorios a medida" ||
    state.obstacles?.includes("enchufes");
  if (needsCableNote) {
    warnings.push(
      "Electrificación: en la medición de taller se define la posición exacta de pasacables fresados y registros traseros."
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    spanCm: span,
    minDepthCm: minDepth,
    thicknessMm: metrics.espesorMm,
    metrics,
  };
}

export { LIMITS };
