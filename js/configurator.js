import { calculateCabinetMetrics, calculateWorkshopSpecs, parseLocaleNumber, validateDraft } from "./carpentry-validator.js";
import { mountSvg, renderFurnitureSvg } from "./mueble2d-svg.js";

const STORAGE_KEY = "crealo-config-draft";
const VARIANTS_KEY = "crealo-saved-variants";

const TEMPLATES = [
  { label: "Armario 2 puertas", width: 120, height: 240, depth: 60 },
  { label: "Vestidor", width: 200, height: 240, depth: 60 },
  { label: "Librería", width: 240, height: 220, depth: 32 },
  { label: "Panel TV", width: 180, height: 45, depth: 40 },
  { label: "Bajo escalera", width: 180, height: 210, depth: 55 },
  { label: "Escritorio", width: 140, height: 75, depth: 70 },
  { label: "Aparador", width: 160, height: 85, depth: 45 },
];

const TIRADORES = [
  { id: "unero", label: "Uñero fresado integrado" },
  { id: "push", label: "Apertura Push limpia" },
  { id: "madera", label: "Tirador lineal en madera" },
];

function $(form, selector) {
  return form.querySelector(selector);
}

export function computeDespiece(state) {
  const parsedBodies = parseLocaleNumber(state.bodies ?? state.bays);
  const cuerpos = parsedBodies != null && parsedBodies > 0 ? parsedBodies : 1;
  const metrics = calculateCabinetMetrics({ ...state, bodies: cuerpos });
  const line = `Despiece orientativo: ${cuerpos} cuerpo(s) de ${metrics.luzUtilCuerpoCm} cm útiles · tablero ${metrics.espesorMm} mm${metrics.regletasCm ? ` · regleta 2 × ${metrics.regletaPorLadoCm} cm` : ""}`;
  return { ...metrics, line, cuerpos };
}

function presetToState(preset) {
  return {
    category: preset.category || "",
    fit: preset.fit || "empotrado",
    width: preset.width ?? "",
    height: preset.height ?? "",
    depth: preset.depth ?? "",
    bodies: preset.bodies ?? preset.bays ?? 2,
    shelves: preset.shelves ?? 0,
    drawers: preset.drawers ?? 0,
    rods: preset.rods ?? preset.rails ?? 0,
    doors: preset.doors || "abatibles",
    techoInclinado: Boolean(preset.techoInclinado || preset.slopedCeiling),
    altoMenor: preset.altoMenor ?? preset.heightMin ?? "",
    finish: preset.finish,
    bicolor: Boolean(preset.bicolor),
    acabadoInterior: preset.acabadoInterior,
    tirador: preset.tirador || "unero",
    obstacles: preset.obstacles || [],
    includePrompt: preset.includePrompt,
    regletaSideCm: preset.regletaSideCm ?? 2.5,
    cajonesTipo: preset.cajonesTipo || "interiores",
    unidadMedida: preset.unidadMedida || "cm",
  };
}

function currentUnit(form) {
  return form.dataset.unit === "mm" ? "mm" : "cm";
}

function displayFromCm(value, unit) {
  if (value === "" || value == null) return "";
  const cm = parseLocaleNumber(value);
  if (cm == null) return "";
  return unit === "mm" ? String(Math.round(cm * 10)) : String(cm);
}

function cmFromDisplay(value, unit) {
  if (value === "" || value == null) return "";
  const shown = parseLocaleNumber(value);
  if (shown == null) return "";
  const cm = unit === "mm" ? shown / 10 : shown;
  return Number.isFinite(cm) ? cm : "";
}

function readStorage(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    if (raw == null || raw === "") return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeStorage(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    /* almacenamiento bloqueado */
  }
}

function setMeasureValue(form, key, cmValue) {
  if (!form[key]) return;
  form[key].value = displayFromCm(cmValue, currentUnit(form));
}

export function readState(form, config) {
  const finishId = form.finish.value;
  const finish = (config.woodFinishes || []).find((item) => item.id === finishId);
  const bicolor = Boolean(form.bicolor?.checked);
  const interiorId = bicolor ? form.acabadoInterior?.value || finishId : finishId;
  const interior = (config.woodFinishes || []).find((item) => item.id === interiorId);
  const doors = form.querySelector('input[name="doors"]:checked')?.value || "abatibles";
  const unit = currentUnit(form);
  const fit = form.querySelector('input[name="fit"]:checked')?.value || "empotrado";
  const state = {
    category: form.querySelector('input[name="category"]:checked')?.value || "",
    fit,
    width: cmFromDisplay(form.width.value, unit),
    height: cmFromDisplay(form.height.value, unit),
    depth: cmFromDisplay(form.depth.value, unit),
    techoInclinado: Boolean(form.techoInclinado?.checked),
    altoMenor: form.techoInclinado?.checked ? cmFromDisplay(form.altoMenor?.value || "", unit) : "",
    obstacles: [...form.querySelectorAll('input[name="obstacle"]:checked')].map((el) => el.value),
    obstaculoPaso: Boolean(form.querySelector('input[name="obstacle"][value="obstaculoPaso"]')?.checked),
    bodies: form.bodies.value,
    shelves: form.shelves.value,
    drawers: form.drawers.value,
    rods: form.rods.value,
    doors,
    finish: finishId,
    finishName: finish?.name || "",
    finishHex: finish?.hex || "#C89D6C",
    bicolor,
    acabadoInterior: interiorId,
    acabadoInteriorName: interior?.name || finish?.name || "",
    tirador: doors === "abierto" ? "" : form.tirador?.value || "unero",
    regletaSideCm: fit === "empotrado" ? parseLocaleNumber(form.querySelector('input[name="regletaSideCm"]:checked')?.value || 2.5) ?? 2.5 : 0,
    cajonesTipo: form.querySelector('input[name="cajonesTipo"]:checked')?.value || "interiores",
    unidadMedida: unit,
    accesoMontaje: form.accesoMontaje?.value || "estandar",
    desplomeAnchoCm: parseLocaleNumber(form.dataset.desplomeAncho || 0) ?? 0,
    desplomeAltoCm: parseLocaleNumber(form.dataset.desplomeAlto || 0) ?? 0,
    includePrompt: form.includePrompt.checked,
  };
  state.despiece = computeDespiece(state);
  state.specs = calculateWorkshopSpecs(state);
  return state;
}

