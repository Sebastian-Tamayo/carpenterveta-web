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

function allowedRegletaSideCm(value) {
  const side = Number(value);
  return side === 2 || side === 2.5 || side === 3 ? side : 2.5;
}

export function calculateCabinetMetrics(state) {
  const ancho = Number(state.width) || 0;
  const cuerpos = Math.max(1, Number(state.bodies ?? state.bays ?? state.cuerpos) || 1);
  const encaje = state.fit || state.encaje || "empotrado";
  const regletaPorLadoCm = encaje === "empotrado" ? allowedRegletaSideCm(state.regletaSideCm) : 0;
  const regletasCm = regletaPorLadoCm * 2;
  const vanoMedio = ancho / cuerpos;
  const espesorCm = vanoMedio > 95 || isLibraryOrTable(state.category) ? 3.0 : 1.9;
  const luzUtilCuerpoCm = Number(((ancho - regletasCm - (cuerpos + 1) * espesorCm) / cuerpos).toFixed(1));
  return {
    regletaPorLadoCm,
    regletasCm,
    vanoMedio,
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
  if (state.doors === "abierto") return 0;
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
  const pasoLateral = Boolean(state.obstaculoPaso || state.obstacles?.includes("obstaculoPaso"));
  if (
    pasoLateral &&
    (state.doors === "abatibles" || state.doors === "mixto" || Number(state.drawers) > 0)
  ) {
    warnings.push(
      "Hay una puerta, ventana o radiador muy pegado al lateral: conviene prever una regleta lateral ampliada (4–6 cm) en el costado colindante, o valorar puertas correderas, para que las hojas y cajones abran libres sin tropezar con marcos de puerta, manillas de ventana o radiadores."
    );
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

  const rodsForSlide = Number(state.rods ?? state.rails) || 0;
  const slidingTight =
    state.doors === "correderas" &&
    depth &&
    depth < 62 &&
    (WARDROBE_CATEGORIES.includes(state.category) || rodsForSlide > 0);
  if (slidingTight) {
    warnings.push(
      "Puertas correderas con fondo justo: el doble carril consume 7-8 cm. Conviene un fondo total de 62-65 cm o pasar a puertas abatibles para que las perchas no rocen."
    );
  }

  if ((state.doors === "abatibles" || state.doors === "mixto") && width) {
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

  calculateWorkshopSpecs(state).avisos.forEach((text) => {
    if (!warnings.includes(text)) warnings.push(text);
  });

  const cuerpos = Math.max(1, Number(state.bodies ?? state.bays ?? state.cuerpos) || 1);
  const rods = Number(state.rods ?? state.rails) || 0;
  const quickFixes = [];
  if (width && metrics.vanoMedio > 95) {
    quickFixes.push({
      id: "add-bay",
      label: "Añadir 1 cuerpo divisor",
      patch: { cuerpos: cuerpos + 1 },
    });
  }
  if (rods > 0 && (state.doors === "abatibles" || state.doors === "mixto") && depth && depth < 55) {
    quickFixes.push({
      id: "fix-depth-55",
      label: "Ajustar fondo a 55 cm",
      patch: { fondo: 55 },
    });
  }
  if (rods > 0 && state.doors === "correderas" && depth && depth < 62) {
    quickFixes.push({
      id: "fix-depth-62",
      label: "Ajustar fondo a 62 cm",
      patch: { fondo: 62 },
    });
  }
  if (width && metrics.luzUtilCuerpoCm < 24 && cuerpos > 1) {
    const cuerposMaxViables = Math.max(1, Math.floor((width - metrics.regletasCm - 1.9) / 26));
    quickFixes.push({
      id: "fix-bays",
      label: `Ajustar a ${cuerposMaxViables} cuerpo(s)`,
      patch: { cuerpos: cuerposMaxViables },
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    spanCm: span,
    minDepthCm: minDepth,
    thicknessMm: metrics.espesorMm,
    metrics,
    quickFixes,
  };
}

function bodyCount(state) {
  return Math.max(1, Number(state.cuerpos || state.bodies || state.bays || 1));
}

export function calculateWorkshopSpecs(state) {
  const metrics = calculateCabinetMetrics({ ...state, bodies: bodyCount(state) });
  const ancho = Number(state.width) || 0;
  const alto = Number(state.height) || 0;
  const fondo = Number(state.depth) || 0;
  const numCuerpos = bodyCount(state);
  const baldas = Math.max(0, Number(state.baldas || state.shelves || 0));
  const barras = Math.max(0, Number(state.barras || state.rods || state.rails || 0));
  const doors = state.doors || "abatibles";
  const currentLeaves = Number(state.numHojas || state.hojas) || 0;
  const numHojas =
    doors === "abatibles" || doors === "mixto"
      ? Math.max(1, currentLeaves || Math.round(ancho / 50) || 1)
      : doors === "correderas"
        ? Math.max(2, currentLeaves || bodyCount(state))
        : 0;
  const altoHoja = Math.max(40, alto - 7);
  const bisagrasPorHoja = altoHoja <= 100 ? 2 : altoHoja <= 165 ? 3 : altoHoja <= 220 ? 4 : 5;
  const totalBisagras = doors === "abatibles" || doors === "mixto" ? numHojas * bisagrasPorHoja : 0;
  const guiasCajon = Math.max(0, Number(state.cajones || state.drawers || 0));
  const traseraMm = 8;
  const prendasColgadasAprox = barras > 0 ? Math.round(barras * metrics.luzUtilCuerpoCm * 0.32) : 0;
  const librosLinealesAprox = baldas > 0 ? Math.round(((baldas * metrics.luzUtilCuerpoCm) / 100) * 28) : 0;
  const espesorMm = metrics.espesorMm;
  const cutlistRows = [
    { pieza: "Costados exteriores", cantidad: 2, largoCm: alto, anchoCm: fondo, espesorMm, notas: "Laterales del mueble" },
    {
      pieza: "Divisorias interiores",
      cantidad: Math.max(0, numCuerpos - 1),
      largoCm: Number((alto - 7 - 2 * metrics.espesorCm).toFixed(1)),
      anchoCm: Number((fondo - 2).toFixed(1)),
      espesorMm,
      notas: "Entre cuerpos",
    },
    {
      pieza: "Tapas y bases por cuerpo",
      cantidad: numCuerpos * 2,
      largoCm: metrics.luzUtilCuerpoCm,
      anchoCm: fondo,
      espesorMm,
      notas: "Tapa y base de cada cuerpo",
    },
    {
      pieza: "Baldas regulables",
      cantidad: baldas,
      largoCm: Number((metrics.luzUtilCuerpoCm - 0.2).toFixed(1)),
      anchoCm: Number((fondo - 4).toFixed(1)),
      espesorMm,
      notas: "Holgura de regulación",
    },
  ];
  if (guiasCajon > 0) {
    cutlistRows.push({
      pieza: "Frentes de cajón",
      cantidad: guiasCajon,
      largoCm: metrics.luzUtilCuerpoCm,
      anchoCm: 18,
      espesorMm,
      notas: "Alto orientativo de frente",
    });
  }
  if (doors !== "abierto" && numHojas > 0) {
    cutlistRows.push({
      pieza: "Hojas de frente",
      cantidad: numHojas,
      largoCm: altoHoja,
      anchoCm: Number((ancho / numHojas).toFixed(1)),
      espesorMm,
      notas: doors === "correderas" ? "Hoja corredera" : doors === "mixto" ? "Hoja mixta inferior" : "Hoja abatible",
    });
  }
  cutlistRows.push(
    {
      pieza: "Zócalo frontal",
      cantidad: 1,
      largoCm: Number((ancho - metrics.regletasCm).toFixed(1)),
      anchoCm: 7,
      espesorMm,
      notas: "Zócalo de 7 cm",
    },
    {
      pieza: "Trasera rígida",
      cantidad: numCuerpos,
      largoCm: Number((alto - 7).toFixed(1)),
      anchoCm: Number((metrics.luzUtilCuerpoCm + 1.6).toFixed(1)),
      espesorMm: traseraMm,
      notas: "Trasera de 8 mm",
    }
  );

  const avisos = [];
  const desplomeAncho = Number(state.desplomeAnchoCm) || 0;
  const desplomeAlto = Number(state.desplomeAltoCm) || 0;
  if (desplomeAncho >= 1.5 || desplomeAlto >= 1.5) {
    avisos.push(
      `Desplome del hueco: ancho ${desplomeAncho.toFixed(1)} cm, alto ${desplomeAlto.toFixed(1)} cm. El taller ajustará regletas en la medición.`
    );
  }
  if (state.accesoMontaje === "estrecho" && (alto > 230 || ancho > 220)) {
    avisos.push("Acceso estrecho con mueble grande: conviene prever el montaje por piezas en vivienda.");
  }
  if (String(state.category || "").toLowerCase().includes("librer") && baldas > 0 && alto) {
    const separacion = alto / (baldas + 1);
    if (separacion < 33) {
      avisos.push(
        `Separación media entre baldas ${separacion.toFixed(1)} cm: para libros A4 conviene dejar 33-35 cm.`
      );
    }
  }

  return {
    ...metrics,
    numCuerpos,
    numHojas,
    altoHoja,
    bisagrasPorHoja: doors === "abatibles" || doors === "mixto" ? bisagrasPorHoja : 0,
    totalBisagras,
    guiasCajon,
    traseraMm,
    prendasColgadasAprox,
    librosLinealesAprox,
    cutlistRows,
    avisos,
  };
}

export { LIMITS };
