function isWebp(path) {
  return typeof path === "string" && path.toLowerCase().includes(".webp");
}

export function initBeforeAfter(pairs) {
  const section = document.querySelector("[data-before-after-section]");
  const host = document.querySelector("[data-before-after]");
  if (!section || !host) return;

  const valid = (pairs || []).filter(
    (item) => item && isWebp(item.before) && isWebp(item.after)
  );

  if (valid.length === 0) {
    section.classList.add("hidden");
    section.hidden = true;
    host.replaceChildren();
    return;
  }

  section.classList.remove("hidden");
  section.hidden = false;
  host.replaceChildren();

  valid.forEach((item, index) => {
    const figure = document.createElement("figure");
    figure.className = "ba";
    figure.style.setProperty("--split", "50%");
    figure.innerHTML = `
      <img src="${item.before}" alt="${item.altBefore || item.title || "Hueco original"}" loading="lazy" decoding="async" />
      <span class="ba__label ba__label--before">Hueco original</span>
      <div class="ba__after">
        <img src="${item.after}" alt="${item.altAfter || "Mueble instalado"}" loading="lazy" decoding="async" />
        <span class="ba__label ba__label--after">Mueble instalado</span>
      </div>
      <label class="field ba__control">
        Comparar
        <input type="range" min="0" max="100" value="50" aria-label="Comparar hueco vacío y mueble instalado" data-ba-range="${index}" />
      </label>
    `;
    if (item.title || item.details) {
      const caption = document.createElement("figcaption");
      caption.textContent = [item.title, item.details].filter(Boolean).join(" · ");
      figure.append(caption);
    }
    host.append(figure);
  });

  host.querySelectorAll("[data-ba-range]").forEach((input) => {
    const sync = () => {
      const figure = input.closest(".ba");
      if (figure) figure.style.setProperty("--split", `${input.value}%`);
    };
    input.addEventListener("input", sync);
    sync();
  });
}
