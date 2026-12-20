import { validateDraft } from "./carpentry-validator.js";
import { mountSvg, renderFurnitureSvg } from "./mueble2d-svg.js";

const STORAGE_KEY = "crealo-config-draft";

const TEMPLATES = [
  { label: "Armario 2 puertas", width: 120, height: 240, depth: 60 },
  { label: "Vestidor", width: 200, height: 240, depth: 60 },
  { label: "Librería", width: 240, height: 220, depth: 32 },
  { label: "Panel TV", width: 180, height: 45, depth: 40 },
  { label: "Bajo escalera", width: 180, height: 210, depth: 55 },
  { label: "Escritorio", width: 140, height: 75, depth: 70 },
  { label: "Aparador", width: 160, height: 85, depth: 45 },
];

function $(form, selector) {
  return form.querySelector(selector);
}

export function readState(form, config) {
  const finishId = form.finish.value;
  const finish = (config.woodFinishes || []).find((item) => item.id === finishId);
  return {
    category: form.querySelector('input[name="category"]:checked')?.value || "",
    fit: form.querySelector('input[name="fit"]:checked')?.value || "empotrado",
    width: form.width.value,
    height: form.height.value,
    depth: form.depth.value,
    obstacles: [...form.querySelectorAll('input[name="obstacle"]:checked')].map((el) => el.value),
    bodies: form.bodies.value,
    shelves: form.shelves.value,
    drawers: form.drawers.value,
    rods: form.rods.value,
    doors: form.querySelector('input[name="doors"]:checked')?.value || "abatibles",
    finish: finishId,
    finishName: finish?.name || "",
    finishHex: finish?.hex || "#C89D6C",
    includePrompt: form.includePrompt.checked,
  };
}

function applyState(form, state) {
  if (!state) return;
  const category = form.querySelector(`input[name="category"][value="${CSS.escape(state.category || "")}"]`);
  if (category) category.checked = true;
  const fit = form.querySelector(`input[name="fit"][value="${state.fit}"]`);
  if (fit) fit.checked = true;
  ["width", "height", "depth", "bodies", "shelves", "drawers", "rods"].forEach((key) => {
    if (state[key] != null && form[key]) form[key].value = state[key];
  });
  form.querySelectorAll('input[name="obstacle"]').forEach((el) => {
    el.checked = (state.obstacles || []).includes(el.value);
  });
  const doors = form.querySelector(`input[name="doors"][value="${state.doors}"]`);
  if (doors) doors.checked = true;
  if (state.finish && form.finish) form.finish.value = state.finish;
  if (typeof state.includePrompt === "boolean") form.includePrompt.checked = state.includePrompt;
}

function saveDraft(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadDraft() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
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
  if (result.ok && result.errors.length === 0) {
    blocks.unshift('<p class="alert alert--ok">Medidas listas para la ficha preliminar. El taller hará la medición oficial.</p>');
  }
  host.innerHTML = blocks.join("");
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
  const labels = [...form.querySelectorAll("[data-step-labels] li")];
  let step = 1;
  let lastSvg = "";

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

  TEMPLATES.forEach((tpl) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `${tpl.label} · ${tpl.width}×${tpl.height}×${tpl.depth}`;
    btn.addEventListener("click", () => {
      form.width.value = tpl.width;
      form.height.value = tpl.height;
      form.depth.value = tpl.depth;
      refresh();
    });
    templatesHost.append(btn);
  });

  applyState(form, loadDraft());

  function showStep(next) {
    step = Math.min(4, Math.max(1, next));
    form.querySelectorAll("[data-step]").forEach((panel) => {
      panel.hidden = Number(panel.dataset.step) !== step;
    });
    labels.forEach((label, index) => {
      label.classList.toggle("is-active", index + 1 === step);
    });
    form.querySelector("[data-prev]").disabled = step === 1;
    form.querySelector("[data-next]").textContent = step === 4 ? "Revisar croquis" : "Siguiente";
  }

  function refresh() {
    const state = readState(form, config);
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
    return { state, result };
  }

  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);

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
    if (step < 4) showStep(step + 1);
    refresh();
  });

  document.querySelectorAll("[data-pick-category]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-pick-category");
      const input = form.querySelector(`input[name="category"][value="${CSS.escape(value)}"]`);
      if (input) input.checked = true;
      showStep(1);
      refresh();
      document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
    });
  });

  showStep(1);
  refresh();

  return {
    getState: () => readState(form, config),
    getSvg: () => lastSvg || renderFurnitureSvg(readState(form, config), config.legalDisclaimerPlano),
    getIncludePrompt: () => form.includePrompt.checked,
    refresh,
    validate: () => validateDraft(readState(form, config)),
  };
}
