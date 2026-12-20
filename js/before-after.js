function isWebp(path) {
  return typeof path === "string" && path.toLowerCase().endsWith(".webp");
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
    host.replaceChildren();
    return;
  }

  section.classList.remove("hidden");
  host.replaceChildren();

  valid.forEach((item, index) => {
    const figure = document.createElement("figure");
    figure.className = "ba";
    figure.innerHTML = `
      <img src="${item.before}" alt="${item.altBefore || "Hueco vacío"}" loading="lazy" decoding="async" />
      <div class="ba__after" style="width:50%">
        <img src="${item.after}" alt="${item.altAfter || "Mueble instalado"}" loading="lazy" decoding="async" />
      </div>
      <label class="field">
        Comparar
        <input type="range" min="0" max="100" value="50" data-ba-range="${index}" />
      </label>
    `;
    host.append(figure);
  });

  host.querySelectorAll("[data-ba-range]").forEach((input) => {
    input.addEventListener("input", () => {
      const after = input.closest(".ba")?.querySelector(".ba__after");
      if (after) after.style.width = `${input.value}%`;
    });
  });
}
