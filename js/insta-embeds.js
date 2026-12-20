function mountEmbed(card, url) {
  if (card.dataset.mounted === "true") return;
  const iframe = document.createElement("iframe");
  iframe.src = url;
  iframe.loading = "lazy";
  iframe.title = "Reel del taller";
  iframe.setAttribute("allowfullscreen", "");
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  card.replaceChildren(iframe);
  card.dataset.mounted = "true";
}

export function initInstaEmbeds(reels) {
  const section = document.querySelector("[data-reels-section]");
  const host = document.querySelector("[data-reels]");
  if (!section || !host) return;

  const urls = (reels || []).filter((url) => typeof url === "string" && url.startsWith("http"));
  if (urls.length === 0) {
    section.classList.add("hidden");
    host.replaceChildren();
    return;
  }

  section.classList.remove("hidden");
  host.replaceChildren();

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          mountEmbed(entry.target, entry.target.dataset.embedUrl);
          observer.unobserve(entry.target);
        }
      });
    },
    { rootMargin: "120px" }
  );

  urls.forEach((url) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "reel";
    card.dataset.embedUrl = url;
    card.textContent = "Reproducir reel";
    card.addEventListener("click", () => mountEmbed(card, url));
    host.append(card);
    observer.observe(card);
  });
}
