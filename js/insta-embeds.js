function toEmbedUrl(url) {
  const clean = String(url || "").replace(/\/$/, "");
  if (clean.endsWith("/embed")) return clean;
  return `${clean}/embed`;
}

function mountEmbed(card, url) {
  if (card.dataset.mounted === "true") return;
  const iframe = document.createElement("iframe");
  iframe.src = toEmbedUrl(url);
  iframe.loading = "lazy";
  iframe.setAttribute("scrolling", "no");
  iframe.title = "Trabajo de carpintería Créalo en Instagram";
  iframe.setAttribute("allowfullscreen", "");
  iframe.setAttribute("allow", "autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share");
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
    const wrap = document.createElement("article");
    wrap.className = "reel-card";
    const card = document.createElement("button");
    card.type = "button";
    card.className = "reel";
    card.dataset.embedUrl = url;
    card.textContent = "Ver publicación";
    card.addEventListener("click", () => mountEmbed(card, url));
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = url;
    wrap.append(card, link);
    host.append(wrap);
    observer.observe(card);
  });
}
