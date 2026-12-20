import { initBeforeAfter } from "./before-after.js";
import { initInstaEmbeds } from "./insta-embeds.js";
import { initConfigurator } from "./configurator.js";
import { bindExportActions, isPending, whatsappHref } from "./export-order.js";
import { fetchPublicPortfolio, initSupabaseConfig, isSupabaseEnabled } from "./supabase-lite.js";

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((node) => {
    node.textContent = value;
  });
}

function applyPalette(palette) {
  if (!palette) return;
  const root = document.documentElement;
  if (palette.surface) root.style.setProperty("--surface", palette.surface);
  if (palette.surfaceAlt) root.style.setProperty("--surface-alt", palette.surfaceAlt);
  if (palette.primary) root.style.setProperty("--primary", palette.primary);
  if (palette.ink) root.style.setProperty("--ink", palette.ink);
  if (palette.accent) root.style.setProperty("--accent", palette.accent);
  if (palette.accentTech) root.style.setProperty("--accent-tech", palette.accentTech);
}

function fillCategories(categories, notes = {}) {
  const host = document.querySelector("[data-categories]");
  if (!host) return;
  host.replaceChildren();
  (categories || []).forEach((name) => {
    const card = document.createElement("article");
    card.className = "card";
    const note = notes[name] || "Carpintería a medida en madera.";
    card.innerHTML = `<h3>${name}</h3><p>${note}</p>`;
    const btn = document.createElement("button");
    btn.className = "btn btn--ghost";
    btn.type = "button";
    btn.dataset.pickCategory = name;
    btn.textContent = "Llevar al diseñador";
    card.append(btn);
    host.append(card);
  });
}

function fillFinishes(finishes) {
  const host = document.querySelector("[data-finishes]");
  if (!host) return;
  host.replaceChildren();
  (finishes || []).forEach((finish) => {
    const item = document.createElement("article");
    item.className = "swatch";
    const surface = finish.surfaceType || "wood";
    item.dataset.surface = surface;
    item.dataset.lighting = document.querySelector("[data-finishes]")?.dataset.lighting || "day";
    item.innerHTML = `<span class="swatch__chip" data-surface="${surface}" style="background:${finish.hex}"></span><div><strong>${finish.name}</strong><span>${finish.touchNote || ""}</span></div>`;
    host.append(item);
  });
  const note = document.createElement("p");
  note.className = "swatch-note";
  note.textContent = "Llevamos muestras físicas reales de maderas y lacados en la visita técnica de medición.";
  host.after(note);
}

function scrollDesignerIntoView() {
  if (window.matchMedia("(max-width: 960px)").matches) {
    const status = document.querySelector("[data-step-status]");
    const header = document.querySelector(".site-header");
    const viewer = document.querySelector(".viewer-panel");
    if (status) {
      const offset = (header?.getBoundingClientRect().height || 0) + (viewer?.getBoundingClientRect().height || 0) + 12;
      const top = status.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      return;
    }
  }
  document.getElementById("disenador")?.scrollIntoView({ behavior: "smooth" });
}

function bindCaseStudies(config) {
  document.querySelectorAll("#soluciones-taller [data-case]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = (config.workshopPresets || []).find((item) => item.id === btn.getAttribute("data-case"));
      if (!preset) return;
      window.dispatchEvent(new CustomEvent("crealo:load-preset", { detail: preset }));
      scrollDesignerIntoView();
    });
  });
}

function bindPrivacyDialog() {
  const dialog = document.querySelector("#privacy-dialog");
  if (!dialog) return;
  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-open-privacy]");
    if (opener) {
      event.preventDefault();
      dialog.showModal();
      return;
    }
    if (event.target.closest("[data-close-privacy]")) dialog.close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function fillPresets(presets) {
  if (!presets?.length) return;
  const section = document.querySelector("#disenador .wrap");
  if (!section || section.querySelector(".preset-bar")) return;
  const bar = document.createElement("div");
  bar.className = "preset-bar";
  const label = document.createElement("p");
  label.textContent = "Puntos de partida del taller:";
  bar.append(label);
  presets.forEach((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-pill";
    btn.textContent = preset.title;
    btn.title = preset.subtitle || preset.title;
    btn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("crealo:load-preset", { detail: preset }));
      scrollDesignerIntoView();
    });
    bar.append(btn);
  });
  const anchor = section.querySelector(".section__lead");
  if (anchor) anchor.after(bar);
  else section.prepend(bar);
}

