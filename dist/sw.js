// Inkwell service worker: offline reading support.
const CACHE = "inkwell-v218";
const SHELL = [
  "/",
  "/index.html",
  "/css/styles.css",
  "/manifest.webmanifest",
  "/assets/icon.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => fetch(u, { cache: "no-store" }).then((r) => (r && r.status === 200 ? c.put(u, r) : null)).catch(() => {}))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Account API calls must always reach the network, never the cache.
  if (url.pathname.startsWith("/api/")) return;
  // Chapter text files: serve from cache when present, refresh in background.
  if (url.pathname.startsWith("/assets/texts/")) {
    const net = fetch(req, { cache: "no-store" }).then((res) => {
      if (res && res.status === 200) caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(caches.match(req).then((cached) => cached || net));
    return;
  }
  // Covers: cache-first, fetch on miss.
  if (url.pathname.startsWith("/assets/covers/")) {
    e.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
        })
      )
    );
    return;
  }
  // Versioned JS/CSS: cache-first because a new deploy changes the ?v= number.
  if ((url.pathname.startsWith("/js/") || url.pathname.startsWith("/css/")) && url.searchParams.has("v")) {
    const net = fetch(req).then((res) => {
      if (res && res.status === 200) caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(caches.match(req).then((cached) => cached || net));
    return;
  }
  // app.js and index.html: never cache, always fetch fresh so updates load.
  if (url.pathname === "/js/app.js" || url.pathname === "/index.html" || url.pathname === "/") {
    e.respondWith(fetch(req, { cache: "no-store" }).catch(() => caches.match(req)));
    return;
  }
  // App shell and code: network-first so updates arrive promptly, cache fallback.
  if (req.mode === "navigate" || /\.(html|js|css)$/i.test(url.pathname)) {
    e.respondWith(
      fetch(req, { cache: "no-store" }).then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }
  // Everything else: cache-first.
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(req, clone));
        }
        return res;
      }).catch(() => cached);
    })
  );
});