function applyState(form, state) {
  if (!state) return;
  const category = form.querySelector(`input[name="category"][value="${CSS.escape(state.category || "")}"]`);
  if (category) category.checked = true;
  const fit = form.querySelector(`input[name="fit"][value="${state.fit}"]`);
  if (fit) fit.checked = true;
  ["bodies", "shelves", "drawers", "rods"].forEach((key) => {
    if (state[key] != null && form[key]) form[key].value = state[key];
  });
  if (state.unidadMedida === "mm" || state.unidadMedida === "cm") form.dataset.unit = state.unidadMedida;
  ["width", "height", "depth", "altoMenor"].forEach((key) => {
    if (state[key] != null && state[key] !== "") setMeasureValue(form, key, state[key]);
  });
  const regleta = form.querySelector(`input[name="regletaSideCm"][value="${state.regletaSideCm ?? 2.5}"]`);
  if (regleta) regleta.checked = true;
  const cajonesTipo = form.querySelector(`input[name="cajonesTipo"][value="${state.cajonesTipo || "interiores"}"]`);
  if (cajonesTipo) cajonesTipo.checked = true;
  if (form.techoInclinado) form.techoInclinado.checked = Boolean(state.techoInclinado);
  form.querySelectorAll('input[name="obstacle"]').forEach((el) => {
    el.checked = (state.obstacles || []).includes(el.value) || (el.value === "obstaculoPaso" && Boolean(state.obstaculoPaso));
  });
  const doors = form.querySelector(`input[name="doors"][value="${state.doors}"]`);
  if (doors) doors.checked = true;
  if (state.finish && form.finish) form.finish.value = state.finish;
  if (form.bicolor) form.bicolor.checked = Boolean(state.bicolor);
  if (state.acabadoInterior && form.acabadoInterior) form.acabadoInterior.value = state.acabadoInterior;
  if (state.tirador && form.tirador) form.tirador.value = state.tirador;
  if (form.accesoMontaje) form.accesoMontaje.value = state.accesoMontaje || "estandar";
  form.dataset.desplomeAncho = String(state.desplomeAnchoCm || 0);
  form.dataset.desplomeAlto = String(state.desplomeAltoCm || 0);
  if (typeof state.includePrompt === "boolean") form.includePrompt.checked = state.includePrompt;
}

function saveDraft(state) {
  const { despiece, specs, ...draft } = state;
  writeStorage(localStorage, STORAGE_KEY, draft);
}

function loadDraft() {
  return readStorage(localStorage, STORAGE_KEY, null);
}

function draftHasMeasures(state) {
  return Boolean(state && state.width && state.height && state.depth);
}

export function buildShareUrl(state) {
  const params = new URLSearchParams();
  params.set("t", state.category || "");
  params.set("e", state.fit || "");
  params.set("w", state.width || "");
  params.set("h", state.height || "");
  if (state.techoInclinado && state.altoMenor) params.set("hm", state.altoMenor);
  params.set("d", state.depth || "");
  params.set("c", state.bodies || "");
  params.set("b", state.shelves || "");
  params.set("cj", state.drawers || "");
  params.set("br", state.rods || "");
  params.set("p", state.doors || "");
  params.set("ac", state.finish || "");
  params.set("aci", state.acabadoInterior || state.finish || "");
  params.set("tr", state.tirador || "");
  params.set("obs", (state.obstacles || []).join(","));
  params.set("ia", state.includePrompt ? "1" : "0");
  if (Number(state.desplomeAnchoCm) > 0) params.set("dw", String(state.desplomeAnchoCm));
  if (Number(state.desplomeAltoCm) > 0) params.set("dh", String(state.desplomeAltoCm));
  params.set("acc", state.accesoMontaje || "estandar");
  params.set("rg", String(state.regletaSideCm ?? 2.5));
  params.set("ct", state.cajonesTipo || "interiores");
  params.set("un", state.unidadMedida || "cm");
  return `${window.location.origin}${window.location.pathname}#cfg=${params.toString()}`;
}

function readShareHash() {
  try {
    const hash = window.location.hash || "";
    if (!hash.startsWith("#cfg=")) return null;
    const params = new URLSearchParams(hash.slice(5));
    const finish = params.get("ac") || "";
    const interior = params.get("aci") || finish;
    return {
      category: params.get("t") || "",
      fit: params.get("e") || "empotrado",
      width: params.get("w") || "",
      height: params.get("h") || "",
      altoMenor: params.get("hm") || "",
      techoInclinado: Boolean(params.get("hm")),
      depth: params.get("d") || "",
      bodies: params.get("c") || "2",
      shelves: params.get("b") || "0",
      drawers: params.get("cj") || "0",
      rods: params.get("br") || "0",
      doors: params.get("p") || "abatibles",
      finish,
      bicolor: Boolean(interior && finish && interior !== finish),
      acabadoInterior: interior,
      tirador: params.get("tr") || "unero",
      obstacles: (params.get("obs") || "").split(",").filter(Boolean),
      includePrompt: params.get("ia") !== "0",
      desplomeAnchoCm: parseLocaleNumber(params.get("dw") || 0) ?? 0,
      desplomeAltoCm: parseLocaleNumber(params.get("dh") || 0) ?? 0,
      accesoMontaje: params.get("acc") || "estandar",
      regletaSideCm: parseLocaleNumber(params.get("rg") || 2.5) ?? 2.5,
      cajonesTipo: params.get("ct") || "interiores",
      unidadMedida: params.get("un") === "mm" ? "mm" : "cm",
    };
  } catch {
    return null;
  }
}

