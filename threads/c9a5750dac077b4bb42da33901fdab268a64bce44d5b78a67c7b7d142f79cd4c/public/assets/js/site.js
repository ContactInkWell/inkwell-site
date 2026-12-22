/* Shared site behaviour: chrome, loader, menu, route transitions,
   topographic contour field, scroll reveals, cursor. */

(function () {
  "use strict";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- chrome ---------------- */

  const headerHost = document.getElementById("site-header");
  if (headerHost) {
    const dark = document.body.dataset.header === "dark";
    headerHost.innerHTML = `
      <header class="hdr ${dark ? "on-dark-ui" : ""}" id="hdr">
        <a class="brand" href="index.html" aria-label="Charles Leclerc — home">
          <span class="brand-mark">16</span>
          <span class="brand-word"><b>Charles Leclerc</b><span>Scuderia Ferrari</span></span>
        </a>
        <nav class="nav" aria-label="Primary">
          <a href="on-track.html">On Track</a>
          <a href="off-track.html">Off Track</a>
          <a href="calendar.html">Calendar</a>
          <a href="index.html#helmets">Helmets</a>
        </nav>
        <div class="hdr-actions">
          <a class="btn-store" href="index.html#collection">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8h16l-1.4 12H5.4L4 8Z" stroke="currentColor" stroke-width="1.4"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8" stroke="currentColor" stroke-width="1.4"/></svg>
            <span>Store</span>
          </a>
          <button class="menu-btn" id="menuOpen" aria-label="Open menu" aria-expanded="false"><i></i></button>
        </div>
      </header>`;
  }

  const menuHost = document.createElement("div");
  menuHost.innerHTML = `
    <div id="menu" aria-hidden="true">
      <div class="menu-grid">
        <nav class="menu-links" aria-label="Menu">
          <a href="index.html"><small>01</small>Home</a>
          <a href="on-track.html"><small>02</small>On Track</a>
          <a href="off-track.html"><small>03</small>Off Track</a>
          <a href="calendar.html"><small>04</small>Calendar</a>
          <a href="index.html#helmets"><small>05</small>Helmets</a>
        </nav>
        <div class="menu-side">
          <img src="assets/img/0006-melbourne-walk-2026-a.webp" alt="Charles Leclerc in Ferrari team kit at the Melbourne Walk, 2026" loading="lazy" />
          <p>Charles Leclerc. Ferrari number 16. Monaco born, Maranello made.</p>
          <div class="menu-socials">
            <a href="https://www.instagram.com/charles_leclerc/" target="_blank" rel="noopener">Instagram</a>
            <a href="https://www.tiktok.com/@charlesleclerc" target="_blank" rel="noopener">TikTok</a>
            <a href="https://www.youtube.com/@CharlesLeclerc" target="_blank" rel="noopener">YouTube</a>
            <a href="https://x.com/Charles_Leclerc" target="_blank" rel="noopener">X</a>
          </div>
        </div>
      </div>
      <div class="menu-foot">
        <span>© <span data-year>2026</span> — Fan tribute</span>
        <span>Monaco · Maranello</span>
        <button id="menuClose" style="letter-spacing:.15em;text-transform:uppercase;font-size:.66rem">Close ×</button>
      </div>
    </div>`;
  document.body.appendChild(menuHost.firstElementChild);

  const hdr = document.getElementById("hdr");
  const menu = document.getElementById("menu");
  const menuOpen = document.getElementById("menuOpen");
  const menuClose = document.getElementById("menuClose");

  function openMenu() {
    menu.classList.add("open");
    menu.setAttribute("aria-hidden", "false");
    menuOpen.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
  }
  function closeMenu() {
    menu.classList.remove("open");
    menu.setAttribute("aria-hidden", "true");
    menuOpen.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }
  if (menuOpen) menuOpen.addEventListener("click", openMenu);
  if (menuClose) menuClose.addEventListener("click", closeMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });

  /* active nav state */
  const page = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav a").forEach((a) => {
    const raw = a.getAttribute("href");
    if (raw.includes("#")) return;
    if (raw === page) a.setAttribute("aria-current", "page");
  });

  /* header scroll state */
  let lastY = window.scrollY;
  function onScroll() {
    if (!hdr) return;
    const y = window.scrollY;
    hdr.classList.toggle("is-scrolled", y > 60);
    lastY = y;
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  document.querySelectorAll("[data-year]").forEach((el) => {
    el.textContent = new Date().getFullYear();
  });

  /* ---------------- footer ---------------- */

  const footHost = document.getElementById("site-footer");
  if (footHost) {
    footHost.innerHTML = `
      <footer class="site-foot">
        <div class="foot-portrait">
          <img src="assets/img/0006-melbourne-walk-2026-a.webp" alt="Charles Leclerc in Ferrari red at Albert Park, Melbourne, 2026" loading="lazy" />
          <p class="fp-sign">Charles</p>
          <p class="fp-mark" aria-hidden="true">16</p>
        </div>
        <div class="wrap">
          <div class="foot-main">
            <div>
              <h4>The driver</h4>
              <a class="fbig" href="on-track.html">On Track ↗</a>
              <a class="fbig" href="off-track.html">Off Track ↗</a>
              <a class="fbig" href="calendar.html">2026 Calendar ↗</a>
            </div>
            <div>
              <h4>Shop &amp; enquiries</h4>
              <a href="index.html#collection">The collection</a>
              <a href="mailto:hello@charlesleclerc.example">Business enquiries</a>
              <a href="mailto:press@charlesleclerc.example">Press &amp; media</a>
            </div>
            <div>
              <h4>Follow</h4>
              <a href="https://www.instagram.com/charles_leclerc/" target="_blank" rel="noopener">Instagram</a>
              <a href="https://www.tiktok.com/@charlesleclerc" target="_blank" rel="noopener">TikTok</a>
              <a href="https://www.youtube.com/@CharlesLeclerc" target="_blank" rel="noopener">YouTube</a>
              <a href="https://x.com/Charles_Leclerc" target="_blank" rel="noopener">X / Twitter</a>
            </div>
          </div>
          <div class="foot-legal">
            <p>Unofficial fan tribute. Not affiliated with Scuderia Ferrari, the Formula 1 group or Charles Leclerc.
            Photography from Wikimedia Commons under CC BY / CC BY-SA licences, credited on each image page —
            see <a href="credits.html">image credits</a>. Red is a livery, not a promise.</p>
            <p>© <span data-year>2026</span> — Built with respect for the number 16.</p>
          </div>
        </div>
      </footer>`;
  }

  /* ---------------- loader ---------------- */

  const loader = document.getElementById("loader");
  if (loader) {
    document.body.classList.add("is-loading");
    const finish = () => {
      loader.classList.add("done");
      document.body.classList.remove("is-loading");
      document.querySelectorAll(".hero").forEach((h) => h.classList.add("ready"));
      setTimeout(() => loader.remove(), 1400);
    };
    const delay = reduced ? 120 : 1500;
    if (document.readyState === "complete") setTimeout(finish, delay);
    else window.addEventListener("load", () => setTimeout(finish, delay));
    setTimeout(finish, delay + 2200);
  } else {
    document.querySelectorAll(".hero").forEach((h) => h.classList.add("ready"));
  }

  /* ---------------- route wipe ---------------- */

  const wipe = document.createElement("div");
  wipe.id = "wipe";
  wipe.innerHTML = `<span>16</span>`;
  document.body.appendChild(wipe);

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("http") || href.startsWith("mailto:") || href.startsWith("#")) return;
    if (a.target === "_blank") return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (reduced) return;
    e.preventDefault();
    closeMenu();
    wipe.classList.add("run");
    setTimeout(() => {
      location.href = url.href;
    }, 620);
  });

  /* ---------------- contour field ---------------- */

  const canvas = document.getElementById("contours");
  if (canvas && !reduced) {
    const ctx = canvas.getContext("2d");
    let w, h, dpr, t = 0, raf = null;

    const rings = [];
    for (let i = 0; i < 48; i++) {
      rings.push({
        r: 26 + i * 21,
        phase: i * 0.62,
        a1: 0.05 + (i % 4) * 0.006,
        a2: 0.022 + (i % 3) * 0.006,
        a3: 0.012 + (i % 5) * 0.003,
        k1: 3,
        k2: 5,
        k3: 8,
        cx: 0.63 + Math.sin(i * 0.16) * 0.035,
        cy: 0.44 + Math.cos(i * 0.13) * 0.03,
        speed: 0.00004 + (i % 5) * 0.000012,
      });
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(time) {
      const dark = document.documentElement.classList.contains("dark-view");
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = "rgba(28, 26, 22, 0.085)";
      const base = Math.min(w, h);
      for (const ring of rings) {
        const cx = ring.cx * w;
        const cy = ring.cy * h;
        const R = (ring.r / 1000) * base;
        const flat = 0.78;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.08; a += 0.045) {
          const p = ring.phase + time * ring.speed;
          const rr =
            R *
            (1 +
              ring.a1 * Math.sin(ring.k1 * a + p) +
              ring.a2 * Math.sin(ring.k2 * a - p * 1.4) +
              ring.a3 * Math.sin(ring.k3 * a + p * 0.7));
          const x = cx + Math.cos(a) * rr;
          const y = cy + Math.sin(a) * rr * flat;
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener("resize", resize);
    draw(0);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
      } else {
        raf = requestAnimationFrame(draw);
      }
    });
  }

  /* ---------------- reveal ---------------- */

  const revealTargets = document.querySelectorAll(".reveal, [data-reveal]");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
    );
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach((el) => el.classList.add("in"));
  }

  /* ---------------- cursor ---------------- */

  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !reduced) {
    const ring = document.createElement("div");
    ring.className = "cursor";
    const dot = document.createElement("div");
    dot.className = "cursor-dot";
    document.body.append(ring, dot);
    let rx = -100, ry = -100, dx = -100, dy = -100;
    window.addEventListener("mousemove", (e) => {
      dx = e.clientX;
      dy = e.clientY;
      document.body.classList.add("has-cursor");
    });
    (function loop() {
      rx += (dx - rx) * 0.14;
      ry += (dy - ry) * 0.14;
      ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
      dot.style.transform = `translate(${dx}px, ${dy}px) translate(-50%, -50%)`;
      requestAnimationFrame(loop);
    })();
  }

  /* ---------------- hero helmet lens ---------------- */

  const hero = document.querySelector(".hero");
  const lens = document.getElementById("heroLens");
  if (hero && lens && !reduced && window.matchMedia("(hover: hover)").matches) {
    const place = (x, y) => {
      lens.style.transform = `translate(${x + 92}px, ${y + 8}px) translate(-50%, -50%)`;
    };
    const start = () => {
      const r = hero.getBoundingClientRect();
      place(r.width * 0.56, r.height * 0.38);
    };
    start();
    hero.addEventListener("mouseenter", (e) => {
      const r = hero.getBoundingClientRect();
      place(e.clientX - r.left, e.clientY - r.top);
      lens.classList.add("is-on");
    });
    hero.addEventListener("mousemove", (e) => {
      const r = hero.getBoundingClientRect();
      place(e.clientX - r.left, e.clientY - r.top);
      lens.classList.add("is-on");
    });
    hero.addEventListener("mouseleave", () => lens.classList.remove("is-on"));
    window.addEventListener("resize", start);
  }
})();
