function parseSocialUrl(url) {
  const raw = String(url || "").trim();
  if (!raw.startsWith("http")) return null;

  const instagram = raw.match(/instagram\.com\/(p|reel)\/([^/?#]+)/i);
  if (instagram) {
    const kind = instagram[1].toLowerCase();
    const code = instagram[2];
    return {
      network: "instagram",
      badge: "Taller en Instagram",
      embedUrl: `https://www.instagram.com/${kind}/${code}/embed`,
      originalUrl: raw,
    };
  }

  const tiktok = raw.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/i);
  if (tiktok) {
    return {
      network: "tiktok",
      badge: "Taller en TikTok",
      embedUrl: `https://www.tiktok.com/embed/v2/${tiktok[1]}?lang=es-ES`,
      originalUrl: raw,
    };
  }

  return null;
}

function mountEmbed(card, parsed) {
  if (card.dataset.mounted === "true") return;
  const iframe = document.createElement("iframe");
  iframe.src = parsed.embedUrl;
  iframe.loading = "lazy";
  iframe.setAttribute("scrolling", "no");
  iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  iframe.title = parsed.badge;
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

  const parsed = (reels || []).map(parseSocialUrl).filter(Boolean);
  if (parsed.length === 0) {
    section.classList.add("hidden");
    host.replaceChildren();
    return;
  }

  section.classList.remove("hidden");
  host.replaceChildren();

  parsed.forEach((item) => {
    const wrap = document.createElement("article");
    wrap.className = "reel-card";
    const badge = document.createElement("p");
    badge.className = "reel-badge";
    badge.textContent = item.badge;
    const card = document.createElement("div");
    card.className = "reel reel--embed";
    card.dataset.embedUrl = item.originalUrl;
    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn btn--ghost";
    play.textContent = "Ver publicación";
    play.addEventListener("click", () => mountEmbed(card, item));
    card.append(play);
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            mountEmbed(card, item);
            observer.disconnect();
          }
        },
        { rootMargin: "120px" }
      );
      observer.observe(card);
    }
    const link = document.createElement("a");
    link.href = item.originalUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.network === "tiktok" ? "Abrir en TikTok" : "Abrir en Instagram";
    wrap.append(badge, card, link);
    host.append(wrap);
  });
}