function measureStats(values) {
  const nums = values.map(parseLocaleNumber).filter((value) => value != null && value > 0);
  if (nums.length < 2) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return { min, desplome: Number((max - min).toFixed(1)) };
}

function readVariants() {
  const data = readStorage(localStorage, VARIANTS_KEY, {});
  return data && typeof data === "object" ? data : {};
}

function writeVariants(variants) {
  writeStorage(localStorage, VARIANTS_KEY, variants);
}

const STEP_COPY = [
  "Paso 1 de 5: tipología e instalación.",
  "Paso 2 de 5: dimensiones y obstáculos.",
  "Paso 3 de 5: interior, frentes y madera.",
  "Paso 4 de 5: validación mecánica de carpintería.",
  "Paso 5 de 5: fotos, simulación y entrega.",
];

function renderSummary(host, state) {
  if (!host) return;
  if (!state.width || !state.height || !state.depth) {
    host.textContent = "Completa las medidas para ver el resumen de la ficha.";
    return;
  }
  const unit = state.unidadMedida === "mm" ? "mm" : "cm";
  const fmt = (value) => (unit === "mm" ? `${Math.round(Number(value) * 10)} mm` : `${value} cm`);
  const alto = state.techoInclinado && state.altoMenor ? `${fmt(state.height).replace(` ${unit}`, "")}/${fmt(state.altoMenor)}` : fmt(state.height);
  const acabado = state.bicolor
    ? `${state.finishName || "acabado pendiente"} / interior ${state.acabadoInteriorName || state.acabadoInterior}`
    : state.finishName || "acabado pendiente";
  host.innerHTML = `${state.category} · ${fmt(state.width).replace(` ${unit}`, "")} × ${alto} × ${fmt(state.depth)} · ${state.doors} · ${acabado}<span class="cutlist-badge">${state.despiece?.line || ""}</span>`;
}

function renderValidation(host, result) {
  if (!host) return;
  const blocks = [];
  result.errors.forEach((text) => {
    blocks.push(`<p class="alert alert--warn">${text}</p>`);
  });
  result.warnings.forEach((text) => {
    blocks.push(`<p class="alert">${text}</p>`);
  });
  if (result.ok) {
    blocks.unshift('<p class="alert alert--ok">Medidas listas para la ficha preliminar. El taller hará la medición oficial.</p>');
  }
  host.innerHTML = blocks.join("");
  const fixHost = host.parentElement?.querySelector("[data-autofix-list]");
  if (!fixHost) return;
  fixHost.replaceChildren();
  (result.quickFixes || []).forEach((fix) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "autofix-pill";
    btn.dataset.autofix = fix.id;
    btn.textContent = fix.label;
    btn._patch = fix.patch;
    fixHost.append(btn);
  });
}

