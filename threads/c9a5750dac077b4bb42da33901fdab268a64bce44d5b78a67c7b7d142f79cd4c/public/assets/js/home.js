/* Home page: helmet hall of fame + scroll-driven photo strip. */

(function () {
  "use strict";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- helmet artwork ---------------- */

  const HELMETS = [
    { name: "Rosso Corsa", year: "2026", shell: "#e1160c", accent: "#f4f2ec", ink: "#2a0a07", variant: 2, photo: "0004-china-2026-quali" },
    { name: "Monaco GP", year: "2026", shell: "#f4f2ec", accent: "#e1160c", ink: "#1a1a17", variant: 1, photo: "0007-melbourne-walk-2026-b" },
    { name: "Maranello", year: "2025", shell: "#b3110a", accent: "#f4f2ec", ink: "#2a0a07", variant: 4, photo: "0010-imola-2025" },
    { name: "Monza Night", year: "2025", shell: "#171614", accent: "#e1160c", ink: "#f4f2ec", variant: 3, photo: "0013-monza-2025" },
    { name: "Vegas Chrome", year: "2024", shell: "#d8d5c9", accent: "#e1160c", ink: "#1a1a17", variant: 5, photo: "0012-singapore-2025" },
    { name: "Monaco 24", year: "2024", shell: "#f4f2ec", accent: "#e1160c", ink: "#1a1a17", variant: 0, photo: "0022-china-2024-grid" },
    { name: "Monza 24", year: "2024", shell: "#e1160c", accent: "#f4f2ec", ink: "#2a0a07", variant: 1, photo: "0015-imola-2025-car" },
    { name: "Sakura", year: "2024", shell: "#f4f2ec", accent: "#e1160c", ink: "#1a1a17", variant: 6, photo: "0011-japan-2025" },
    { name: "First Win", year: "2019", shell: "#e1160c", accent: "#f4f2ec", ink: "#2a0a07", variant: 3, photo: "0019-britain-2024" },
    { name: "Spa 19", year: "2019", shell: "#f4f2ec", accent: "#171614", ink: "#1a1a17", variant: 4, photo: "0020-spain-2022" },
    { name: "Rookie", year: "2018", shell: "#eae7dc", accent: "#e1160c", ink: "#1a1a17", variant: 2, photo: "0014-austria-2025" },
    { name: "Karting", year: "2014", shell: "#f4f2ec", accent: "#e1160c", ink: "#1a1a17", variant: 5, photo: "0023-austria-2024" },
  ];

  function helmetArt(h, i) {
    const id = "hc" + i;
    let livery = "";

    if (h.variant === 0) {
      livery = `<rect x="30" y="88" width="190" height="24" fill="${h.accent}"/>
                <rect x="30" y="122" width="190" height="7" fill="${h.accent}" opacity=".85"/>`;
    } else if (h.variant === 1) {
      livery = `<polygon points="30,96 214,66 214,92 30,124" fill="${h.accent}"/>
                <polygon points="30,140 214,112 214,120 30,148" fill="${h.accent}" opacity=".9"/>`;
    } else if (h.variant === 2) {
      livery = `<rect x="30" y="30" width="100" height="180" fill="${h.accent}"/>
                <rect x="136" y="30" width="14" height="180" fill="${h.accent}" opacity=".8"/>`;
    } else if (h.variant === 3) {
      livery = `<polygon points="30,60 120,30 120,120 30,150" fill="${h.accent}" opacity=".95"/>
                <polygon points="30,170 214,140 214,152 30,182" fill="${h.accent}" opacity=".9"/>`;
    } else if (h.variant === 4) {
      livery = `<path d="M30 120 Q90 74 150 108 T214 96 L214 132 Q150 144 90 116 T30 148 Z" fill="${h.accent}" opacity=".95"/>`;
    } else if (h.variant === 5) {
      livery = `<polygon points="30,72 214,102 214,136 30,106" fill="${h.accent}" opacity=".95"/>
                <polygon points="30,150 214,124 214,132 30,158" fill="${h.accent}" opacity=".7"/>`;
    } else {
      livery = `<circle cx="118" cy="106" r="34" fill="${h.accent}" opacity=".9"/>
                <circle cx="118" cy="106" r="18" fill="${h.shell}"/>
                <rect x="30" y="164" width="190" height="10" fill="${h.accent}" opacity=".85"/>`;
    }

    const numFill = h.shell === "#f4f2ec" || h.shell === "#eae7dc" || h.shell === "#d8d5c9" ? h.accent : h.ink;

    return `
      <svg viewBox="0 0 240 232" fill="none" aria-hidden="true">
        <defs>
          <clipPath id="${id}">
            <path d="M34 138c0-54 36-94 88-94s88 38 88 92c0 22-7 39-19 49l-9 12c-6 11-17 17-33 17h-52c-34 0-63-30-63-76Z"/>
          </clipPath>
          <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#ffffff" stop-opacity=".30"/>
            <stop offset=".55" stop-color="#ffffff" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <ellipse cx="122" cy="212" rx="70" ry="8" fill="#1a1a17" opacity=".13"/>
        <path d="M34 138c0-54 36-94 88-94s88 38 88 92c0 22-7 39-19 49l-9 12c-6 11-17 17-33 17h-52c-34 0-63-30-63-76Z" fill="${h.shell}" stroke="${h.ink}" stroke-opacity=".16" stroke-width="1.4"/>
        <g clip-path="url(#${id})">
          ${livery}
          <text x="52" y="196" font-family="Archivo, sans-serif" font-size="21" font-weight="700" fill="${numFill}" opacity=".92" letter-spacing="1">16</text>
          <path d="M34 138c0-54 36-94 88-94s88 38 88 92c0 22-7 39-19 49l-9 12c-6 11-17 17-33 17h-52c-34 0-63-30-63-76Z" fill="url(#${id}g)"/>
        </g>
        <path d="M96 106c34-9 76-11 104-5 9 2 14 9 13 18l-5 24c-2 12-11 18-23 18l-80 5c-9 1-14-5-13-15l3-32c0-6 2-10 5-13Z" fill="#191815" stroke="#f4f2ec" stroke-opacity=".3" stroke-width="2.6"/>
        <path d="M110 117c28-5 58-7 76-4" stroke="#f4f2ec" stroke-opacity=".5" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M100 154c30-2 66-5 88-7" stroke="#f4f2ec" stroke-opacity=".22" stroke-width="2"/>
        <path d="M120 154c22-1 44-3 62-5" stroke="${h.ink}" stroke-opacity=".35" stroke-width="7" stroke-linecap="round"/>
        <path d="M34 112 14 124l10 16 14-9Z" fill="${h.accent}"/>
        <path d="M38 96c9-28 32-48 62-52" stroke="#ffffff" stroke-opacity=".4" stroke-width="3.4" stroke-linecap="round"/>
        <rect x="152" y="166" width="32" height="9" rx="4" fill="${h.ink}" opacity=".5"/>
        <rect x="70" y="198" width="66" height="6" rx="3" fill="${h.ink}" opacity=".22"/>
        <path d="M196 126c8-4 14-1 15 8" stroke="${h.ink}" stroke-opacity=".25" stroke-width="2.4"/>
        <path d="M96 196c14-14 34-20 62-20h48" stroke="${h.ink}" stroke-opacity=".18" stroke-width="2.4"/>
        <path d="M74 78c14-16 32-24 52-26" stroke="${h.ink}" stroke-opacity=".22" stroke-width="3" stroke-linecap="round"/>
      </svg>`;
  }

  const grid = document.getElementById("helmetGrid");
  if (grid) {
    grid.innerHTML = HELMETS.map(
      (h, i) => `
      <a class="helmet" href="#helmets" data-year="${h.year}" aria-label="${h.name} ${h.year} helmet">
        <div class="art">${helmetArt(h, i)}</div>
        <img class="helmet-photo" src="assets/img/${h.photo}.webp" alt="Charles Leclerc wearing the ${h.name} helmet, ${h.year}" loading="lazy" />
        <div class="helmet-meta"><b>${h.name}</b><span>${h.year}</span></div>
      </a>`
    ).join("");

    const chips = document.querySelectorAll(".chip");
    chips.forEach((chip) => {
      chip.addEventListener("click", () => {
        chips.forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        const f = chip.dataset.filter;
        document.querySelectorAll(".helmet").forEach((card) => {
          const match = f === "all" || card.dataset.year === f;
          card.style.display = match ? "" : "none";
        });
      });
    });
  }

  /* ---------------- scroll-driven photo strip ---------------- */

  const strip = document.querySelector(".strip");
  const track = document.querySelector(".strip-track");
  if (strip && track && !reduced) {
    let raf = null;
    function update() {
      raf = null;
      const rect = strip.getBoundingClientRect();
      const vh = window.innerHeight;
      const progress = Math.max(0, Math.min(1, (vh - rect.top) / (vh + rect.height)));
      const distance = Math.max(0, track.scrollWidth - window.innerWidth + 40);
      const x = -distance * progress;
      track.style.transform = `translate3d(${x}px, 0, 0)`;
    }
    function onScroll() {
      if (raf) return;
      raf = requestAnimationFrame(update);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    update();
  } else if (track) {
    track.style.overflowX = "auto";
  }
})();