function bindContacts(config) {
  const { brand, socials } = config;
  setText("[data-brand-name]", brand.name);
  setText("[data-brand-tagline]", brand.tagline);
  setText("[data-owner]", `Responsable: ${brand.owner}`);
  setText("[data-region]", brand.region);
  setText("[data-phone]", brand.phoneDisplay);
  setText("[data-disclaimer]", config.legalDisclaimerPlano);
  document.querySelector("[data-year]").textContent = String(new Date().getFullYear());

  document.querySelectorAll("[data-tel]").forEach((link) => {
    if (!isPending(brand.phoneDisplay)) {
      link.href = "tel:+34652391831";
      link.textContent = brand.phoneDisplay;
    }
  });

  document.querySelectorAll("[data-email]").forEach((link) => {
    if (!isPending(brand.email)) {
      link.href = `mailto:${brand.email}`;
      link.textContent = brand.email;
    }
  });

  const publicWa = whatsappHref(
    brand.whatsappPublicE164,
    "Hola, vengo de la web y me gustaría pedir presupuesto para un proyecto a medida"
  );
  document.querySelectorAll("[data-whatsapp-public]").forEach((link) => {
    if (publicWa) link.href = publicWa;
    else link.removeAttribute("href");
  });

  document.querySelectorAll("[data-instagram]").forEach((link) => {
    if (!isPending(socials.instagramProfile)) link.href = socials.instagramProfile;
  });
  document.querySelectorAll("[data-tiktok]").forEach((link) => {
    if (!isPending(socials.tiktokProfile)) link.href = socials.tiktokProfile;
  });
}

function bindLighting() {
  const toggle = document.querySelector("[data-lighting-toggle]");
  if (!toggle) return;
  const apply = (mode) => {
    document.querySelectorAll("[data-finishes], [data-finishes] .swatch, #croquis").forEach((node) => {
      node.dataset.lighting = mode;
    });
    toggle.textContent = mode === "warm" ? "Luz cálida tarde (2700K)" : "Luz natural de día";
    toggle.setAttribute("aria-pressed", String(mode === "warm"));
  };
  apply("day");
  toggle.addEventListener("click", () => {
    const next = toggle.getAttribute("aria-pressed") === "true" ? "day" : "warm";
    apply(next);
  });
}

function fillGallery(items) {
  const section = document.querySelector("#portfolio-gallery-section");
  const filters = document.querySelector("#gallery-filters");
  const grid = document.querySelector("#gallery-grid");
  if (!section || !filters || !grid) return;

  const list = Array.isArray(items) ? items.filter((item) => item && item.src) : [];
  if (list.length === 0) {
    section.hidden = true;
    filters.replaceChildren();
    grid.replaceChildren();
    return;
  }

  section.hidden = false;
  const categories = ["Todos", ...new Set(list.map((item) => item.category).filter(Boolean))];
  let active = "Todos";

  const renderCards = () => {
    grid.replaceChildren();
    list
      .filter((item) => active === "Todos" || item.category === active)
      .forEach((item) => {
        const card = document.createElement("article");
        card.className = "gallery-card";
        const img = document.createElement("img");
        img.src = item.src;
        img.alt = item.alt || item.title || "Pieza de taller";
        img.loading = "lazy";
        img.decoding = "async";
        img.width = 640;
        img.height = 480;
        const title = document.createElement("h3");
        title.textContent = item.title || "Pieza de taller";
        const meta = document.createElement("p");
        meta.textContent = [item.finish, item.dimensions].filter(Boolean).join(" · ");
        card.append(img, title, meta);
        grid.append(card);
      });
  };

  filters.replaceChildren();
  categories.forEach((category) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gallery-filters__btn";
    btn.textContent = category;
    btn.setAttribute("aria-pressed", String(category === active));
    btn.addEventListener("click", () => {
      active = category;
      filters.querySelectorAll("button").forEach((node) => {
        node.setAttribute("aria-pressed", String(node.textContent === active));
      });
      renderCards();
    });
    filters.append(btn);
  });
  renderCards();
}