function ensureExtraFields(form, config) {
  const step2 = form.querySelector('[data-step="2"]');
  const step3 = form.querySelector('[data-step="3"]');
  const step4 = form.querySelector('[data-step="4"]');

  if (step2 && !form.querySelector(".measure-guide-box")) {
    const guide = document.createElement("details");
    guide.className = "measure-guide-box";
    guide.innerHTML = `
      <summary>Guía rápida de taller: cómo medir sin errores frecuentes (30 s)</summary>
      <svg viewBox="0 0 360 128" role="img" aria-label="Hueco entre paredes con rodapié y tres llamadas de medición">
        <rect x="28" y="14" width="248" height="82" fill="none" stroke="#231F1D" stroke-width="2"/>
        <rect x="28" y="86" width="248" height="10" fill="#F2ECE1" stroke="#9A5B25" stroke-width="1.5"/>
        <line x1="40" y1="76" x2="264" y2="76" stroke="#3D5A45" stroke-width="1.5"/>
        <circle cx="52" cy="76" r="9" fill="#9A5B25"/>
        <text x="52" y="80" text-anchor="middle" font-size="10" fill="#FAF7F2">1</text>
        <line x1="40" y1="28" x2="232" y2="28" stroke="#9A5B25" stroke-width="1.5" stroke-dasharray="4 3"/>
        <circle cx="78" cy="28" r="9" fill="#3D5A45"/>
        <text x="78" y="32" text-anchor="middle" font-size="10" fill="#FAF7F2">2</text>
        <rect x="292" y="46" width="36" height="28" rx="2" fill="none" stroke="#231F1D" stroke-width="1.6"/>
        <path d="M298 52 V68 M306 52 V68 M314 52 V68 M322 52 V68" stroke="#231F1D" stroke-width="1.2"/>
        <circle cx="318" cy="38" r="9" fill="#231F1D"/>
        <text x="318" y="42" text-anchor="middle" font-size="10" fill="#FAF7F2">3</text>
        <text x="152" y="118" text-anchor="middle" font-size="10" fill="#231F1D">Rodapié</text>
      </svg>
      <ol>
        <li>Mide el ancho de pared a pared por encima del rodapié (el cajeado o regleta inferior lo resolvemos en taller).</li>
        <li>Anota la medida más pequeña si el techo o las paredes no están a escuadra.</li>
        <li>Fíjate si a menos de 10 cm hay radiadores, manillas de ventana, cajas de persiana o el giro de la puerta de entrada.</li>
      </ol>`;
    const dims = step2.querySelector(".dims");
    if (dims) dims.before(guide);
    else step2.prepend(guide);
  }

  if (step2 && !form.querySelector('input[name="obstacle"][value="obstaculoPaso"]')) {
    const list = step2.querySelector(".choice__list");
    if (list) {
      const label = document.createElement("label");
      label.className = "check";
      label.innerHTML = `<input type="checkbox" name="obstacle" value="obstaculoPaso" /> Puerta, ventana o radiador muy pegado al lateral`;
      list.append(label);
    }
  }

  if (step2 && !form.querySelector(".three-point-helper")) {
    const helper = document.createElement("details");
    helper.className = "three-point-helper";
    helper.innerHTML = `
      <summary>Medición en tres puntos</summary>
      <div class="three-point-helper__grid">
        <label>Ancho 1 <input type="number" step="0.1" data-ancho-punto /></label>
        <label>Ancho 2 <input type="number" step="0.1" data-ancho-punto /></label>
        <label>Ancho 3 <input type="number" step="0.1" data-ancho-punto /></label>
        <label>Alto 1 <input type="number" step="0.1" data-alto-punto /></label>
        <label>Alto 2 <input type="number" step="0.1" data-alto-punto /></label>
        <label>Alto 3 <input type="number" step="0.1" data-alto-punto /></label>
      </div>
      <p data-three-point-readout>Introduce al menos dos anchos o dos altos.</p>
      <button type="button" class="btn btn--ghost btn--compact" data-apply-min-measures>Aplicar cotas mínimas</button>`;
    step2.append(helper);
  }

  if (step2 && !form.techoInclinado) {
    const wrap = document.createElement("div");
    wrap.className = "field field--conditional";
    wrap.innerHTML = `
      <label class="check"><input type="checkbox" name="techoInclinado" id="techoInclinado" /> Techo inclinado / buhardilla</label>
      <div class="field" data-alto-menor hidden>
        <label for="altoMenor">Alto menor (cm)</label>
        <input id="altoMenor" name="altoMenor" type="number" min="15" max="400" step="1" />
      </div>`;
    step2.append(wrap);
  }

  if (step3 && !form.tirador) {
    const tirador = document.createElement("div");
    tirador.className = "field field--conditional";
    tirador.dataset.tiradorField = "";
    tirador.innerHTML = `<label for="tirador">Tirador</label><select id="tirador" name="tirador">${TIRADORES.map((item) => `<option value="${item.id}">${item.label}</option>`).join("")}</select>`;
    step3.append(tirador);

    const bicolor = document.createElement("div");
    bicolor.className = "field field--conditional";
    bicolor.innerHTML = `
      <label class="check"><input type="checkbox" name="bicolor" id="bicolor" /> Interior en distinto acabado</label>
      <div class="field" data-acabado-interior hidden>
        <label for="acabadoInterior">Acabado interior</label>
        <select id="acabadoInterior" name="acabadoInterior"></select>
      </div>`;
    step3.append(bicolor);
    const interiorSelect = bicolor.querySelector("#acabadoInterior");
    (config.woodFinishes || []).forEach((finish) => {
      const option = document.createElement("option");
      option.value = finish.id;
      option.textContent = finish.name;
      interiorSelect.append(option);
    });
  }

  if (step4 && !form.accesoMontaje) {
    const access = document.createElement("div");
    access.className = "field";
    access.innerHTML = `
      <label for="accesoMontaje">Acceso de montaje</label>
      <select id="accesoMontaje" name="accesoMontaje">
        <option value="amplio">Amplio</option>
        <option value="estandar" selected>Estándar</option>
        <option value="estrecho">Estrecho</option>
      </select>`;
    step4.append(access);
  }

  if (step4 && !form.querySelector(".hardware-summary")) {
    const hardware = document.createElement("div");
    hardware.className = "hardware-summary";
    step4.append(hardware);
  }

  if (!form.querySelector("#hole-photo-input") && step4) {
    const box = document.createElement("div");
    box.className = "hole-photo-box";
    box.innerHTML = `
      <label for="hole-photo-input">Foto del hueco (solo en este navegador)</label>
      <div class="file-picker">
        <input class="file-picker__input" type="file" accept="image/*" id="hole-photo-input" />
        <label class="btn btn--ghost btn--compact" for="hole-photo-input">Elegir archivo</label>
        <span class="file-picker__name" data-file-name>Ningún archivo elegido</span>
      </div>
      <p class="hole-photo-box__hint">La foto se trata en este navegador. Si aceptas el consentimiento y hay conexión, también puede guardarse para el estudio del taller. Si puedes, hazla vertical de suelo a techo, con el rodapié a la vista.</p>
      <div data-hole-photo-preview hidden></div>`;
    (form.querySelector('[data-step="5"]') || step4).append(box);
  }
}

function syncUnitControls(form) {
  const unit = currentUnit(form);
  form.querySelectorAll(".unit-toggle [data-unit]").forEach((btn) => {
    const active = btn.getAttribute("data-unit") === unit;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  const limits = unit === "mm"
    ? { width: [200, 6000], height: [200, 4000], depth: [150, 1200], altoMenor: [150, 4000] }
    : { width: [20, 600], height: [20, 400], depth: [15, 120], altoMenor: [15, 400] };
  Object.entries(limits).forEach(([key, [min, max]]) => {
    if (!form[key]) return;
    form[key].min = String(min);
    form[key].max = String(max);
    form[key].step = "1";
  });
  const labels = {
    width: `Ancho (${unit})`,
    height: `Alto (${unit})`,
    depth: `Fondo (${unit})`,
    altoMenor: `Alto menor (${unit})`,
  };
  Object.entries(labels).forEach(([key, text]) => {
    const label = form.querySelector(`label[for="${key}"]`);
    if (label) label.textContent = text;
  });
}

function applyUnit(form, nextUnit) {
  const prev = currentUnit(form);
  if (prev === nextUnit) {
    syncUnitControls(form);
    return;
  }
  ["width", "height", "depth", "altoMenor"].forEach((key) => {
    if (!form[key] || form[key].value === "") return;
    const cm = cmFromDisplay(form[key].value, prev);
    form[key].value = displayFromCm(cm, nextUnit);
  });
  form.dataset.unit = nextUnit;
  syncUnitControls(form);
}

function suggestedBodies(widthCm) {
  const ancho = parseLocaleNumber(widthCm);
  if (ancho == null || !(ancho >= 45)) return null;
  return ancho < 110 ? 1 : ancho < 175 ? 2 : ancho < 255 ? 3 : ancho < 335 ? 4 : 5;
}

function interiorProfileGroup(category) {
  const text = String(category || "").toLowerCase();
  if (text.includes("armario") || text.includes("vestidor") || text.includes("escalera")) return "wardrobe";
  if (text.includes("librer") || text.includes("salón") || text.includes("salon") || text.includes("tv")) return "living";
  return "rest";
}

function interiorProfiles(category, bodies) {
  const parsedBodies = parseLocaleNumber(bodies);
  const cuerpos = parsedBodies != null && parsedBodies > 0 ? parsedBodies : 1;
  const group = interiorProfileGroup(category);
  if (group === "wardrobe") {
    return [
      { id: "colgada", label: "Mucha ropa colgada", barras: cuerpos, baldas: cuerpos, cajones: 0 },
      {
        id: "diario",
        label: "Equilibrado diario",
        barras: Math.max(1, cuerpos - 1),
        baldas: cuerpos * 2,
        cajones: Math.min(4, cuerpos * 2),
      },
      {
        id: "doblado",
        label: "Todo doblado y cajones",
        barras: 0,
        baldas: cuerpos * 4,
        cajones: Math.min(6, cuerpos * 2),
      },
    ];
  }
  if (group === "living") {
    return [
      { id: "abierta", label: "Librería abierta", baldas: cuerpos * 5, cajones: 0, barras: 0, doors: "abierto" },
      { id: "mixto", label: "Salón mixto (bajo cerrado)", baldas: cuerpos * 3, cajones: 2, barras: 0, doors: "mixto" },
      { id: "cerrado", label: "Almacenaje cerrado", baldas: cuerpos * 3, cajones: 3, barras: 0, doors: "abatibles" },
    ];
  }
  return [
    { id: "limpio", label: "Limpio y despejado", baldas: cuerpos, cajones: 2, barras: 0 },
    { id: "cajonera", label: "Orden con cajonera", baldas: cuerpos * 2, cajones: 4, barras: 0 },
  ];
}

function wrapAccordion(summaryText, nodes, host) {
  const details = document.createElement("details");
  details.className = "pro-options-accordion";
  const summary = document.createElement("summary");
  summary.textContent = summaryText;
  details.append(summary);
  nodes.filter(Boolean).forEach((node) => details.append(node));
  host.append(details);
  return details;
}

function ensureSimpleModeUi(form) {
  const step2 = form.querySelector('[data-step="2"]');
  const step3 = form.querySelector('[data-step="3"]');

  if (step3 && !form.querySelector(".interior-quick-profiles")) {
    const box = document.createElement("div");
    box.className = "interior-quick-profiles";
    box.innerHTML = `<p class="interior-quick-profiles__title">¿Cómo quieres aprovecharlo por dentro?</p><div class="interior-quick-profiles__list" data-profile-list></div>`;
    step3.prepend(box);
  }

  if (step2 && !form.querySelector("[data-measure-accordion]")) {
    const accordion = wrapAccordion(
      "Ajustes finos de medición (mm y holgura de regletas)",
      [form.querySelector(".unit-toggle"), form.querySelector("[data-regleta-field]")],
      step2
    );
    accordion.dataset.measureAccordion = "";
    const dims = step2.querySelector(".dims");
    if (dims) step2.insertBefore(accordion, dims);
  }

  if (step3 && !form.querySelector("[data-finish-accordion]")) {
    const accordion = wrapAccordion(
      "Personalizar interior bicolor, tiradores y tipo de cajón",
      [
        form.bicolor?.closest(".field"),
        form.querySelector("[data-cajones-tipo]"),
        form.querySelector("[data-tirador-field]"),
      ],
      step3
    );
    accordion.dataset.finishAccordion = "";
  }
}

function setCountField(input, value) {
  if (!input) return;
  const next = Math.max(0, parseLocaleNumber(value) ?? 0);
  const max = Number(input.max);
  if (Number.isFinite(max) && next > max) input.max = String(next);
  input.value = String(next);
}

function renderInteriorProfiles(form) {
  const host = form.querySelector(".interior-quick-profiles");
  const list = host?.querySelector("[data-profile-list]");
  if (!host || !list) return;
  const category = form.querySelector('input[name="category"]:checked')?.value || "";
  const profiles = interiorProfiles(category, form.bodies?.value);
  const signature = `${category}|${form.bodies?.value || ""}|${profiles.map((profile) => profile.id).join(",")}`;
  if (list.dataset.signature !== signature) {
    list.dataset.signature = signature;
    list.innerHTML = profiles
      .map(
        (profile) =>
          `<button type="button" class="interior-quick-profiles__btn" data-interior-profile="${profile.id}">${profile.label}</button>`
      )
      .join("");
  }
  const active = host.dataset.activeProfile || "";
  list.querySelectorAll("[data-interior-profile]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-interior-profile") === active);
  });
}

function applyInteriorProfile(form, profileId) {
  const category = form.querySelector('input[name="category"]:checked')?.value || "";
  const profile = interiorProfiles(category, form.bodies?.value).find((item) => item.id === profileId);
  if (!profile) return false;
  setCountField(form.shelves, profile.baldas);
  setCountField(form.drawers, profile.cajones);
  setCountField(form.rods, profile.barras);
  if (profile.doors) {
    const doors = form.querySelector(`input[name="doors"][value="${profile.doors}"]`);
    if (doors) doors.checked = true;
  }
  const host = form.querySelector(".interior-quick-profiles");
  if (host) {
    host.dataset.activeProfile = profile.id;
    host.dataset.profileBodies = String(form.bodies?.value || "");
    host.dataset.profileCategory = category;
  }
  return true;
}

function syncActiveInteriorProfile(form) {
  const host = form.querySelector(".interior-quick-profiles");
  const profileId = host?.dataset.activeProfile;
  if (!profileId) return;
  const category = form.querySelector('input[name="category"]:checked')?.value || "";
  const bodies = String(form.bodies?.value || "");
  if (host.dataset.profileBodies !== bodies || host.dataset.profileCategory !== category) {
    applyInteriorProfile(form, profileId);
  }
}