function fillExpress(config) {
  const form = document.querySelector("[data-express-form]");
  if (!form) return;
  const category = form.querySelector("[data-express-category]");
  const finish = form.querySelector("[data-express-finish]");
  (config.categories || []).forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    category.append(option);
  });
  (config.woodFinishes || []).forEach((item) => {
    const option = document.createElement("option");
    option.value = item.name;
    option.textContent = item.name;
    finish.append(option);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = form.note.value.trim();
    const lines = [
      "Hola, quiero una consulta express de mueble a medida.",
      `Tipología: ${category.value}`,
      `Acabado: ${finish.value}`,
      `Ancho aproximado: ${form.width.value || "pendiente"} cm`,
      note ? `Nota: ${note}` : "",
      "Adjunto foto del hueco.",
    ].filter(Boolean);
    const href = whatsappHref("34652391831", lines.join("\n"));
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  });
}

function bindNav() {
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.querySelector("[data-nav]");
  const setOpen = (open) => {
    toggle?.setAttribute("aria-expanded", String(open));
    toggle?.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
    nav?.classList.toggle("is-open", open);
  };

  toggle?.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    setOpen(!open);
  });
  nav?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });
}

async function loadConfig() {
  const response = await fetch("data/site-config.json", { cache: "no-store" });
  if (!response.ok) throw new Error("No se pudo leer data/site-config.json");
  return response.json();
}

function galleryFromRow(row) {
  return {
    id: row.id || row.src || row.imagen_url,
    title: row.titulo || row.title || "Pieza de taller",
    category: row.categoria || row.category || "",
    finish: row.acabado || row.finish || "",
    dimensions: row.medidas || row.dimensions || "",
    src: row.imagen_url || row.src || "",
    alt: row.alt || row.titulo || row.title || "Pieza de taller",
  };
}

function pairFromRow(row) {
  return {
    before: row.imagen_antes_url || row.before || "",
    after: row.imagen_despues_url || row.after || "",
    title: row.titulo || row.title || "",
    details: row.detalles || row.details || row.medidas || "",
  };
}

function mergeByKey(base, extra, keyFn) {
  const seen = new Set();
  const merged = [];
  [...(base || []), ...(extra || [])].forEach((item) => {
    const key = keyFn(item);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(item);
  });
  return merged;
}

async function hydratePortfolio(config) {
  if (!isSupabaseEnabled()) return;
  const rows = await fetchPublicPortfolio();
  if (!rows.length) return;

  const gallery = mergeByKey(
    config.portfolioGallery || [],
    rows.filter((row) => row.tipo === "galeria").map(galleryFromRow),
    (item) => item.src || item.id
  );
  fillGallery(gallery);

  const pairs = mergeByKey(
    config.portfolioBeforeAfter || [],
    rows.filter((row) => row.tipo === "antes_despues").map(pairFromRow),
    (item) => `${item.before}|${item.after}`
  );
  initBeforeAfter(pairs);

  const reels = mergeByKey(
    config.socials?.featuredReels || [],
    rows.filter((row) => row.tipo === "reel").map((row) => row.reel_url).filter(Boolean),
    (url) => url
  );
  initInstaEmbeds(reels);
}

async function main() {
  bindNav();
  const config = await loadConfig();
  initSupabaseConfig(config.supabase);
  applyPalette(config.brand?.palette);
  bindContacts(config);
  fillCategories(config.categories, config.categoryNotes);
  fillFinishes(config.woodFinishes);
  bindLighting();
  fillExpress(config);
  fillPresets(config.workshopPresets);
  bindCaseStudies(config);
  bindPrivacyDialog();
  fillGallery(config.portfolioGallery);
  initBeforeAfter(config.portfolioBeforeAfter);
  initInstaEmbeds(config.socials?.featuredReels);
  const configurator = initConfigurator(config);
  if (configurator) {
    bindExportActions({
      getState: configurator.getState,
      getConfig: () => config,
      getSvg: configurator.getSvg,
      getIncludePrompt: configurator.getIncludePrompt,
      validate: configurator.validate,
    });
    const rgpd = document.querySelector("[name=consentimiento_rgpd]")?.closest("label");
    if (rgpd && !rgpd.parentElement?.querySelector("[data-open-privacy]")) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "privacy-inline";
      link.dataset.openPrivacy = "";
      link.textContent = "Privacidad y protección de datos";
      rgpd.after(link);
    }
  }
  document.documentElement.dataset.configLoaded = "true";
  hydratePortfolio(config);
}

main().catch((error) => {
  console.error(error);
  document.documentElement.dataset.configLoaded = "false";
});