function shareHasCustomMeasure(state) {
  if (!state) return false;
  return state.unidadMedida === "mm" || Number(state.regletaSideCm ?? 2.5) !== 2.5;
}

function shareHasCustomFinish(state) {
  if (!state) return false;
  const tirador = state.tirador || "unero";
  return Boolean(state.bicolor) || (state.cajonesTipo || "interiores") !== "interiores" || (tirador && tirador !== "unero");
}

function syncConditionalFields(form) {
  const altoWrap = form.querySelector("[data-alto-menor]");
  if (altoWrap) altoWrap.hidden = !form.techoInclinado?.checked;
  const interiorWrap = form.querySelector("[data-acabado-interior]");
  if (interiorWrap) interiorWrap.hidden = !form.bicolor?.checked;
  if (!form.bicolor?.checked && form.acabadoInterior && form.finish) {
    form.acabadoInterior.value = form.finish.value;
  }
  const doors = form.querySelector('input[name="doors"]:checked')?.value || "abatibles";
  const tiradorField = form.querySelector("[data-tirador-field]");
  if (tiradorField && form.tirador) {
    const open = doors === "abierto";
    tiradorField.hidden = open;
    form.tirador.disabled = open;
  }
  const fit = form.querySelector('input[name="fit"]:checked')?.value || "empotrado";
  const regletaField = form.querySelector("[data-regleta-field]");
  if (regletaField) regletaField.hidden = fit !== "empotrado";
  const drawers = parseLocaleNumber(form.drawers?.value || 0) ?? 0;
  const cajonesField = form.querySelector("[data-cajones-tipo]");
  if (cajonesField) cajonesField.hidden = !(drawers > 0 && doors !== "abierto");
}

function renderPhotoPreview(form) {
  const preview = form.querySelector("[data-hole-photo-preview]");
  if (!preview) return;
  const photo = window.__crealoHolePhoto;
  if (!photo?.dataUrl) {
    preview.hidden = true;
    preview.replaceChildren();
    return;
  }
  preview.hidden = false;
  preview.innerHTML = `<img src="${photo.dataUrl}" alt="Foto del hueco" /><button type="button" class="btn btn--ghost btn--compact" data-clear-hole-photo>Quitar foto</button>`;
}

async function resizeHolePhoto(file) {
  const bitmap = await createImageBitmap(file);
  const originalWidth = bitmap.width;
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  window.__crealoHolePhoto = { dataUrl, width, height, originalWidth };
  return originalWidth;
}

export function initConfigurator(config) {
  const form = document.querySelector("[data-configurator]");
  if (!form) return null;

  const categoryHost = form.querySelector("[data-category-options]");
  const finishSelect = form.querySelector("[data-finish-select]");
  const templatesHost = form.querySelector("[data-templates]");
  const validationHost = form.querySelector("[data-validation]");
  const stepFeedback = form.querySelector("[data-step-feedback]");
  const svgHost = document.querySelector("[data-svg-host]");
  const summaryHost = document.querySelector("[data-config-summary]");
  const statusHost = document.querySelector("[data-step-status]");
  const draftBanner = document.querySelector("[data-draft-banner]");
  const labels = [...form.querySelectorAll("[data-step-labels] li")];
  let step = 1;
  let lastSvg = "";
  let userTouchedBays = false;
  const shared = readShareHash();
  const savedDraft = shared || loadDraft();
  if (shared || savedDraft?.userTouchedBays) userTouchedBays = true;

  (config.categories || []).forEach((name, index) => {
    const label = document.createElement("label");
    label.innerHTML = `<input type="radio" name="category" value="${name.replaceAll('"', "&quot;")}" ${index === 0 ? "checked" : ""} /> ${name}`;
    categoryHost.append(label);
  });

  (config.woodFinishes || []).forEach((finish) => {
    const option = document.createElement("option");
    option.value = finish.id;
    option.textContent = finish.name;
    finishSelect.append(option);
  });

  ensureExtraFields(form, config);
  ensureSimpleModeUi(form);
  if (shared && shareHasCustomMeasure(shared)) {
    const measureAccordion = form.querySelector("[data-measure-accordion]");
    if (measureAccordion) measureAccordion.open = true;
  }
  if (shared && shareHasCustomFinish(shared)) {
    const finishAccordion = form.querySelector("[data-finish-accordion]");
    if (finishAccordion) finishAccordion.open = true;
  }

  TEMPLATES.forEach((tpl) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `${tpl.label} · ${tpl.width}×${tpl.height}×${tpl.depth}`;
    btn.addEventListener("click", () => {
      setMeasureValue(form, "width", tpl.width);
      setMeasureValue(form, "height", tpl.height);
      setMeasureValue(form, "depth", tpl.depth);
      refresh();
    });
    templatesHost.append(btn);
  });

  form.dataset.unit = savedDraft?.unidadMedida === "mm" ? "mm" : "cm";
  applyState(form, savedDraft);
  syncUnitControls(form);
  syncConditionalFields(form);
  if (draftBanner && !shared && draftHasMeasures(savedDraft)) {
    draftBanner.classList.remove("hidden");
  }

  let stepReady = false;
  let pendingStepScroll = false;
  function revealStepStatus() {
    if (!window.matchMedia("(max-width: 960px)").matches) return;
    const header = document.querySelector(".site-header");
    const viewer = document.querySelector(".viewer-panel");
    const offset = (header?.getBoundingClientRect().height || 0) + (viewer?.getBoundingClientRect().height || 0) + 12;
    const top = (statusHost?.getBoundingClientRect().top || 0) + window.scrollY - offset;
    window.scrollTo(0, Math.max(0, top));
  }
  function showStep(next) {
    step = Math.min(5, Math.max(1, next));
    form.querySelectorAll("[data-step]").forEach((panel) => {
      panel.hidden = Number(panel.dataset.step) !== step;
    });
    labels.forEach((label, index) => {
      const active = index + 1 === step;
      label.classList.toggle("is-active", active);
      if (active) label.setAttribute("aria-current", "step");
      else label.removeAttribute("aria-current");
    });
    form.querySelector("[data-prev]").disabled = step === 1;
    form.querySelector("[data-next]").textContent = step === 5 ? "Revisar croquis" : "Siguiente";
    if (statusHost) statusHost.textContent = STEP_COPY[step - 1];
    if (stepReady) pendingStepScroll = true;
    stepReady = true;
  }

  function refresh() {
    if (!userTouchedBays) {
      const widthCm = cmFromDisplay(form.width.value, currentUnit(form));
      const suggested = suggestedBodies(widthCm);
      if (suggested != null && form.bodies) form.bodies.value = String(suggested);
    }
    syncConditionalFields(form);
    syncActiveInteriorProfile(form);
    renderInteriorProfiles(form);
    const state = readState(form, config);
    state.userTouchedBays = userTouchedBays;
    saveDraft(state);
    const result = validateDraft(state);
    renderValidation(validationHost, result);
    if (stepFeedback) {
      if (step === 2 && !result.ok) {
        stepFeedback.hidden = false;
        stepFeedback.innerHTML = result.errors
          .map((text) => `<p class="alert alert--warn">${text}</p>`)
          .join("");
      } else {
        stepFeedback.hidden = true;
        stepFeedback.replaceChildren();
      }
    }
    lastSvg = mountSvg(svgHost, state, config.legalDisclaimerPlano);
    renderSummary(summaryHost, state);
    renderHardware(form, state);
    renderVariants(form, config);
    const sendBtn = document.querySelector("[data-send-whatsapp]");
    const pngBtn = document.querySelector("[data-export-png]");
    const csvBtn = document.querySelector(".btn-csv");
    if (sendBtn) sendBtn.disabled = !result.ok;
    if (pngBtn) pngBtn.disabled = !result.ok;
    if (csvBtn) csvBtn.disabled = !result.ok;
    if (pendingStepScroll) {
      pendingStepScroll = false;
      revealStepStatus();
    }
    return { state, result };
  }

  function renderHardware(formEl, state) {
    const host = formEl.querySelector(".hardware-summary");
    if (!host) return;
    const specs = state.specs || calculateWorkshopSpecs(state);
    host.innerHTML = `<strong>Herrajes orientativos</strong>
      <p>${specs.totalBisagras} bisagras · ${specs.guiasCajon} pares de guías · trasera ${specs.traseraMm} mm</p>
      <p>Prendas colgadas aprox.: ${specs.prendasColgadasAprox} · libros en línea aprox.: ${specs.librosLinealesAprox}</p>`;
  }

  function renderVariants(formEl, siteConfig) {
    const panel = document.querySelector("#croquis");
    if (!panel) return;
    let bar = panel.querySelector(".variants-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "variants-bar";
      const accordion = document.createElement("details");
      accordion.className = "pro-options-accordion";
      accordion.dataset.variantsAccordion = "";
      accordion.innerHTML = "<summary>Comparar varias ideas (Opciones A / B / C)</summary>";
      accordion.append(bar);
      panel.append(accordion);
    }
    const variants = readVariants();
    const variantsAccordion = bar.closest("details.pro-options-accordion");
    if (variantsAccordion && ["A", "B", "C"].some((slot) => variants[slot])) {
      variantsAccordion.open = true;
    }
    bar.innerHTML = ["A", "B", "C"]
      .map((slot) => {
        const saved = variants[slot];
        return `<div class="variants-bar__slot">
          <strong>${slot}</strong>
          <button type="button" data-save-variant="${slot}">Guardar</button>
          <button type="button" data-load-variant="${slot}" ${saved ? "" : "disabled"}>Cargar</button>
          <button type="button" data-clear-variant="${slot}" ${saved ? "" : "disabled"}>Vaciar</button>
        </div>`;
      })
      .join("");
    bar.querySelectorAll("[data-save-variant]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = btn.getAttribute("data-save-variant");
        const state = readState(formEl, siteConfig);
        const next = readVariants();
        next[slot] = { state, url: buildShareUrl(state) };
        writeVariants(next);
        renderVariants(formEl, siteConfig);
      });
    });
    bar.querySelectorAll("[data-load-variant]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const saved = readVariants()[btn.getAttribute("data-load-variant")];
        if (!saved?.state) return;
        applyState(formEl, saved.state);
        userTouchedBays = true;
        refresh();
      });
    });
    bar.querySelectorAll("[data-clear-variant]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = readVariants();
        delete next[btn.getAttribute("data-clear-variant")];
        writeVariants(next);
        renderVariants(formEl, siteConfig);
      });
    });
  }

  function updateThreePoint() {
    const widths = [...form.querySelectorAll("[data-ancho-punto]")].map((input) => input.value);
    const heights = [...form.querySelectorAll("[data-alto-punto]")].map((input) => input.value);
    const widthStats = measureStats(widths);
    const heightStats = measureStats(heights);
    form.dataset.desplomeAncho = String(widthStats?.desplome || 0);
    form.dataset.desplomeAlto = String(heightStats?.desplome || 0);
    const readout = form.querySelector("[data-three-point-readout]");
    if (readout) {
      const parts = [];
      if (widthStats) parts.push(`Ancho mínimo ${widthStats.min} cm · desplome ${widthStats.desplome} cm`);
      if (heightStats) parts.push(`Alto mínimo ${heightStats.min} cm · desplome ${heightStats.desplome} cm`);
      readout.textContent = parts.join(" · ") || "Introduce al menos dos anchos o dos altos.";
    }
  }

  form.querySelector(".three-point-helper")?.addEventListener("input", () => {
    updateThreePoint();
    refresh();
  });
  form.querySelector("[data-apply-min-measures]")?.addEventListener("click", () => {
    const widthStats = measureStats([...form.querySelectorAll("[data-ancho-punto]")].map((input) => input.value));
    const heightStats = measureStats([...form.querySelectorAll("[data-alto-punto]")].map((input) => input.value));
    if (widthStats) setMeasureValue(form, "width", widthStats.min);
    if (heightStats) setMeasureValue(form, "height", heightStats.min);
    updateThreePoint();
    refresh();
  });

  form.querySelectorAll(".unit-toggle [data-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyUnit(form, btn.getAttribute("data-unit") === "mm" ? "mm" : "cm");
      refresh();
    });
  });

  form.addEventListener("click", (event) => {
    const pill = event.target.closest("[data-autofix]");
    if (!pill) return;
    const patch = pill._patch || {};
    if (patch.cuerpos != null && form.bodies) {
      form.bodies.value = patch.cuerpos;
      userTouchedBays = true;
    }
    if (patch.fondo != null) setMeasureValue(form, "depth", patch.fondo);
    refresh();
  });

  form.bodies?.addEventListener("input", () => {
    userTouchedBays = true;
  });
  form.bodies?.addEventListener("change", () => {
    userTouchedBays = true;
  });

  form.addEventListener("click", (event) => {
    const profileBtn = event.target.closest("[data-interior-profile]");
    if (!profileBtn) return;
    event.preventDefault();
    applyInteriorProfile(form, profileBtn.getAttribute("data-interior-profile"));
    refresh();
  });

  form.addEventListener("input", (event) => {
    if (!["shelves", "drawers", "rods"].includes(event.target?.name)) return;
    const host = form.querySelector(".interior-quick-profiles");
    if (host) delete host.dataset.activeProfile;
  });

  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);

  form.querySelector("#hole-photo-input")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    const hint = form.querySelector(".hole-photo-box__hint");
    const fileName = form.querySelector("[data-file-name]");
    if (fileName) fileName.textContent = file?.name || "Ningún archivo elegido";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      if (hint) hint.textContent = "La foto supera 12 MB. Elige una imagen más ligera.";
      event.target.value = "";
      if (fileName) fileName.textContent = "Ningún archivo elegido";
      return;
    }
    try {
      const originalWidth = await resizeHolePhoto(file);
      renderPhotoPreview(form);
      if (hint) {
        hint.textContent =
          originalWidth < 700
            ? "La foto es estrecha. Recomendamos una foto vertical de suelo a techo donde se vea el rodapié."
            : "Foto guardada en este navegador. Si aceptas el consentimiento, también puede enviarse al taller.";
      }
    } catch {
      if (hint) hint.textContent = "No se pudo leer la imagen. Prueba con otra foto.";
    }
  });

  form.addEventListener("click", (event) => {
    if (!event.target.closest("[data-clear-hole-photo]")) return;
    window.__crealoHolePhoto = null;
    const input = form.querySelector("#hole-photo-input");
    if (input) input.value = "";
    const fileName = form.querySelector("[data-file-name]");
    if (fileName) fileName.textContent = "Ningún archivo elegido";
    renderPhotoPreview(form);
  });

  form.querySelector("[data-prev]").addEventListener("click", () => {
    showStep(step - 1);
    refresh();
  });
  form.querySelector("[data-next]").addEventListener("click", () => {
    const { result } = refresh();
    if (step === 2 && !result.ok) {
      if (stepFeedback) {
        stepFeedback.hidden = false;
        stepFeedback.innerHTML = result.errors
          .map((text) => `<p class="alert alert--warn">${text}</p>`)
          .join("");
      }
      form.width.focus();
      return;
    }
    if (step < 5) showStep(step + 1);
    refresh();
  });

  document.querySelectorAll("[data-pick-category]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-pick-category");
      const input = form.querySelector(`input[name="category"][value="${CSS.escape(value)}"]`);
      if (input) input.checked = true;
      showStep(1);
      refresh();
      if (window.matchMedia("(max-width: 960px)").matches) {
        const header = document.querySelector(".site-header");
        const viewer = document.querySelector(".viewer-panel");
        const offset = (header?.getBoundingClientRect().height || 0) + (viewer?.getBoundingClientRect().height || 0) + 12;
        const top = (statusHost?.getBoundingClientRect().top || 0) + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      } else {
        document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  draftBanner?.querySelector("[data-draft-continue]")?.addEventListener("click", () => {
    draftBanner.classList.add("hidden");
    document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
  });

  draftBanner?.querySelector("[data-draft-reset]")?.addEventListener("click", () => {
    removeStorage(localStorage, STORAGE_KEY);
    window.__crealoHolePhoto = null;
    form.reset();
    applyState(form, {
      category: config.categories?.[0] || "",
      fit: "empotrado",
      doors: "abatibles",
      bodies: 2,
      shelves: 3,
      drawers: 0,
      rods: 1,
      tirador: "unero",
      includePrompt: true,
      regletaSideCm: 2.5,
      cajonesTipo: "interiores",
      unidadMedida: "cm",
    });
    form.dataset.unit = "cm";
    userTouchedBays = false;
    const profileHost = form.querySelector(".interior-quick-profiles");
    if (profileHost) delete profileHost.dataset.activeProfile;
    syncUnitControls(form);
    renderPhotoPreview(form);
    draftBanner.classList.add("hidden");
    showStep(1);
    refresh();
  });

  window.addEventListener("crealo:load-preset", (event) => {
    const preset = event.detail;
    if (!preset) return;
    applyState(form, presetToState(preset));
    userTouchedBays = true;
    syncConditionalFields(form);
    showStep(2);
    refresh();
  });

  showStep(shared ? 5 : 1);
  refresh();
  if (shared) document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });

  return {
    getState: () => readState(form, config),
    getSvg: () => lastSvg || renderFurnitureSvg(readState(form, config), config.legalDisclaimerPlano),
    getIncludePrompt: () => form.includePrompt.checked,
    refresh,
    validate: () => validateDraft(readState(form, config)),
  };
}
