/* Inkwell — app logic: hash router, views, and browser-local state. */
(function () {
  "use strict";

  // Bump this when text assets change so old service-worker caches are bypassed.
  const ASSET_VERSION = "174";

  const cleanText = (s) => String(s == null ? "" : s).replace(/_/g, "");

  const GENRES = window.GENRES;
  const SUPABASE_URL = "https://iziioiwummrgdswtzqdi.supabase.co";
  const SUPABASE_KEY = "sb_publishable_u_RDbtoIrI4GnHmh7OhmSQ_NDLB3poe";
  const ADMIN_EMAIL = "garg.dhruv.in@gmail.com";
  const MOTIFS = window.MOTIFS;
  // Safe cover image load/error handling (avoids inline-script breakage on titles with quotes).
  window.__coverLoad = function (img) {
    if (!img) return;
    if (img.naturalWidth < 40) {
      // tiny placeholder: try OpenLibrary search for a real cover id
      if (!img.dataset.tried || img.dataset.tried === "1") {
        img.dataset.tried = "2";
        var title = img.getAttribute("data-title") || "";
        var p = img.parentElement;
        fetch("https://openlibrary.org/search.json?q=" + encodeURIComponent(title) + "&fields=cover_i&limit=1")
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var ci = j && j.docs && j.docs[0] && j.docs[0].cover_i;
            if (ci) { img.style.display = ""; img.src = "https://covers.openlibrary.org/b/id/" + ci + "-L.jpg"; }
            else { img.style.display = "none"; if (p) p.classList.add("cover-fallback"); }
          })
          .catch(function () { img.style.display = "none"; if (p) p.classList.add("cover-fallback"); });
        return;
      }
      img.style.display = "none";
      if (img.parentElement) img.parentElement.classList.add("cover-fallback");
    } else if (img.parentElement) {
      img.parentElement.classList.add("has-cover");
      img.classList.add("cover-loaded");
    }
  };
  window.__coverErr = function (img) {
    if (!img) return;
    var tried = img.dataset.tried || "";
    var title = img.getAttribute("data-title") || "";
    var author = img.getAttribute("data-author") || "";
    if (tried === "") {
      img.dataset.tried = "1";
      img.src = "https://covers.openlibrary.org/b/title/" + encodeURIComponent(title) + "-L.jpg" + (author ? "?author=" + encodeURIComponent(author) : "");
      return;
    }
    if (tried === "1") {
      img.dataset.tried = "2";
      // Ask OpenLibrary for a real cover id before giving up.
      var p = img.parentElement;
      var q = title + (author ? " " + author : "");
      fetch("https://openlibrary.org/search.json?q=" + encodeURIComponent(q) + "&fields=cover_i&limit=1")
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var ci = j && j.docs && j.docs[0] && j.docs[0].cover_i;
          if (ci) { img.src = "https://covers.openlibrary.org/b/id/" + ci + "-L.jpg"; }
          else { img.style.display = "none"; if (p) p.classList.add("cover-fallback"); }
        })
        .catch(function () { img.style.display = "none"; if (p) p.classList.add("cover-fallback"); });
      return;
    }
    img.style.display = "none";
    if (img.parentElement) img.parentElement.classList.add("cover-fallback");
  };
  function normalizeStory(s) {
    // A few older entries stored the author as a plain name string.
    if (typeof s.author === "string") {
      const name = s.author;
      const handle = name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "author";
      s = Object.assign({}, s, { author: { name: name, handle: handle } });
    }
    // Real chapter titles (built from each full text) so the story page, table of
    // contents and reader all show the same chapter count before the text loads.
    const chTitles = window.BOOK_CHAPTERS && window.BOOK_CHAPTERS[s.id];
    if (chTitles && chTitles.length > 1 && Array.isArray(s.chapters) && s.chapters.length === 1 && !String((s.chapters[0] && s.chapters[0].body) || "").trim()) {
      const chComments = s.chapters[0].comments || [];
      s = Object.assign({}, s, {
        chapters: chTitles.map((t, i) => ({ title: cleanText(t), body: "", comments: i === 0 ? chComments : [] })),
        __split: true
      });
    }
    if (s.title) s.title = cleanText(s.title).replace(/\s+/g, " ").trim();
    if (s.desc) s.desc = cleanText(s.desc).replace(/\s+/g, " ").trim();
    if (s.author && s.author.name) s.author = Object.assign({}, s.author, { name: cleanText(s.author.name).replace(/\s+/g, " ").trim() });
    if (Array.isArray(s.chapters)) s.chapters = s.chapters.map((ch) => Object.assign({}, ch, { title: cleanText(ch.title), body: cleanText(ch.body) }));
    if (s.reads === undefined || s.reads === null) s.reads = 0;
    if (s.votes === undefined || s.votes === null) s.votes = 0;
    if (s.complete === undefined) s.complete = true;
    return s;
  }
  // Books with a Gutenberg id load their real text from /api/book-text on demand.
  function isRemoteBook(s) {
    if (!s) return false;
    if (s.gid) return true;
    if (s.olKey) return true; // Open Library metadata+cover entries (no full text)
    if (s.cover && /^https:\/\/archive\.org\//.test(String(s.cover))) return true; // Internet Archive cover entries
    const tu = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl || "";
    return /^\/api\/book-text\?gid=\d+/.test(String(tu));
  }
  // Heavy book batches load after first paint (see loadDeferredData at the end).
  const RAW_SEED = (window.STORIES || []).concat(
    window.EXTRA_STORIES || [],
    window.MORE_STORIES || [],
    window.NEW_STORIES_A || [],
    window.NEW_STORIES_B || [],
    window.NEW_STORIES_D || [],
    window.NEW_STORIES_E || [],
    window.NEW_STORIES_F || [],
    window.REAL_STORIES || [],
    window.MORE_REAL_STORIES || [],
    window.MORE_REAL_STORIES_2 || [],
    window.MORE_REAL_STORIES_3 || [],
    window.MORE_REAL_STORIES_4 || []
  ).map(normalizeStory).filter((s) => {
    if (isRemoteBook(s)) return true;
    if (!Array.isArray(window.TEXT_FILES) || !window.TEXT_FILES.length) return true;
    const tu = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl;
    if (!tu) return false;
    const base = String(tu).split("/").pop().split("?")[0];
    return window.TEXT_FILES.indexOf(base) >= 0;
  });
  // Deduplicate by title + author (keep first occurrence).
  const _seenTitles = new Set();
  const _deduped = RAW_SEED.filter((s) => {
    const key = (s.title || "").toLowerCase() + "|" + ((s.author && s.author.name) || "").toLowerCase();
    if (_seenTitles.has(key)) return false;
    _seenTitles.add(key);
    return true;
  });
  // Replace RAW_SEED contents (const reassignment not possible, so splice).
  RAW_SEED.length = 0;
  _deduped.forEach((s) => RAW_SEED.push(s));
  const EXTRAS = window.STORY_EXTRAS || {};

  // Merge extra scenes and new chapters onto the base stories.
  function applyExtras(list) {
    return list.map((s) => {
      const ex = EXTRAS[s.id];
      if (!ex) return s;
      const chapters = s.chapters.map((ch, i) => {
        const add = ex.append && ex.append[i];
        return { title: cleanText(ch.title), body: cleanText(add ? ch.body + "\n\n" + add : ch.body), comments: ch.comments };
      });
      (ex.extra || []).forEach((ch) => chapters.push(Object.assign({}, ch, { title: cleanText(ch.title), body: cleanText(ch.body) })));
      return Object.assign({}, s, { chapters: chapters, complete: ex.complete !== undefined ? ex.complete : s.complete });
    });
  }

  const SEED = applyExtras(RAW_SEED);
  const SEED_BY_ID = new Map();
  const SEED_TITLE_KEYS = new Set();
  const storyTitleKey = (s) => (s.title || "").toLowerCase() + "|" + ((s.author && s.author.name) || "").toLowerCase();
  SEED.forEach((s) => { SEED_BY_ID.set(s.id, s); SEED_TITLE_KEYS.add(storyTitleKey(s)); });

  // Add a late-loaded batch of books without touching books already present.
  function ingestStories(list) {
    if (!Array.isArray(list) || !list.length) return false;
    const fresh = [];
    const seen = new Set();
    const seenTitles = new Set();
    for (const raw of list) {
      const s = normalizeStory(raw);
      if (!s || !s.id || SEED_BY_ID.has(s.id) || seen.has(s.id)) continue;
      // Only keep books whose real text file exists (remote Gutenberg books are always kept).
      if (!isRemoteBook(s) && Array.isArray(window.TEXT_FILES) && window.TEXT_FILES.length) {
        const tu = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl;
        const base = tu ? String(tu).split("/").pop().split("?")[0] : "";
        if (!base || window.TEXT_FILES.indexOf(base) < 0) continue;
      }
      const key = storyTitleKey(s);
      if (seenTitles.has(key) || SEED_TITLE_KEYS.has(key)) continue;
      seen.add(s.id);
      seenTitles.add(key);
      fresh.push(s);
    }
    if (!fresh.length) return false;
    applyExtras(fresh).forEach((s) => { SEED.push(s); SEED_BY_ID.set(s.id, s); SEED_TITLE_KEYS.add(storyTitleKey(s)); });
    return true;
  }
  const WRITE_PALETTES = window.WRITE_PALETTES;
  const NEW_IDS = ["dorian-gray", "sense-sensibility", "emma", "persuasion", "northanger-abbey", "little-women", "call-wild", "white-fang", "gulliver", "robinson-crusoe", "three-musketeers", "iron-mask", "a-princess-mars", "carmilla", "lost-world", "king-solomons-mines", "tarzan", "thirty-nine-steps", "prisoner-zenda", "tenant-wildfell", "age-innocence", "anne-green-gables", "wind-willows", "wizard-oz", "five-children-it", "three-men-boat", "awakening", "meditations", "mysterious-affair-styles"];
  const FEATURED_ID = "dorian-gray";

  const SIZES = [15, 17, 19, 21.5, 24, 27.5];
  const THEMES = ["light", "sepia", "cream", "sage", "rose", "dusk", "dark"];
  const THEME_LABELS = { light: "Light", sepia: "Sepia", cream: "Cream", sage: "Sage", rose: "Rose", dusk: "Dusk", dark: "Dark" };
  const FONTS = ["serif", "sans", "easy", "georgia", "verdana"];
  const FONT_LABELS = { serif: "Serif", sans: "Sans", easy: "Easy read", georgia: "Georgia", verdana: "Verdana" };
  const PAGE_KEYS = ["small", "medium", "large"];
  const PAGE_SIZES = { small: { label: "Small", w: 390 }, medium: { label: "Medium", w: 470 }, large: { label: "Large", w: 555 } };
  const LINE_LABELS = ["Compact", "Normal", "Relaxed"];
  const PARA_LABELS = ["Tight", "Normal", "Airy"];
  const READER_DEFAULTS = { size: 2, theme: "light", font: "serif", line: 1, align: "justify", pageSize: "medium", para: 1, dropcap: true, themeV: 4, weeklyGoalMinutes: 0, dailyGoalMinutes: 0, readRate: 1, readPitch: 1, readVolume: 1, readVoice: "", readAutoAdvance: true, readHighlight: true };
  const SITE_THEMES = ["aurora", "blush", "berry", "violet", "lagoon", "ocean", "moss", "gold", "cocoa", "slate", "paper", "ink", "glass", "smoke", "xmas"];
  const SITE_THEME_LABELS = { aurora: "Aurora", blush: "Blush", berry: "Berry", violet: "Violet", lagoon: "Lagoon", ocean: "Ocean", moss: "Moss", gold: "Gold", cocoa: "Cocoa", slate: "Slate", paper: "Paper", ink: "Ink", glass: "Glass", smoke: "Smoke", xmas: "Christmas" };
  const SITE_ACCENTS = [
    { id: "default", label: "Theme default", c: "", d: "", s: "" },
    { id: "orange", label: "Ember", c: "#d04200", d: "#b83800", s: "#fff0e8" },
    { id: "rose", label: "Rose", c: "#d6336c", d: "#b02a57", s: "#ffeaf1" },
    { id: "violet", label: "Violet", c: "#6d4bd8", d: "#5838b8", s: "#f0ecff" },
    { id: "ocean", label: "Ocean", c: "#1f72c9", d: "#165ba3", s: "#e8f3ff" },
    { id: "forest", label: "Forest", c: "#1f8a5b", d: "#176e48", s: "#e6f6ee" },
    { id: "gold", label: "Gold", c: "#b07a12", d: "#8f620d", s: "#fdf2db" },
    { id: "teal", label: "Teal", c: "#0f766e", d: "#0b5d57", s: "#e3f5f3" },
    { id: "berry", label: "Berry", c: "#be185d", d: "#9a124b", s: "#fde8f1" },
    { id: "indigo", label: "Indigo", c: "#4338ca", d: "#332aa5", s: "#eae8ff" },
    { id: "graphite", label: "Graphite", c: "#374151", d: "#1f2937", s: "#edf0f4" }
  ];
  const SITE_FONT_STACKS = {
    default: {
      display: '"Fraunces", "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
      ui: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    },
    classic: {
      display: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
      ui: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    },
    clean: {
      display: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      ui: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    },
    mono: {
      display: 'ui-monospace, "Cascadia Mono", Consolas, "Liberation Mono", monospace',
      ui: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    }
  };
  const SITE_WIDTHS = ["comfortable", "wide", "full"];
  const SITE_CORNER_OPTS = ["round", "soft", "sharp"];
  const SITE_BTN_OPTS = ["gradient", "solid", "outline"];
  const SITE_BG_OPTS = ["vivid", "soft", "plain"];
  const AVATAR_STYLES = ["sunset", "ocean", "rose", "mint", "gold", "midnight"];
  const PROFILE_THEMES = ["sunset", "ocean", "rose", "mint", "midnight", "gold"];
  const PROFILE_THEME_LABELS = { sunset: "Sunset", ocean: "Ocean", rose: "Rose", mint: "Mint", midnight: "Midnight", gold: "Gold" };

  const app = document.getElementById("app");

  // Accounts are handled by our own worker API (/api/*), so there is no third-party SDK to load.
  const sb = { ready: true };

  /* ---------------- Icons ---------------- */

  const ICON = {
    arrowRight:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    arrowLeft:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    book:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10.3 5 7.8 4.6 5 5.5v13c2.8-.9 5.3-.5 7 1 1.7-1.5 4.2-1.9 7-1v-13c-2.8-.9-5.3-.5-7 1zM12 6.5v13"/></svg>',
    pen:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4.5-1L20 7.5 16.5 4 5 15.5 4 20zM14.5 6l3.5 3.5"/></svg>',
    plus:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>',
    heart:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.2l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/></svg>',
    bookmark:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h11v17L12 16.5l-5.5 4z"/></svg>',
    moon:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/></svg>',
    eye:
      '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    pin:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    user:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5"/></svg>'
  };

  const gIcon = (inner) =>
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + "</svg>";

  const GENRE_META = {
    "Classics": { bg: "linear-gradient(140deg,#f2ede4,#e2d8c8)", fg: "#5b4636", icon: gIcon('<path d="M4 5h7v14H4zM13 5h7v14h-7z"/><path d="M11 5v14"/>') },
    "Poetry": { bg: "linear-gradient(140deg,#f3e8f7,#e4d0ee)", fg: "#6a3a84", icon: gIcon('<path d="M5 19c4-1 8-5 12-14M9 15l1.5 3M14 10l2.5 2"/>') },
    "Philosophy": { bg: "linear-gradient(140deg,#e7eef2,#cddce4)", fg: "#334c5e", icon: gIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') },
    "Biography": { bg: "linear-gradient(140deg,#f6eadf,#ecdbc8)", fg: "#7a4a2a", icon: gIcon('<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>') },
    "History": { bg: "linear-gradient(140deg,#eae6dc,#d9d0be)", fg: "#5e4c32", icon: gIcon('<path d="M4 20h16M6 20V9M10 20V9M14 20V9M18 20V9M3 9l9-5 9 5"/>') },
    "Science": { bg: "linear-gradient(140deg,#e2f0ee,#c4e0dc)", fg: "#1f665e", icon: gIcon('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M8.5 15h7"/>') },
    "Fantasy": { bg: "linear-gradient(140deg,#e0f2ee,#c5e5df)", fg: "#0e615b", icon: gIcon('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>') },
    "Romance": { bg: "linear-gradient(140deg,#fde5ea,#f9cdd6)", fg: "#a8324c", icon: gIcon('<path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.2l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/>') },
    "Science Fiction": { bg: "linear-gradient(140deg,#e2e7fc,#c8d3f8)", fg: "#33409a", icon: gIcon('<circle cx="12" cy="12" r="5.5"/><ellipse cx="12" cy="12" rx="10.5" ry="3.6" transform="rotate(-24 12 12)"/>') },
    "Mystery": { bg: "linear-gradient(140deg,#f3ecd9,#e7dcc0)", fg: "#6b5626", icon: gIcon('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>') },
    "Thriller": { bg: "linear-gradient(140deg,#e3eaf1,#c9d7e4)", fg: "#2e4a66", icon: gIcon('<path d="M13 2L4.5 13.5H11L10 22l9-12h-6.5L13 2z"/>') },
    "Horror": { bg: "linear-gradient(140deg,#ece3f5,#dbc9ee)", fg: "#5a2d84", icon: gIcon('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>') },
    "Adventure": { bg: "linear-gradient(140deg,#fdebd8,#f8d6b3)", fg: "#9a4c12", icon: gIcon('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8 4.8-2.2z"/>') },
    "Teen Fiction": { bg: "linear-gradient(140deg,#e4f3e2,#cbe8c6)", fg: "#2f7a3e", icon: gIcon('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5z"/>') },
    "Drama": { bg: "linear-gradient(140deg,#fae3e6,#f3c7ce)", fg: "#9b2238", icon: gIcon('<circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5v-7z"/>') },
    "Humor": { bg: "linear-gradient(140deg,#fff1cf,#fde1a3)", fg: "#8a5a06", icon: gIcon('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.4 2.1 2.1 3.5 2.1s2.6-.7 3.5-2.1M9 9.5h.01M15 9.5h.01"/>') },
    "Non-fiction": { bg: "linear-gradient(140deg,#ece8e4,#dcd6cf)", fg: "#4c423a", icon: gIcon('<path d="M4 20l4.5-1L20 7.5 16.5 4 5 15.5 4 20zM14.5 6l3.5 3.5"/>') },
    "Historical Fiction": { bg: "linear-gradient(140deg,#f0e6d2,#e2d2b4)", fg: "#6b4a1e", icon: gIcon('<path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/>') },
    "Contemporary": { bg: "linear-gradient(140deg,#e8f0f8,#cfdcea)", fg: "#2a4a6a", icon: gIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') },
    "Dark Romance": { bg: "linear-gradient(140deg,#1a0a1a,#3a1a3a)", fg: "#e0416b", icon: gIcon('<path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.2l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/><path d="M12 3v3"/>') },
    "Fantasy Romance": { bg: "linear-gradient(140deg,#f3e8ff,#e0d4f7)", fg: "#6b3fa0", icon: gIcon('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.2l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/>') },
    "Psychological Thriller": { bg: "linear-gradient(140deg,#e8e8f0,#d4d4e4)", fg: "#2a2a4a", icon: gIcon('<path d="M13 2L4.5 13.5H11L10 22l9-12h-6.5L13 2z"/><circle cx="12" cy="12" r="9"/>') },
    "Contemporary Romance": { bg: "linear-gradient(140deg,#fde8f0,#f9d0e0)", fg: "#a8324c", icon: gIcon('<path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.2l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/><circle cx="12" cy="12" r="3"/>') },
    "Education": { bg: "linear-gradient(140deg,#e6f0ff,#cfe0fb)", fg: "#1f4a9a", icon: gIcon('<path d="M3 8l9-4 9 4-9 4-9-4z"/><path d="M7 11v5c2 1.6 4 2.4 5 2.4s3-.8 5-2.4v-5"/><path d="M21 8v6"/>') },
    "Gaming": { bg: "linear-gradient(140deg,#ede7ff,#d8ccfa)", fg: "#4c2e9a", icon: gIcon('<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7 10v4M5 12h4"/><circle cx="16" cy="11" r=".8" fill="currentColor"/><circle cx="18.5" cy="13.5" r=".8" fill="currentColor"/>') },
    "Stocks & Money": { bg: "linear-gradient(140deg,#e4f5ea,#c9ebd6)", fg: "#17643a", icon: gIcon('<path d="M4 19V5M4 19h16"/><path d="M7 15l4-4 3 3 5-7"/><path d="M15 7h4v4"/>') },
    "Daily Life": { bg: "linear-gradient(140deg,#fff1de,#ffe0bd)", fg: "#8a4a12", icon: gIcon('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>') }
  };

  /* ---------------- Local storage ---------------- */

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem("inkwell:" + key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem("inkwell:" + key, JSON.stringify(value));
        return true;
      } catch (e) {
        /* storage may be unavailable; the app still works for this visit */
        return false;
      }
    }
  };

  const state = {
    saved: store.get("saved", []),
    votes: store.get("votes", {}),
    progress: store.get("progress", {}),
    settings: (function () {
      const stored = store.get("settings", {});
      const base = Object.assign({}, READER_DEFAULTS, stored);
      // one-time move: new reader options + 6-step text sizes (old 0..3 -> 1..4)
      if (stored.themeV !== READER_DEFAULTS.themeV) {
        const oldSize = Number.isFinite(Number(stored.size)) ? Number(stored.size) : 1;
        base.size = Math.min(SIZES.length - 1, Math.max(0, oldSize + 1));
        base.theme = THEMES.indexOf(stored.theme) >= 0 ? stored.theme : (stored.theme === "oled" ? "dark" : "light");
        base.font = "serif"; base.line = 1; base.align = "justify"; base.pageSize = "medium";
        base.themeV = READER_DEFAULTS.themeV;
      }
      return base;
    })(),
    mine: store.get("mine", []),
    comments: store.get("comments", {}),
    commentName: store.get("commentName", ""),
    account: store.get("account", null),
    cloudUser: null,
    siteTheme: store.get("siteTheme", "berry"),
    siteMode: store.get("siteMode", "light"),
    siteCustom: store.get("siteCustom", {}),
    feedback: store.get("feedback", []),
    recentSearches: store.get("recentSearches", []),
    bookmarks: store.get("bookmarks", {}),
    collections: store.get("collections", []),
    readingSessions: store.get("readingSessions", {}),
    readingMinutes: store.get("readingMinutes", {}),
    offline: store.get("offline", []),
    readingTimeByBook: store.get("readingTimeByBook", {}),
    homeWidgets: store.get("homeWidgets", []),
    highlights: store.get("highlights", {}),
    friends: store.get("friends", []),
    pendingFriends: store.get("pendingFriends", []),
    chats: store.get("chats", {}),
    knownUsers: store.get("knownUsers", []),
    incomingRequests: store.get("incomingRequests", []),
    sentRequests: store.get("sentRequests", []),
    acceptedRequests: store.get("acceptedRequests", []),
    handledRequests: store.get("handledRequests", []),
    notifications: store.get("notifications", []),
    cloudPending: store.get("cloudPending", null)
  };
  // Normalize collections: ensure each has an id.
  (function () {
    let changed = false;
    state.collections = (state.collections || []).map((c) => {
      if (!c.id) { c = Object.assign({}, c, { id: "c" + Date.now() + Math.random().toString(36).slice(2, 7) }); changed = true; }
      if (!Array.isArray(c.ids)) { c.ids = []; changed = true; }
      return c;
    });
    if (changed) persist("collections");
  })();
  // Seed the local reader directory with the profile on this device.
  (function () {
    if (!Array.isArray(state.knownUsers)) state.knownUsers = [];
    if (!Array.isArray(state.incomingRequests)) state.incomingRequests = [];
    if (!Array.isArray(state.sentRequests)) state.sentRequests = [];
    if (!Array.isArray(state.acceptedRequests)) state.acceptedRequests = [];
    if (!Array.isArray(state.handledRequests)) state.handledRequests = [];
    if (state.account && state.account.username && !state.knownUsers.some((u) => String(u.username || "").toLowerCase() === String(state.account.username).toLowerCase())) {
      state.knownUsers.push({ username: state.account.username, name: state.account.name || state.account.username, at: state.account.joined || Date.now() });
      store.set("knownUsers", state.knownUsers);
    }
  })();

  let editingHighlight = null;

  let _suppressCloudPush = false;
  function persist(key) {
    const r = store.set(key, state[key]);
    if (!_suppressCloudPush && typeof cloudPush === "function") cloudPush();
    return r;
  }

  const BACKUP_KEYS = ["saved", "votes", "progress", "settings", "mine", "comments", "commentName", "account", "siteTheme", "siteMode", "siteCustom", "feedback", "recentSearches", "bookmarks", "collections", "readingSessions", "readingMinutes", "offline", "readingTimeByBook", "homeWidgets", "highlights", "friends", "pendingFriends", "chats", "notifications"];
  function exportData() {
    const data = {};
    BACKUP_KEYS.forEach((k) => { data[k] = store.get(k, null); });
    data.__exported = new Date().toISOString();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "inkwell-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Backup downloaded");
  }
  function importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(String(reader.result || "")); } catch (e) { toast("Invalid backup file"); return; }
      if (!data || typeof data !== "object") { toast("Invalid backup file"); return; }
      let count = 0;
      BACKUP_KEYS.forEach((k) => {
        if (Object.prototype.hasOwnProperty.call(data, k)) {
          state[k] = data[k];
          persist(k);
          count++;
        }
      });
      toast("Restored " + count + " data sets. Reloading…");
      setTimeout(() => location.reload(), 900);
    };
    reader.readAsText(file);
  }
  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(field); field = ""; }
        else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ""; }
        else if (ch === '\r') { /* skip */ }
        else field += ch;
      }
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  function importGoodreads(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCSV(String(reader.result || ""));
      if (!rows.length) { toast("Empty CSV"); return; }
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const ti = header.indexOf("title");
      const ai = header.indexOf("author");
      const titleIdx = ti >= 0 ? ti : 0;
      const saved = state.saved || (state.saved = []);
      let added = 0, matched = 0;
      rows.slice(1).forEach((r) => {
        const title = (r[titleIdx] || "").trim().toLowerCase();
        if (!title) return;
        matched++;
        const story = allStories().find((s) => s.title.toLowerCase() === title);
        if (story && saved.indexOf(story.id) < 0) { saved.push(story.id); added++; }
      });
      persist("saved");
      toast("Matched " + added + " of " + matched + " books");
      render();
    };
    reader.readAsText(file);
  }
  function recordReadingDay() {
    if (!state.readingSessions) state.readingSessions = {};
    const d = new Date();
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    state.readingSessions[key] = (state.readingSessions[key] || 0) + 1;
    // keep last 30 days
    const keys = Object.keys(state.readingSessions).sort();
    while (keys.length > 30) { delete state.readingSessions[keys.shift()]; }
    persist("readingSessions");
  }

  /* ---------------- Helpers ---------------- */

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function renderHighlightsList(sid) {
    const list = (state.highlights || {})[sid] || [];
    if (!list.length) return '<p class="muted">No highlights yet. Select text in the chapter to highlight.</p>';
    return '<ul class="highlights-list">' + list.map((h) => {
      const editing = editingHighlight && editingHighlight.sid === sid && editingHighlight.id === h.id;
      return `
      <li class="highlight-item">
        <blockquote>“${esc(h.text)}”</blockquote>
        ${editing ? `
          <textarea class="hl-note-input" id="hl-note-textarea-${h.id}" rows="2" style="width:100%;margin:6px 0" placeholder="Add a note…">${esc(h.note || "")}</textarea>
          <div style="display:flex;gap:6px;margin-bottom:6px">
            <button type="button" class="btn btn-primary btn-sm" data-action="save-highlight-note" data-highlight="${h.id}">Save</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-highlight-note" data-highlight="${h.id}">Cancel</button>
          </div>
        ` : `
          ${h.note ? `<p class="hl-note">${esc(h.note)}</p>` : ""}
          <button type="button" class="btn btn-ghost btn-sm" data-action="share-highlight" data-highlight="${h.id}" data-story="${sid}">Share</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="edit-highlight-note" data-highlight="${h.id}">Note</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="delete-highlight" data-highlight="${h.id}">Delete</button>
        `}
      </li>`;
    }).join("") + '</ul>';
  }
  function fmt(n) {
    if (!Number.isFinite(n)) return "0";
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "K";
    return String(Math.round(n));
  }

  function words(body) {
    return body.trim().split(/\s+/).filter(Boolean).length;
  }

  // Split a public-domain book text into its own chapters (used after the text loads).
  function splitBookText(text) {
    const norm = String(text || "").replace(/\r\n?/g, "\n");
    const paras = norm.split(/\n\s*\n/).map((p) => cleanText(p.trim().replace(/\s*\n\s*/g, " "))).filter((p) => p && !/^\[\s*illustration\s*\]$/i.test(p) && p !== "]" && p !== "[" && !/^heading to chapter\b/i.test(p) && !/^[“"'][^”"']{1,80}[”"']\s+\d{1,3}$/.test(p) && p.toUpperCase() !== "PAGE" && p.toUpperCase() !== "CONTENTS");
    const NUMWORD = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|last";
    const keyword = new RegExp("^(chapter|chap\\.?|letter|stave|act|scene|book|part|volume|canto|day)\\s+(the\\s+)?([0-9]+|[ivxlcdm]+|" + NUMWORD + ")\\b[.:\\-\\u2013\\u2014]?\\s*(.*)$", "i");
    const front = /^(prologue|epilogue|introduction|preface|foreword|afterword|conclusion|appendix|envoi)\b[.:\-–—]?\s*(.*)$/i;
    const bare = /^([IVXLCDM]{1,7}|\d{1,2})[.:\-–—]\s+([A-Z"“'‘][^\n]{2,80})$/;
    const numberedTitle = /^(\d{1,2})\s+([A-Z][^\n]{2,80})$/;
    const numeralOnly = /^([IVXLCDM]{1,7}|\d{1,2})\.?$/;
    const latinAct = /^actus\s+(primus|secundus|tertius|quartus|quintus)\b\.?\s*.*$/i;
    const LATIN_NUM = { primus: "I", secundus: "II", tertius: "III", quartus: "IV", quintus: "V" };
    const KW_ANY = /\b(chapter|book|part|letter|act|scene|stave|volume|canto|prologue|epilogue)\b/gi;
    const wordsIn = (t) => (t ? t.trim().split(/\s+/).filter(Boolean).length : 0);
    const cands = [];
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (p.length > 165) continue;
      if (/\[/.test(p)) continue;
      if ((p.match(KW_ANY) || []).length >= 2) continue;
      if ((p.match(/(?:^|\s)(?:[IVXLCDM]{1,7}|\d{1,2})(?=[\s.:])/g) || []).length >= 2) continue;
      let m, c = null;
      if ((m = keyword.exec(p))) {
        const kw = m[1].toLowerCase();
        const type = /^(chapter|chap\.?|letter|stave|act|scene|canto)$/.test(kw) ? "chapter" : "section";
        c = { i: i, type: type, kw: kw, num: m[3], the: m[2] || "", sub: (m[4] || "").trim() };
      } else if ((m = latinAct.exec(p))) {
        c = { i: i, type: "chapter", kw: "act", num: LATIN_NUM[m[1].toLowerCase()], the: "", sub: "" };
      } else if ((m = front.exec(p))) {
        c = { i: i, type: "front", kw: m[1], sub: (m[2] || "").trim() };
      } else if ((m = bare.exec(p))) {
        c = { i: i, type: "roman", kw: "", num: m[1], sub: m[2].trim() };
      } else if ((m = numberedTitle.exec(p))) {
        c = { i: i, type: "num", kw: "", num: m[1], sub: m[2].trim() };
      } else if ((m = numeralOnly.exec(p))) {
        c = { i: i, type: "num", kw: "", num: m[1].toUpperCase(), sub: "" };
      }
      if (!c) continue;
      const _nextPara = paras[i + 1] || "";
      if (/chapters+d+.*chapters+d+/i.test(_nextPara)) continue;
      if (_nextPara.length > 120 && /d{1,2}s+[A-Za-z].*d{1,2}s+[A-Za-z]/.test(_nextPara)) continue;
      // Some books put the chapter name on the next paragraph.
      if (!c.sub && paras[i + 1]) {
        const nxt = paras[i + 1];
        const nw = wordsIn(nxt);
        const isKeywordWord = /^(chapter|book|part|letter|act|scene|stave|volume|prologue|epilogue|preface|introduction|contents)$/i.test(nxt.replace(/[.:]+$/, ""));
        const isNumeral = /^([ivxlcdm]+|\d+)[.:]?$/i.test(nxt);
        if (nxt.length <= 70 && nw >= 2 && nw <= 9 && !/[.!?,;:]$/.test(nxt) && /^[A-Z0-9"“'‘]/.test(nxt) && !isKeywordWord && !isNumeral) {
          c.sub = nxt;
          c.mergeNext = true;
        }
      }
      cands.push(c);
    }
    // Drop duplicate Part/Book headings (keep the last, real occurrence).
    {
      const seenH = new Set();
      const deduped = [];
      for (let _i = cands.length - 1; _i >= 0; _i--) {
        const _c = cands[_i];
        if (/part|book/i.test(_c.kw || "")) {
          const key = (_c.kw || "") + "|" + (_c.num || "");
          if (seenH.has(key)) continue;
          seenH.add(key);
        }
        deduped.unshift(_c);
      }
      cands.length = 0;
      cands.push.apply(cands, deduped);
    }
    // Drop table-of-contents runs (several heading lines with no text between them).
    const toc = new Set();
    for (let k = 0; k < cands.length; ) {
      let j = k;
      while (j + 1 < cands.length && cands[j + 1].i - cands[j].i <= 1) j++;
      if (j - k + 1 >= 4) {
        for (let x = k; x < j; x++) toc.add(cands[x]);
        const last = cands[j];
        const nxt = paras[last.i + (last.mergeNext ? 2 : 1)] || "";
        if ((wordsIn(nxt) < 14 && nxt.length <= 90) || /^(chapter|book|part|letter|act|scene|stave)\b/i.test(nxt)) toc.add(last);
      }
      k = j + 1;
    }
    const live = cands.filter((c) => !toc.has(c));
    const pick = (type) => live.filter((c) => c.type === type);
    const chapters = pick("chapter"), sections = pick("section"), romans = pick("roman"), nums = pick("num");
    let base = null;
    if (chapters.length >= 2) base = chapters;
    else if (nums.length >= 3) base = nums;
    else if (chapters.length === 0 && romans.length >= 3) base = romans;
    else if (sections.length >= 2) base = sections;
    else if (chapters.length === 0 && sections.length === 1) base = sections;
    else if (chapters.length === 0 && sections.length === 0 && romans.length === 0 && nums.length >= 3) base = nums;
    else if (chapters.length === 1 && sections.length === 0 && romans.length < 3) base = chapters;
    if (!base) return null;
    // Keep a prologue or introduction in front when it has real text.
    const fronts = pick("front").filter((c) => c.i < base[0].i && wordsIn(paras.slice(c.i + (c.mergeNext ? 2 : 1), base[0].i).join(" ")) >= 250);
    const use = fronts.slice(-1).concat(base);
    const SMALL = new Set(["a", "an", "the", "and", "but", "or", "nor", "of", "in", "on", "at", "to", "for", "by", "with", "from", "as", "into", "upon", "over", "than", "that", "this", "its", "his", "her", "their", "our", "your", "my", "is", "are", "was", "were", "be", "been", "not", "no"]);
    const titleCase = (t) => t.toLowerCase().replace(/[a-z0-9’']+/g, (w, off) => (off === 0 || !SMALL.has(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w));
    const trimPunct = (t) => t.replace(/\s+/g, " ").replace(/^[\s"'“”‘’—–\-.:;,]+|[\s.:\-–—,;"'“”‘’]+$/g, "").trim();
    const cleanSub = (raw) => {
      let sub = trimPunct(raw || "");
      if (!sub) return "";
      if (!/[a-z]/.test(sub) && /[A-Z]{3}/.test(sub)) sub = titleCase(sub);
      return sub;
    };
    const clean = (c) => {
      const sub = cleanSub(c.sub);
      let title;
      if (c.type === "roman") title = sub || c.num;
      else if (c.type === "num") title = c.num;
      else if (c.type === "front") title = c.kw.charAt(0).toUpperCase() + c.kw.slice(1).toLowerCase();
      else {
        let kw = c.kw.replace(/\.$/, "");
        kw = kw.charAt(0).toUpperCase() + kw.slice(1).toLowerCase();
        if (/^chap/i.test(kw)) kw = "Chapter";
        let num = c.num;
        if (/^[ivxlcdm]+$/i.test(num)) num = num.toUpperCase();
        else if (!/^\d+$/.test(num)) num = num.charAt(0).toUpperCase() + num.slice(1).toLowerCase();
        title = kw + " " + (c.the ? c.the.toLowerCase() : "") + num;
      }
      if (sub && c.type !== "roman") title += " · " + sub;
      return title;
    };
    const parts = [];
    for (let k = 0; k < use.length; k++) {
      const c = use[k];
      const start = c.i + (c.mergeNext ? 2 : 1);
      const end = k + 1 < use.length ? use[k + 1].i : paras.length;
      const body = paras.slice(start, end).join("\n\n").trim();
      if (wordsIn(body) < 25) continue;
      if (/^PAGE$/mi.test(body) || /(^|\n)\s*(page|contents)\s*$/i.test(body)) continue;
      parts.push({ title: clean(c), body: body });
    }
    // Keep real text that comes before the first chapter heading (some editions
    // have no heading for chapter one). Skip it when it is only a few words.
    if (use.length) {
      const lead = paras.slice(0, use[0].i).join("\n\n").trim();
      if (wordsIn(lead) >= 250) parts.unshift({ title: "Opening", body: lead });
    }
    if (parts.length < 2) return null;
    // Fix: a Preface that swallows Chapter I (Pride and Prejudice edition).
    for (let _pi = 0; _pi < parts.length; _pi++) {
      if (/^Preface$/i.test(parts[_pi].title) && /It is a truth universally acknowledged/i.test(parts[_pi].body)) {
        const _idx = parts[_pi].body.search(/It is a truth universally acknowledged/i);
        const _before = parts[_pi].body.slice(0, _idx).trim();
        const _after = parts[_pi].body.slice(_idx).trim();
        if (_before && _after) {
          parts.splice(_pi, 1, { title: "Preface", body: _before }, { title: "Chapter I", body: _after });
        }
        break;
      }
    }
    const seen = {};
    for (let i = 0; i < parts.length; i++) {
      const t = parts[i].title;
      if (seen[t]) { seen[t] += 1; parts[i].title = t + " (" + seen[t] + ")"; }
      else seen[t] = 1;
    }
    return parts;
  }

  // Put the fetched text into the story, once, and split it into real chapters.
  function applyBookText(s, text) {
    if (s.__textApplied) return;
    s.__textApplied = true;
    text = cleanText(text);
    if ((s.chapters || []).some((ch) => ch.body && ch.body.trim())) return;
    (s.chapters || []).forEach((ch) => { if (!ch.body || !ch.body.trim()) ch.body = text; });
    const parts = splitBookText(text);
    if (parts && parts.length > 1) {
      const first = (s.chapters && s.chapters[0]) || {};
      const comments = first.comments || [];
      s.chapters = parts.map((p, i) => ({ title: p.title, body: p.body, comments: i === 0 ? comments : [] }));
      s.__split = true;
    }
  }

  function readMinutes(s) {
    let total = (window.WORD_COUNTS && window.WORD_COUNTS[s.id]) || s.wordCount || 0;
    if (!total) total = (s.chapters || []).reduce((n, ch) => n + words(ch.body || ""), 0);
    if (!total) return null;
    return Math.max(1, Math.ceil(total / 200));
  }

  function readTime(s) {
    const mins = readMinutes(s);
    if (mins == null) return "Full book";
    if (mins >= 60) {
      const h = Math.floor(mins / 60), m = mins % 60;
      return h + " hr" + (m ? " " + m + " min" : "") + " read";
    }
    return mins + " min read";
  }

  function allStories() {
    return state.mine
      .map((s) => Object.assign({}, s, { mine: true, author: { name: "You", handle: "you" } }))
      .concat(SEED);
  }

  // Small edit-distance helper for forgiving search typos.
  function editDistance(a, b) {
    a = String(a || ""); b = String(b || "");
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = new Array(b.length + 1);
    const curr = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j++) {
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
    }
    return prev[b.length];
  }
  function fuzzyWordMatch(haystack, word) {
    haystack = String(haystack || "").toLowerCase();
    word = String(word || "").toLowerCase().trim();
    if (!word) return true;
    if (haystack.indexOf(word) >= 0) return true;
    const tol = word.length <= 5 ? 1 : 2;
    const tokens = haystack.split(/[^a-z0-9]+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (Math.abs(t.length - word.length) <= tol && editDistance(t, word) <= tol) return true;
    }
    return false;
  }

  function findStory(id) {
    const mine = (state.mine || []).find((s) => s.id === id);
    if (mine) return Object.assign({}, mine, { mine: true, author: { name: "You", handle: "you" } });
    return SEED_BY_ID.get(id);
  }

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const qi = raw.indexOf("?");
    const path = qi >= 0 ? raw.slice(0, qi) : raw;
    const query = qi >= 0 ? raw.slice(qi + 1) : "";
    return { parts: path.split("/").filter(Boolean), params: new URLSearchParams(query) };
  }

  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  let toastTimer = null;
  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
  }
  // Guests can click any gated button; it shows one clear message instead of doing nothing.
  function guestBlocked() {
    if (state.cloudUser) return false;
    toast("Sign in to access this feature.");
    return true;
  }

  /* ---------------- Shared pieces ---------------- */

  function coverHTML(s, cls, eager) {
    const p = s.palette || WRITE_PALETTES[0];
    const style = `--c1:${p[0]};--c2:${p[1]};--c3:${p[2]};--c4:${p[3]}`;
    const text = `<div class="cover-text">
        <span class="cover-genre">${esc(s.genre)}</span>
        <strong class="cover-title">${esc(s.title)}</strong>
        <span class="cover-author">${esc(s.author.name)}</span>
      </div>`;
    if (s.cover) {
      return `<div class="cover cover-img ${cls || ""}" style="${style}">
      <img src="${esc(s.cover)}" alt="" decoding="async" loading="${eager ? "eager" : "lazy"}" data-title="${esc(s.title)}" data-author="${esc(s.author.name)}" onload="window.__coverLoad(this)" onerror="window.__coverErr(this)">
      <div class="cover-shade"></div>
      ${text}
    </div>`;
    }
    const motif = MOTIFS[s.motif] || MOTIFS.lines;
    return `<div class="cover ${cls || ""}" style="${style}">
      <div class="cover-art">${motif}</div>
      ${text}
    </div>`;
  }

  function cardHTML(s, opts) {
    opts = opts || {};
    const prog = opts.progress;
    const progLabel = prog ? `Ch. ${prog.chapter + 1}${prog.percent ? " · " + prog.percent + "%" : ""}` : "";
    return `<a class="card" href="#/story/${s.id}" aria-label="Open ${esc(s.title)} by ${esc(s.author.name)}">
      <div class="card-cover">${coverHTML(s)}${opts.badge ? `<span class="badge ${opts.badgeClass || ""}">${esc(opts.badge)}</span>` : ""}${((s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl || (s.chapters && s.chapters.some((c) => c.body && c.body.trim()))) ? "" : `<span class="badge badge-warn">No text</span>`}</div>
      <div class="card-body">
        <h3 class="card-title">${esc(s.title)}</h3>
        <p class="card-author">${esc(s.author.name)}</p>
        <p class="card-meta">${ICON.eye}<span>${s.reads > 0 ? fmt(s.reads) + " reads" : "Public domain"}</span><span>· ${readTime(s)}</span></p>
        ${prog ? `<div class="card-progress"><span style="width:${prog.percent || 0}%"></span></div><p class="card-prog-label">${progLabel}</p>` : ""}
      </div>
    </a>`;
  }

  function rowHTML(s, opts) {
    opts = opts || {};
    const prog = opts.progress || (state.progress && state.progress[s.id]);
    const progLabel = prog ? `Ch. ${prog.chapter + 1}${prog.percent ? " · " + prog.percent + "%" : ""}` : "";
    return `<a class="row" href="#/story/${s.id}" aria-label="Open ${esc(s.title)} by ${esc(s.author.name)}">
      ${coverHTML(s, "cover-sm")}
      <div class="row-body">
        <h3>${esc(s.title)}</h3>
        <p class="row-author">${esc(s.author.name)} · ${esc(s.genre)}</p>
        <p class="row-desc">${esc(s.desc)}</p>
        ${prog ? `<div class="row-progress"><span style="width:${prog.percent || 0}%"></span></div><p class="row-prog-label">${progLabel}</p>` : ""}
      </div>
    </a>`;
  }

  function saveBtn(s, sizeCls) {
    const on = state.saved.indexOf(s.id) >= 0;
    return `<button type="button" class="btn btn-ghost ${sizeCls || ""} ${on ? "active" : ""}" data-action="save" data-story="${s.id}" aria-pressed="${on}" title="Save to library">${ICON.bookmark}<span data-save-label>${on ? "In library" : "Save"}</span></button>`;
  }

  function voteBtn(s) {
    const on = !!state.votes[s.id];
    return `<button type="button" class="btn btn-ghost ${on ? "active" : ""}" data-action="vote" data-story="${s.id}" aria-pressed="${on}" title="${state.cloudUser ? 'Vote for this story' : 'Sign in to access this feature'}">${ICON.heart}<span data-vote-label>${on ? "Voted" : "Vote"}</span><span class="vote-n" data-vote-count="${s.id}">${fmt(s.votes + (on ? 1 : 0))}</span></button>`;
  }

  function emptyState(title, text, href, label) {
    return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p><a class="btn btn-primary" href="${href}">${esc(label)}</a></div>`;
  }

  function viewNotFound(msg, title) {
    return `<div class="container"><div class="empty notfound"><h3>${esc(title || "Story not found")}</h3><p>${esc(msg || "That page doesn't exist.")}</p><a class="btn btn-primary" href="#/home">Back to home</a></div></div>`;
  }

  function loadingBookHTML(msg) {
    return `<div class="container"><div class="empty notfound"><h3>Loading…</h3><p>${esc(msg || "Fetching this book from the library.")}</p><div class="loading-bar"><span></span></div></div></div>`;
  }

  /* ---------------- Views ---------------- */

  function featuredHTML(s) {
    const prog = state.progress[s.id];
    const readHref = "#/read/" + s.id + "/" + (prog ? prog.chapter : 0);
    return `<section class="featured">
      ${s.cover ? `<div class="featured-bg" style="background-image:url('${esc(s.cover)}')" aria-hidden="true"></div>` : ""}
      <div class="featured-inner">
        <a class="featured-cover" href="#/story/${s.id}" aria-hidden="true" tabindex="-1">${coverHTML(s, "cover-plain")}</a>
        <div class="featured-copy">
          <span class="featured-tag">Editor's pick</span>
          <h2><a href="#/story/${s.id}">${esc(s.title)}</a></h2>
          <p class="featured-by">by ${esc(s.author.name)} · ${esc(s.genre)} · ${s.complete ? "Complete" : "Ongoing"} · ${s.reads > 0 ? fmt(s.reads) + " reads" : "Public domain"}</p>
          <p class="featured-desc">${esc(s.desc)}</p>
          <div class="featured-actions">
            <a class="btn btn-light btn-lg" href="${readHref}">${ICON.book} Read now</a>
            ${saveBtn(s, "btn-lg")}
          </div>
        </div>
      </div>
    </section>`;
  }

  function showSearchAutocomplete(input) {
    let ac = document.getElementById("search-ac");
    if (!ac) {
      ac = document.createElement("div");
      ac.id = "search-ac";
      ac.className = "search-ac";
      input.parentElement.appendChild(ac);
    }
    const q = (input.value || "").trim().toLowerCase();
    const stories = allStories();
    if (!window.__searchIndex || window.__searchIndex.length !== stories.length) {
      window.__searchIndex = stories.map((s) => ({ s: s, title: String(s.title || "").toLowerCase(), author: String((s.author && s.author.name) || "").toLowerCase(), tags: (s.tags || []).join(" ").toLowerCase() }));
    }
    const idx = window.__searchIndex;
    let suggestions = [];
    if (q) {
      const seen = new Set();
      idx.forEach((e) => {
        const s = e.s;
        if (e.title.includes(q) && !seen.has(s.title)) { seen.add(s.title); suggestions.push({ type: "title", text: s.title, id: s.id }); }
        if (e.author.includes(q) && !seen.has("a:" + s.author.name)) { seen.add("a:" + s.author.name); suggestions.push({ type: "author", text: s.author.name }); }
      });
      if (!suggestions.length) {
        idx.forEach((e) => {
          const s = e.s;
          if (e.tags.includes(q) && !seen.has("t:" + q)) { seen.add("t:" + q); suggestions.push({ type: "tag", text: q }); }
        });
      }
      suggestions = suggestions.slice(0, 8);
    }
    const recent = (state.recentSearches || []).slice(0, 6);
    let html = "";
    if (q && suggestions.length) {
      html += `<div class="search-ac-group"><span class="search-ac-label">Suggestions</span>` + suggestions.map((s) => `<button type="button" class="search-ac-item" data-q="${esc(s.text)}"><span class="search-ac-type">${esc(s.type)}</span><span>${esc(s.text)}</span></button>`).join("") + `</div>`;
    }
    if (!q && recent.length) {
      html += `<div class="search-ac-group"><span class="search-ac-label">Recent searches</span><button type="button" class="search-ac-clear" data-action="clear-recent-searches" style="margin-left:auto;font-size:11px;border:none;background:none;color:var(--muted);cursor:pointer">Clear</button>` + recent.map((r) => `<button type="button" class="search-ac-item" data-q="${esc(r)}"><span class="search-ac-type">recent</span><span>${esc(r)}</span></button>`).join("") + `</div>`;
    }
    if (!html) { ac.remove(); return; }
    ac.innerHTML = html;
    ac.setAttribute("role", "listbox");
    ac.querySelectorAll(".search-ac-item").forEach((b) => b.setAttribute("role", "option"));
    ac.querySelectorAll(".search-ac-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qv = btn.getAttribute("data-q");
        input.value = qv;
        state.recentSearches = [qv].concat((state.recentSearches || []).filter((x) => x !== qv)).slice(0, 6);
        persist("recentSearches");
        ac.remove();
        go("#/browse?q=" + encodeURIComponent(qv));
      });
    });
  }

  const BOOKMARK_STYLES = [
    { id: "crimson-satin", color: "#b3261e", label: "Crimson satin", name: "Crimson" },
    { id: "gold-satin", color: "#c9972b", label: "Gold satin", name: "Gold" },
    { id: "navy-satin", color: "#1f3a6d", label: "Navy satin", name: "Navy" },
    { id: "tan-leather", color: "#9a6a3a", label: "Tan leather", name: "Leather" },
    { id: "emerald-silk", color: "#1f6b4a", label: "Emerald silk", name: "Emerald" },
    { id: "plum-velvet", color: "#6b2d5c", label: "Plum velvet", name: "Plum" }
  ];

  function closeBookmarkPicker() {
    if (window.__bmPickerClose) window.__bmPickerClose();
  }

  function showBookmarkPicker(sid, anchor) {
    const existing = document.getElementById("bm-picker");
    if (existing) { closeBookmarkPicker(); return; }
    const rect = anchor.getBoundingClientRect();
    const wrap = document.createElement("div");
    wrap.id = "bm-picker";
    wrap.className = "bm-picker";
    wrap.innerHTML = `<p class="bm-picker-title">Choose your bookmark</p><div class="bm-picker-row">${BOOKMARK_STYLES.map((st) => `<button type="button" class="bm-swatch bm-swatch-${st.id}" data-style="${st.id}" data-color="${st.color}" title="${st.label}" aria-label="${st.label}" style="--bm:${st.color}"><span class="bm-ribbon-sample" aria-hidden="true"></span><span class="bm-swatch-name">${st.name}</span></button>`).join("")}</div><p class="bm-picker-hint">Click a ribbon to drop it on this page.</p>`;
    document.body.appendChild(wrap);
    // keep the picker inside the window
    const pw = wrap.offsetWidth || 260;
    const ph = wrap.offsetHeight || 150;
    wrap.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - pw - 8)) + "px";
    wrap.style.top = (rect.bottom + 6 + ph > window.innerHeight ? Math.max(8, rect.top - ph - 6) : rect.bottom + 6) + "px";
    function onDocClick(e) {
      if (!wrap.contains(e.target) && e.target !== anchor) closeBookmarkPicker();
    }
    function onKey(e) {
      if (e.key === "Escape") closeBookmarkPicker();
    }
    function onHash() { closeBookmarkPicker(); }
    window.__bmPickerClose = function () {
      wrap.remove();
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", onHash);
      window.__bmPickerClose = null;
    };
    setTimeout(() => {
      if (!window.__bmPickerClose) return;
      document.addEventListener("click", onDocClick);
      document.addEventListener("keydown", onKey);
      window.addEventListener("hashchange", onHash);
    }, 0);
    wrap.querySelectorAll(".bm-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        const style = btn.dataset.style;
        const color = btn.dataset.color;
        const idx = typeof window.__readerChapter === "number" ? window.__readerChapter : Number(location.hash.replace(/^#\/?/, "").split("/")[2] || 0);
        const p = window.__readerPage || 0;
        const pages = window.__readerPages || [];
        const total = pages.length || 1;
        const percent = total > 1 ? Math.round((p / (total - 1)) * 100) : 100;
        if (!state.bookmarks) state.bookmarks = {};
        if (!state.bookmarks[sid]) state.bookmarks[sid] = [];
        state.bookmarks[sid].unshift({ chapter: idx, percent: percent, page: p, style: style, color: color, at: Date.now() });
        state.bookmarks[sid] = state.bookmarks[sid].slice(0, 20);
        persist("bookmarks");
        toast("Bookmark dropped");
        closeBookmarkPicker();
        renderReaderPage();
      });
    });
  }

  function showCardCollectionPicker(btn, sid) {
    const existing = document.getElementById("coll-picker");
    if (existing) { existing.remove(); return; }
    const rect = btn.getBoundingClientRect();
    const wrap = document.createElement("div");
    wrap.id = "coll-picker";
    wrap.className = "coll-picker";
    const pickerW = 260;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - pickerW - 8));
    wrap.style.left = left + "px";
    wrap.style.top = (rect.bottom + 6) + "px";
    wrap.style.maxWidth = (window.innerWidth - 16) + "px";
    const colls = state.collections || [];
    let html = "";
    if (colls.length) {
      html += colls.map((c) => {
        const has = (c.ids || []).indexOf(sid) >= 0;
        return `<label class="coll-row"><input type="checkbox" data-coll="${c.id}" data-story="${sid}" ${has ? "checked" : ""}> ${esc(c.name)}</label>`;
      }).join("");
    } else {
      html += `<p class="muted coll-empty">No collections yet.</p>`;
    }
    html += `<div class="coll-create"><input type="text" id="picker-new-name" placeholder="New collection" class="hl-note-input"><button type="button" class="btn btn-primary btn-sm" id="picker-create">Create</button></div>`;
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
    // wire checkboxes
    wrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener("change", () => {
        const cid = cb.dataset.coll;
        const c = (state.collections || []).find((x) => x.id === cid);
        if (!c) return;
        c.ids = c.ids || [];
        const i = c.ids.indexOf(sid);
        if (cb.checked) { if (i < 0) c.ids.push(sid); }
        else { if (i >= 0) c.ids.splice(i, 1); }
        persist("collections");
      });
    });
    const createBtn = wrap.querySelector("#picker-create");
    if (createBtn) {
      createBtn.addEventListener("click", () => {
        const input = wrap.querySelector("#picker-new-name");
        const name = input ? input.value.trim() : "";
        if (!name) return;
        const coll = { id: "c" + Date.now(), name: name, ids: [sid] };
        state.collections = state.collections || [];
        state.collections.push(coll);
        persist("collections");
        toast("Collection created");
        wrap.remove();
      });
    }
    // close on outside click
    setTimeout(() => {
      document.addEventListener("click", function closer(e) {
        if (!wrap.contains(e.target) && e.target !== btn) { wrap.remove(); document.removeEventListener("click", closer); }
      });
    }, 0);
  }

  function statWidgets() {
    const clockIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    const flameIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1.5 2.5 1.5 1C10.5 7 12 5.5 12 3z"/></svg>';
    const chatIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5z"/></svg>';
    const folderIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h7l2 2h9v10H3V7z"/></svg>';
    const progress = state.progress || {};
    const readingIds = Object.keys(progress).filter((id) => findStory(id));
    const finished = readingIds.filter((id) => (progress[id].percent || 0) >= 99).length;
    const dayKey = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const today = new Date();
    const sessions = state.readingSessions || {};
    const minutesMap = state.readingMinutes || {};
    let streak = 0;
    for (let i = 0; i < 30; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      if ((sessions[dayKey(d)] || 0) > 0) streak += 1; else break;
    }
    let weekMinutes = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      weekMinutes += minutesMap[dayKey(d)] || 0;
    }
    const totalMinutes = Object.keys(minutesMap).reduce((a, k) => a + (minutesMap[k] || 0), 0);
    const todayMinutes = minutesMap[dayKey(today)] || 0;
    const bookmarks = Object.keys(state.bookmarks || {}).reduce((n, k) => n + ((state.bookmarks[k] || []).length), 0);
    const comments = Object.keys(state.comments || {}).reduce((n, k) => n + ((state.comments[k] || []).length), 0);
    const totalHours = (totalMinutes / 60).toFixed(totalMinutes >= 600 ? 0 : 1).replace(/\.0$/, "");
    let wordsRead = 0;
    readingIds.forEach((id) => {
      const s = findStory(id);
      const totalWords = (window.WORD_COUNTS && window.WORD_COUNTS[id]) || (s && s.wordCount) || 0;
      wordsRead += Math.round(totalWords * Math.min(100, progress[id].percent || 0) / 100);
    });
    const readingDays = Object.keys(sessions).length;
    const avgSession = readingDays ? Math.round(totalMinutes / readingDays) : 0;
    let bestStreak = 0, curStreak = 0;
    for (let i = 365; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      if ((sessions[dayKey(d)] || 0) > 0) { curStreak += 1; bestStreak = Math.max(bestStreak, curStreak); } else curStreak = 0;
    }
    const genreMap = {};
    readingIds.forEach((id) => { const s = findStory(id); if (s) genreMap[s.genre] = (genreMap[s.genre] || 0) + 1; });
    (state.saved || []).forEach((id) => { const s = findStory(id); if (s) genreMap[s.genre] = (genreMap[s.genre] || 0) + 1; });
    const topGenre = Object.keys(genreMap).sort((a, b) => genreMap[b] - genreMap[a])[0] || "—";
    return [
      { id: "saved", label: "Saved books", value: String((state.saved || []).length), sub: "in your library", icon: ICON.bookmark },
      { id: "reading", label: "Books in progress", value: String(readingIds.length), sub: "started books", icon: ICON.book },
      { id: "finished", label: "Finished books", value: String(finished), sub: "reached the end", icon: ICON.check },
      { id: "streak", label: "Day streak", value: String(streak), sub: streak === 1 ? "day in a row" : "days in a row", icon: flameIcon },
      { id: "minutes", label: "Minutes read", value: fmt(totalMinutes), sub: "total reading time", icon: clockIcon },
      { id: "week", label: "Minutes this week", value: fmt(weekMinutes), sub: "last 7 days", icon: clockIcon },
      { id: "today", label: "Today's minutes", value: fmt(todayMinutes), sub: (state.settings.dailyGoalMinutes || 0) > 0 ? "goal: " + state.settings.dailyGoalMinutes + " min" : "today so far", icon: ICON.eye },
      { id: "votes", label: "Votes cast", value: String(Object.keys(state.votes || {}).filter((k) => state.votes[k]).length), sub: "stories you liked", icon: ICON.heart },
      { id: "bookmarks", label: "Bookmarks", value: String(bookmarks), sub: "saved places", icon: ICON.bookmark },
      { id: "comments", label: "Comments written", value: String(comments), sub: "on chapters", icon: chatIcon },
      { id: "collections", label: "Collections", value: String((state.collections || []).length), sub: "reading lists", icon: folderIcon },
      { id: "hours", label: "Hours read", value: String(totalHours), sub: "all reading time", icon: clockIcon },
      { id: "words", label: "Words read", value: fmt(wordsRead), sub: "estimated from progress", icon: ICON.book },
      { id: "avgsession", label: "Avg daily minutes", value: String(avgSession), sub: readingDays ? "over " + readingDays + " reading days" : "no sessions yet", icon: clockIcon },
      { id: "beststreak", label: "Best streak", value: String(bestStreak), sub: "days in a row", icon: flameIcon },
      { id: "topgenre", label: "Top genre", value: topGenre, sub: "from saved and started books", icon: ICON.heart }
    ];
  }

  /* ---------------- Floating glass reading timer ---------------- */
  const floatTimerState = { startedAt: 0, elapsedBeforePause: 0, runningSince: 0, paused: false, closed: false, intervalId: null, pos: null };
  function floatTimerHTML() {
    return `<div class="float-timer" id="float-timer"${floatTimerState.closed ? " hidden" : ""} role="group" aria-label="Reading timer">
      <button type="button" class="ft-close" data-ft-action="close" aria-label="Close reading timer" title="Close timer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <div class="ft-pill" title="Drag to move">
        <span class="ft-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg></span>
        <span class="ft-read"><span class="ft-elapsed" id="ft-elapsed">0 sec</span><span class="ft-dot">·</span><span class="ft-clock" id="ft-clock">--:--</span></span>
        <button type="button" class="ft-toggle" data-ft-action="toggle" aria-label="Pause timer" aria-pressed="false"><svg class="ft-ic-pause" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.6" height="14" rx="1.6"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.6"/></svg><svg class="ft-ic-play" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6c0 1 1.1 1.6 1.9 1L20 13c.8-.5.8-1.6 0-2.1L9.9 4.2C9.1 3.6 8 4.2 8 5.2z"/></svg></button>
      </div>
    </div>`;
  }
  function stopFloatTimer(reset) {
    if (floatTimerState.intervalId) { clearInterval(floatTimerState.intervalId); floatTimerState.intervalId = null; }
    if (reset) {
      document.querySelectorAll("#float-timer").forEach((n) => n.remove());
      floatTimerState.startedAt = 0; floatTimerState.elapsedBeforePause = 0; floatTimerState.runningSince = 0;
      floatTimerState.paused = false; floatTimerState.closed = false;
    }
  }
  function updateFloatTimerUI() {
    const el = document.getElementById("float-timer");
    if (!el || el.hidden || floatTimerState.closed) return;
    const elapsed = Math.max(0, Math.floor((floatTimerState.elapsedBeforePause + (floatTimerState.paused ? 0 : Date.now() - floatTimerState.runningSince)) / 1000));
    const mins = Math.floor(elapsed / 60);
    const e1 = document.getElementById("ft-elapsed");
    if (e1) e1.textContent = mins < 1 ? elapsed + " sec" : mins + " min";
    const c1 = document.getElementById("ft-clock");
    if (c1) c1.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    el.dataset.paused = floatTimerState.paused ? "true" : "false";
    const tg = el.querySelector(".ft-toggle");
    if (tg) {
      tg.setAttribute("aria-pressed", floatTimerState.paused ? "true" : "false");
      tg.setAttribute("aria-label", floatTimerState.paused ? "Resume timer" : "Pause timer");
    }
  }
  function startFloatTimer() {
    const el = document.getElementById("float-timer");
    if (!el) return;
    // Fixed positioning needs the page root: the reader wrapper is transformed.
    if (el.parentElement !== document.body) {
      document.querySelectorAll("body > #float-timer").forEach((n) => { if (n !== el) n.remove(); });
      document.body.appendChild(el);
    }
    if (!floatTimerState.startedAt) {
      floatTimerState.startedAt = Date.now(); floatTimerState.runningSince = floatTimerState.startedAt;
      floatTimerState.elapsedBeforePause = 0; floatTimerState.paused = false;
    }
    if (floatTimerState.pos) {
      el.style.left = floatTimerState.pos.x + "px"; el.style.top = floatTimerState.pos.y + "px";
      el.style.bottom = "auto"; el.style.transform = "none";
    }
    el.hidden = !!floatTimerState.closed;
    updateFloatTimerUI();
    if (floatTimerState.intervalId) clearInterval(floatTimerState.intervalId);
    if (!floatTimerState.closed) floatTimerState.intervalId = setInterval(updateFloatTimerUI, 1000);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-ft-action]");
    if (!b) return;
    const el = document.getElementById("float-timer");
    if (!el) return;
    const act = b.dataset.ftAction;
    if (act === "close") {
      floatTimerState.closed = true; el.hidden = true;
      if (floatTimerState.intervalId) { clearInterval(floatTimerState.intervalId); floatTimerState.intervalId = null; }
      return;
    }
    if (act === "toggle") {
      if (floatTimerState.paused) { floatTimerState.runningSince = Date.now(); floatTimerState.paused = false; }
      else { floatTimerState.elapsedBeforePause += Date.now() - floatTimerState.runningSince; floatTimerState.paused = true; }
      updateFloatTimerUI();
    }
  });
  (function initFloatTimerDrag() {
    let drag = null;
    document.addEventListener("pointerdown", (e) => {
      const pill = e.target.closest && e.target.closest("#float-timer .ft-pill");
      if (!pill || e.target.closest("button")) return;
      const bar = document.getElementById("float-timer");
      if (!bar) return;
      const r = bar.getBoundingClientRect();
      drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
      bar.style.left = r.left + "px"; bar.style.top = r.top + "px";
      bar.style.bottom = "auto"; bar.style.transform = "none";
      bar.classList.add("is-dragging");
      try { pill.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    document.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const bar = document.getElementById("float-timer");
      if (!bar) return;
      const x = Math.min(Math.max(8, e.clientX - drag.dx), Math.max(8, window.innerWidth - drag.w - 8));
      const y = Math.min(Math.max(8, e.clientY - drag.dy), Math.max(8, window.innerHeight - drag.h - 8));
      bar.style.left = x + "px"; bar.style.top = y + "px";
      floatTimerState.pos = { x, y };
    });
    const end = (e) => {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      drag = null;
      const bar = document.getElementById("float-timer");
      if (bar) bar.classList.remove("is-dragging");
    };
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  })();

  async function openReadingWidget() {
    if (!("documentPictureInPicture" in window)) { toast("Pop-out widgets work in Chrome or Edge on desktop."); return; }
    if (window.__pipWin && !window.__pipWin.closed) { try { window.__pipWin.close(); } catch (e) {} toast("Reading widget closed"); return; }
    const PIP_BACKGROUNDS = [
      { id: "ember", label: "Ember", swatch: "linear-gradient(135deg,#ff9a4a,#3a2015 62%,#8b6cff)" },
      { id: "midnight", label: "Midnight", swatch: "linear-gradient(135deg,#54b6ff,#0d1728 62%,#40e0d0)" },
      { id: "aurora", label: "Aurora", swatch: "linear-gradient(135deg,#9d7bff,#15122b 62%,#29d6c0)" },
      { id: "forest", label: "Forest", swatch: "linear-gradient(135deg,#52c98a,#10201a 62%,#d9b25c)" },
      { id: "cream", label: "Cream", swatch: "linear-gradient(135deg,#fff7ea,#f4e6d2 60%,#ffb07a)" }
    ];
    const savedBg = (state.settings && state.settings.pipBg) || "ember";
    const initialBg = PIP_BACKGROUNDS.some((b) => b.id === savedBg) ? savedBg : "ember";
    let win;
    try { win = await window.documentPictureInPicture.requestWindow({ width: 380, height: 300 }); }
    catch (e) { toast("Could not open the reading widget."); return; }
    window.__pipWin = win;
    const doc = win.document;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>InkWell reading timer</title><style>
      *{box-sizing:border-box}html,body{margin:0;height:100%}
      body{
        position:relative;isolation:isolate;
        --ink:#fff7ef;--soft:#cdb8a8;--muted:#f4ded0;--brand:#ffc09d;--accent:#ffb38a;--accent2:#ff5b7a;
        --glow1:rgba(255,131,64,.3);--glow2:rgba(139,108,255,.22);
        --bg1:#1d1511;--bg2:#120e0c;--bg3:#1a110d;
        --card-bg:rgba(255,255,255,.065);--card-line:rgba(255,255,255,.095);--line:rgba(255,255,255,.09);
        --dot:#ff7a36;--dot-ring:rgba(255,122,54,.16);
        --live-bg:rgba(255,122,54,.15);--live-line:rgba(255,146,86,.28);--live-ink:#ffd0b3;
        --bar:linear-gradient(90deg,#ff9a4a,#ff5b7a);
        --clock-bg:rgba(255,255,255,.07);--clock-line:rgba(255,255,255,.09);--clock-ink:#f4ded0;
        --text-shadow:0 8px 24px rgba(0,0,0,.4);--progress-bg:rgba(255,255,255,.11);
        --swatch-line:rgba(255,255,255,.35);--swatch-ring:rgba(255,255,255,.85);
        --glass:linear-gradient(155deg,rgba(255,255,255,.15),rgba(255,255,255,.045));
        --glass-line:rgba(255,255,255,.17);
        background:radial-gradient(120% 90% at 88% 0%,var(--glow1),transparent 55%),radial-gradient(90% 80% at 0% 100%,var(--glow2),transparent 62%),linear-gradient(150deg,var(--bg1) 0%,var(--bg2) 56%,var(--bg3) 100%);
        color:var(--ink);font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;padding:13px 15px 14px;display:flex;flex-direction:column;overflow:hidden;transition:background .35s ease,color .25s ease;
      }
      body[data-bg="midnight"]{--ink:#f4f9ff;--soft:#9fb4cc;--muted:#d5e2f4;--brand:#bcdcff;--accent:#9ed2ff;--accent2:#6f8cff;--glow1:rgba(76,160,255,.28);--glow2:rgba(64,224,208,.18);--bg1:#0d1728;--bg2:#080d16;--bg3:#0d1420;--dot:#4ea8ff;--dot-ring:rgba(78,168,255,.18);--live-bg:rgba(78,168,255,.16);--live-line:rgba(120,190,255,.3);--live-ink:#cfe5ff;--bar:linear-gradient(90deg,#54b6ff,#7c8cff)}
      body[data-bg="aurora"]{--ink:#fbf7ff;--soft:#b8acd6;--muted:#e2d8ff;--brand:#d8c8ff;--accent:#c8b5ff;--accent2:#4be0c8;--glow1:rgba(139,108,255,.34);--glow2:rgba(41,214,192,.2);--bg1:#19142f;--bg2:#0c0a1b;--bg3:#13102a;--dot:#a98bff;--dot-ring:rgba(169,139,255,.2);--live-bg:rgba(139,108,255,.18);--live-line:rgba(190,165,255,.32);--live-ink:#e1d5ff;--bar:linear-gradient(90deg,#a98bff,#4be0c8)}
      body[data-bg="forest"]{--ink:#f3fff7;--soft:#a3c7b0;--muted:#d9efe1;--brand:#b9ecc9;--accent:#a9e6bf;--accent2:#e2c071;--glow1:rgba(70,201,135,.27);--glow2:rgba(217,178,92,.17);--bg1:#11251d;--bg2:#08140f;--bg3:#0e1c15;--dot:#52c98a;--dot-ring:rgba(82,201,138,.18);--live-bg:rgba(70,201,135,.16);--live-line:rgba(130,225,175,.3);--live-ink:#c8f2d8;--bar:linear-gradient(90deg,#52c98a,#e2c071)}
      body[data-bg="cream"]{--ink:#3a2820;--soft:#846c5c;--muted:#6d5545;--brand:#b84a12;--accent:#b84a12;--accent2:#c0446a;--glow1:rgba(255,255,255,.85);--glow2:rgba(255,154,90,.28);--bg1:#fff8ec;--bg2:#f6e7d3;--bg3:#fdf1e0;--card-bg:rgba(255,255,255,.62);--card-line:rgba(120,80,50,.14);--line:rgba(120,80,50,.16);--dot:#e85a1c;--dot-ring:rgba(232,90,28,.15);--live-bg:rgba(232,90,28,.1);--live-line:rgba(232,90,28,.22);--live-ink:#a83c0c;--bar:linear-gradient(90deg,#ff8a3d,#e2476e);--clock-bg:rgba(255,255,255,.6);--clock-line:rgba(120,80,50,.16);--clock-ink:#5c483a;--text-shadow:none;--progress-bg:rgba(120,80,50,.16);--swatch-line:rgba(120,80,50,.32);--swatch-ring:#7a4a2a;--glass:linear-gradient(155deg,rgba(255,255,255,.72),rgba(255,255,255,.34));--glass-line:rgba(255,255,255,.85)}
      .pip-ambient{position:absolute;inset:-30px;z-index:-2;pointer-events:none;background:var(--pip-cover,none) center/cover no-repeat;filter:blur(32px) saturate(1.35) brightness(.72);opacity:0;transform:scale(1.2);transition:opacity .6s ease}
      .pip-ambient.on{opacity:.44}
      body[data-bg="cream"] .pip-ambient{filter:blur(36px) saturate(1.12) brightness(1.08)}
      body[data-bg="cream"] .pip-ambient.on{opacity:.26}
      body::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.05;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E")}
      body[data-bg="cream"]::before{opacity:.035}
      .pip-top{position:relative;display:flex;align-items:center;gap:6px;font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--brand);font-weight:700}
      .pip-brand{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
      .pip-dot{width:7px;height:7px;border-radius:50%;background:var(--dot);box-shadow:0 0 0 4px var(--dot-ring);display:inline-block}
      body:not(.is-paused) .pip-dot{animation:pipPulse 2.2s ease-in-out infinite}
      .pip-bgs{display:flex;align-items:center;gap:5px;margin-left:auto;padding-right:2px}
      .pip-bg{width:13px;height:13px;border-radius:50%;border:1.5px solid var(--swatch-line);padding:0;cursor:pointer;flex-shrink:0;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .15s ease,box-shadow .15s ease}
      .pip-bg:hover{transform:scale(1.18)}
      .pip-bg.active{box-shadow:0 0 0 2px var(--swatch-ring);border-color:transparent;transform:scale(1.08)}
      .pip-bg:focus-visible{outline:2px solid var(--swatch-ring);outline-offset:2px}
      .pip-clock{font-variant-numeric:tabular-nums;letter-spacing:.06em;color:var(--clock-ink);background:var(--clock-bg);border:1px solid var(--clock-line);border-radius:999px;padding:4px 8px;white-space:nowrap}
      #pip-root{position:relative;display:flex;flex-direction:column;gap:9px;flex:1;min-height:0;margin-top:10px}
      .pip-hero{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 13px 11px 15px;border-radius:22px;background:var(--glass);border:1px solid var(--glass-line);box-shadow:0 18px 36px -22px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.24),inset 0 -1px 0 rgba(255,255,255,.06);-webkit-backdrop-filter:blur(18px) saturate(150%);backdrop-filter:blur(18px) saturate(150%)}
      body[data-bg="cream"] .pip-hero{box-shadow:0 16px 30px -22px rgba(120,70,30,.45),inset 0 1px 0 #fff}
      .pip-hero-copy{display:flex;flex-direction:column;gap:9px;min-width:0}
      .pip-time{display:flex;align-items:baseline;gap:7px;font-family:Fraunces,Georgia,"Times New Roman",serif;font-size:48px;line-height:.82;font-weight:600;letter-spacing:-.04em;font-variant-numeric:tabular-nums;text-shadow:var(--text-shadow);padding-top:4px}
      .pip-time small{font-family:Inter,system-ui,sans-serif;font-size:8.5px;font-weight:800;color:var(--accent);letter-spacing:.16em;text-transform:uppercase;margin-left:1px}
      .pip-controls{display:flex;align-items:center;gap:6px;flex-shrink:0}
      .pip-ctl{height:28px;padding:0 11px;border-radius:999px;border:1px solid var(--live-line);background:var(--live-bg);color:var(--live-ink);font:800 8.5px/1 Inter,system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;transition:transform .15s ease,opacity .15s ease,box-shadow .15s ease}
      .pip-ctl svg{width:8px;height:8px;flex-shrink:0}
      .pip-ctl:hover:not(:disabled){transform:translateY(-1px)}
      .pip-ctl:disabled{opacity:.34;cursor:default}
      .pip-ctl:focus-visible{outline:2px solid var(--swatch-ring);outline-offset:2px}
      body:not(.is-paused) [data-pip="pause"], body.is-paused [data-pip="continue"]{background:var(--bar);border-color:transparent;color:#fff;box-shadow:0 6px 14px -4px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.35)}
      body.is-paused .pip-time{opacity:.72}
      body.is-paused .pip-time small{color:var(--accent2)}
      @keyframes pipPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.8)}}
      .pip-ring{display:flex;flex-direction:column;align-items:center;gap:5px;flex-shrink:0}
      .pip-ring-dial{position:relative;width:66px;height:66px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--accent) calc(var(--p,0)*1%), var(--ring-track,rgba(255,255,255,.14)) 0);box-shadow:0 10px 22px -12px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.25);transition:background .5s ease}
      body[data-bg="cream"] .pip-ring-dial{--ring-track:rgba(120,80,50,.16)}
      .pip-ring-dial::before{content:"";position:absolute;inset:4px;border-radius:50%;background:linear-gradient(160deg,rgba(24,18,15,.94),rgba(10,8,7,.97));box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}
      body[data-bg="cream"] .pip-ring-dial::before{background:linear-gradient(160deg,#fffdf8,#f4e7d4)}
      .pip-ring-cover{position:relative;z-index:1;width:28px;height:40px;border-radius:3px 5px 5px 3px;object-fit:cover;display:block;box-shadow:0 5px 10px rgba(0,0,0,.45),-3px 0 0 -1px rgba(255,255,255,.3)}
      .pip-ring-cover.aa{display:grid;place-items:center;font-family:Fraunces,Georgia,serif;font-size:13px;color:var(--accent);background:var(--card-bg);border:1px solid var(--card-line);box-shadow:none}
      .pip-pct{font:800 10px/1 Inter,system-ui,sans-serif;letter-spacing:.08em;color:var(--ink);font-variant-numeric:tabular-nums}
      .pip-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
      .pip-cell{position:relative;overflow:hidden;background:var(--glass);border:1px solid var(--glass-line);border-radius:15px;padding:8px 10px 8px;box-shadow:0 12px 24px -18px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.2)}
      .pip-cell::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--bar);opacity:.6}
      .pip-cell strong{display:block;font-family:Fraunces,Georgia,serif;font-size:20px;line-height:1;font-variant-numeric:tabular-nums;color:var(--ink);letter-spacing:-.02em}
      .pip-cell span{display:block;font-size:7.5px;color:var(--soft);text-transform:uppercase;letter-spacing:.11em;margin-top:4px;font-weight:800;white-space:nowrap}
      .pip-book{display:flex;align-items:center;gap:9px;min-height:52px;padding:8px 11px;border-radius:15px;border:1px solid var(--glass-line);background:var(--glass);box-shadow:0 12px 24px -18px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.2)}
      .pip-thumb{width:26px;height:36px;object-fit:cover;border-radius:3px 5px 5px 3px;flex-shrink:0;box-shadow:0 5px 12px rgba(0,0,0,.4),-3px 0 0 -1px rgba(255,255,255,.3)}
      .pip-book-info{min-width:0;flex:1}
      .pip-book-info b{display:block;font-size:11px;line-height:1.25;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .pip-progress{height:4px;border-radius:999px;background:var(--progress-bg);margin-top:6px;overflow:hidden;box-shadow:inset 0 1px 1px rgba(0,0,0,.22)}
      .pip-progress span{display:block;height:100%;border-radius:inherit;background:var(--bar);transition:width .4s ease;box-shadow:0 0 8px rgba(255,150,90,.45)}
      .pip-empty{display:flex;align-items:center;gap:9px;font-size:10.5px;color:var(--soft);width:100%}
      .pip-empty-mark{display:grid;place-items:center;width:26px;height:36px;border-radius:3px 5px 5px 3px;border:1px solid var(--card-line);background:var(--card-bg);font-family:Fraunces,Georgia,serif;font-size:11px;color:var(--accent);box-shadow:0 5px 12px rgba(0,0,0,.3)}
      @media (prefers-reduced-motion:reduce){body,.pip-bg,.pip-progress span,.pip-ctl,.pip-ring-dial,.pip-ambient{transition:none}body:not(.is-paused) .pip-dot{animation:none}}
    </style></head><body data-bg="${initialBg}"><div class="pip-ambient" id="pip-ambient" aria-hidden="true"></div><div class="pip-top"><span class="pip-brand"><i class="pip-dot"></i>InkWell</span><span class="pip-bgs" role="group" aria-label="Timer background">${PIP_BACKGROUNDS.map((b) => `<button type="button" class="pip-bg${b.id === initialBg ? " active" : ""}" data-bg="${b.id}" title="Background: ${b.label}" aria-label="Background: ${b.label}" aria-pressed="${b.id === initialBg ? "true" : "false"}" style="background:${b.swatch}"></button>`).join("")}</span><span class="pip-clock" id="pip-clock"></span></div><div id="pip-root"></div></body></html>`);
    doc.close();
    const applyBg = (id, save) => {
      const b = PIP_BACKGROUNDS.find((x) => x.id === id) || PIP_BACKGROUNDS[0];
      doc.body.dataset.bg = b.id;
      doc.querySelectorAll(".pip-bg").forEach((el) => {
        const on = el.dataset.bg === b.id;
        el.classList.toggle("active", on);
        el.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (save) { state.settings.pipBg = b.id; persist("settings"); }
    };
    doc.querySelectorAll(".pip-bg").forEach((el) => el.addEventListener("click", () => applyBg(el.dataset.bg, true)));
    applyBg(initialBg, false);
    const startedAt = Date.now();
    let elapsedBeforePause = 0;
    let runningSince = startedAt;
    let paused = false;
    const dayKey = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const setPaused = (next) => {
      if (next === paused) return;
      if (next) { elapsedBeforePause += Date.now() - runningSince; paused = true; }
      else { runningSince = Date.now(); paused = false; }
      doc.body.classList.toggle("is-paused", paused);
      const pb = doc.getElementById("pip-pause"), cb = doc.getElementById("pip-continue");
      if (pb) pb.disabled = paused;
      if (cb) cb.disabled = !paused;
      const lbl = doc.getElementById("pip-session-label");
      if (lbl) lbl.textContent = paused ? "paused" : "session";
      tick();
    };
    doc.getElementById("pip-root").addEventListener("click", (e) => {
      const btn = e.target.closest && e.target.closest("[data-pip]");
      if (!btn) return;
      setPaused(btn.getAttribute("data-pip") === "pause");
    });
    const tick = () => {
      if (win.closed) { clearInterval(window.__pipTimer); window.__pipTimer = null; window.__pipWin = null; return; }
      const now = new Date();
      const elapsed = Math.max(0, Math.floor((elapsedBeforePause + (paused ? 0 : Date.now() - runningSince)) / 1000));
      const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
      const ss = String(elapsed % 60).padStart(2, "0");
      const minutes = state.readingMinutes || {};
      const todayMin = minutes[dayKey(now)] || 0;
      let weekMin = 0;
      for (let i = 0; i < 7; i++) { const d = new Date(now); d.setDate(now.getDate() - i); weekMin += minutes[dayKey(d)] || 0; }
      const sessions = state.readingSessions || {};
      let streak = 0;
      for (let i = 0; i < 365; i++) { const d = new Date(now); d.setDate(now.getDate() - i); if ((sessions[dayKey(d)] || 0) > 0) streak += 1; else break; }
      const progIds = Object.keys(state.progress || {});
      let current = "", pct = 0, cover = "";
      if (progIds.length) {
        const latest = progIds.sort((a, b) => ((state.progress[b] || {}).at || 0) - ((state.progress[a] || {}).at || 0))[0];
        const story = findStory(latest);
        if (story) { current = story.title; pct = Math.round((state.progress[latest] || {}).percent || 0); cover = story.cover ? new URL(story.cover, location.href).href : ""; }
      }
      const root = doc.getElementById("pip-root");
      const clock = doc.getElementById("pip-clock");
      if (clock) clock.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (!root) return;
      if (root.dataset.ready !== "1") {
        root.dataset.ready = "1";
        root.innerHTML = `<div class="pip-hero">
            <div class="pip-hero-copy">
              <div class="pip-time"><span id="pip-session">00:00</span><small id="pip-session-label">session</small></div>
              <div class="pip-controls"><button type="button" class="pip-ctl" id="pip-pause" data-pip="pause" aria-label="Pause timer"><svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="3" height="8" rx="1"/><rect x="6" y="1" width="3" height="8" rx="1"/></svg>Pause</button><button type="button" class="pip-ctl" id="pip-continue" data-pip="continue" aria-label="Continue timer"><svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2 1l7 4-7 4z"/></svg>Continue</button></div>
            </div>
            <div class="pip-ring"><div class="pip-ring-dial" id="pip-ring" style="--p:0"><span id="pip-ring-cover"><span class="pip-ring-cover aa">Aa</span></span></div><span class="pip-pct" id="pip-pct">—</span></div>
          </div>
          <div class="pip-grid"><div class="pip-cell"><strong id="pip-today">0</strong><span>min today</span></div><div class="pip-cell"><strong id="pip-week">0</strong><span>this week</span></div><div class="pip-cell"><strong id="pip-streak">0</strong><span>day streak</span></div></div>
          <div class="pip-book" id="pip-book"></div>`;
      }
      const setText = (id, val) => { const el = doc.getElementById(id); if (el && el.textContent !== String(val)) el.textContent = String(val); };
      setText("pip-session", mm + ":" + ss);
      setText("pip-session-label", paused ? "paused" : "session");
      const pb = doc.getElementById("pip-pause"), cb = doc.getElementById("pip-continue");
      if (pb && pb.disabled !== paused) pb.disabled = paused;
      if (cb && cb.disabled !== !paused) cb.disabled = !paused;
      if (doc.body.classList.contains("is-paused") !== paused) doc.body.classList.toggle("is-paused", paused);
      setText("pip-today", todayMin);
      setText("pip-week", weekMin);
      setText("pip-streak", streak);
      const ring = doc.getElementById("pip-ring");
      if (ring) ring.style.setProperty("--p", current ? Math.max(0, Math.min(100, pct)) : 0);
      setText("pip-pct", current ? pct + "%" : "—");
      const ambient = doc.getElementById("pip-ambient");
      if (ambient) {
        ambient.classList.toggle("on", !!cover);
        if (cover && ambient.dataset.cover !== cover) { ambient.dataset.cover = cover; ambient.style.setProperty("--pip-cover", `url("${cover}")`); }
      }
      const ringCover = doc.getElementById("pip-ring-cover");
      if (ringCover) {
        const rkey = current ? current + "|" + cover : "none";
        if (ringCover.dataset.key !== rkey) {
          ringCover.dataset.key = rkey;
          ringCover.innerHTML = cover ? `<img class="pip-ring-cover" src="${esc(cover)}" alt="" onerror="this.style.display='none'">` : `<span class="pip-ring-cover aa">Aa</span>`;
        }
      }
      const bookEl = doc.getElementById("pip-book");
      if (bookEl) {
        const key = current ? current + "|" + pct + "|" + cover : "none";
        if (bookEl.dataset.key !== key) {
          bookEl.dataset.key = key;
          bookEl.innerHTML = current
            ? `${cover ? `<img class="pip-thumb" src="${esc(cover)}" alt="" onload="if(this.naturalWidth<40)this.style.display='none'" onerror="this.style.display='none'">` : ""}<div class="pip-book-info"><b>${esc(current)}</b><div class="pip-progress"><span style="width:${Math.max(2, Math.min(100, pct))}%"></span></div></div>`
            : `<div class="pip-empty"><span class="pip-empty-mark">Aa</span><span>Pick a book and start reading</span></div>`;
        }
      }
    };
    tick();
    window.__pipTimer = setInterval(tick, 1000);
  }

  function updatePipButtons() {
    const ok = "documentPictureInPicture" in window;
    document.querySelectorAll('[data-action="pip-widget"]').forEach((b) => { b.hidden = !ok; });
  }

  function homeWidgetTileHTML(w) {
    return `<div class="stat-widget home-widget" draggable="false" data-widget-drag="${w.id}" data-widget="${w.id}">
      <span class="sw-grip" draggable="true" aria-hidden="true">⋮⋮</span>
      <span class="sw-icon" aria-hidden="true">${w.icon}</span>
      <strong class="sw-value">${w.value}</strong>
      <span class="sw-label">${esc(w.label)}</span>
      <span class="sw-sub">${esc(w.sub)}</span>
      <button type="button" class="sw-remove" draggable="false" data-action="remove-home-widget" data-widget="${w.id}" aria-label="Remove ${esc(w.label)} from home">×</button>
    </div>`;
  }

  function homeWidgetsSectionHTML() {
    // Show widgets for all users (signed in or not) using local data.
    const all = statWidgets();
    const byId = {};
    all.forEach((w) => { byId[w.id] = w; });
    const pinned = (state.homeWidgets || []).map((id) => byId[id]).filter(Boolean);
    return `<section class="home-widgets-section" aria-label="Your stat widgets">
      <div class="section-head"><h2>Your stats</h2><a class="see-all" href="#/stats">Stats &amp; widgets ${ICON.arrowRight}</a></div>
      <div class="home-widget-grid" data-widget-drop="home">
        ${pinned.length ? pinned.map(homeWidgetTileHTML).join("") : `<div class="home-widget-empty"><p class="home-widget-empty-title">No stat widgets yet</p><p>Open Stats and tap Add to home on any widget to pin it here. Drag them to reorder.</p><a class="btn btn-primary btn-sm" href="#/stats">Open Stats</a></div>`}
      </div>
    </section>`;
  }

  function viewStats() {
    const all = statWidgets();
    const byId = {};
    all.forEach((w) => { byId[w.id] = w; });
    const pinned = state.homeWidgets || [];
    const pinnedWidgets = pinned.map((id) => byId[id]).filter(Boolean);
    // Goals & streaks data.
    const sessions = state.readingSessions || {};
    const minutesMap = state.readingMinutes || {};
    const today = new Date();
    const todayKey = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    let streak = 0;
    for (let i = 0; i < 60; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if ((sessions[key] || 0) > 0) streak += 1; else break;
    }
    let longest = 0, cur = 0;
    for (let i = 59; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if ((sessions[key] || 0) > 0) { cur += 1; longest = Math.max(longest, cur); } else { cur = 0; }
    }
    const todayMinutes = minutesMap[todayKey] || 0;
    const weekMinutes = Object.keys(minutesMap).reduce((acc, k) => {
      const d = new Date(k + "T00:00:00"); const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 6); cutoff.setHours(0,0,0,0);
      return d >= cutoff ? acc + (minutesMap[k] || 0) : acc;
    }, 0);
    const dailyGoal = state.settings.dailyGoalMinutes || 0;
    const weeklyGoal = state.settings.weeklyGoalMinutes || 0;
    const daysThisWeek = [0,1,2,3,4,5,6].map((i) => {
      const d = new Date(today); d.setDate(today.getDate() - (6 - i));
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      return { label: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0,2), count: sessions[key] || 0, mins: minutesMap[key] || 0 };
    });
    const maxDayMins = Math.max(1, ...daysThisWeek.map((d) => d.mins));
    return `<div class="container stats-page">
      <div class="page-head stats-head">
        <div><h1>Your stats</h1>
        <p class="page-sub">A separate space for your reading numbers. Drag a widget to your home screen, or use the button.</p></div>
        <button type="button" class="btn btn-primary" data-action="pip-widget">⧉ Pop out widget</button>
      </div>
      <section class="goals-card" style="margin-bottom:24px">
        <h2>Goals &amp; streaks</h2>
        <div class="goals-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:12px 0">
          <div class="goal-tile"><strong>${streak}</strong><span>day streak</span></div>
          <div class="goal-tile"><strong>${longest}</strong><span>best streak</span></div>
          <div class="goal-tile"><strong>${todayMinutes}</strong><span>min today</span></div>
          <div class="goal-tile"><strong>${weekMinutes}</strong><span>min this week</span></div>
        </div>
        ${dailyGoal > 0 ? `<p class="page-sub page-sub-tight">Daily goal: ${todayMinutes} / ${dailyGoal} min${todayMinutes >= dailyGoal ? " · reached" : ""}</p><div class="card-progress" style="margin:4px 0 12px"><span style="width:${Math.min(100, Math.round((todayMinutes / dailyGoal) * 100))}%"></span></div>` : ""}
        ${weeklyGoal > 0 ? `<p class="page-sub page-sub-tight">Weekly goal: ${weekMinutes} / ${weeklyGoal} min${weekMinutes >= weeklyGoal ? " · reached" : ""}</p><div class="card-progress" style="margin:4px 0 12px"><span style="width:${Math.min(100, Math.round((weekMinutes / weeklyGoal) * 100))}%"></span></div>` : ""}
        <div class="week-bars" style="display:flex;gap:6px;align-items:flex-end;height:60px;margin-top:8px">
          ${daysThisWeek.map((d) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px"><div style="width:100%;height:${Math.round((d.mins / maxDayMins) * 48)}px;background:var(--accent,#d04200);border-radius:4px;min-height:${d.mins ? 4 : 0}px"></div><span style="font-size:10px;color:var(--muted)">${d.label}</span></div>`).join("")}
        </div>
        <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">
          <span class="page-sub page-sub-tight" style="margin:0">Daily goal:</span>
          ${[0,5,15,30].map((m) => `<button type="button" class="btn btn-ghost btn-sm ${dailyGoal === m ? "active" : ""}" data-action="set-daily-goal" data-min="${m}">${m === 0 ? "Off" : m + " min"}</button>`).join(" ")}
          <span class="page-sub page-sub-tight" style="margin:0 0 0 12px">Weekly:</span>
          ${[0,30,60,120].map((m) => `<button type="button" class="btn btn-ghost btn-sm ${weeklyGoal === m ? "active" : ""}" data-action="set-goal" data-min="${m}">${m === 0 ? "Off" : m + " min"}</button>`).join(" ")}
        </div>
      </section>
      <div class="stats-layout">
        <section class="stat-shelf" aria-label="All stats">
          <div class="section-head"><h2>Stats section</h2><span class="pick-sub">Drag a widget to the home screen, or tap Add to home</span></div>
          <div class="stat-widget-grid">
            ${all.map((w) => {
              const on = pinned.indexOf(w.id) >= 0;
              return `<div class="stat-widget${on ? " is-pinned" : ""}" draggable="false" data-widget-drag="${w.id}" data-widget="${w.id}">
                <span class="sw-grip" draggable="true" aria-hidden="true">⋮⋮</span>
                <span class="sw-icon" aria-hidden="true">${w.icon}</span>
                <strong class="sw-value">${w.value}</strong>
                <span class="sw-label">${esc(w.label)}</span>
                <span class="sw-sub">${esc(w.sub)}</span>
                <button type="button" class="sw-btn btn btn-ghost btn-sm" draggable="false" data-action="toggle-home-widget" data-widget="${w.id}" aria-pressed="${on}" title="${on ? "Remove from home" : "Add to home"}" aria-label="${on ? "Remove " + esc(w.label) + " from home" : "Add " + esc(w.label) + " to home"}">${on ? "Remove" : "Add to home"}</button>
              </div>`;
            }).join("")}
          </div>
        </section>
        <section class="stat-home-panel" aria-label="Your home screen widgets">
          <div class="section-head"><h2>Home screen</h2><a class="see-all" href="#/home">Open home ${ICON.arrowRight}</a></div>
          <div class="home-widget-grid" data-widget-drop="home" id="stats-home-grid">
            ${pinnedWidgets.length ? pinnedWidgets.map(homeWidgetTileHTML).join("") : `<div class="home-widget-empty"><p>Tap Add to home on any widget to pin it here.</p></div>`}
          </div>
        </section>
      </div>
    </div>`;
  }

  function viewYearInReview() {
    const sessions = state.readingSessions || {};
    const minutesMap = state.readingMinutes || {};
    const progress = state.progress || {};
    const year = new Date().getFullYear();
    let totalMinutes = 0;
    Object.keys(minutesMap).forEach((k) => { if (k.startsWith(String(year))) totalMinutes += (minutesMap[k] || 0); });
    // fallback: sum all minutes if none keyed by year
    if (totalMinutes === 0) Object.values(minutesMap).forEach((m) => { totalMinutes += (m || 0); });
    let finished = 0;
    Object.keys(progress).forEach((id) => { if ((progress[id].percent || 0) >= 99) finished += 1; });
    const saved = (state.saved || []).length;
    const bookmarks = Object.values(state.bookmarks || {}).reduce((a, b) => a + (b || []).length, 0);
    const collections = (state.collections || []).length;
    // top genre
    const genreCounts = {};
    (state.saved || []).forEach((id) => { const s = findStory(id); if (s) genreCounts[s.genre] = (genreCounts[s.genre] || 0) + 1; });
    const topGenre = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a])[0] || "—";
    // best streak
    let best = 0, cur = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if ((sessions[key] || 0) > 0) { cur += 1; if (cur > best) best = cur; }
      else cur = 0;
    }
    const hours = Math.round(totalMinutes / 60);
    // Monthly reading minutes for a bar chart.
    const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const monthMins = new Array(12).fill(0);
    Object.keys(minutesMap).forEach((k) => {
      const parts = k.split("-");
      if (parts.length >= 2 && parts[0] === String(year)) {
        const m = parseInt(parts[1], 10) - 1;
        if (m >= 0 && m < 12) monthMins[m] += (minutesMap[k] || 0);
      }
    });
    if (monthMins.every((v) => v === 0)) Object.keys(minutesMap).forEach((k) => {
      const parts = k.split("-");
      if (parts.length >= 2) { const m = parseInt(parts[1], 10) - 1; if (m >= 0 && m < 12) monthMins[m] += (minutesMap[k] || 0); }
    });
    const maxMonth = Math.max(1, ...monthMins);
    const bars = monthMins.map((v, i) => `<div class="yr-bar" style="height:${Math.round((v / maxMonth) * 100)}%" title="${monthNames[i]}: ${Math.round(v)} min"><span class="yr-bar-label">${monthNames[i]}</span></div>`).join("");
    return `<div class="container">
      <section class="yr-hero">
        <span class="eyebrow">${year} in review</span>
        <h1>Your reading year, <em>at a glance.</em></h1>
        <p class="yr-sub">Hours, finishes, streaks and the genres that stayed with you.</p>
      </section>
      <div class="yr-grid">
        <div class="yr-stat yr-stat-accent"><strong>${hours}</strong><span>hours read</span></div>
        <div class="yr-stat"><strong>${finished}</strong><span>books finished</span></div>
        <div class="yr-stat"><strong>${saved}</strong><span>books saved</span></div>
        <div class="yr-stat"><strong>${best}</strong><span>best streak (days)</span></div>
        <div class="yr-stat"><strong>${bookmarks}</strong><span>bookmarks</span></div>
        <div class="yr-stat"><strong>${collections}</strong><span>collections</span></div>
        <div class="yr-stat yr-stat-wide"><strong>${esc(topGenre)}</strong><span>top genre</span></div>
      </div>
      <section class="yr-chart-card">
        <h2>Reading by month</h2>
        <div class="yr-bars">${bars}</div>
      </section>
      <p class="muted yr-share">Share your year: copy this page's link.</p>
    </div>`;
  }

  function viewHome() {
    const stories = allStories();
    const phone = (typeof window !== "undefined" && window.innerWidth <= 600);
    const shownIds = new Set();
    const trending = stories.slice().sort((a, b) => b.reads - a.reads).filter((s) => !shownIds.has(s.id)).slice(0, phone ? 4 : 6);
    trending.forEach((s) => shownIds.add(s.id));
    const fresh = NEW_IDS.map(findStory).filter(Boolean).filter((s) => !shownIds.has(s.id)).slice(0, phone ? 3 : 6);
    fresh.forEach((s) => shownIds.add(s.id));
    const trendingIds = new Set(trending.map((s) => s.id));
    const freshIds = new Set(fresh.map((s) => s.id));
    const featured = findStory(FEATURED_ID);
    const featuredShown = featured && shownIds.has(featured.id);
    if (featured && !featuredShown) shownIds.add(featured.id);
    const ongoing = stories.filter((s) => !s.complete && !shownIds.has(s.id)).slice(0, phone ? 3 : 4);
    ongoing.forEach((s) => shownIds.add(s.id));
    const daySeed = new Date().getFullYear() * 10000 + (new Date().getMonth() + 1) * 100 + new Date().getDate();
    let bookOfDay = stories[Math.abs(hashStr(String(daySeed))) % stories.length];
    if (bookOfDay && shownIds.has(bookOfDay.id)) {
      bookOfDay = stories.find((s) => !shownIds.has(s.id)) || bookOfDay;
    }
    if (bookOfDay) shownIds.add(bookOfDay.id);
    const cont = Object.keys(state.progress)
      .map((id) => ({ story: findStory(id), prog: state.progress[id] }))
      .filter((x) => x.story && x.prog && !shownIds.has(x.story.id))
      .sort((a, b) => (b.prog.at || 0) - (a.prog.at || 0)).slice(0, phone ? 4 : 6);
    cont.forEach((x) => shownIds.add(x.story.id));
    // Weekly reading activity (from real progress timestamps).
    const sessions = state.readingSessions || {};
    const today = new Date();
    const weekDays = [], weekCounts = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      weekDays.push(d.toLocaleDateString(undefined, { weekday: "short" }));
      weekCounts.push(sessions[key] || 0);
    }
    const weekMax = Math.max(1, ...weekCounts);
    const weekTotal = weekCounts.reduce((a, b) => a + b, 0);
    const weeklyMinutes = Object.keys(state.readingMinutes || {}).reduce((acc, k) => {
      // last 7 days
      const d = new Date(k + "T00:00:00");
      const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 6); cutoff.setHours(0,0,0,0);
      return d >= cutoff ? acc + (state.readingMinutes[k] || 0) : acc;
    }, 0);
    const goalMin = state.settings.weeklyGoalMinutes || 0;
    // reading streak (consecutive days ending today with a session)
    let streak = 0;
    for (let i = 0; i < 30; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if ((sessions[key] || 0) > 0) streak += 1; else break;
    }
    // longest streak in the last 30 days
    let longestStreak = 0, cur = 0;
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if ((sessions[key] || 0) > 0) { cur += 1; longestStreak = Math.max(longestStreak, cur); } else { cur = 0; }
    }
    const todayKey = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    const todayMinutes = (state.readingMinutes || {})[todayKey] || 0;
    const dailyGoalMin = state.settings.dailyGoalMinutes || 0;
    const heroPool = [];
    const heroSeen = new Set();
    const addHero = (s) => { if (s && s.cover && !heroSeen.has(s.id)) { heroSeen.add(s.id); heroPool.push(s); } };
    ["dracula", "frankenstein", "dorian-gray", "pride-prejudice", "sherlock-holmes", "alice-wonderland", "jane-eyre", "moby-dick", "great-expectations", "the-adventures-of-huckleberry-finn", "the-war-of-the-worlds", "little-women"].forEach((id) => addHero(findStory(id)));
    addHero(featured);
    addHero(bookOfDay);
    stories.slice().sort((a, b) => b.reads - a.reads).forEach((s) => { if (heroPool.length < 24) addHero(s); });
    window.__heroSets = [];
    for (let hi = 0; hi + 2 < heroPool.length; hi += 3) window.__heroSets.push(heroPool.slice(hi, hi + 3));
    if (!window.__heroSets.length && heroPool.length) window.__heroSets.push(heroPool);
    if (typeof window.__heroIdx !== "number") window.__heroIdx = 0;
    if (window.__heroSets.length) window.__heroIdx = window.__heroIdx % window.__heroSets.length;
    const heroCovers = window.__heroSets[window.__heroIdx] || [];
    // Cover-only strip: popular + interesting books.
    const coverPicks = [];
    const coverSeen = new Set();
    stories.slice().sort((a, b) => (b.reads || 0) - (a.reads || 0)).slice(0, 8).forEach((s) => { if (s && s.id && !coverSeen.has(s.id)) { coverSeen.add(s.id); coverPicks.push(s); } });
    stories.slice().sort(() => Math.random() - 0.5).slice(0, 12).forEach((s) => { if (s && s.id && !coverSeen.has(s.id) && coverPicks.length < 16) { coverSeen.add(s.id); coverPicks.push(s); } });
    const authorCount = new Set(stories.map((s) => s.author && s.author.name).filter(Boolean)).size;
    const activeGenres = GENRES.filter((g) => stories.some((s) => s.genre === g));
    const totalReads = stories.reduce((n, s) => n + (s.reads || 0), 0);
    // "Because you read..." recommendations (from real progress + saved).
    const readIds = new Set(Object.keys(state.progress));
    const savedSet = new Set(state.saved);
    const genreCounts = {};
    cont.forEach((x) => { const g = x.story.genre; genreCounts[g] = (genreCounts[g] || 0) + 1; });
    state.saved.forEach((id) => { const s = findStory(id); if (s) genreCounts[s.genre] = (genreCounts[s.genre] || 0) + 1; });
    const topGenres = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a]).slice(0, 3);
    const becauseReason = cont.length ? "Because you read " + cont[0].story.title : (topGenres.length ? "Picked for fans of " + topGenres[0] : "");
    const becauseItems = topGenres.length
      ? allStories().filter((s) => topGenres.indexOf(s.genre) >= 0 && !readIds.has(s.id) && !savedSet.has(s.id) && !shownIds.has(s.id)).sort((a, b) => b.reads - a.reads).slice(0, phone ? 4 : 6)
      : [];
    becauseItems.forEach((s) => shownIds.add(s.id));
    const acc = state.cloudUser ? state.account : null;
    const hour = localHour(acc && acc.tz);
    const picksRaw = acc ? picksForAccount(acc, 8) : [];
    const picks = picksRaw.filter((s) => !shownIds.has(s.id)).slice(0, phone ? 4 : 6);
    picks.forEach((s) => shownIds.add(s.id));
    const favText = acc && acc.genres && acc.genres.length ? acc.genres.slice(0, 2).join(" & ") : "";
    const placeShort = acc ? [acc.city, acc.country].filter(Boolean).join(", ") : "";
    const eyebrow = acc ? greetingWord(hour) + ", " + String(acc.name || "reader").split(" ")[0] : "Stories that stay with you";
    const hasMoreBooks = window.__catalogInfo && window.__catalogInfo.extraLoaded < window.__catalogInfo.extraTotal;
    const countLabel = window.__deferredDone ? stories.length.toLocaleString() + (hasMoreBooks ? "+ stories in Browse" : " stories") : (stories.length > 1000 ? stories.length.toLocaleString() + "+ stories" : "Loading library…");
    const noteText = placeShort
      ? "<span class=\"hero-note-part\">Reading from <strong>" + esc(placeShort) + "</strong></span> <span class=\"hero-note-part\">· " + countLabel + " · " + activeGenres.length + " genres</span>"
      : "<span class=\"hero-note-part\">" + countLabel + " · " + activeGenres.length + " genres · free to read</span>";

    return `<div class="container">
      <section class="hero">
        <div class="hero-copy">
          <span class="eyebrow">${esc(eyebrow)}</span>
          <h1>Read something you <em>can't put down.</em></h1>
          <p>Classic favourites, trending romance and new voices in one place. Follow stories chapter by chapter, save what you love, and tell us what to add next.</p>
          <div class="hero-actions">
            <a class="btn btn-primary btn-lg" href="#/browse">${ICON.book} Start reading</a>
            <a class="btn btn-ghost btn-lg" href="#/feedback">${ICON.pen} Suggest a book</a>
          </div>
          <p class="hero-note">${noteText}</p>
        </div>
        <div class="hero-fan" aria-hidden="true">${heroCovers.map((s) => coverHTML(s, "cover-plain", true)).join("")}</div>
      </section>


      <section class="library-strip" aria-label="InkWell library stats">
        <div class="ls-item"><strong>${fmt(stories.length)}</strong><span>books</span></div>
        <div class="ls-item"><strong>${activeGenres.length}</strong><span>genres</span></div>
        <div class="ls-item"><strong>${fmt(authorCount)}</strong><span>authors</span></div>
        <div class="ls-item"><strong>${fmt(totalReads)}</strong><span>reads</span></div>
        <button type="button" class="ls-pip" data-action="pip-widget" title="Open a small draggable reading timer window">⧉ <span>Pop out timer</span></button>
      </section>

      ${homeWidgetsSectionHTML()}

      ${cont.length ? `
      <section>
        <div class="section-head"><h2>Pick up where you left off</h2><a href="#/library?tab=reading" class="see-all">Your reading list ${ICON.arrowRight}</a></div>
        <div class="hero-actions" style="margin:0 0 14px"><a class="btn btn-primary btn-lg" href="#/read/${cont[0].story.id}/${cont[0].prog.chapter || 0}">${ICON.book} Continue: ${esc(cont[0].story.title)}</a></div>
        <div class="shelf">${cont.map((x) => cardHTML(x.story, { progress: x.prog })).join("")}</div>
      </section>` : ""}

      ${becauseItems.length ? `
      <section>
        <div class="section-head"><h2>Because you read…</h2><span class="pick-sub">${esc(becauseReason)}</span></div>
        <div class="shelf">${becauseItems.map((s) => cardHTML(s)).join("")}</div>
      </section>` : ""}

      ${(cont.length || dailyGoalMin > 0) ? `
      <section class="story-section">
        <h2>Reading activity</h2>
        ${cont.length ? `<p class="page-sub page-sub-tight">${cont.length} book${cont.length === 1 ? "" : "s"} in progress · ${weekTotal} session${weekTotal === 1 ? "" : "s"} this week${streak ? " · " + streak + "-day streak" : ""}${longestStreak > streak ? " · best " + longestStreak + " days" : ""}</p>` : `<p class="page-sub page-sub-tight">${weekTotal} session${weekTotal === 1 ? "" : "s"} this week${streak ? " · " + streak + "-day streak" : ""}${longestStreak > streak ? " · best " + longestStreak + " days" : ""}</p>`}
        <div class="reading-activity-bars">
          ${weekDays.map((d, i) => `<div class="reading-activity-bar"><div class="reading-activity-bar-fill${weekCounts[i] ? "" : " is-empty"}" style="height:${Math.round((weekCounts[i] / weekMax) * 48)}px"></div><span class="reading-activity-day">${d}</span></div>`).join("")}
        </div>
        ${goalMin > 0 ? `<p class="page-sub page-sub-tight" style="margin-top:8px">${weeklyMinutes} / ${goalMin} min this week${weeklyMinutes >= goalMin ? " · goal reached" : ""}</p><div class="card-progress" style="margin-top:4px"><span style="width:${Math.min(100, Math.round((weeklyMinutes / goalMin) * 100))}%"></span></div>` : (weeklyMinutes > 0 ? `<p class="page-sub page-sub-tight" style="margin-top:8px">${weeklyMinutes} min read this week</p>` : "")}
        ${dailyGoalMin > 0 ? `<p class="page-sub page-sub-tight" style="margin-top:6px">Today: ${todayMinutes} / ${dailyGoalMin} min${todayMinutes >= dailyGoalMin ? " · daily goal reached" : ""}</p><div class="card-progress" style="margin-top:4px"><span style="width:${Math.min(100, Math.round((todayMinutes / dailyGoalMin) * 100))}%"></span></div>` : ""}
      </section>` : ""}

      ${acc ? `
      <section>
        <div class="section-head"><h2>Picked for you${acc.city ? " in " + esc(acc.city) : ""}</h2><span class="pick-sub">Chosen for you ${esc(whenText(hour))}${favText ? " · " + esc(favText) + " first" : ""}</span></div>
        <div class="shelf">${picks.map((s) => cardHTML(s)).join("")}</div>
      </section>` : ""}

      ${featured && !featuredShown ? featuredHTML(featured) : ""}

      ${bookOfDay ? `
      <section class="featured mt-24">
        <div class="featured-inner">
          <a class="featured-cover" href="#/story/${bookOfDay.id}" aria-hidden="true" tabindex="-1">${coverHTML(bookOfDay, "cover-plain")}</a>
          <div class="featured-copy">
            <span class="featured-tag">Book of the day</span>
            <h2><a href="#/story/${bookOfDay.id}">${esc(bookOfDay.title)}</a></h2>
            <p class="featured-by">by ${esc(bookOfDay.author.name)} · ${esc(bookOfDay.genre)} · ${bookOfDay.complete ? "Complete" : "Ongoing"}</p>
            <p class="featured-desc">${esc(bookOfDay.desc)}</p>
            <div class="featured-actions">
              <a class="btn btn-light btn-lg" href="#/read/${bookOfDay.id}/0">${ICON.book} Read now</a>
              ${saveBtn(bookOfDay, "btn-lg")}
            </div>
          </div>
        </div>
      </section>` : ""}

      <section>
        <div class="section-head"><h2>Trending this week</h2><a href="#/browse" class="see-all">See all ${ICON.arrowRight}</a></div>
        <div class="shelf">${trending.map((s) => cardHTML(s)).join("")}</div>
      </section>

      <section>
        <div class="section-head"><h2>Noteworthy reads</h2><a href="#/browse?sort=reads" class="see-all">See all ${ICON.arrowRight}</a></div>
        <div class="shelf">${fresh.map((s) => cardHTML(s)).join("")}</div>
      </section>


      <section>
        <div class="section-head"><h2>Browse by genre</h2></div>
        <div class="genre-grid">
          ${GENRES.map((g) => { const n = Math.max((window.GENRE_COUNTS && window.GENRE_COUNTS[g]) || 0, stories.filter((s) => s.genre === g).length); const m = GENRE_META[g] || GENRE_META.Fantasy; const href = g === "Education" ? "#/education" : ("#/browse?genre=" + encodeURIComponent(g)); const hasExact = window.GENRE_COUNTS && Object.prototype.hasOwnProperty.call(window.GENRE_COUNTS, g); const countLabel = (!hasExact && n === 0) ? "Tap to load" : (n + " " + (n === 1 ? "story" : "stories")); return `<a class="genre-tile" href="${href}" style="--g-bg:${m.bg};--g-fg:${m.fg}"><span class="genre-icon">${m.icon}</span><span class="genre-name">${esc(g)}</span><span class="genre-count">${countLabel}</span><span class="genre-arrow">${ICON.arrowRight}</span></a>`; }).join("")}
        </div>
      </section>

      ${ongoing.length ? `
      <section>
        <div class="section-head"><h2>Still being written</h2><a href="#/browse?status=ongoing" class="see-all">See all ${ICON.arrowRight}</a></div>
        <div class="row-list">${ongoing.map((s) => rowHTML(s)).join("")}</div>
      </section>` : ""}

      <section class="cta-band">
        <div>
          <h2>Help us build your library.</h2>
          <p>Tell us which book to add next, what feels slow, or what would make Inkwell better. Every idea is welcome.</p>
        </div>
        <a class="btn btn-primary btn-lg" href="#/feedback">${ICON.pen} Send feedback</a>
      </section>
    </div>`;
  }

  function viewBrowse(params) {
    const catalogLoading = !window.__deferredDone;
    const q = (params.get("q") || "").trim();
    const genre = params.get("genre") || "";
    const sort = params.get("sort") || "reads";
    const status = params.get("status") || "";

    let list = allStories();
    if (genre) list = list.filter((s) => s.genre === genre);
    if (status === "ongoing") list = list.filter((s) => !s.complete);
    const words = q ? q.toLowerCase().split(/\s+/).filter(Boolean) : [];
    if (q) {
      const haystackFor = (s) => {
        if (!s.__searchHaystack) {
          const chapterText = (s.chapters || []).map((c) => (c.title || "") + " " + (c.body || "")).join(" ").slice(0, 2000);
          s.__searchHaystack = [s.title, s.author.name, s.author.handle, s.genre, s.desc, (s.tags || []).join(" "), chapterText].join(" ").toLowerCase();
        }
        return s.__searchHaystack;
      };
      const exact = list.filter((s) => words.every((w) => haystackFor(s).indexOf(w) >= 0));
      if (exact.length) {
        list = exact;
      } else {
        // Fuzzy fallback so small typos still return useful books.
        list = list.filter((s) => words.every((w) => fuzzyWordMatch(haystackFor(s), w)));
      }
    }
    if (q && sort === "reads") {
      // rank by relevance: title match first, then author, then others
      list.sort((a, b) => {
        const score = (s) => {
          const t = s.title.toLowerCase(), au = s.author.name.toLowerCase();
          let sc = 0;
          words.forEach((w) => {
            if (t.indexOf(w) >= 0) sc += 4;
            else if (au.indexOf(w) >= 0) sc += 2;
            else sc += 1;
          });
          return sc;
        };
        return score(b) - score(a);
      });
    } else if (sort === "votes") list.sort((a, b) => b.votes - a.votes);
    else if (sort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "parts") list.sort((a, b) => b.chapters.length - a.chapters.length);
    else if (sort === "short") list.sort((a, b) => a.chapters.length - b.chapters.length);
    else if (sort === "new") {
      const rank = (x) => { const i = NEW_IDS.indexOf(x.id); return i < 0 ? NEW_IDS.length : i; };
      list.sort((a, b) => rank(a) - rank(b) || b.reads - a.reads);
    }
    else list.sort((a, b) => b.reads - a.reads);

    const urlFor = (over) => {
      const p = new URLSearchParams();
      const next = Object.assign({ q, genre, sort: sort === "reads" ? "" : sort, status: status === "ongoing" ? status : "" }, over);
      Object.keys(next).forEach((k) => { if (next[k]) p.set(k, next[k]); });
      const qs = p.toString();
      return "#/browse" + (qs ? "?" + qs : "");
    };

    const total = allStories().length;
    const extraInfo = window.__catalogInfo || { extraLoaded: 0, extraTotal: 0, loading: false };
    const extraLeft = Math.max(0, extraInfo.extraTotal - extraInfo.extraLoaded);
    const genrePending = !!(genre && window.__genreFiles && window.__genreFiles[genre] && window.__genrePending && window.__genrePending(genre));
    const pageSize = 30;
    const requested = Number(params.get("n"));
    const shown = Math.min(list.length, Number.isFinite(requested) && requested > 0 ? Math.max(pageSize, requested) : pageSize);
    const activeGenre = genre || "";
    const sortLabels = { reads: "Most read", votes: "Most voted", parts: "Most parts", short: "Shortest first", new: "Newest first", az: "Title A–Z" };

    return `<div class="container browse-page">
      ${browseStageHTML(list)}
      <div class="page-head">
        <h1>Browse stories</h1>
        <p class="page-sub">Find your next read by genre, title, author or tag.${catalogLoading ? " Loading the main catalog in the background…" : ""}</p>
      </div>
      ${!catalogLoading && extraLeft ? `<div class="extra-books-bar">
        <div><strong>${extraLeft > 1 ? "More books are ready to load." : "One more batch of books is ready."}</strong>
        <span class="muted">Extra books stay off your device until you ask, so the site stays fast. Tap the button to add the next batch to search and browse.</span></div>
        <button type="button" class="btn btn-primary btn-sm" data-action="load-more-books">${q ? "Search more books" : "Load more books"}</button>
      </div>` : ""}

      <div class="browse-controls">
        <form class="browse-search" id="browse-form" role="search">
          <span class="search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span>
          <input type="search" name="q" value="${esc(q)}" placeholder="Search stories, authors, tags" aria-label="Search stories" autocomplete="off">
          <button class="btn btn-primary" type="submit">Search</button>
        </form>
        <div class="chips" role="group" aria-label="Filter by genre">
          <a class="chip ${!genre && !q ? "active" : ""}" href="#/browse">All genres</a>
          ${GENRES.filter((g) => g !== "Education").map((g) => `<a class="chip ${activeGenre === g ? "active" : ""}" href="${urlFor({ genre: activeGenre === g ? "" : g })}">${esc(g)}</a>`).join("")}
        </div>
      </div>

      <div class="results-bar">
        <p class="results-count">${genrePending ? "Loading " + esc(genre) + " books… " : ""}${q ? `Results for “<strong>${esc(q)}</strong>” — ` : ""}<strong>${list.length}</strong> ${list.length === 1 ? "story" : "stories"}${genre ? ` in <strong>${esc(genre)}</strong>` : ""}${status === "ongoing" ? " · ongoing only" : ""} <span class="muted">(of ${total} loaded${extraLeft ? " · more books can be loaded" : ""})</span></p>
        <label class="sort-wrap">Sort by
          <select id="sort-select" aria-label="Sort stories">
            ${Object.keys(sortLabels).map((k) => `<option value="${k}" ${sort === k ? "selected" : ""}>${sortLabels[k]}</option>`).join("")}
          </select>
        </label>
      </div>

      ${list.length
        ? `<div class="grid">${list.slice(0, shown).map((s) => cardHTML(s)).join("")}</div>
        ${shown < list.length ? `<div class="load-more-wrap"><a class="btn btn-ghost" href="${urlFor({ n: Math.min(list.length, shown + pageSize) })}">Load more (${list.length - shown} remaining)</a></div>` : ""}
        <div class="spacer-56"></div>`
        : (genrePending ? `<div class="empty"><h3>Loading ${esc(genre)} books…</h3><p>This category is loading now. It will show in a few seconds.</p></div>` : emptyState("No stories match", "Try a different search word, or clear the filters to see every story.", "#/browse", "Clear filters"))}
    </div>`;
  }

  function browseStageHTML(list) {
    const picks = (list && list.length ? list : allStories()).slice()
      .sort((a, b) => b.reads - a.reads)
      .slice(0, 3);
    const phones = picks.map((s, i) => `
      <a class="stage-phone phone-${i + 1}" href="#/story/${s.id}" aria-label="Open ${esc(s.title)}" style="--r:${[-7, 2, 8][i]}deg;--z:${[1, 3, 2][i]};--fd:${[7.2, 6.4, 8.1][i]}s;--fdel:${[0, -2.4, -4.6][i]}s">
        <span class="stage-book">
          <span class="stage-book-pages" aria-hidden="true"></span>
          <span class="stage-book-cover">${coverHTML(s, "cover-plain")}<span class="stage-book-shade" aria-hidden="true"></span></span>
          <span class="stage-book-edge" aria-hidden="true"></span>
        </span>
        <span class="phone-foot"><strong>${esc(s.title)}</strong><span>${esc(s.author.name)}</span></span>
      </a>`).join("");
    return `<section class="browse-stage" aria-label="Featured books">
      <div class="stage-beams" aria-hidden="true"></div>
      <div class="stage-rings" aria-hidden="true"></div>
      <div class="stage-copy">
        <p class="stage-brand"><span class="stage-dot" aria-hidden="true"></span>Inkwell · Browse</p>
        <h2><span>Pick a book.</span><span>Open a world.</span></h2>
        <p class="stage-sub">Three books stand on the shelf. Choose one to open its story.</p>
        <p class="stage-hint">${allStories().length} books <span>·</span> ${GENRES.filter((g) => allStories().some((s) => s.genre === g)).length} genres <span>·</span> free to read</p>
      </div>
      <div class="stage-phones">${phones}</div>
    </section>`;
  }

  function relatedStories(s) {
    const tags = s.tags || [];
    return allStories()
      .filter((x) => x.id !== s.id)
      .map((x) => {
        let score = x.genre === s.genre ? 2 : 0;
        (x.tags || []).forEach((t) => { if (tags.indexOf(t) >= 0) score += 1; });
        return { s: x, score };
      })
      .sort((a, b) => b.score - a.score || b.s.reads - a.s.reads)
      .slice(0, 4)
      .map((x) => x.s);
  }

  async function readBookText(res, url) {
    if (/\.gz(\?|$)/.test(url)) {
      if (typeof DecompressionStream === "undefined") throw new Error("gzip not supported");
      const stream = res.body.pipeThrough(new DecompressionStream("gzip"));
      return await new Response(stream).text();
    }
    return res.text();
  }

  function viewStory(id) {
    const s = findStory(id);
    if (!s) return !window.__deferredDone ? loadingBookHTML("Fetching this story.") : viewNotFound("We couldn't find that story. It may have been removed.");

    // Load the full text, then split it into the book's own chapters.
    const needsLoad = (s.chapters || []).some((ch) => !ch.body || !ch.body.trim());
    const loadUrl = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl;
    if (needsLoad && loadUrl) {
      if (s.__textError) return `<div class="container"><div class="empty"><h3>Could not load this book.</h3><p>Check your connection and try again.</p><a class="btn btn-primary" href="#/browse">All stories</a></div></div>`;
      const fetchUrl = loadUrl + (loadUrl.indexOf("?") >= 0 ? "&" : "?") + "v=" + ASSET_VERSION;
      if (!window.__textCache) window.__textCache = {};
      if (window.__textCache[fetchUrl]) {
        applyBookText(s, window.__textCache[fetchUrl]);
      } else {
        fetch(fetchUrl).then((r) => { if (!r.ok) throw new Error("bad status"); return readBookText(r, fetchUrl); }).then((t) => {
          window.__textCache[fetchUrl] = t;
          applyBookText(s, t);
          render();
        }).catch(() => { s.__textError = true; render(); });
        return `<div class="container"><div class="empty"><h3>Loading…</h3><p>Fetching the book.</p></div></div>`;
      }
    }
    const partWord = s.chapters.length === 1 ? "Part" : (s.__split ? "Chapters" : "Parts");

    const prog = state.progress[s.id];
    const started = !!(prog && (prog.chapter > 0 || prog.percent > 0));
    const readHref = "#/read/" + s.id + "/" + (started ? prog.chapter : 0);
    const readLabel = started ? "Continue reading" : "Start reading";
    const voteOn = !!state.votes[s.id];
    const genreHref = "#/browse?genre=" + encodeURIComponent(s.genre);

    return `<div class="container">
      <a class="back-link" href="#/browse">${ICON.arrowLeft} All stories</a>

      <section class="story-hero">
        ${s.cover ? `<div class="story-backdrop" style="background-image:url('${esc(s.cover)}')" aria-hidden="true"></div>` : ""}
        <div class="story-cover">${coverHTML(s, "cover-plain")}</div>
        <div class="story-info">
          <a class="chip" href="${genreHref}">${esc(s.genre)}</a>
          <h1>${esc(s.title)}</h1>
          <div class="author-line">
            <img class="avatar avatar-img" src="${avatarDataUri(s.author.name)}" alt="" aria-hidden="true" width="40" height="40">
            <div>
              <strong>${esc(s.author.name)}</strong>
              <span class="muted">@${esc(s.author.handle)} · ${s.complete ? "Complete" : "Ongoing"} · updated ${esc(s.updated)}</span>
            </div>
          </div>
          <div class="stats">
            <div class="stat"><strong>${s.reads > 0 ? fmt(s.reads) : "—"}</strong><span>Reads</span></div>
            <div class="stat"><strong data-vote-count="${s.id}">${fmt(s.votes + (voteOn ? 1 : 0))}</strong><span>Votes</span></div>
            <div class="stat"><strong>${s.chapters.length}</strong><span>${partWord}</span></div>
            <div class="stat"><strong>${readTime(s).replace(/ read$/, "")}</strong><span>Read time</span></div>
            <div class="stat"><strong>${state.readingTimeByBook && state.readingTimeByBook[s.id] ? state.readingTimeByBook[s.id] + " min" : "—"}</strong><span>Your time</span></div>
          </div>
          ${prog ? `<div class="lib-progress" style="max-width:320px;margin:10px 0"><span style="width:${prog.percent || 0}%"></span></div><p class="muted" style="font-size:12px;margin:0 0 10px">Chapter ${prog.chapter + 1} of ${s.chapters.length} · ${prog.percent || 0}% read</p>` : ""}
          <div class="story-actions">
            <a class="btn btn-primary btn-lg" href="${readHref}">${ICON.book} ${readLabel}</a>
            ${saveBtn(s, "btn-lg")}
            <button type="button" class="btn btn-ghost btn-lg" data-action="toggle-collections-panel" data-story="${s.id}">${ICON.plus} Collections</button>
            <button type="button" class="btn btn-ghost btn-lg" data-action="download-offline" data-story="${s.id}">${(state.offline || []).indexOf(s.id) >= 0 ? "✓ Offline" : "↓ Offline"}</button>
            <button type="button" class="btn btn-ghost btn-lg" data-action="copy-story-link" data-story="${s.id}">🔗 Copy link</button>
            ${s.mine ? `<a class="btn btn-ghost btn-lg" href="#/write?story=${s.id}">${ICON.plus} Add a chapter</a><button type="button" class="btn btn-ghost btn-lg btn-danger" data-action="delete-story" data-story="${s.id}">${ICON.trash} Delete</button>` : ""}
          </div>
          <div class="tags">
            ${(s.tags || []).map((t) => `<a class="tag" href="#/browse?q=${encodeURIComponent(t)}">${esc(t)}</a>`).join("")}
          </div>
        </div>
      </section>

      <section class="story-section">
        <h2>About this story</h2>
        <p class="about-text">${esc(s.desc)}</p>
      </section>

      <section class="comments story-comments" aria-label="Comments">
        <h2 class="comments-title">Comments <span class="count" id="comment-count">${getComments(s, 0).length}</span></h2>
        <div id="comments-list">${commentsHTML(s, 0)}</div>
        <form id="comment-form" class="comment-form" data-story="${s.id}" data-chapter="0">
          <input id="c-name" name="name" type="text" maxlength="40" placeholder="Your name" aria-label="Your name" value="${esc(state.commentName)}" autocomplete="off">
          <input id="c-avatar" name="avatar" type="url" maxlength="400" placeholder="Profile picture URL (optional)" aria-label="Profile picture URL" autocomplete="off">
          <textarea id="c-text" name="text" rows="3" maxlength="600" placeholder="${state.cloudUser ? 'Say something nice…' : 'Sign in to comment'}" aria-label="Your comment" required></textarea>
          <div class="comment-form-foot">
            <span class="muted">${state.cloudUser ? 'Comments are kept in this browser only.' : 'Sign in to comment.'}</span>
            <button class="btn btn-primary btn-sm" type="submit">Post comment</button>
          </div>
        </form>
      </section>

      <section class="story-section coll-panel" id="coll-panel" style="display:none">
        <h2>Add to a collection</h2>
        <div class="coll-create">
          <input type="text" id="new-coll-name2" placeholder="New collection name" class="hl-note-input">
          <button type="button" class="btn btn-primary btn-sm" data-action="create-collection-inline" data-story="${s.id}">Create</button>
        </div>
        ${(state.collections || []).length ? (state.collections || []).map((c) => {
          const has = (c.ids || []).indexOf(s.id) >= 0;
          return `<label class="coll-row"><input type="checkbox" data-action="toggle-collection-membership" data-coll="${c.id}" data-story="${s.id}" ${has ? "checked" : ""}> ${esc(c.name)}</label>`;
        }).join("") : `<p class="muted coll-empty">No collections yet. Create one above.</p>`}
      </section>

      <section class="story-section">
        <h2>Table of contents <span class="muted" style="font-family:var(--font-ui);font-size:14px;font-weight:500">· ${s.chapters.length} ${s.chapters.length === 1 ? "part" : (s.__split ? "chapters" : "parts")}</span></h2>
        <div class="toc">
          ${s.chapters.map((ch, i) => `<a class="toc-item ${started && prog.chapter === i ? "toc-current" : ""}" href="#/read/${s.id}/${i}">
            <span class="toc-num">${i + 1}</span>
            <span class="toc-title">${esc(ch.title)}</span>
            <span class="toc-words">${fmt(words(ch.body))} words</span>
            ${ICON.arrowRight}
          </a>`).join("")}
        </div>
      </section>


      ${state.bookmarks && state.bookmarks[id] && state.bookmarks[id].length ? `
      <section class="story-section">
        <h2>Your bookmarks <span class="muted" style="font-family:var(--font-ui);font-size:14px;font-weight:500">· ${state.bookmarks[id].length}</span></h2>
        <div class="bm-list">
          ${state.bookmarks[id].map((b, i) => `<a class="bm-list-item" href="#/read/${id}/${b.chapter}" style="--bm:${esc(b.color || '#c9972b')}"><span class="bm-list-ribbon" aria-hidden="true"></span><span class="bm-list-main"><strong>Chapter ${b.chapter + 1}</strong><span>Page ${(b.page || 0) + 1} · ${b.percent}% read</span></span><span class="bm-list-go" aria-hidden="true">${ICON.arrowRight}</span></a>`).join("")}
        </div>
      </section>` : ""}

      <section class="story-section related">
        <h2>More like this</h2>
        <div class="grid">${relatedStories(s).map((x) => cardHTML(x)).join("")}</div>
      </section>
    </div>`;
  }

  function commentKey(sid, idx) {
    return sid + ":" + idx;
  }

  const COMMENT_NAMES = ["Emma Wilson", "Liam Brown", "Olivia Davis", "Noah Miller", "Ava Johnson", "Ethan Moore", "Sophia Taylor", "Mason Anderson", "Isabella Thomas", "Lucas Jackson", "Mia White", "Alexander Harris", "Charlotte Martin", "Benjamin Lee", "Amelia Clark", "Henry Lewis", "Harper Walker", "Sebastian Hall", "Evelyn Allen", "Jack Young", "Abigail King", "Daniel Wright", "Emily Scott", "Michael Green"];
  const COMMENT_WHEN = ["2 days ago", "3 days ago", "5 days ago", "1 week ago", "2 weeks ago", "3 weeks ago", "1 month ago", "2 months ago"];
  const COMMENT_POOL = [
    "I came for the first chapter and stayed for the whole book.",
    "The pacing in this chapter is so good.",
    "That last line got me.",
    "Reading this on a rainy afternoon was perfect.",
    "The characters feel so real.",
    "I had to stop and re-read that paragraph. Lovely writing.",
    "Can we talk about that ending?",
    "This deserves way more readers.",
    "The atmosphere in this chapter is wonderful.",
    "I love how the story unfolds slowly.",
    "Already adding this to my favourites.",
    "The dialogue is so natural here.",
    "Short chapter, big feelings.",
    "I keep thinking about this scene.",
    "A classic for a reason.",
    "Second read and it is still so good.",
    "The descriptions are beautiful.",
    "Did not see that coming.",
    "Perfect length for a chapter before bed.",
    "The author really knows how to end a chapter.",
    "Bookmarking this one.",
    "What a wonderful read.",
    "The opening line sets the mood so well.",
    "I can picture every scene.",
    "This is my first time reading it and I am hooked.",
    "The ending of this chapter is so satisfying.",
    "Such a cozy book to get lost in.",
    "Every chapter leaves me wanting the next one."
  ];

  // A few friendly reader comments for every chapter, picked from the book's id.
  function seededComments(s, idx) {
    const key = (s.id || "story") + ":" + idx;
    const count = 3 + (Math.abs(hashStr(key + ":n")) % 3);
    const out = [];
    const usedText = {}, usedName = {};
    for (let i = 0; i < count; i++) {
      let ti = Math.abs(hashStr(key + ":t" + i)) % COMMENT_POOL.length;
      for (let g = 0; usedText[ti] && g < COMMENT_POOL.length; g++) ti = (ti + 1) % COMMENT_POOL.length;
      usedText[ti] = true;
      let ni = Math.abs(hashStr(key + ":a" + i)) % COMMENT_NAMES.length;
      for (let g = 0; usedName[ni] && g < COMMENT_NAMES.length; g++) ni = (ni + 1) % COMMENT_NAMES.length;
      usedName[ni] = true;
      out.push({
        name: COMMENT_NAMES[ni],
        avatar: "https://i.pravatar.cc/80?u=" + encodeURIComponent(COMMENT_NAMES[ni]),
        text: COMMENT_POOL[ti],
        at: COMMENT_WHEN[Math.abs(hashStr(key + ":d" + i)) % COMMENT_WHEN.length]
      });
    }
    return out;
  }

  function getComments(s, idx) {
    const seed = (s.chapters[idx].comments || []).filter((c) => c && c.text).map((c) => ({ name: c.name, avatar: c.avatar, text: c.text, at: c.at, _local: false }));
    const seeded = seededComments(s, idx).map((c) => ({ name: c.name, avatar: c.avatar, text: c.text, at: c.at, _local: false }));
    const local = (state.comments[commentKey(s.id, idx)] || []).map((c, i) => ({ name: c.name, text: c.text, at: c.at, replies: c.replies || [], _local: true, _i: i }));
    return seed.concat(seeded, local);
  }

  function avatarDataUri(name) {
    const n = String(name || "G").trim();
    const h = Math.abs(hashStr(n) || 7);
    // A small illustrated portrait per person, picked from the name so it never changes.
    const skinTones = [
      ["#f6d2b8", "#e3b291", "#c98f6a"], ["#eec09c", "#d9a276", "#b97e52"], ["#d9a273", "#c08657", "#9c6640"],
      ["#b97e52", "#a2683f", "#7f4e2d"], ["#8d5a3a", "#77472c", "#5c3520"], ["#f9dcc6", "#ecc2a2", "#d3a27f"]
    ];
    const backs = [
      ["#ffcf9e", "#e06a2b", "#ff9966"], ["#a9d8ff", "#2a6fd6", "#1f72c9"], ["#a8eccf", "#14936b", "#1f9a78"],
      ["#d4c2ff", "#6a45d8", "#8b5fd8"], ["#ffc1d8", "#d6336c", "#e0447a"], ["#ffe4a3", "#c98a12", "#b07a12"],
      ["#a8ede8", "#148f96", "#0f9aa6"], ["#b9c3ff", "#4653c9", "#5b6ee0"]
    ];
    const shirts = ["#2f3b52", "#3f5d7a", "#5b3a5e", "#2f5d50", "#7a3b3b", "#364a7a", "#4a4a55", "#6a4a2f"];
    const hairs = ["#2b1d16", "#3b2416", "#17110d", "#5a3a1f", "#8a5a2b", "#b0793f", "#6b6b73", "#c9c3bb"];
    const sk = skinTones[h % skinTones.length];
    const bk = backs[Math.floor(h / 8) % backs.length];
    const skin = sk[0], skinSh = sk[1], skinDk = sk[2];
    const shirt = shirts[Math.floor(h / 32) % shirts.length];
    const hair = hairs[Math.floor(h / 128) % hairs.length];
    const hairStyle = Math.floor(h / 512) % 6;
    const beard = Math.floor(h / 4096) % 5 === 0;
    const glasses = Math.floor(h / 16384) % 4 === 0;
    const shortHair = `<path d='M23 36 C21 16 59 16 57 36 C53 27 47 24 40 24 C33 24 27 27 23 36 Z' fill='${hair}'/>`;
    const hairPath =
      hairStyle === 1 ? `<path d='M21 58 C18 34 22 15 40 15 C58 15 62 34 59 58 C56 49 56 38 55 31 C49 24 31 24 25 31 C24 38 24 49 21 58 Z' fill='${hair}'/>` :
      hairStyle === 2 ? `<circle cx='40' cy='13' r='8' fill='${hair}'/>` + shortHair :
      hairStyle === 3 ? `<g fill='${hair}'><circle cx='27' cy='27' r='8'/><circle cx='34' cy='20' r='9'/><circle cx='43' cy='19' r='9'/><circle cx='51' cy='25' r='8'/><circle cx='55' cy='33' r='6'/><circle cx='25' cy='34' r='6'/></g>` :
      hairStyle === 4 ? `<path d='M21 40 C19 15 61 12 59 36 C55 30 52 26 46 24 C40 30 30 32 25 30 C24 34 23 37 21 40 Z' fill='${hair}'/>` :
      hairStyle === 5 ? `<path d='M24 34 C24 17 56 15 56 34 C51 25 43 22 37 23 C33 28 29 28 26 30 Z' fill='${hair}'/>` : shortHair;
    const beardPath = beard ? `<path d='M25 39 C25 52 32 57 40 57 C48 57 55 52 55 39 C53 47 47 50 40 50 C33 50 27 47 25 39 Z' fill='${hair}' opacity='.92'/>` : "";
    const glassesSvg = glasses ? `<g fill='none' stroke='#2a2a30' stroke-width='1.8'><rect x='29.5' y='32.5' width='9' height='7.5' rx='3'/><rect x='41.5' y='32.5' width='9' height='7.5' rx='3'/><path d='M38.5 35.5 H41.5' stroke-width='1.4'/></g>` : "";
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'>` +
      `<defs><linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${bk[0]}'/><stop offset='1' stop-color='${bk[1]}'/></linearGradient></defs>` +
      `<rect width='80' height='80' rx='40' fill='url(#bg)'/>` +
      `<circle cx='62' cy='14' r='20' fill='#ffffff' opacity='.16'/><circle cx='12' cy='70' r='18' fill='${bk[2]}' opacity='.25'/>` +
      `<path d='M10 84 C10 65 24 58 40 58 C56 58 70 65 70 84 Z' fill='${shirt}'/>` +
      `<path d='M34 58 L40 66 L46 58 Z' fill='#ffffff' opacity='.85'/>` +
      `<rect x='35' y='48' width='10' height='12' rx='4' fill='${skinSh}'/>` +
      `<circle cx='25' cy='38' r='3.2' fill='${skinSh}'/><circle cx='55' cy='38' r='3.2' fill='${skinSh}'/>` +
      `<ellipse cx='40' cy='36' rx='15' ry='17' fill='${skin}'/>` +
      hairPath + beardPath +
      `<circle cx='34.5' cy='37' r='1.7' fill='#2b1d16'/><circle cx='45.5' cy='37' r='1.7' fill='#2b1d16'/>` +
      `<path d='M31 32.5 Q34.5 31 37.5 32.5' fill='none' stroke='${skinDk}' stroke-width='1.5' stroke-linecap='round'/><path d='M42.5 32.5 Q45.5 31 49 32.5' fill='none' stroke='${skinDk}' stroke-width='1.5' stroke-linecap='round'/>` +
      `<path d='M35.5 44.5 Q40 48.5 44.5 44.5' fill='none' stroke='#9a4f3c' stroke-width='1.8' stroke-linecap='round'/>` +
      glassesSvg +
      `<circle cx='40' cy='40' r='33' fill='none' stroke='#ffffff' stroke-opacity='.3' stroke-width='2'/></svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  function commentsHTML(s, idx) {
    const list = getComments(s, idx);
    if (!list.length) return `<p class="comments-empty">No comments yet. Be the first to say something nice.</p>`;
    return list.map((c) => {
      const isLocal = !!c._local;
      const replyBtn = isLocal ? `<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-reply" data-comment="${c._i}">Reply</button>` : "";
      const replies = (c.replies || []).map((r) => `<div class="comment comment-reply">
        <img class="avatar avatar-sm" src="${r.avatar ? esc(r.avatar) : avatarDataUri(r.name)}" alt="" aria-hidden="true" onerror="this.src='${avatarDataUri(r.name)}'">
        <div class="comment-body">
          <p class="comment-head"><strong>${esc(r.name)}</strong><span class="muted">${esc(r.at || "Just now")}</span></p>
          <p class="comment-text">${esc(r.text)}</p>
        </div>
      </div>`).join("");
      const replyForm = isLocal ? `<form class="comment-form reply-form" data-story="${esc(s.id)}" data-chapter="${idx}" data-reply="${c._i}" hidden>
        <input name="name" type="text" maxlength="40" placeholder="Your name" aria-label="Your name" value="${esc(state.commentName)}" autocomplete="off">
        <input name="avatar" type="url" maxlength="400" placeholder="Profile picture URL (optional)" aria-label="Profile picture URL" autocomplete="off">
        <textarea name="text" rows="2" maxlength="600" placeholder="Write a reply…" aria-label="Your reply" required></textarea>
        <div class="comment-form-foot">
          <span class="muted">Comments are kept in this browser only.</span>
          <button class="btn btn-primary btn-sm" type="submit">Post reply</button>
        </div>
      </form>` : "";
      return `<div class="comment">
        <img class="avatar avatar-sm" src="${c.avatar ? esc(c.avatar) : avatarDataUri(c.name)}" alt="" aria-hidden="true" onerror="this.src='${avatarDataUri(c.name)}'">
        <div class="comment-body">
          <p class="comment-head"><strong>${esc(c.name)}</strong><span class="muted">${esc(c.at || "Just now")}</span></p>
          <p class="comment-text">${esc(c.text)}</p>
          ${replyBtn}
          <div class="replies">${replies}</div>
          ${replyForm}
        </div>
      </div>`;
    }).join("");
  }

  function currentSettings() {
    const s = state.settings || {};
    const sizeN = Number(s.size);
    return {
      theme: THEMES.indexOf(s.theme) >= 0 ? s.theme : (s.theme === "oled" ? "dark" : "light"),
      size: Math.min(SIZES.length - 1, Math.max(0, Number.isFinite(sizeN) ? sizeN : READER_DEFAULTS.size)),
      font: FONTS.indexOf(s.font) >= 0 ? s.font : "serif",
      line: [0, 1, 2].indexOf(Number(s.line)) >= 0 ? Number(s.line) : 1,
      align: s.align === "left" ? "left" : "justify",
      pageSize: PAGE_KEYS.indexOf(s.pageSize) >= 0 ? s.pageSize : "medium",
      para: [0, 1, 2].indexOf(Number(s.para)) >= 0 ? Number(s.para) : 1,
      dropcap: s.dropcap !== false,
      readRate: [0.5, 0.75, 1, 1.25, 1.5, 2].indexOf(Number(s.readRate)) >= 0 ? Number(s.readRate) : 1,
      readPitch: [0.5, 0.8, 1, 1.2, 1.5].indexOf(Number(s.readPitch)) >= 0 ? Number(s.readPitch) : 1,
      readVolume: [0.25, 0.5, 0.75, 1, 1.25, 1.5].indexOf(Number(s.readVolume)) >= 0 ? Number(s.readVolume) : 1,
      readVoice: typeof s.readVoice === "string" ? s.readVoice : "",
      readAutoAdvance: s.readAutoAdvance !== false,
      readHighlight: s.readHighlight !== false,
    };
  }

  function populateReadVoices() {
    const sel = document.getElementById("read-voice-select");
    if (!sel || !window.speechSynthesis) return;
    const voices = window.speechSynthesis.getVoices() || [];
    const cur = currentSettings().readVoice;
    sel.innerHTML = '<option value="">Default voice</option>' + voices.map((v) => `<option value="${esc(v.name)}" ${v.name === cur ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  }
  function populateReadVoicesRA() {
    const sel = document.getElementById("ra-voice-select");
    if (!sel || !window.speechSynthesis) return;
    const voices = (window.speechSynthesis.getVoices() || []).slice().sort((a, b) => {
      const an = /natural|neural|google|microsoft/i.test(a.name) ? 0 : 1;
      const bn = /natural|neural|google|microsoft/i.test(b.name) ? 0 : 1;
      if (an !== bn) return an - bn;
      if (a.lang !== b.lang) return a.lang.localeCompare(b.lang);
      return a.name.localeCompare(b.name);
    });
    const cur = currentSettings().readVoice;
    // Group voices by language for easier browsing.
    const groups = {};
    voices.forEach((v) => { (groups[v.lang] = groups[v.lang] || []).push(v); });
    let html = '<option value="">Default voice</option>';
    Object.keys(groups).sort().forEach((lang) => {
      html += '<optgroup label="' + esc(lang) + '">' + groups[lang].map((v) =>
        '<option value="' + esc(v.name) + '" ' + (v.name === cur ? 'selected' : '') + '>' + esc(v.name) + (/natural|neural/i.test(v.name) ? ' ★' : '') + '</option>'
      ).join('') + '</optgroup>';
    });
    sel.innerHTML = html;
  }
  function previewReadVoice() {
    if (!window.speechSynthesis) return;
    const c = currentSettings();
    const u = new SpeechSynthesisUtterance("This is how your read aloud voice sounds.");
    u.rate = c.readRate || 1;
    u.pitch = c.readPitch || 1;
    u.volume = c.readVolume || 1;
    if (c.readVoice) {
      const v = (window.speechSynthesis.getVoices() || []).find((x) => x.name === c.readVoice);
      if (v) u.voice = v;
    }
          window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    }
  function clearReadHighlight() {
    document.querySelectorAll(".is-reading").forEach((n) => {
      if (n.tagName === "SPAN") {
        const t = document.createTextNode(n.textContent);
        if (n.parentNode) n.parentNode.replaceChild(t, n);
      } else {
        n.classList.remove("is-reading");
      }
    });
  }
  function splitSentences(text) {
    const parts = String(text || "").split(/(?<=[.!?])\s+/).filter(Boolean);
    return parts.length ? parts : [String(text || "")];
  }
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = () => { populateReadVoices(); populateReadVoicesRA(); };
  }

  function readerClasses(c) {
    return "reader theme-" + c.theme + " font-" + c.font + " line-" + c.line + " align-" + c.align + " ps-" + c.pageSize + " para-" + c.para + " dc-" + (c.dropcap ? "on" : "off");
  }

  function readerOptionsHTML(c) {
    const pageBtns = PAGE_KEYS.map((k) => `<button type="button" class="ro-seg-btn${k === c.pageSize ? " active" : ""}" data-action="set-pagesize" data-size="${k}" aria-pressed="${k === c.pageSize}">${PAGE_SIZES[k].label}</button>`).join("");
    const fontBtns = FONTS.map((f) => `<button type="button" class="ro-seg-btn${f === c.font ? " active" : ""}" data-action="set-font" data-font="${f}" aria-pressed="${f === c.font}">${FONT_LABELS[f]}</button>`).join("");
    const lineBtns = [0, 1, 2].map((i) => `<button type="button" class="ro-seg-btn${i === c.line ? " active" : ""}" data-action="set-line" data-line="${i}" aria-pressed="${i === c.line}">${LINE_LABELS[i]}</button>`).join("");
    const paraBtns = [0, 1, 2].map((i) => `<button type="button" class="ro-seg-btn${i === c.para ? " active" : ""}" data-action="set-para" data-para="${i}" aria-pressed="${i === c.para}">${PARA_LABELS[i]}</button>`).join("");
    const dropBtns = `<button type="button" class="ro-seg-btn${c.dropcap ? " active" : ""}" data-action="set-dropcap" data-on="1" aria-pressed="${c.dropcap}">On</button><button type="button" class="ro-seg-btn${!c.dropcap ? " active" : ""}" data-action="set-dropcap" data-on="0" aria-pressed="${!c.dropcap}">Off</button>`;
    const alignBtns = `<button type="button" class="ro-seg-btn${c.align === "justify" ? " active" : ""}" data-action="set-align" data-align="justify" aria-pressed="${c.align === "justify"}">Justified</button><button type="button" class="ro-seg-btn${c.align === "left" ? " active" : ""}" data-action="set-align" data-align="left" aria-pressed="${c.align === "left"}">Left</button>`;
    const curT = currentSiteTheme();
    const themeBtns = SITE_THEMES.map((t) => `<button type="button" class="stp-swatch${t === curT ? " active" : ""}" data-action="set-site-theme" data-theme="${t}" aria-pressed="${t === curT}"><i class="stp-dot stp-${t}" aria-hidden="true"></i><span>${SITE_THEME_LABELS[t]}</span></button>`).join("");
    return `<div class="reader-options" id="reader-options" hidden>
      <div class="ro-group ro-theme-group">
        <span class="ro-label">Theme (site + book)</span>
        <div class="ro-theme-grid">${themeBtns}</div>
        <p class="ro-tip" style="margin:0">One theme for the site and the book. Same choices as the Theme panel at the top.</p>
      </div>
      <div class="ro-group">
        <span class="ro-label">Page size</span>
        <div class="ro-seg">${pageBtns}</div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Text size</span>
        <div class="ro-seg">
          <button type="button" class="ro-seg-btn" data-action="font-dec" aria-label="Smaller text">A−</button>
          <span class="ro-val" id="ro-size-val">${c.size + 1} / ${SIZES.length}</span>
          <button type="button" class="ro-seg-btn" data-action="font-inc" aria-label="Bigger text">A+</button>
        </div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Font</span>
        <div class="ro-seg">${fontBtns}</div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Line spacing</span>
        <div class="ro-seg">${lineBtns}</div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Paragraph spacing</span>
        <div class="ro-seg">${paraBtns}</div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Drop cap</span>
        <div class="ro-seg">${dropBtns}</div>
      </div>
      <div class="ro-group">
        <span class="ro-label">Text align</span>
        <div class="ro-seg">${alignBtns}</div>
      </div>
      <div class="ro-foot">
        <button type="button" class="ro-reset" data-action="reset-reader">Reset to defaults</button>
        <span class="ro-tip">Settings save in this browser.</span>
      </div>
    </div>`;
  }

  function closeReaderOptions() {
    const panel = document.getElementById("reader-options");
    const btn = document.getElementById("options-btn");
    if (panel && !panel.hidden) panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function viewReader(id, rawIdx) {
    // Free reading: never block the reader behind an account. Progress still saves locally.
    const s = findStory(id);
    const bookGid = s ? ((window.GUTENBERG_GIDS && window.GUTENBERG_GIDS[s.id]) || s.gid || "") : "";
    if (!s || !s.chapters.length) return !window.__deferredDone ? loadingBookHTML("Fetching this book.") : viewNotFound("We couldn't find that story.");

    // Make sure the whole book text is loaded and split into its own chapters.
    const loadUrl = (s.chapters[0] && s.chapters[0].textUrl) || s.textUrl;
    const needsLoad = s.chapters.some((ch) => !ch.body || !ch.body.trim());
    if (needsLoad && !loadUrl) {
      return `<div class="container"><div class="empty"><h3>No readable text</h3><p>This book has no text available to read.</p><a class="btn btn-primary" href="#/story/${s.id}">Back to story</a></div></div>`;
    }
    if (needsLoad && loadUrl) {
      if (s.__textError) return `<div class="container"><div class="empty"><h3>Could not load this book.</h3><p>Check your connection and try again.</p><a class="btn btn-primary" href="#/story/${s.id}">Back to story</a></div></div>`;
      const fetchUrl = loadUrl + (loadUrl.indexOf("?") >= 0 ? "&" : "?") + "v=" + ASSET_VERSION;
      if (!window.__textCache) window.__textCache = {};
      if (window.__textCache[fetchUrl]) {
        applyBookText(s, window.__textCache[fetchUrl]);
      } else {
        fetch(fetchUrl).then((r) => { if (!r.ok) throw new Error("bad status"); return readBookText(r, fetchUrl); }).then((t) => {
          window.__textCache[fetchUrl] = t;
          applyBookText(s, t);
          render();
        }).catch(() => { s.__textError = true; render(); });
        return `<div class="container"><div class="empty"><h3>Loading…</h3><p>Fetching the book text.</p></div></div>`;
      }
    }

    let idx = Number(rawIdx);
    if (!isFinite(idx) || idx < 0 || idx >= s.chapters.length) {
      if (isFinite(idx) && idx >= s.chapters.length) {
        location.replace("#/read/" + s.id + "/" + (s.chapters.length - 1));
        return "";
      }
      idx = 0;
    }

    const ch = s.chapters[idx];
    const savedProg = state.progress[s.id];
    if (!savedProg || savedProg.chapter !== idx) {
      state.progress[s.id] = { chapter: idx, percent: 0, at: Date.now() };
      persist("progress");
      recordReadingDay();
    }
    const percent = state.progress[s.id].percent || 0;
    window.__readerStartPage = (savedProg && savedProg.chapter === idx && typeof savedProg.page === "number") ? savedProg.page : null;
    window.__readerCoverClosed = (idx === 0 && window.__readerStartPage == null && !(percent > 0));
    window.__readerSearchQuery = "";
    window.__readerSearchMatches = [];
    window.__readerSearchIndex = -1;
    // Track reading minutes while the reader is open (starts only after first page opens).
    if (window.__readingTimer) { clearInterval(window.__readingTimer); window.__readingTimer = null; }
    window.__startReadingTimer = function () {
      if (window.__readingTimer) return;
      window.__readingTimer = setInterval(() => {
        if (document.hidden || !document.hasFocus()) return;
        if (window.__readerCoverClosed) return;
        if (!state.readingMinutes) state.readingMinutes = {};
        const d = new Date();
        const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        state.readingMinutes[key] = (state.readingMinutes[key] || 0) + 1;
        const keys = Object.keys(state.readingMinutes).sort();
        while (keys.length > 30) { delete state.readingMinutes[keys.shift()]; }
        persist("readingMinutes");
        const sid = window.__readerStory;
        if (sid) {
          if (!state.readingTimeByBook) state.readingTimeByBook = {};
          state.readingTimeByBook[sid] = (state.readingTimeByBook[sid] || 0) + 1;
          persist("readingTimeByBook");
        }
      }, 60000);
    };
    if (!window.__readerCoverClosed && typeof window.__startReadingTimer === "function") window.__startReadingTimer();
    const rs = currentSettings();
    const theme = rs.theme;
    const size = SIZES[rs.size] || SIZES[2];
    const paragraphs = ch.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const list = getComments(s, idx);
    const chWordCount = words(ch.body);
    const singleChapter = s.chapters.length === 1;
    const genericSingle = singleChapter && /^chapter\s*1$/i.test(String(ch.title || "").trim());
    const heroTitle = genericSingle ? s.title : ch.title;
    const chMins = Math.max(1, Math.ceil(chWordCount / 200));
    const chRead = chMins >= 60 ? Math.floor(chMins / 60) + " hr" + (chMins % 60 ? " " + (chMins % 60) + " min" : "") + " read" : chMins + " min read";
    const heroBookLine = genericSingle ? "by " + esc(s.author.name) : esc(s.title) + " <span>·</span> " + esc(s.author.name);
    const heroMetaLine = singleChapter
      ? fmt(chWordCount) + " words <span>·</span> " + readTime(s) + " <span>·</span> " + (s.complete ? "Complete" : "Ongoing")
      : fmt(chWordCount) + " words in this chapter <span>·</span> " + chRead + " <span>·</span> Chapter " + (idx + 1) + " of " + s.chapters.length;

    // Paginate into book pages (~350 words per page), splitting long paragraphs.
    const WORDS_PER_PAGE = 90;
    const pages = [];
    const pagesIdx = [];
    let currentPage = [];
    let currentPageIdx = [];
    let currentPageWords = 0;
    const flush = () => { if (currentPage.length) { pages.push(currentPage); pagesIdx.push(currentPageIdx); currentPage = []; currentPageIdx = []; currentPageWords = 0; } };
    paragraphs.forEach((p, paraIndex) => {
      const words = p.split(/\s+/).filter(Boolean);
      if (words.length === 0) return;
      // If paragraph fits, add it whole.
      if (currentPageWords + words.length <= WORDS_PER_PAGE || currentPage.length === 0) {
        // If it doesn't fit but page has content, flush first.
        if (currentPage.length > 0 && currentPageWords + words.length > WORDS_PER_PAGE) flush();
        if (words.length <= WORDS_PER_PAGE) {
          currentPage.push(p);
          currentPageIdx.push(paraIndex);
          currentPageWords += words.length;
          return;
        }
      }
      // Paragraph is longer than a page: split it.
      if (currentPage.length > 0) flush();
      let i = 0;
      while (i < words.length) {
        const chunk = words.slice(i, i + WORDS_PER_PAGE).join(' ');
        pages.push([chunk]);
        pagesIdx.push([paraIndex]);
        i += WORDS_PER_PAGE;
      }
      currentPage = [];
      currentPageIdx = [];
      currentPageWords = 0;
    });
    flush();
    if (!pages.length) { pages.push([]); pagesIdx.push([]); }
    // Reading is free for everyone; guests can read every page.
    window.__guestLimited = false;
    const totalPages = pages.length;
    const startPage = Math.min(Math.max(0, Math.round((percent / 100) * (totalPages - 1))), totalPages - 1);
    window.__readerPages = pages;
    window.__readerPageParaIndex = pagesIdx;
    window.__readerParagraphs = paragraphs;
    window.__readerPercent = percent;
    window.__readerPage = startPage;
    window.__readerTotal = totalPages;
    window.__readerStory = s.id;
    window.__readerChapter = idx;
    window.__readerBook = s.title;
    window.__readerChapterTitle = heroTitle;
    window.__readerLeftRun = genericSingle ? s.author.name : s.title;

    return `<div class="${readerClasses(rs)}" id="reader" data-pagesize="${rs.pageSize}" style="--reader-size:${size}px;--page-w:${PAGE_SIZES[rs.pageSize].w}px">
      <div class="reader-bar">
        <div class="container reader-bar-inner">
          <a class="reader-back" href="#/story/${s.id}" title="Back to story details">${ICON.arrowLeft}<span>${esc(s.title)}</span></a>
          <div class="reader-search-wrap">
            <input type="search" class="reader-search" id="reader-search" placeholder="Find in chapter…" aria-label="Find in chapter" autocomplete="off">
            <span class="reader-search-status" id="reader-search-status" aria-live="polite"></span>
            <button type="button" class="tool-btn reader-search-prev" data-action="search-prev" title="Previous match" aria-label="Previous match">↑</button>
            <button type="button" class="tool-btn reader-search-next" data-action="search-next" title="Next match" aria-label="Next match">↓</button>
            <button type="button" class="tool-btn reader-search-clear" data-action="search-clear" title="Clear search" aria-label="Clear search">×</button>
          </div>
          <div class="reader-tools">
            <button type="button" class="tool-btn tool-save ${state.saved.indexOf(s.id) >= 0 ? "active" : ""}" data-action="save" data-story="${s.id}" aria-pressed="${state.saved.indexOf(s.id) >= 0}" title="${state.cloudUser ? 'Save to library' : 'Sign in to access this feature'}">${ICON.bookmark}<span data-save-label>${state.saved.indexOf(s.id) >= 0 ? "Saved" : "Save"}</span></button>
            <button type="button" class="tool-btn" data-action="bookmark-position" data-story="${s.id}" title="${state.cloudUser ? 'Bookmark this position' : 'Sign in to access this feature'}">🔖<span>Bookmark</span></button>
            <button type="button" class="tool-btn tool-opts" data-action="reader-options" id="options-btn" aria-expanded="false" aria-controls="reader-options" title="Reading options">⚙<span>Options</span></button>
            <button type="button" class="tool-btn" data-action="toggle-focus" title="Distraction-free reading">◉<span>Focus</span></button>
            <button type="button" class="tool-btn tool-pip" data-action="pip-widget" title="Pop out a draggable reading timer">⧉<span>Timer</span></button>
            <div class="reader-dropdown">
              <button type="button" class="tool-btn" data-action="toggle-reader-menu" aria-haspopup="true" aria-expanded="false" title="More options">⋯<span>More</span></button>
              <div class="reader-dropdown-menu" hidden>
                <button type="button" class="tool-btn" data-action="toggle-highlights">✎<span>Highlights</span></button>
                <button type="button" class="tool-btn" data-action="read-aloud">🔊<span>Read aloud</span></button>
                <button type="button" class="tool-btn" data-action="toggle-read-aloud-panel">🎙<span>Voice</span></button>
                <button type="button" class="tool-btn" data-action="copy-reader-link">🔗<span>Copy link</span></button>
              </div>
            </div>
          </div>
        </div>
        ${readerOptionsHTML(rs)}
        <div class="reader-progress"><span id="read-progress" style="width:${percent}%"></span></div>
      </div>

      <aside id="read-aloud-panel" class="highlights-panel" hidden>
        <h3>Read aloud settings <button type="button" class="info-btn" data-action="show-info" data-info="Read aloud speaks the chapter title and text. Change voice, speed and more here." aria-label="About read aloud">i</button></h3>
        <div class="ro-group">
          <span class="ro-label">Voice <button type="button" class="info-btn" data-action="show-info" data-info="Pick a voice from your device. Voices marked with a star sound more natural." aria-label="About voice">i</button></span>
          <select class="ro-select" id="ra-voice-select" data-action="set-read-voice" aria-label="Read aloud voice" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font-size:13px">
            <option value="">Default voice</option>
          </select>
          <button type="button" class="btn btn-ghost btn-sm" data-action="preview-read-voice" style="margin-top:8px">▶ Preview voice</button>
        </div>
        <div class="ro-cluster">
        <div class="ro-group">
          <span class="ro-label">Speed <button type="button" class="info-btn" data-action="show-info" data-info="How fast the text is spoken." aria-label="About speed">i</button></span>
          <div class="ro-seg">
            <button type="button" class="ro-seg-btn${rs.readRate === 0.5 ? " active" : ""}" data-action="set-read-rate" data-rate="0.5" aria-pressed="${rs.readRate === 0.5}">0.5×</button>
            <button type="button" class="ro-seg-btn${rs.readRate === 0.75 ? " active" : ""}" data-action="set-read-rate" data-rate="0.75" aria-pressed="${rs.readRate === 0.75}">0.75×</button>
            <button type="button" class="ro-seg-btn${(!rs.readRate || rs.readRate === 1) ? " active" : ""}" data-action="set-read-rate" data-rate="1" aria-pressed="${(!rs.readRate || rs.readRate === 1)}">1×</button>
            <button type="button" class="ro-seg-btn${rs.readRate === 1.25 ? " active" : ""}" data-action="set-read-rate" data-rate="1.25" aria-pressed="${rs.readRate === 1.25}">1.25×</button>
            <button type="button" class="ro-seg-btn${rs.readRate === 1.5 ? " active" : ""}" data-action="set-read-rate" data-rate="1.5" aria-pressed="${rs.readRate === 1.5}">1.5×</button>
            <button type="button" class="ro-seg-btn${rs.readRate === 2 ? " active" : ""}" data-action="set-read-rate" data-rate="2" aria-pressed="${rs.readRate === 2}">2×</button>
          </div>
        </div>
        <div class="ro-group">
          <span class="ro-label">Pitch <button type="button" class="info-btn" data-action="show-info" data-info="How high or low the voice sounds." aria-label="About pitch">i</button></span>
          <div class="ro-seg">
            <button type="button" class="ro-seg-btn${rs.readPitch === 0.5 ? " active" : ""}" data-action="set-read-pitch" data-pitch="0.5" aria-pressed="${rs.readPitch === 0.5}">Very low</button>
            <button type="button" class="ro-seg-btn${rs.readPitch === 0.8 ? " active" : ""}" data-action="set-read-pitch" data-pitch="0.8" aria-pressed="${rs.readPitch === 0.8}">Low</button>
            <button type="button" class="ro-seg-btn${(!rs.readPitch || rs.readPitch === 1) ? " active" : ""}" data-action="set-read-pitch" data-pitch="1" aria-pressed="${(!rs.readPitch || rs.readPitch === 1)}">Normal</button>
            <button type="button" class="ro-seg-btn${rs.readPitch === 1.2 ? " active" : ""}" data-action="set-read-pitch" data-pitch="1.2" aria-pressed="${rs.readPitch === 1.2}">High</button>
            <button type="button" class="ro-seg-btn${rs.readPitch === 1.5 ? " active" : ""}" data-action="set-read-pitch" data-pitch="1.5" aria-pressed="${rs.readPitch === 1.5}">Very high</button>
          </div>
        </div>
        <div class="ro-group">
          <span class="ro-label">Auto-advance pages <button type="button" class="info-btn" data-action="show-info" data-info="Move to the next page automatically as the text is read." aria-label="About auto-advance">i</button></span>
          <div class="ro-seg">
            <button type="button" class="ro-seg-btn${rs.readAutoAdvance !== false ? " active" : ""}" data-action="set-read-auto-advance" data-on="1" aria-pressed="${rs.readAutoAdvance !== false}">On</button>
            <button type="button" class="ro-seg-btn${rs.readAutoAdvance === false ? " active" : ""}" data-action="set-read-auto-advance" data-on="0" aria-pressed="${rs.readAutoAdvance === false}">Off</button>
          </div>
        </div>
        <div class="ro-group">
          <span class="ro-label">Highlight spoken text <button type="button" class="info-btn" data-action="show-info" data-info="Highlight the paragraph being read." aria-label="About highlight">i</button></span>
          <div class="ro-seg">
            <button type="button" class="ro-seg-btn${rs.readHighlight !== false ? " active" : ""}" data-action="set-read-highlight" data-on="1" aria-pressed="${rs.readHighlight !== false}">On</button>
            <button type="button" class="ro-seg-btn${rs.readHighlight === false ? " active" : ""}" data-action="set-read-highlight" data-on="0" aria-pressed="${rs.readHighlight === false}">Off</button>
          </div>
        </div>
        </div>
      </aside>

      <aside id="highlights-panel" class="highlights-panel" hidden>
        <h3>Highlights</h3>
        ${renderHighlightsList(s.id)}
      </aside>

      <article class="reader-body">
        <header class="reader-hero">
          <div class="reader-poster" role="img" aria-label="Cover of ${esc(s.title)}">
            <div class="reader-poster-inner">
                             ${s.cover ? `<img src="${esc(s.cover)}" alt="" loading="eager" decoding="async" data-title="${esc(s.title)}" data-author="${esc(s.author.name)}" onload="window.__coverLoad(this)" onerror="window.__coverErr(this)">` : coverHTML(s, "cover-plain")}
              <span class="reader-poster-glare" aria-hidden="true"></span>
            </div>
          </div>
          <div class="reader-hero-copy">
            <div class="reader-index">
              <span>Ch. ${String(idx + 1).padStart(2, "0")} / ${String(s.chapters.length).padStart(2, "0")}</span>
              <span>${esc(s.genre)}</span>
              <span>${esc(s.author.name)}</span>
            </div>
            <h1>${esc(heroTitle)}</h1>
            <p class="reader-hero-book">${heroBookLine}</p>
            <p class="reader-hero-line">${heroMetaLine}</p>
          </div>
        </header>
        <div class="book-spread" id="book-spread">
          <div class="book-page book-page-left" id="book-page-left">
            <div class="book-page-run" id="book-page-left-run"></div>
            <div class="book-page-inner" id="book-page-left-inner"></div>
            <div class="book-page-num" id="book-page-left-num"></div>
          </div>
          <div class="book-page book-page-right" id="book-page-right">
            <div class="book-page-run" id="book-page-right-run"></div>
            <div class="book-page-inner" id="book-page-right-inner"></div>
            <div class="book-page-num" id="book-page-right-num"></div>
          </div>
          <div class="book-cover-stage" id="book-cover-stage">
            <button type="button" class="book-cover-3d" data-action="open-book-cover" aria-label="Open the cover of ${esc(s.title)}">
              <span class="bc-face bc-front">${s.cover ? `<img src="${esc(s.cover)}" alt="" decoding="async" loading="eager" data-title="${esc(s.title)}" onload="window.__coverLoad(this)" onerror="window.__coverErr(this)">` : coverHTML(s, "cover-plain")}</span>
              <span class="bc-face bc-back"><span class="bc-back-in"><em>${esc(s.genre)}</em><b>${esc(s.title)}</b><i>${esc(s.author.name)}</i></span></span>
              <span class="bc-pages" aria-hidden="true"></span>
              <span class="bc-board" aria-hidden="true"></span>
            </button>
            <p class="book-cover-hint">Click the cover or press → to open</p>
          </div>
        </div>
        ${!state.cloudUser ? `<div class="guest-banner"><p>You can read every page for free. <a href="#/signup">Create a free account</a> to save books, add bookmarks and join the comments.</p></div>` : ""}
        <div class="page-nav">
          <button type="button" class="tool-btn" data-action="page-prev" aria-label="Previous page">← Prev</button>
          <span class="page-indicator" id="page-indicator"></span>
          <button type="button" class="tool-btn" data-action="page-next" aria-label="Next page">Next →</button>
        </div>
        <div class="focus-readaloud-bar">
          <button type="button" class="tool-btn" data-action="read-aloud">🔊 Read aloud</button>
          <button type="button" class="tool-btn" data-action="stop-read-aloud">⏹ Stop</button>
        </div>
        <div class="page-nav-hint" style="text-align:center;font-size:11px;color:var(--muted);margin-top:4px">Tip: use ← → keys or swipe to turn pages.</div>
        <div class="chapter-end" aria-hidden="true">· · ·</div>
        ${bookGid ? `<section class="reader-illustrations" id="reader-illustrations" data-gid="${esc(bookGid)}"><h2>Illustrations</h2><div class="illustrations-grid" id="illustrations-grid">Loading illustrations…</div></section>` : ""}

        <div class="reader-actions">
          ${voteBtn(s)}
          <span class="muted reader-by"><img class="avatar avatar-img avatar-xs" src="${avatarDataUri(s.author.name)}" alt="" aria-hidden="true" width="24" height="24"> by ${esc(s.author.name)} · ${fmt(words(ch.body))} words</span>
        </div>

        <section class="comments" aria-label="Comments">
          <h2 class="comments-title">Comments <span class="count" id="comment-count">${list.length}</span></h2>
          <div id="comments-list">${commentsHTML(s, idx)}</div>
          <form id="comment-form" class="comment-form" data-story="${s.id}" data-chapter="${idx}">
            <input id="c-name" name="name" type="text" maxlength="40" placeholder="Your name" aria-label="Your name" value="${esc(state.commentName)}" autocomplete="off">
            <input id="c-avatar" name="avatar" type="url" maxlength="400" placeholder="Profile picture URL (optional, e.g. Google photo)" aria-label="Profile picture URL" autocomplete="off">
            <textarea id="c-text" name="text" rows="3" maxlength="600" placeholder="${state.cloudUser ? 'Say something nice…' : 'Sign in to comment'}" aria-label="Your comment" required></textarea>
            <div class="comment-form-foot">
              <span class="muted">${state.cloudUser ? 'Comments are kept in this browser only.' : 'Sign in to comment.'}</span>
              <button class="btn btn-primary btn-sm" type="submit">Post comment</button>
            </div>
          </form>
        </section>

        <nav class="chapter-nav" aria-label="Chapters">
          ${idx > 0
            ? `<a class="btn btn-ghost" data-chapter-nav="prev" href="#/read/${s.id}/${idx - 1}">${ICON.arrowLeft} Previous chapter</a>`
            : `<a class="btn btn-ghost" data-chapter-nav="prev" href="#/story/${s.id}">${ICON.arrowLeft} Story details</a>`}
          ${idx < s.chapters.length - 1
            ? `<a class="btn btn-primary" data-chapter-nav="next" href="#/read/${s.id}/${idx + 1}">Next chapter ${ICON.arrowRight}</a>`
            : `<a class="btn btn-primary" data-chapter-nav="next" href="#/story/${s.id}">Back to story ${ICON.arrowRight}</a>`}
        </nav>
      </article>
      ${floatTimerHTML()}
    </div>`;
  }

  // Measure the real page height and split the text into pages that fit.
  // This stops text from sliding past the bottom edge of a page.
  function paginateBook() {
    const paragraphs = window.__readerParagraphs;
    const reader = document.getElementById("reader");
    const spread = document.getElementById("book-spread");
    if (!paragraphs || !paragraphs.length || !reader || !spread) return;
    if (!spread.querySelector(".book-page")) return;

    const probe = document.createElement("div");
    probe.className = "book-page paginate-probe";
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none;";
    const refPage = spread.querySelector(".book-page-right") || spread.querySelector(".book-page");
    if (refPage && refPage.offsetWidth) probe.style.width = refPage.offsetWidth + "px";
    const inner = document.createElement("div");
    inner.className = "book-page-inner";
    probe.appendChild(inner);
    reader.appendChild(probe);

    const pcs = getComputedStyle(probe);
    const ics = getComputedStyle(inner);
    const allowed = probe.clientHeight - parseFloat(pcs.paddingTop) - parseFloat(pcs.paddingBottom) - parseFloat(ics.paddingTop) - 34;
    const fitsNow = () => inner.scrollHeight <= allowed;
    const pages = [];
    let cur = [];
    paragraphs.forEach((para) => {
      let rest = para.split(/\s+/).filter(Boolean);
      if (!rest.length) return;
      let guard = 0;
      while (rest.length && guard++ < 500) {
        // each page is built once in the probe; trials only touch one paragraph node
        if (!cur.length) inner.innerHTML = "";
        const trial = document.createElement("p");
        if (!cur.length && pages.length === 0) trial.className = "dropcap";
        trial.textContent = rest.join(" ");
        inner.appendChild(trial);
        if (fitsNow()) {
          cur.push(rest.join(" "));
          rest = [];
          break;
        }
        if (!cur.length) {
          // one paragraph is longer than a page: take the longest part that fits
          let lo = 1, hi = rest.length, best = 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            trial.textContent = rest.slice(0, mid).join(" ");
            if (fitsNow()) { best = mid; lo = mid + 1; } else hi = mid - 1;
          }
          trial.textContent = rest.slice(0, best).join(" ");
          cur.push(rest.slice(0, best).join(" "));
          pages.push(cur);
          cur = [];
          rest = rest.slice(best);
        } else {
          // fill the rest of this page with the longest part of the paragraph that fits
          let lo = 1, hi = rest.length - 1, best = 0;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            trial.textContent = rest.slice(0, mid).join(" ");
            if (fitsNow()) { best = mid; lo = mid + 1; } else hi = mid - 1;
          }
          if (best > 0) {
            trial.textContent = rest.slice(0, best).join(" ");
            cur.push(rest.slice(0, best).join(" "));
            rest = rest.slice(best);
          } else {
            inner.removeChild(trial);
          }
          pages.push(cur);
          cur = [];
        }
      }
    });
    if (cur.length) pages.push(cur);
    if (!pages.length) pages.push([]);
    window.__guestLimited = false;
    if (probe.parentNode) probe.parentNode.removeChild(probe);

    window.__readerPages = pages;
    window.__readerTotal = pages.length;
    const total = pages.length;
    let start = (window.__readerStartPage != null && window.__readerStartPage < total)
      ? window.__readerStartPage
      : Math.min(Math.max(0, Math.round(((window.__readerPercent || 0) / 100) * (total - 1))), total - 1);
    start -= start % 2;
    window.__readerPage = Math.min(Math.max(0, start), total - 1);
    window.__readerStartPage = null;
  }

  function renderReaderPage() {
    const pages = window.__readerPages;
    if (!pages) return;
    const total = pages.length;
    let p = window.__readerPage || 0;
    if (p < 0) p = 0;
    if (p >= total) p = total - 1;
    window.__readerPage = p;
    const coverSpread = document.getElementById("book-spread");
    const coverClosed = !!window.__readerCoverClosed && p === 0 && (window.__readerChapter || 0) === 0;
    if (coverSpread) coverSpread.classList.toggle("cover-closed", coverClosed);
    if (coverClosed) {
      const indC = document.getElementById("page-indicator");
      if (indC) indC.textContent = "Cover";
      const prevC = document.querySelector('[data-action="page-prev"]');
      const nextC = document.querySelector('[data-action="page-next"]');
      if (prevC) prevC.disabled = true;
      if (nextC) nextC.disabled = false;
      const rpC = document.getElementById("read-progress");
      if (rpC) rpC.style.width = "0%";
      return;
    }
    const leftInner = document.getElementById("book-page-left-inner");
    const leftNum = document.getElementById("book-page-left-num");
    const rightInner = document.getElementById("book-page-right-inner");
    const rightNum = document.getElementById("book-page-right-num");
    const leftRun = document.getElementById("book-page-left-run");
    const rightRun = document.getElementById("book-page-right-run");
    const ind = document.getElementById("page-indicator");
    const leftPage = p;
    const rightPage = p + 1 < total ? p + 1 : null;
    if (leftRun) leftRun.textContent = window.__readerLeftRun || window.__readerBook || "";
    if (rightRun) rightRun.textContent = window.__readerChapterTitle || "";
    const idxArr = (window.__readerPageParaIndex || [])[leftPage] || [];
    if (leftInner) leftInner.innerHTML = (pages[leftPage] || []).map((para, i) => `<p data-spoken-idx="${idxArr[i] != null ? idxArr[i] : ''}"${leftPage === 0 && i === 0 ? ' class="dropcap"' : ""}>${highlightText(para, window.__readerSearchQuery)}</p>`).join("");
    if (leftNum) leftNum.textContent = String(leftPage + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0");
    const idxArrR = rightPage !== null ? ((window.__readerPageParaIndex || [])[rightPage] || []) : [];
    if (rightInner) rightInner.innerHTML = rightPage !== null ? (pages[rightPage] || []).map((para, i) => `<p data-spoken-idx="${idxArrR[i] != null ? idxArrR[i] : ''}">${highlightText(para, window.__readerSearchQuery)}</p>`).join("") : "";
    if (rightNum) rightNum.textContent = rightPage !== null ? String(rightPage + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0") : "";
    if (ind) ind.textContent = rightPage !== null ? "Pages " + (leftPage + 1) + "–" + (rightPage + 1) + " of " + total : "Page " + (leftPage + 1) + " of " + total;
    const prev = document.querySelector('[data-action="page-prev"]');
    const next = document.querySelector('[data-action="page-next"]');
    if (prev) prev.disabled = p === 0;
    if (next) next.disabled = p + 2 >= total;
    const rp = document.getElementById('read-progress');
    if (rp) rp.style.width = (total > 1 ? Math.round((p / (total - 1)) * 100) : 100) + '%';
    // render dropped bookmarks as ribbons on the right page
    const spread = document.getElementById('book-spread');
    if (spread) {
      spread.querySelectorAll('.bm-marker').forEach((n) => n.remove());
      const sid = window.__readerStory;
      const idx = window.__readerChapter || 0;
      const list = (state.bookmarks && state.bookmarks[sid]) ? state.bookmarks[sid].filter((b) => b.chapter === idx) : [];
      list.forEach((b, mi) => {
        // Only show a ribbon when its page is actually on the current spread.
        if (b.page !== leftPage && b.page !== rightPage) return;
        const marker = document.createElement('button');
        marker.type = 'button';
        marker.className = 'bm-marker bm-' + String(b.style || 'classic').replace(/[^a-z0-9-]/g, '');
        marker.style.setProperty('--bm', b.color || '#c9972b');
        marker.style.left = '50%';
        marker.style.setProperty('--bm-x', (mi * 4) + 'px');
        marker.title = 'Bookmark · page ' + ((b.page || 0) + 1);
        marker.setAttribute('aria-label', 'Bookmark on page ' + ((b.page || 0) + 1));
        marker.addEventListener('click', () => {
          if (typeof b.page === 'number') { window.__readerPage = b.page; renderReaderPage(); }
        });
        spread.appendChild(marker);
      });
    }
    // save progress
    try {
      const sid = window.__readerStory;
      if (sid) {
        const pct = total > 1 ? Math.round((p / (total - 1)) * 100) : 100;
        state.progress[sid] = { chapter: window.__readerChapter || 0, percent: pct, page: p, at: Date.now() };
        persist("progress");
      }
    } catch (e) {}
  }

  function highlightText(text, q) {
    text = cleanText(text);
    if (!q) return esc(text);
    const escaped = esc(text);
    const re = new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    return escaped.replace(re, (m) => "<mark class=\"search-hl\">" + m + "</mark>");
  }

  function runReaderSearch(q) {
    q = (q || "").trim();
    window.__readerCoverClosed = false;
    window.__readerSearchQuery = q;
    const pages = window.__readerPages;
    const matches = [];
    if (q && pages) {
      const low = q.toLowerCase();
      pages.forEach((paraArr, pi) => {
        const text = (paraArr || []).join(" ").toLowerCase();
        if (text.indexOf(low) >= 0) matches.push(pi);
      });
    }
    window.__readerSearchMatches = matches;
    window.__readerSearchIndex = matches.length ? 0 : -1;
    updateReaderSearchStatus();
    if (matches.length) {
      let p = matches[0] - (matches[0] % 2);
      if (p < 0) p = 0;
      const total = pages.length;
      if (p >= total) p = total - (total % 2 === 0 ? 2 : 1);
      if (p < 0) p = 0;
      window.__readerPage = p;
    }
    renderReaderPage();
  }
  function updateReaderSearchStatus() {
    const el = document.getElementById("reader-search-status");
    if (!el) return;
    const q = window.__readerSearchQuery || "";
    const m = window.__readerSearchMatches || [];
    if (!q) { el.textContent = ""; return; }
    if (!m.length) { el.textContent = "No matches"; return; }
    el.textContent = (window.__readerSearchIndex + 1) + " of " + m.length;
  }
  function searchJump(delta) {
    const m = window.__readerSearchMatches || [];
    if (!m.length) return;
    window.__readerCoverClosed = false;
    let i = (window.__readerSearchIndex || 0) + delta;
    if (i < 0) i = m.length - 1;
    if (i >= m.length) i = 0;
    window.__readerSearchIndex = i;
    let p = m[i] - (m[i] % 2);
    if (p < 0) p = 0;
    const pages = window.__readerPages;
    const total = pages.length;
    if (p >= total) p = total - (total % 2 === 0 ? 2 : 1);
    if (p < 0) p = 0;
    window.__readerPage = p;
    updateReaderSearchStatus();
    renderReaderPage();
  }

  // A real two-sided sheet of paper. It always sits on the right half of the book
  // and rotates around the spine (left edge): 0deg = flat on the right page,
  // -180deg = flat on the left page. That makes next and previous turns mirror each other.
  function makePageLeaf(delta, frontHTML, backHTML) {
    const leaf = document.createElement("div");
    leaf.className = "page-leaf " + (delta > 0 ? "leaf-next" : "leaf-prev");
    leaf.setAttribute("aria-hidden", "true");
    leaf.innerHTML =
      '<div class="leaf-face leaf-front"><div class="leaf-text">' + (frontHTML || "") + '</div><span class="leaf-wave" aria-hidden="true"></span><span class="leaf-tone" aria-hidden="true"></span></div>' +
      '<div class="leaf-face leaf-back"><div class="leaf-text">' + (backHTML || "") + '</div><span class="leaf-wave leaf-wave-b" aria-hidden="true"></span><span class="leaf-tone" aria-hidden="true"></span></div>';
    return leaf;
  }

  function leafPageHTML(pageIndex) {
    const pages = window.__readerPages || [];
    const arr = pages[pageIndex];
    if (!arr) return "";
    const idxArrL = (window.__readerPageParaIndex || [])[pageIndex] || [];
    return arr.map((para, i) => `<p data-spoken-idx="${idxArrL[i] != null ? idxArrL[i] : ''}"${pageIndex === 0 && i === 0 ? ' class="dropcap"' : ""}>${highlightText(para, window.__readerSearchQuery)}</p>`).join("");
  }

  function swapReaderSpread(p) {
    window.__readerPage = p;
    renderReaderPage();
    const spread = document.getElementById("book-spread");
    if (spread) {
      spread.querySelectorAll(".book-page-inner").forEach((el) => {
        el.classList.remove("page-ink-in");
        void el.offsetWidth;
        el.classList.add("page-ink-in");
      });
    }
  }

  function endReaderTurn(leaf, spread) {
    if (leaf && leaf.parentNode) leaf.parentNode.removeChild(leaf);
    if (spread) spread.classList.remove("is-turning");
    window.__turning = false;
    const sp = document.getElementById("book-spread");
    if (sp) {
      const r = sp.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight) sp.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function openBookCover() {
    if (!window.__readerCoverClosed || window.__turning) return;
    const spread = document.getElementById("book-spread");
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.__readerCoverClosed = false;
    window.__readerPage = 0;
    if (typeof window.__startReadingTimer === "function") window.__startReadingTimer();
    renderReaderPage();
    if (!spread || reduce) { window.__turning = false; return; }
    // Skip the heavy 3D cover animation; it looked glitchy on first open.
    window.__turning = false;
  }

  function closeBookCover() {
    if (window.__turning) return;
    const spread = document.getElementById("book-spread");
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!spread || reduce) { window.__readerCoverClosed = true; window.__readerPage = 0; renderReaderPage(); return; }
    window.__turning = true;
    window.__readerCoverClosed = true;
    window.__readerPage = 0;
    renderReaderPage();
    spread.classList.add("cover-closing");
    void spread.offsetWidth;
    setTimeout(() => { spread.classList.remove("cover-closing"); window.__turning = false; }, 760);
  }

  function turnReaderPage(delta) {
    const pages = window.__readerPages;
    if (!pages || window.__turning) return;
    if (window.__readerCoverClosed) { if (delta > 0) openBookCover(); return; }
    if (delta < 0 && (window.__readerChapter || 0) === 0 && (window.__readerPage || 0) === 0) { closeBookCover(); return; }
    let p = (window.__readerPage || 0) + (delta > 0 ? 2 : -2);
    if (p < 0) p = 0;
    // snap to even spread start
    p = p - (p % 2);
    if (p >= pages.length) p = pages.length - (pages.length % 2 === 0 ? 2 : 1);
    if (p < 0) p = 0;
    if (p === window.__readerPage) return;

    const spread = document.getElementById("book-spread");
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!spread || reduce) {
      swapReaderSpread(p);
      return;
    }

    // The sheet shows the page that is lifting off the right side on its front,
    // and the page that lands on the left side on its back.
    const cur = window.__readerPage || 0;
    const frontHTML = delta > 0 ? leafPageHTML(cur + 1) : leafPageHTML(p + 1);
    const backHTML = delta > 0 ? leafPageHTML(p) : leafPageHTML(cur);
    const leaf = makePageLeaf(delta, frontHTML, backHTML);
    spread.appendChild(leaf);
    spread.classList.add("is-turning");
    window.__turning = true;
    const dur = 900;
    let finished = false;
    const finish = () => { if (finished) return; finished = true; endReaderTurn(leaf, spread); };
    leaf.addEventListener("animationend", finish, { once: true });
    setTimeout(() => { swapReaderSpread(p); }, Math.round(dur * 0.5));
    setTimeout(finish, dur + 120);
  }

  function viewWrite(params) {
    const sid = params.get("story");
    if (sid) {
      const existing = state.mine.find((x) => x.id === sid);
      if (!existing) return viewNotFound("We couldn't find that story in your library.");
      const story = Object.assign({}, existing, { mine: true, author: { name: "You", handle: "you" } });
      return `<div class="container">
        <a class="back-link" href="#/story/${story.id}">${ICON.arrowLeft} Back to story</a>
        <div class="page-head">
          <h1>Add a chapter</h1>
          <p class="page-sub">Continue “${esc(story.title)}”. New chapters appear at the end of your table of contents.</p>
        </div>
        <div class="write-layout">
          <form id="write-form" class="panel" novalidate>
            <input type="hidden" name="storyId" value="${story.id}">
            <div class="form-error" id="form-error" hidden></div>
            <div class="field">
              <label for="f-ch-title">Chapter title</label>
              <input id="f-ch-title" name="chapterTitle" type="text" maxlength="80" placeholder="e.g. The Next Morning" autocomplete="off">
            </div>
            <div class="field">
              <label for="f-ch-body">Chapter text</label>
              <textarea id="f-ch-body" name="chapterBody" rows="16" placeholder="Write the next scene here. Leave a blank line between paragraphs."></textarea>
              <p class="hint">Leave a blank line between paragraphs. At least 10 characters.</p>
            </div>
            <div class="form-actions">
              <button class="btn btn-primary btn-lg" type="submit">${ICON.plus} Add chapter</button>
              <a class="btn btn-ghost btn-lg" href="#/story/${story.id}">Cancel</a>
            </div>
          </form>
          <aside class="write-side">
            <p class="side-label">Cover</p>
            <div id="coverPreview">${coverHTML(story)}</div>
            <p class="hint">This story has ${story.chapters.length} ${story.chapters.length === 1 ? "chapter" : "chapters"} so far.</p>
          </aside>
        </div>
      </div>`;
    }

    return `<div class="container">
      <div class="page-head">
        <h1>Write a story</h1>
        <p class="page-sub">Start with a title and a first chapter. You can add more chapters any time.</p>
      </div>
      <div class="write-layout">
        <form id="write-form" class="panel" novalidate>
          <div class="form-error" id="form-error" hidden></div>
          <div class="field">
            <label for="f-title">Story title</label>
            <input id="f-title" name="title" type="text" maxlength="80" placeholder="e.g. The Lighthouse at the World's End" autocomplete="off">
          </div>
          <div class="field">
            <label for="f-genre">Genre</label>
            <select id="f-genre" name="genre">${GENRES.map((g) => `<option>${esc(g)}</option>`).join("")}</select>
          </div>
          <div class="field">
            <label for="f-desc">Short blurb</label>
            <textarea id="f-desc" name="desc" rows="3" maxlength="400" placeholder="What is your story about? One or two sentences is enough."></textarea>
          </div>
          <hr class="rule">
          <div class="field">
            <label for="f-ch-title">Chapter 1 title</label>
            <input id="f-ch-title" name="chapterTitle" type="text" maxlength="80" placeholder="e.g. The First Clue" autocomplete="off">
          </div>
          <div class="field">
            <label for="f-ch-body">Chapter 1 text</label>
            <textarea id="f-ch-body" name="chapterBody" rows="14" placeholder="Write your first scene here. Leave a blank line between paragraphs."></textarea>
            <p class="hint">Leave a blank line between paragraphs. At least 10 characters.</p>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary btn-lg" type="submit">${ICON.pen} Publish story</button>
            <a class="btn btn-ghost btn-lg" href="#/library?tab=mine">Cancel</a>
          </div>
        </form>
        <aside class="write-side">
          <p class="side-label">Cover preview</p>
          <div id="coverPreview"></div>
          <p class="hint">Your cover is made from your title and genre.</p>
        </aside>
      </div>
    </div>`;
  }

  function viewSignIn() {
    const pending = state.cloudPending && !state.cloudUser ? state.cloudPending : null;
    const authBody = pending
      ? `<div class="field"><label>Confirmation code</label><input id="cloud-code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code"></div>
        <p class="muted" id="cloud-msg" style="margin-top:6px;font-size:13px">${esc(pending.message || "Enter the 6-digit code.")}</p>
        <div class="form-actions auth-actions">
          <button type="button" class="btn btn-primary" data-action="cloud-confirm">Confirm email</button>
          <button type="button" class="btn btn-ghost" data-action="cloud-resend">Resend code</button>
          <button type="button" class="btn btn-ghost" data-action="cloud-cancel-confirm">Cancel</button>
        </div>`
      : `<div class="field"><label>Email</label><input id="cloud-email" type="email" placeholder="you@example.com" autocomplete="email"></div>
        <div class="field pw-field"><label>Password</label><div class="pw-wrap"><input id="cloud-password" type="password" placeholder="••••••••" autocomplete="current-password"><button type="button" class="pw-toggle" data-action="toggle-password" data-target="cloud-password" aria-label="Show password">Show</button></div></div>
        <div class="form-actions auth-actions">
          <button type="button" class="btn btn-primary" data-action="cloud-signin">Sign in</button>
          <button type="button" class="btn btn-ghost" data-action="cloud-signup">Create account</button>
        </div>
        <p class="muted" id="cloud-msg" style="margin-top:6px;font-size:13px"></p>`;
    const cloudCard = sb ? `<div class="card auth-card">
      <h3 class="auth-title">${state.cloudUser ? 'Your account' : pending ? 'Confirm your email' : 'Sign in'}</h3>
      ${state.cloudUser ? `<p class="muted auth-sub">${esc(state.cloudUser.email)} · data syncs across devices. ${state.cloudUser.verified !== false ? '<span class="friend-badge in">Email confirmed</span>' : ''}</p>
        <div class="field pw-field"><label>New password</label><div class="pw-wrap"><input id="cloud-newpw" type="password" placeholder="Choose your own password (6+ chars)"><button type="button" class="pw-toggle" data-action="toggle-password" data-target="cloud-newpw" aria-label="Show password">Show</button></div></div>
        <div class="form-actions auth-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-action="cloud-changepw">Change password</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="cloud-signout">Sign out</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="cloud-delete">Delete account</button>
        </div>
        <p class="muted" id="cloud-msg" style="margin-top:6px;font-size:13px"></p>` : authBody}
    </div>` : '<p class="muted">Account sync is not available.</p>';
    return `<div class="container auth-page">
      <div class="page-head auth-head">
        <h1>${state.cloudUser ? 'Your account' : pending ? 'Confirm your email' : 'Sign in'}</h1>
        <p class="page-sub">${state.cloudUser ? 'Manage your cloud account and sync.' : pending ? 'One last step: confirm your email address.' : 'Sign in or create a cloud account to sync your data across devices.'}</p>
      </div>
      ${cloudCard}
      <p class="muted" style="margin-top:12px"><a href="#/library">Back to your library</a></p>
    </div>`;
  }

  function viewLibrary(params) {
    const q = (params.get("q") || "").trim();
    const rawTab = params.get("tab") || "saved";
    const tab = ["saved", "reading", "finished", "bookmarked", "want", "abandoned", "collections", "mine"].indexOf(rawTab) >= 0 ? rawTab : "saved";

    const savedItems = state.saved.map(findStory).filter(Boolean);
    const readingItems = Object.keys(state.progress)
      .map((id) => ({ story: findStory(id), prog: state.progress[id] }))
      .filter((x) => x.story && x.prog)
      .sort((a, b) => (b.prog.at || 0) - (a.prog.at || 0));
    const finishedItems = readingItems
      .filter((x) => (x.prog.percent || 0) >= 100 || x.prog.chapter >= x.story.chapters.length - 1)
      .map((x) => x.story);
    const wantItems = savedItems.filter((s) => !state.progress[s.id]);
    const bookmarkedItems = Object.keys(state.bookmarks || {}).map(findStory).filter(Boolean);
    const abandonedItems = readingItems
      .filter((x) => !finishedItems.includes(x.story) && (Date.now() - (x.prog.at || 0)) > 14 * 24 * 60 * 60 * 1000)
      .map((x) => x.story);
    const mineItems = allStories().filter((s) => s.mine);
    const needle = q.toLowerCase();
    const matchQ = (s) => !needle || [s.title, s.author.name, s.genre, (s.tags || []).join(" "), s.desc || ""].join(" ").toLowerCase().indexOf(needle) >= 0;
    // apply search filter to each collection
    // (reassign filtered versions below per tab)

    let body = "";
    if (tab === "saved") {
      const items = savedItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "saved" })).join("")}</div>`
        : emptyState(q ? "No matches" : (readingItems.length ? "No saved stories yet" : "Your library is empty"), q ? "Try a different search word." : "Tap Save on any story and it will wait for you here. Saved stories stay in this browser.", "#/browse", "Browse stories");
    } else if (tab === "reading") {
      const items = readingItems.filter((x) => !finishedItems.includes(x.story) && !abandonedItems.includes(x.story)).filter((x) => matchQ(x.story));
      body = items.length
        ? `<div class="lib-list">${items.map((x) => libItemHTML(x.story, { mode: "reading", prog: x.prog })).join("")}</div>`
        : emptyState(q ? "No matches" : "Nothing in progress yet", q ? "Try a different search word." : "Open any story and start reading. Inkwell remembers the chapter where you stopped.", "#/browse", "Find a story");
    } else if (tab === "finished") {
      const items = finishedItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "saved" })).join("")}</div>`
        : emptyState(q ? "No matches" : "No finished books yet", q ? "Try a different search word." : "Finish a book and it will appear here.", "#/browse", "Find a story");
    } else if (tab === "want") {
      const items = wantItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "saved" })).join("")}</div>`
        : emptyState(q ? "No matches" : "Nothing on your want-to-read list", q ? "Try a different search word." : "Save stories you want to read later and they will wait here.", "#/browse", "Browse stories");
    } else if (tab === "bookmarked") {
      const items = bookmarkedItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "saved" })).join("")}</div>`
        : emptyState(q ? "No matches" : "No bookmarks yet", q ? "Try a different search word." : "Use the Bookmark button in the reader to save a position.", "#/browse", "Find a story");
    } else if (tab === "abandoned") {
      const items = abandonedItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "saved" })).join("")}</div>`
        : emptyState(q ? "No matches" : "No abandoned books", q ? "Try a different search word." : "Books you have not returned to in two weeks will appear here.", "#/library?tab=reading", "Continue reading");
    } else if (tab === "collections") {
      const colls = (state.collections || []).filter((c) => !needle || c.name.toLowerCase().indexOf(needle) >= 0);
      const createForm = `<div class="coll-create">
        <input type="text" id="new-coll-name" placeholder="New collection name" class="hl-note-input">
        <button type="button" class="btn btn-primary btn-sm" data-action="create-collection">Create</button>
      </div>`;
      const list = colls.length
        ? colls.map((c) => {
            const books = (c.ids || []).map(findStory).filter(Boolean).filter(matchQ);
            return `<div class="coll-card" data-coll="${c.id}">
              <div class="coll-card-head">
                <strong>${esc(c.name)}</strong>
                <span class="muted">${books.length} book${books.length === 1 ? "" : "s"}</span>
                <span class="spacer"></span>
                <button type="button" class="btn btn-ghost btn-sm" data-action="rename-collection" data-coll="${c.id}">Rename</button>
                <button type="button" class="btn btn-ghost btn-sm btn-danger" data-action="delete-collection" data-coll="${c.id}">Delete</button>
              </div>
              <div class="coll-rename" data-coll="${c.id}">
                <input type="text" class="hl-note-input coll-rename-input" data-coll="${c.id}" value="${esc(c.name)}">
                <button type="button" class="btn btn-primary btn-sm" data-action="save-rename" data-coll="${c.id}">Save</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-rename" data-coll="${c.id}">Cancel</button>
              </div>
              ${books.length ? `<div class="lib-list">${books.map((s) => `<div class="lib-item"><a class="lib-cover" href="#/story/${s.id}" aria-hidden="true" tabindex="-1">${coverHTML(s)}</a><div class="lib-info"><h3 class="lib-title"><a href="#/story/${s.id}">${esc(s.title)}</a></h3><p class="lib-meta">${esc(s.author.name)} · ${esc(s.genre)}</p><div class="lib-actions"><a class="btn btn-primary btn-sm" href="#/read/${s.id}/0">Read</a><button type="button" class="btn btn-ghost btn-sm" data-action="remove-from-collection" data-coll="${c.id}" data-story="${s.id}">Remove</button></div></div></div>`).join("")}</div>` : `<p class="muted coll-empty">Empty collection. Add books from a story page.</p>`}
            </div>`;
          }).join("")
        : emptyState("No collections yet", "Create a collection to group your books, then add books from any story page.", "#/browse", "Browse stories");
      body = createForm + list;
    } else {
      const items = mineItems.filter(matchQ);
      body = items.length
        ? `<div class="lib-list">${items.map((s) => libItemHTML(s, { mode: "mine" })).join("")}</div>`
        : emptyState(q ? "No matches" : "No stories here yet", q ? "Try a different search word." : "This shelf is for stories you publish. Have an idea for a book or a feature? Send it to us with Feedback.", "#/feedback", "Send feedback");
    }

    return `<div class="container">
      <div class="page-head">
        <h1>Your library</h1>
        <p class="page-sub">Saved stories, reading progress, and the stories you have written.</p>
      </div>
      ${state.cloudUser ? '' : '<p class="muted" style="margin:0 0 12px"><a href="#/signin">Sign in to sync across devices →</a></p>'}
      <form class="browse-search" id="lib-search-form" role="search" style="margin:0 0 14px;max-width:420px" onsubmit="event.preventDefault();const v=this.q.value.trim();location.hash='#/library?tab=${tab}'+(v?'&q='+encodeURIComponent(v):'');">
        <span class="search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span>
        <input type="search" name="q" value="${esc(q)}" placeholder="Search your library" aria-label="Search your library" autocomplete="off">
        <button class="btn btn-primary" type="submit">Search</button>
      </form>
      ${state.account ? "" : `<div class="acct-strip">
        <span class="strip-icon" aria-hidden="true">${ICON.user}</span>
        <div><strong>Create your free account</strong><p>Save your reading progress and sync it across devices.</p></div>
        <a class="btn btn-primary btn-sm" href="#/signup">Sign up</a>
      </div>`}
      <nav class="tabs" aria-label="Library sections">
        <a class="tab ${tab === "saved" ? "active" : ""}" href="#/library?tab=saved">Saved <span class="count">${savedItems.length}</span></a>
        <a class="tab ${tab === "reading" ? "active" : ""}" href="#/library?tab=reading">Reading <span class="count">${readingItems.filter((x) => !finishedItems.includes(x.story) && !abandonedItems.includes(x.story)).length}</span></a>
        <a class="tab ${tab === "finished" ? "active" : ""}" href="#/library?tab=finished">Finished <span class="count">${finishedItems.length}</span></a>
        <a class="tab ${tab === "want" ? "active" : ""}" href="#/library?tab=want">Want to read <span class="count">${wantItems.length}</span></a>
        <a class="tab ${tab === "bookmarked" ? "active" : ""}" href="#/library?tab=bookmarked">Bookmarked <span class="count">${bookmarkedItems.length}</span></a>
        <a class="tab ${tab === "abandoned" ? "active" : ""}" href="#/library?tab=abandoned">Abandoned <span class="count">${abandonedItems.length}</span></a>
        <a class="tab ${tab === "collections" ? "active" : ""}" href="#/library?tab=collections">Collections <span class="count">${(state.collections || []).length}</span></a>
        <a class="tab ${tab === "mine" ? "active" : ""}" href="#/library?tab=mine">My stories <span class="count">${mineItems.length}</span></a>
      </nav>
      ${body}
    </div>`;
  }

  function libItemHTML(s, opts) {
    opts = opts || {};
    const prog = opts.prog;
    let actions = "";
    if (opts.mode === "reading") {
      actions = `<a class="btn btn-primary btn-sm" href="#/read/${s.id}/${prog.chapter}">Continue reading</a>${saveBtn(s, "btn-sm")}<button type="button" class="btn btn-ghost btn-sm" data-action="delete-progress" data-story="${s.id}">Clear progress</button>`;
    } else if (opts.mode === "mine") {
      actions = `<a class="btn btn-primary btn-sm" href="#/story/${s.id}">View story</a><a class="btn btn-ghost btn-sm" href="#/write?story=${s.id}">${ICON.plus} Add a chapter</a><button type="button" class="btn btn-ghost btn-sm btn-danger" data-action="delete-story" data-story="${s.id}">${ICON.trash} Delete</button>`;
    } else {
      actions = `<a class="btn btn-primary btn-sm" href="#/read/${s.id}/0">Start reading</a><a class="btn btn-ghost btn-sm" href="#/story/${s.id}">Details</a>${saveBtn(s, "btn-sm")}`;
    }

    return `<div class="lib-item">
      <a class="lib-cover" href="#/story/${s.id}" aria-hidden="true" tabindex="-1">${coverHTML(s)}</a>
      <div class="lib-info">
        <h3 class="lib-title"><a href="#/story/${s.id}">${esc(s.title)}</a></h3>
        <p class="lib-meta">${esc(s.author.name)} · ${esc(s.genre)} · ${s.chapters.length} ${s.chapters.length === 1 ? "part" : "parts"} · ${readTime(s)} · ${s.complete ? "Complete" : "Ongoing"}</p>
        ${prog
          ? `<div class="lib-progress"><span style="width:${prog.percent || 0}%"></span></div><p class="lib-prog-label">Chapter ${prog.chapter + 1} of ${s.chapters.length}${prog.percent ? " · " + prog.percent + "% read" : ""}</p>`
          : `<p class="lib-desc">${esc(s.desc)}</p>`}
        <div class="lib-actions">${actions}<button type="button" class="btn btn-ghost btn-sm" data-action="card-collections" data-story="${s.id}">+ Collection</button></div>
      </div>
    </div>`;
  }

  async function downloadForOffline(s) {
    if (!s) return;
    if (!("caches" in window)) { toast("Offline download not supported in this browser"); return; }
    toast("Downloading for offline…");
    const cache = await caches.open("inkwell-v1");
    const urls = [];
    const textUrl = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl;
    if (textUrl) urls.push(textUrl + (textUrl.indexOf("?") >= 0 ? "&" : "?") + "v=" + ASSET_VERSION);
    if (s.cover) urls.push(s.cover);
    let ok = 0;
    for (const u of urls) {
      try {
        const r = await fetch(u);
        if (r && r.ok) { await cache.put(u, r.clone()); ok++; }
      } catch (e) {}
    }
    if (!state.offline) state.offline = [];
    if (state.offline.indexOf(s.id) < 0) { state.offline.push(s.id); persist("offline"); }
    toast(ok ? "Saved for offline reading" : "Download failed");
    render();
  }

  /* ---------------- State changes ---------------- */

  function syncStoryButtons(id) {
    const s = findStory(id);
    if (!s) return;
    const saved = state.saved.indexOf(id) >= 0;
    document.querySelectorAll('[data-action="save"][data-story="' + id + '"]').forEach((b) => {
      b.classList.toggle("active", saved);
      b.setAttribute("aria-pressed", String(saved));
      const l = b.querySelector("[data-save-label]");
      if (l) l.textContent = saved ? (b.classList.contains("tool-save") ? "Saved" : "In library") : (b.classList.contains("tool-save") ? "Save" : "Save");
    });
    const voted = !!state.votes[id];
    document.querySelectorAll('[data-vote-count="' + id + '"]').forEach((n) => {
      n.textContent = fmt(s.votes + (voted ? 1 : 0));
    });
    document.querySelectorAll('[data-action="vote"][data-story="' + id + '"]').forEach((b) => {
      b.classList.toggle("active", voted);
      b.setAttribute("aria-pressed", String(voted));
      const l = b.querySelector("[data-vote-label]");
      if (l) l.textContent = voted ? "Voted" : "Vote";
    });
  }

  function toggleSave(id) {
    const s = findStory(id);
    if (!s) return;
    // Dedup: ensure a single entry per id before toggling.
    const had = (state.saved || []).indexOf(id) >= 0;
    state.saved = (state.saved || []).filter((x) => x !== id);
    if (had) {
      toast("Removed from your library");
    } else {
      state.saved.unshift(id);
      toast("Saved to your library");
    }
    // Dedup again after mutation.
    const seen = new Set();
    state.saved = state.saved.filter((x) => { if (seen.has(x)) return false; seen.add(x); return true; });
    const ok = persist("saved");
    if (!ok) toast("Could not save: storage may be full. Export your data.");
    if ((parseHash().parts[0] || "home") === "library") render();
    else syncStoryButtons(id);
  }

  function toggleVote(id) {
    const s = findStory(id);
    if (!s) return;
    if (state.votes[id]) {
      delete state.votes[id];
      toast("Vote removed");
    } else {
      state.votes[id] = true;
      toast("Thanks for voting!");
    }
    persist("votes");
    syncStoryButtons(id);
  }

  function deleteMyStory(id) {
    const s = state.mine.find((x) => x.id === id);
    if (!s) return;
    if (!window.confirm('Delete "' + s.title + '"? This cannot be undone.')) return;
    state.mine = state.mine.filter((x) => x.id !== id);
    state.saved = state.saved.filter((x) => x !== id);
    delete state.progress[id];
    delete state.votes[id];
    Object.keys(state.comments).forEach((k) => {
      if (k.indexOf(id + ":") === 0) delete state.comments[k];
    });
    ["mine", "saved", "progress", "votes", "comments"].forEach(persist);
    toast("Story deleted");
    go("#/library?tab=mine");
  }

  function applyReaderSettings() {
    const reader = document.getElementById("reader");
    if (!reader) return;
    const c = currentSettings();
    reader.className = readerClasses(c);
    reader.dataset.pagesize = c.pageSize;
    reader.style.setProperty("--reader-size", SIZES[c.size] + "px");
    reader.style.setProperty("--page-w", PAGE_SIZES[c.pageSize].w + "px");
    document.querySelectorAll("#reader-options [data-action='set-site-theme']").forEach((b) => {
      const on = b.dataset.theme === currentSiteTheme();
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const val = document.getElementById("ro-size-val");
    if (val) val.textContent = (c.size + 1) + " / " + SIZES.length;
    const setActive = (sel, attr, on) => document.querySelectorAll(sel).forEach((b) => {
      const active = b.dataset[attr] === String(on);
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    setActive("#reader-options [data-action='set-theme']", "theme", c.theme);
    setActive("#reader-options [data-action='set-pagesize']", "size", c.pageSize);
    setActive("#reader-options [data-action='set-font']", "font", c.font);
    setActive("#reader-options [data-action='set-line']", "line", c.line);
    setActive("#reader-options [data-action='set-align']", "align", c.align);
    setActive("#reader-options [data-action='set-para']", "para", c.para);
    setActive("#reader-options [data-action='set-dropcap']", "on", c.dropcap ? "1" : "0");
  }

  function relayoutReader() {
    const pages = window.__readerPages;
    if (pages && pages.length) {
      const total = pages.length;
      const p = window.__readerPage || 0;
      window.__readerPercent = total > 1 ? Math.round((p / (total - 1)) * 100) : 0;
    }
    const reader = document.getElementById("reader");
    if (reader) { void reader.offsetHeight; }
    requestAnimationFrame(() => { paginateBook(); renderReaderPage(); });
  }

  function updateWritePreview() {
    const box = document.getElementById("coverPreview");
    const form = document.getElementById("write-form");
    if (!box || !form) return;
    const titleEl = form.querySelector('[name="title"]');
    if (!titleEl) return; // add-chapter mode: preview is rendered by the view
    const genreEl = form.querySelector('[name="genre"]');
    const genre = genreEl && GENRES.indexOf(genreEl.value) >= 0 ? genreEl.value : GENRES[0];
    const gi = Math.max(0, GENRES.indexOf(genre));
    box.innerHTML = coverHTML({
      title: titleEl.value.trim() || "Your story title",
      genre: genre,
      author: { name: "You" },
      palette: WRITE_PALETTES[gi % WRITE_PALETTES.length],
      motif: "lines"
    });
  }

  function submitComment(form) {
    if (guestBlocked()) return;
    const sid = form.dataset.story;
    const idx = Number(form.dataset.chapter);
    const replyTo = (form.dataset.reply !== undefined && form.dataset.reply !== "") ? Number(form.dataset.reply) : null;
    const s = findStory(sid);
    if (!s) return;
    const nameEl = form.querySelector('[name="name"]');
    const textEl = form.querySelector('[name="text"]');
    const avatarEl = form.querySelector('[name="avatar"]');
    const text = textEl.value.trim();
    if (!text) { textEl.focus(); return; }
    const name = (nameEl.value.trim() || "Guest reader").slice(0, 40);
    const avatar = (avatarEl && avatarEl.value.trim()) ? avatarEl.value.trim().slice(0, 400) : "";
    state.commentName = name;
    persist("commentName");
    const key = commentKey(sid, idx);
    if (!state.comments[key]) state.comments[key] = [];
    if (replyTo !== null && state.comments[key][replyTo]) {
      if (!state.comments[key][replyTo].replies) state.comments[key][replyTo].replies = [];
      state.comments[key][replyTo].replies.push({ name: name, text: text.slice(0, 600), at: "Just now", avatar: avatar });
    } else {
      state.comments[key].push({ name: name, text: text.slice(0, 600), at: "Just now", replies: [], avatar: avatar });
    }
    persist("comments");

    const list = document.getElementById("comments-list");
    if (list) list.innerHTML = commentsHTML(s, idx);
    const count = document.getElementById("comment-count");
    if (count) count.textContent = String(getComments(s, idx).length);
    textEl.value = "";
    toast(replyTo !== null ? "Reply posted" : "Comment posted");
  }

  function handleWriteSubmit(form) {
    if (guestBlocked()) return;
    const data = new FormData(form);
    const errBox = form.querySelector(".form-error");
    const fail = (msg, field) => {
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      if (field) field.focus();
    };
    if (errBox) errBox.hidden = true;

    const chTitle = String(data.get("chapterTitle") || "").trim();
    const chBody = String(data.get("chapterBody") || "").trim();
    const sid = data.get("storyId");

    if (sid) {
      const s = state.mine.find((x) => x.id === sid);
      if (!s) return;
      if (!chTitle) return fail("Give your chapter a title.", form.querySelector('[name="chapterTitle"]'));
      if (chBody.length < 10) return fail("Write at least 10 characters for this chapter.", form.querySelector('[name="chapterBody"]'));
      s.chapters.push({ title: chTitle, body: chBody });
      s.updated = "Just now";
      if (!persist("mine")) toast("Saved for this visit only — browser storage is full or blocked.");
      else toast("Chapter added");
      go("#/story/" + s.id);
      return;
    }

    const title = String(data.get("title") || "").trim();
    const rawGenre = String(data.get("genre") || "");
    const genre = GENRES.indexOf(rawGenre) >= 0 ? rawGenre : GENRES[0];
    const desc = String(data.get("desc") || "").trim() || "A new story on Inkwell.";
    if (!title) return fail("Give your story a title.", form.querySelector('[name="title"]'));
    if (!chTitle) return fail("Give your first chapter a title.", form.querySelector('[name="chapterTitle"]'));
    if (chBody.length < 10) return fail("Write at least 10 characters for the first chapter.", form.querySelector('[name="chapterBody"]'));

    const gi = GENRES.indexOf(genre);
    const story = {
      id: "u" + Date.now().toString(36),
      title: title.slice(0, 80),
      genre: genre,
      tags: [genre.toLowerCase()],
      desc: desc.slice(0, 400),
      complete: false,
      reads: 0,
      votes: 0,
      updated: "Just now",
      palette: WRITE_PALETTES[gi % WRITE_PALETTES.length],
      motif: "lines",
      chapters: [{ title: chTitle.slice(0, 80), body: chBody }]
    };
    state.mine.unshift(story);
    if (!persist("mine")) toast("Published for this visit only — browser storage is full or blocked.");
    else toast("Story published");
    go("#/story/" + story.id);
  }

  /* ---------------- Account, sign-up and location ---------------- */

  function accountInitial(acc) {
    const src = String((acc && (acc.name || acc.username)) || "?").trim();
    return (src.charAt(0) || "?").toUpperCase();
  }

  function avatarHTML(acc, cls) {
    const style = AVATAR_STYLES.indexOf(acc && acc.avatarStyle) >= 0 ? acc.avatarStyle : "sunset";
    if (acc && acc.avatar) return `<span class="avatar-photo ${cls || ""}"><img src="${esc(acc.avatar)}" alt=""></span>`;
    return `<span class="avatar-pic avatar-${style} ${cls || ""}" aria-hidden="true">${esc(accountInitial(acc))}</span>`;
  }

  function applyAvatarCrop(form) {
    if (!form) return;
    const origHidden = form.querySelector('[name="avatarOriginal"]');
    const original = origHidden ? origHidden.value : "";
    const hidden = form.querySelector('[name="avatar"]');
    if (!original || !hidden) { updateAvatarPreview(form); return; }
    const zoom = parseFloat((form.querySelector('[name="avatarZoom"]') || {}).value || "1") || 1;
    const pos = (form.querySelector('[name="avatarPos"]') || {}).value || "50% 50%";
    const img = new Image();
    img.onload = () => {
      try {
        const target = 256;
        const c = document.createElement("canvas");
        c.width = target; c.height = target;
        const ctx = c.getContext("2d");
        // compute source square with zoom
        const base = Math.min(img.width, img.height);
        const side = Math.max(1, Math.round(base / zoom));
        const parts = pos.split(" ");
        const px = parseFloat(parts[0]) / 100, py = parseFloat(parts[1]) / 100;
        let sx = Math.round((img.width - side) * px);
        let sy = Math.round((img.height - side) * py);
        sx = Math.max(0, Math.min(img.width - side, sx));
        sy = Math.max(0, Math.min(img.height - side, sy));
        ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
        hidden.value = c.toDataURL("image/jpeg", 0.85);
        updateAvatarPreview(form);
      } catch (e) { /* ignore */ }
    };
    img.src = original;
  }
  function updateAvatarPreview(form) {
    const box = form && form.querySelector("#avatar-preview");
    if (!box) return;
    const hidden = form.querySelector('[name="avatar"]');
    const activeStyle = form.querySelector(".avatar-choice.active");
    const style = activeStyle ? activeStyle.dataset.style : "sunset";
    const nameEl = form.querySelector('[name="name"]');
    const initial = ((nameEl && nameEl.value.trim()) || "?").charAt(0).toUpperCase() || "?";
    const data = hidden ? hidden.value : "";
    box.innerHTML = data
      ? `<span class="avatar-photo avatar-lg"><img src="${esc(data)}" alt=""></span>`
      : `<span class="avatar-pic avatar-${style} avatar-lg" aria-hidden="true">${esc(initial)}</span>`;
  }

  function updateProfileCardPreview(form) {
    const box = form && form.querySelector("#profile-card-preview");
    if (!box) return;
    const themeSelect = form.querySelector('[name="profileTheme"]');
    const theme = themeSelect ? themeSelect.value : "sunset";
    const nameEl = form.querySelector('[name="name"]');
    const bioEl = form.querySelector('[name="bio"]');
    const name = (nameEl && nameEl.value.trim()) || "Your name";
    const bio = (bioEl && bioEl.value.trim()) || "A line or two about you.";
    const initial = (name.charAt(0) || "?").toUpperCase();
    box.innerHTML = `<div class="acct-card-${theme} profile-preview-mini"><div class="pp-banner"></div><div class="pp-body"><span class="pp-avatar">${esc(initial)}</span><strong>${esc(name)}</strong><p>${esc(bio)}</p></div></div>`;
  }

  function applyReaderCoverGlow(s) {
    if (!s || !s.cover) return;
    const poster = document.querySelector(".reader-poster");
    if (!poster) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 24;
        const c = document.createElement("canvas");
        c.width = size; c.height = size;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
        r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
        const glow = "rgb(" + r + ", " + g + ", " + b + ")";
        poster.style.setProperty("--poster-glow", glow);
        const inner = document.querySelector(".reader-poster-inner");
        if (inner) inner.style.setProperty("--poster-glow", glow);
      } catch (e) { /* ignore */ }
    };
    img.src = s.cover;
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function localTimeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; }
  }

  function localHour(tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz || undefined }).formatToParts(new Date());
      const found = parts.find((p) => p.type === "hour");
      const h = found ? Number(found.value) : NaN;
      return isNaN(h) ? new Date().getHours() : h % 24;
    } catch (e) { return new Date().getHours(); }
  }

  function greetingWord(h) {
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }

  function dayPart(h) {
    if (h < 5) return "late-night";
    if (h < 12) return "morning";
    if (h < 17) return "afternoon";
    if (h < 21) return "evening";
    return "night";
  }

  function whenText(h) {
    if (h < 5) return "tonight";
    if (h < 12) return "this morning";
    if (h < 17) return "this afternoon";
    if (h < 21) return "this evening";
    return "tonight";
  }

  function locLabel(loc) {
    if (!loc) return "";
    const parts = [loc.city, loc.region, loc.country].filter(Boolean);
    return parts.filter((v, i) => parts.indexOf(v) === i).join(", ");
  }

  // Picks for signed-in readers: favourite genres first, then a time-of-day mood
  // from their local time, seeded by their city so different places get a different mix.
  function picksForAccount(acc, n) {
    const hour = localHour(acc.tz);
    const moodByDay = {
      "late-night": ["Mystery", "Thriller", "Horror"],
      morning: ["Non-fiction", "Drama", "Teen Fiction"],
      afternoon: ["Adventure", "Humor", "Fantasy"],
      evening: ["Romance", "Fantasy", "Mystery"],
      night: ["Mystery", "Thriller", "Horror"]
    };
    const mood = moodByDay[dayPart(hour)] || [];
    const fav = acc.genres || [];
    const seed = hashStr((acc.city || acc.username || "inkwell") + "|" + Math.floor(hour / 6) + "|" + new Date().toDateString());
    const ranked = allStories()
      .map((s) => ({ s: s, k: hashStr(seed + ":" + s.id) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.s);
    const score = (s) => (fav.indexOf(s.genre) >= 0 ? 0 : 2) + (mood.indexOf(s.genre) >= 0 ? 0 : 1);
    return ranked.map((s, i) => ({ s: s, score: score(s), i: i })).sort((a, b) => a.score - b.score || a.i - b.i).slice(0, n).map((x) => x.s);
  }

  function currentSiteTheme() {
    return SITE_THEMES.indexOf(state.siteTheme) >= 0 ? state.siteTheme : "berry";
  }
  // Map the global site theme to the closest reader colour mode.
  function siteToReaderTheme(t) {
    const dark = { cocoa: true };
    if (dark[t]) return "dark";
    if (t === "blush") return "rose";
    if (t === "moss") return "sage";
    if (t === "violet") return "dusk";
    if (t === "ocean") return "cream";
    return "light";
  }

  function currentSiteCustom() {
    const c = state.siteCustom || {};
    const accent = SITE_ACCENTS.some((a) => a.id === c.accent) ? c.accent : "default";
    return {
      accent: accent,
      glow: c.glow !== false,
      motion: c.motion === "calm" ? "calm" : "smooth",
      font: SITE_FONT_STACKS[c.font] ? c.font : "default",
      width: SITE_WIDTHS.indexOf(c.width) >= 0 ? c.width : "comfortable",
      corners: SITE_CORNER_OPTS.indexOf(c.corners) >= 0 ? c.corners : "round",
      textSize: c.textSize === "large" ? "large" : "normal",
      dyslexia: !!c.dyslexia,
      compact: !!c.compact,
      contrast: !!c.contrast,
      btn: SITE_BTN_OPTS.indexOf(c.btn) >= 0 ? c.btn : "gradient",
      bg: SITE_BG_OPTS.indexOf(c.bg) >= 0 ? c.bg : "vivid"
    };
  }

  function syncXmasFX() {
    const on = currentSiteTheme() === "xmas";
    const old = document.getElementById("xmas-fx");
    if (!on) { if (old) old.remove(); return; }
    if (old) return;
    const fx = document.createElement("div");
    fx.id = "xmas-fx";
    fx.className = "xmas-fx";
    fx.setAttribute("aria-hidden", "true");
    let flakes = "";
    for (let i = 0; i < 46; i++) {
      const glyph = i % 3 === 0;
      const sz = glyph ? (12 + Math.random() * 10) : (5 + Math.random() * 7);
      const x = Math.random() * 100;
      const dur = 7 + Math.random() * 10;
      const delay = -(Math.random() * dur);
      const drift = (Math.random() * 2 - 1) * 60;
      const op = 0.68 + Math.random() * 0.32;
      flakes += `<span class="xmas-flake ${glyph ? "glyph" : "dot"}" style="--x:${x.toFixed(2)}vw;--sz:${sz.toFixed(1)}px;--dur:${dur.toFixed(2)}s;--delay:${delay.toFixed(2)}s;--drift:${drift.toFixed(0)}px;--op:${op.toFixed(2)}">${glyph ? "&#10052;" : ""}</span>`;
    }
    const sock = (c, d, cuff) => `<svg viewBox="0 0 64 120" aria-hidden="true"><line x1="32" y1="0" x2="32" y2="24" stroke="#d9c9a8" stroke-width="2"/><circle cx="32" cy="24" r="3" fill="#d4a017"/><path d="M18 24 h28 l-3 46 c0 14 -8 24 -22 26 c-10 1.5 -16 -5 -16 -13 c0 -9 8 -11 13 -15 z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/><rect x="15" y="21" width="34" height="15" rx="7.5" fill="${cuff}" stroke="#e7d9c2" stroke-width="1.5"/><path d="M18 78 c8 8 24 8 29 -2" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity=".55"/><circle cx="28" cy="90" r="2.4" fill="#fff" opacity=".8"/></svg>`;
    const orn = (c, d, band) => `<svg viewBox="0 0 32 100" aria-hidden="true"><line x1="16" y1="0" x2="16" y2="27" stroke="#d9c9a8" stroke-width="2"/><rect x="12" y="25" width="8" height="6" rx="2" fill="#d4a017"/><circle cx="16" cy="50" r="15" fill="${c}" stroke="${d}" stroke-width="2"/><path d="M3 45 q13 6 26 0" fill="none" stroke="${band}" stroke-width="4" opacity=".9"/><path d="M5 58 q11 5 22 0" fill="none" stroke="${band}" stroke-width="3" opacity=".8"/><circle cx="10.5" cy="43" r="3.2" fill="#fff" opacity=".75"/></svg>`;
    const gift = `<svg viewBox="0 0 96 96" aria-hidden="true"><rect x="18" y="42" width="60" height="42" rx="6" fill="#1f7a4d"/><rect x="12" y="30" width="72" height="18" rx="5" fill="#2a9160"/><rect x="42" y="30" width="12" height="54" fill="#f2c14e"/><path d="M48 30 c-8 -14 -26 -12 -22 0 z" fill="#f2c14e"/><path d="M48 30 c8 -14 26 -12 22 0 z" fill="#f2c14e"/><circle cx="48" cy="30" r="5" fill="#d4a017"/></svg>`;
    const cane = `<svg viewBox="0 0 70 110" aria-hidden="true"><path d="M24 102 V34 a16 16 0 0 1 32 0 v10" fill="none" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/><path d="M24 102 V34 a16 16 0 0 1 32 0 v10" fill="none" stroke="#c1121f" stroke-width="14" stroke-linecap="round" stroke-dasharray="12 12"/><circle cx="54" cy="96" r="12" fill="#f2c14e" stroke="#d4a017" stroke-width="2"/><circle cx="50" cy="92" r="3.5" fill="#fff" opacity=".8"/></svg>`;
    fx.innerHTML = flakes
      + `<span class="xmas-deco xmas-deco-tl">${sock("#c1121f", "#8e0f1a", "#fff8ec")}</span>`
      + `<span class="xmas-deco xmas-deco-tr">${sock("#1f7a4d", "#14532d", "#fff8ec")}</span>`
      + `<span class="xmas-deco xmas-deco-orn-l">${orn("#c1121f", "#8e0f1a", "#f2c14e")}</span>`
      + `<span class="xmas-deco xmas-deco-orn-r">${orn("#f2c14e", "#d4a017", "#c1121f")}</span>`
      + `<span class="xmas-float xmas-float-1">${sock("#c1121f", "#8e0f1a", "#fff8ec")}</span>`
      + `<span class="xmas-float xmas-float-2">${cane}</span>`
      + `<span class="xmas-float xmas-float-3">${gift}</span>`
      + `<span class="xmas-float xmas-float-4">${orn("#f2c14e", "#d4a017", "#c1121f")}</span>`
      + `<span class="xmas-float xmas-float-5">${sock("#1f7a4d", "#14532d", "#fff8ec")}</span>`
      + `<span class="xmas-float xmas-float-6">${orn("#c1121f", "#8e0f1a", "#f2c14e")}</span>`;
    document.body.appendChild(fx);
  }

  function applySiteTheme() {
    const t = currentSiteTheme();
    const body = document.body;
    body.dataset.siteTheme = t;
    document.documentElement.style.colorScheme = t === "noir" ? "dark" : "light";
    syncXmasFX();
    applySiteMode();
    // Keep the book colour mode in sync with the global site theme.
    state.settings.theme = siteToReaderTheme(t);
    persist("settings");
    const cust = currentSiteCustom();
    const acc = SITE_ACCENTS.filter((a) => a.id === cust.accent)[0];
    const st = body.style;
    if (acc && acc.c) {
      st.setProperty("--accent", acc.c);
      st.setProperty("--accent-dark", acc.d);
      st.setProperty("--accent-soft", acc.s);
      st.setProperty("--site-accent", acc.c);
    } else {
      st.removeProperty("--accent");
      st.removeProperty("--accent-dark");
      st.removeProperty("--accent-soft");
      st.removeProperty("--site-accent");
    }
    body.classList.toggle("has-custom-accent", !!(acc && acc.c));
    body.classList.toggle("site-no-glow", !cust.glow);
    body.classList.toggle("site-calm", cust.motion === "calm");
    // Font, width and corners are separate from the colour theme, so they stay the same when themes change.
    const fstack = SITE_FONT_STACKS[cust.font] || SITE_FONT_STACKS.default;
    st.setProperty("--font-display", fstack.display);
    st.setProperty("--font-ui", fstack.ui);
    body.classList.toggle("site-width-wide", cust.width === "wide");
    body.classList.toggle("site-width-full", cust.width === "full");
    body.classList.toggle("site-corners-soft", cust.corners === "soft");
    body.classList.toggle("site-corners-sharp", cust.corners === "sharp");
    body.classList.toggle("site-text-large", cust.textSize === "large");
    body.classList.toggle("site-dyslexia", !!cust.dyslexia);
    body.classList.toggle("site-compact", !!cust.compact);
    body.classList.toggle("site-pattern-dots", cust.pattern === "dots");
    body.classList.toggle("site-pattern-grid", cust.pattern === "grid");
    body.classList.toggle("site-links-underline", cust.links === "underline");
    body.classList.toggle("site-contrast", !!cust.contrast);
    body.classList.toggle("site-btn-solid", cust.btn === "solid");
    body.classList.toggle("site-btn-outline", cust.btn === "outline");
    body.classList.toggle("site-bg-soft", cust.bg === "soft");
    body.classList.toggle("site-bg-plain", cust.bg === "plain");
    body.classList.toggle("site-cards-flat", cust.cardStyle === "flat");
    body.classList.toggle("site-cards-glass", (cust.cardStyle || "glass") === "glass");
    body.classList.toggle("site-cards-raised", cust.cardStyle === "raised");
    const label = document.querySelector(".theme-toggle-label");
    if (label) label.textContent = SITE_THEME_LABELS[t];
    document.querySelectorAll("[data-action='set-site-theme']").forEach((b) => {
      const on = b.dataset.theme === t;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-accent']").forEach((b) => {
      const on = b.dataset.accent === cust.accent;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='toggle-site-glow']").forEach((b) => {
      b.classList.toggle("active", cust.glow);
      b.setAttribute("aria-pressed", String(cust.glow));
      b.textContent = cust.glow ? "Glow on" : "Glow off";
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-motion']").forEach((b) => {
      const on = b.dataset.motion === cust.motion;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-font']").forEach((b) => {
      const on = b.dataset.font === cust.font;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-width']").forEach((b) => {
      const on = b.dataset.width === cust.width;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-corners']").forEach((b) => {
      const on = b.dataset.corners === cust.corners;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-textsize']").forEach((b) => {
      const on = b.dataset.size === cust.textSize;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='toggle-site-dyslexia']").forEach((b) => {
      b.classList.toggle("active", !!cust.dyslexia);
      b.setAttribute("aria-pressed", String(!!cust.dyslexia));
      b.textContent = cust.dyslexia ? "On" : "Off";
    });
    document.querySelectorAll("#site-theme-panel [data-action='toggle-site-compact']").forEach((b) => {
      b.classList.toggle("active", !!cust.compact);
      b.setAttribute("aria-pressed", String(!!cust.compact));
    });
    document.querySelectorAll("#site-theme-panel [data-action='toggle-site-contrast']").forEach((b) => {
      b.classList.toggle("active", !!cust.contrast);
      b.setAttribute("aria-pressed", String(!!cust.contrast));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-btn']").forEach((b) => {
      const on = b.dataset.btn === cust.btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-bg']").forEach((b) => {
      const on = b.dataset.bg === cust.bg;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-pattern']").forEach((b) => {
      const on = b.dataset.pattern === (cust.pattern || "none");
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("#site-theme-panel [data-action='set-site-links']").forEach((b) => {
      const on = b.dataset.links === (cust.links || "color");
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function applySiteMode() {
    const mode = state.siteMode || "light";
    document.body.classList.toggle("site-dark", mode === "dark");
    document.querySelectorAll("#site-theme-panel [data-action='set-site-mode']").forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function closeSiteThemePanel() {
    const panel = document.getElementById("site-theme-panel");
    const btn = document.getElementById("site-theme-btn");
    if (panel && !panel.hidden) panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function updateAccountNav() {
    const statsLink = document.getElementById("nav-stats");
    if (statsLink) statsLink.hidden = !state.cloudUser;
    const a = document.querySelector("[data-nav='account']");
    if (!a) return;
    const u = state.cloudUser;
    if (u) {
      a.href = "#/account";
      a.innerHTML = '<span class="acct-dot" aria-hidden="true">●</span><span class="acct-label">' + esc(String(u.email || "Signed in").split("@")[0].slice(0, 12)) + '</span>';
      a.setAttribute("aria-label", "Signed in as " + u.email);
      a.classList.add("signed-in");
    } else {
      a.classList.remove("signed-in");
      const acc = state.account;
      if (acc) {
        a.href = "#/account";
        a.innerHTML = '<span class="acct-dot" aria-hidden="true">' + (acc.avatar ? '<img src="' + esc(acc.avatar) + '" alt="">' : esc(accountInitial(acc))) + '</span><span class="acct-label">' + esc(String(acc.name || "Account").split(" ")[0].slice(0, 12)) + '</span>';
        a.setAttribute("aria-label", "Your account, " + acc.name);
      } else {
        a.href = "#/signin";
        a.innerHTML = '<span class="acct-dot" aria-hidden="true">' + ICON.user + '</span><span class="acct-label">Sign in</span>';
        a.setAttribute("aria-label", "Sign in");
      }
    }
  }

  let draftLoc = null; // location detected in the sign-up form during this visit
  let locRequest = 0;  // bumped when the form closes so late location results are ignored

  function normPlace(v) {
    return String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  }

  const GOAL_OPTIONS = ["", "1–2 books a month", "3–5 books a month", "6–10 books a month", "10+ books a month"];
  const STYLE_OPTIONS = ["A mix of both", "Long novels", "Short stories", "Essays and non-fiction"];

  function restoreLocUI() {
    const status = document.getElementById("loc-status");
    const cityEl = document.getElementById("su-city");
    const countryEl = document.getElementById("su-country");
    if (draftLoc && cityEl && draftLoc.city && !cityEl.value.trim()) cityEl.value = draftLoc.city;
    if (draftLoc && countryEl && draftLoc.country && !countryEl.value.trim()) countryEl.value = draftLoc.country;
    if (status && draftLoc) {
      status.textContent = "Location ready: " + (locLabel(draftLoc) || "your position") + ". It will be saved with your account.";
      status.className = "loc-status ok";
    }
  }

  function requestLocation() {
    const status = document.getElementById("loc-status");
    const myReq = ++locRequest;
    const alive = () => myReq === locRequest && !!document.getElementById("su-city");
    const say = (msg, cls) => {
      if (!alive()) return;
      status.textContent = msg;
      status.className = "loc-status" + (cls ? " " + cls : "");
    };
    if (!navigator.geolocation) {
      say("This browser does not support location. Type your city above instead.", "err");
      return;
    }
    say("Your browser is asking for permission…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!alive()) return;
        const lat = Number(pos.coords.latitude.toFixed(2));
        const lng = Number(pos.coords.longitude.toFixed(2));
        const done = (geo) => {
          if (!alive()) return;
          const city = (geo && geo.city) || "";
          const country = (geo && geo.country) || "";
          draftLoc = { lat: lat, lng: lng, city: city, region: (geo && geo.region) || "", country: country };
          const cityEl = document.getElementById("su-city");
          const countryEl = document.getElementById("su-country");
          if (cityEl && city) cityEl.value = city;
          if (countryEl && country) countryEl.value = country;
          if (city) say("Location added: " + locLabel(draftLoc) + ". It will be saved with your account.", "ok");
          else say("We found your position but not your city. Type your city above to finish.", "err");
        };
        say("Location found. Looking up your city…");
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
        fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat + "&longitude=" + lng + "&localityLanguage=en", ctrl ? { signal: ctrl.signal } : undefined)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (!d) return done(null);
            done({ city: d.city || d.locality || d.principalSubdivision || "", region: d.principalSubdivision || "", country: d.countryName || "" });
          })
          .catch(() => done(null))
          .then(() => { if (timer) clearTimeout(timer); });
      },
      (err) => {
        if (!alive()) return;
        if (err && err.code === 1) say("Permission was not given. Type your city above or skip this step.", "err");
        else if (err && err.code === 3) say("Location took too long. Try again, or type your city above.", "err");
        else say("We could not get your location. Type your city above or skip this step.", "err");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  const FEEDBACK_TYPES = ["Suggest a book", "Website idea", "Problem or bug", "Something else"];
  const FEEDBACK_IDEAS = [
    { type: "Book request", title: "Twisted series and Icebreaker", status: "Added" },
    { type: "Book request", title: "More romance and BookTok favourites", status: "Added" },
    { type: "Site idea", title: "Dark and colourful site themes", status: "Added" },
    { type: "Site idea", title: "Private profile and profile pictures", status: "Added" },
    { type: "Book request", title: "Your next favourite book", status: "Open" }
  ];

  function viewFeedback(params) {
    const acc = state.account;
    const cloudEmail = state.cloudUser && state.cloudUser.email ? state.cloudUser.email : "";
    const list = state.feedback || [];
    const sent = !!(params && params.get("sent"));
    return `<div class="container">
      <div class="page-head">
        <h1>Feedback</h1>
        <p class="page-sub">Tell us which books to add and how to make Inkwell better. Every message is read.</p>
      </div>
      <div class="feedback-layout">
        <form id="feedback-form" class="panel feedback-form" novalidate>
          ${sent ? `<div class="fb-thanks">${ICON.check} Thank you! Your message is saved below.</div>` : ""}
          <div class="form-error" id="fb-error" hidden></div>
          <div class="field">
            <label for="fb-type">What is it about?</label>
            <select id="fb-type" name="type">${FEEDBACK_TYPES.map((t) => `<option>${esc(t)}</option>`).join("")}</select>
          </div>
          <div class="field">
            <label for="fb-title">Book or idea</label>
            <input id="fb-title" name="title" type="text" maxlength="80" placeholder="e.g. Add Fourth Wing, or a calmer reading page" autocomplete="off">
          </div>
          <div class="field">
            <label for="fb-text">Your message</label>
            <textarea id="fb-text" name="text" rows="6" maxlength="800" placeholder="Tell us what you want to see on Inkwell." required></textarea>
            <p class="hint">At least 10 characters. Do not share personal details.</p>
          </div>
          <div class="field-row">
            <div class="field"><label for="fb-name">Name <span class="optional">(optional)</span></label><input id="fb-name" name="name" type="text" maxlength="40" placeholder="Your name" value="${esc(acc ? acc.name : "")}" autocomplete="off"></div>
            <div class="field"><label for="fb-email">Email <span class="optional">(optional)</span></label><input id="fb-email" name="email" type="email" maxlength="80" placeholder="you@example.com" value="${esc(acc ? acc.email : cloudEmail)}" autocomplete="off"></div>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary btn-lg" type="submit">${ICON.pen} Send feedback</button>
            <a class="btn btn-ghost btn-lg" href="#/browse">Back to books</a>
          </div>
          <p class="hint">Your message stays in this browser for this demo. Nothing is sent to a server.</p>
        </form>
        <aside class="feedback-side">
          <section class="panel fb-ideas">
            <h2>Added from feedback</h2>
            <ul>${FEEDBACK_IDEAS.map((x) => `<li><span class="fb-type">${esc(x.type)}</span><strong>${esc(x.title)}</strong><span class="fb-status${x.status === "Added" ? " done" : ""}">${esc(x.status)}</span></li>`).join("")}</ul>
          </section>
          <section class="panel fb-mine">
            <h2>Your messages <span class="count">${list.length}</span></h2>
            ${list.length
              ? list.slice().reverse().map((f) => `<div class="fb-item"><p class="fb-item-head"><span class="fb-type">${esc(f.type)}</span><span class="muted">${esc(f.at)}</span></p>${f.title ? `<strong>${esc(f.title)}</strong>` : ""}<p>${esc(f.text)}</p></div>`).join("")
              : `<p class="comments-empty">No messages yet. Send your first idea with the form.</p>`}
          </section>
        </aside>
      </div>
    </div>`;
  }

  function handleFeedbackSubmit(form) {
    if (guestBlocked()) return;
    const data = new FormData(form);
    const errBox = form.querySelector(".form-error");
    const fail = (msg, field) => {
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      if (field) field.focus();
    };
    if (errBox) errBox.hidden = true;
    const rawType = String(data.get("type") || "");
    const type = FEEDBACK_TYPES.indexOf(rawType) >= 0 ? rawType : FEEDBACK_TYPES[0];
    const title = String(data.get("title") || "").trim().slice(0, 80);
    const text = String(data.get("text") || "").trim();
    if (text.length < 10) return fail("Write at least 10 characters so we can understand your idea.", form.querySelector('[name="text"]'));
    const now = new Date();
    const at = now.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    state.feedback.push({
      type: type,
      title: title,
      text: text.slice(0, 800),
      name: String(data.get("name") || "").trim().slice(0, 40),
      email: String(data.get("email") || "").trim().slice(0, 80),
      at: at
    });
    if (!persist("feedback")) toast("Saved for this visit only — browser storage is full or blocked.");
    else toast("Feedback sent — thank you!");
    go("#/feedback?sent=1");
  }

  function viewSignup(params) {
    const editing = !!(params && params.get("edit"));
    if (state.account && !editing) return viewAccount();
    const acc = editing && state.account ? state.account : null;
    const fan = [
      { title: "Alice's Adventures in Wonderland", author: { name: "Lewis Carroll" }, genre: "Classic", cover: "https://www.gutenberg.org/cache/epub/28885/pg28885.cover.medium.jpg", palette: ["#5a1a14", "#8c2a1c", "#f0b35e", "#f6ecd8"] },
      { title: "The Story of Peter Pan", author: { name: "J. M. Barrie" }, genre: "Adventure", cover: "https://www.gutenberg.org/cache/epub/39755/pg39755.cover.medium.jpg", palette: ["#11205a", "#2746a8", "#ffd76a", "#eef3ff"] },
      { title: "Pride and Prejudice: A Play", author: { name: "Mrs. Steele MacKaye" }, genre: "Drama", cover: "https://www.gutenberg.org/cache/epub/37431/pg37431.cover.medium.jpg", palette: ["#173a2c", "#2c6a4f", "#f0d9a0", "#f3efe4"] }
    ];
    const picked = acc && acc.genres ? acc.genres : [];
    return `<div class="container">
      <section class="signup">
        <aside class="signup-art">
          <span class="eyebrow">Join Inkwell</span>
          <h1>Your next favourite story is <em>waiting.</em></h1>
          <p class="signup-lead">Create a free reader profile in under a minute.</p>
          <ul class="signup-perks">
            <li>${ICON.check} Save stories and pick up where you left off</li>
            <li>${ICON.check} Get book picks for your city and local time</li>
            <li>${ICON.check} Vote, comment and publish your own stories</li>
          </ul>
          <div class="signup-fan" aria-hidden="true">${fan.map((s) => coverHTML(s, "cover-plain", true)).join("")}</div>
          <p class="signup-note">${ICON.check} Free to join. No password needed.</p>
        </aside>
        <form class="signup-form" id="signup-form" novalidate>
          <div class="signup-head">
            <span class="signup-step">${editing ? "Your profile" : "Step 1 of 2 · Your profile"}</span>
            <h2>${editing ? "Edit your details" : "Create your account"}</h2>
            <p class="signup-sub">${editing ? "Change anything you like, then save." : "No password needed. Your profile is saved on this device."}</p>
            ${editing ? "" : `<p class="signup-alt">Already have an account? <a href="#/signin">Sign in</a></p>`}
          </div>
          <div class="form-error" id="signup-error" hidden></div>
          <div class="signup-fields">
          <div class="field-row">
            <div class="field">
              <label for="su-name">Name</label>
              <input id="su-name" name="name" type="text" maxlength="40" placeholder="e.g. Maya Sharma" autocomplete="name" value="${acc ? esc(acc.name) : ""}">
            </div>
            <div class="field">
              <label for="su-username">Username</label>
              <input id="su-username" name="username" type="text" maxlength="20" placeholder="e.g. mayareads" autocomplete="username" value="${acc ? esc(acc.username) : ""}">
              <p class="hint">3–20 letters, numbers, dots or underscores.</p>
            </div>
          </div>
          <div class="field">
            <label for="su-email">Email</label>
            <input id="su-email" name="email" type="email" maxlength="80" placeholder="you@example.com" autocomplete="email" value="${acc ? esc(acc.email) : ""}">
          </div>
          <div class="field">
            <label>Profile picture <span class="optional">(optional)</span></label>
            <div class="avatar-picker">
              <div class="avatar-preview" id="avatar-preview">${acc ? avatarHTML(acc, "avatar-lg") : `<span class="avatar-pic avatar-sunset avatar-lg" aria-hidden="true">?</span>`}</div>
              <div class="avatar-options">
                <div class="avatar-styles" role="group" aria-label="Profile picture colour">
                  ${AVATAR_STYLES.map((st) => { const on = !(acc && acc.avatar) && !!(acc && acc.avatarStyle) && acc.avatarStyle === st; return `<button type="button" class="avatar-choice${on ? " active" : ""}" data-action="pick-avatar-style" data-style="${st}" aria-label="${st} avatar colour" aria-pressed="${on}"><span class="avatar-pic avatar-${st}" aria-hidden="true">${esc(acc ? accountInitial(acc) : "?")}</span></button>`; }).join("")}
                </div>
                <div class="avatar-upload-row">
                  <label class="btn btn-ghost btn-sm avatar-upload-btn" for="su-avatar-file">Upload photo</label>
                  <input id="su-avatar-file" type="file" accept="image/*" hidden>
                  <button type="button" class="btn btn-ghost btn-sm" data-action="clear-avatar" ${acc && acc.avatar ? "" : "hidden"}>Remove photo</button>
                  <input type="hidden" name="avatar" value="${acc && acc.avatar ? esc(acc.avatar) : ""}">
                  <input type="hidden" name="avatarOriginal" value="${acc && acc.avatarOriginal ? esc(acc.avatarOriginal) : ""}">
                </div>
                <div class="avatar-customize" id="avatar-customize" ${acc && acc.avatar ? "" : "hidden"}>
                  <label class="avatar-cust-label">Zoom <input type="range" name="avatarZoom" min="1" max="3" step="0.1" value="${acc && acc.avatarZoom ? esc(acc.avatarZoom) : "1"}"></label>
                  <label class="avatar-cust-label">Position
                    <select name="avatarPos">
                      ${[["50% 50%","Center"],["50% 0%","Top"],["50% 100%","Bottom"],["0% 50%","Left"],["100% 50%","Right"],["0% 0%","Top left"],["100% 0%","Top right"],["0% 100%","Bottom left"],["100% 100%","Bottom right"]].map(([v,l]) => `<option value="${v}" ${(acc && acc.avatarPos === v) || (!acc && v === "50% 50%") ? "selected" : ""}>${l}</option>`).join("")}
                    </select>
                  </label>
                </div>
                <p class="hint">JPG or PNG. Use zoom and position to frame your photo, then save.</p>
              </div>
            </div>
          </div>
          </div>
          <details class="signup-more">
            <summary><span>More about you <span class="optional">(optional)</span></span></summary>
            <div class="signup-more-body">
          <div class="field-row">
            <div class="field">
              <label for="su-age">Age <span class="optional">(optional)</span></label>
              <input id="su-age" name="age" type="number" min="13" max="120" inputmode="numeric" placeholder="e.g. 24" value="${acc && acc.age ? esc(acc.age) : ""}">
            </div>
            <div class="field">
              <label for="su-goal">Reading goal</label>
              <select id="su-goal" name="goal">
                ${GOAL_OPTIONS.map((g) => `<option value="${esc(g)}" ${acc && (acc.goal || "") === g ? "selected" : ""}>${g ? esc(g) : "Just for fun"}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="su-style">How do you like to read?</label>
              <select id="su-style" name="style">
                ${STYLE_OPTIONS.map((g) => `<option value="${esc(g)}" ${acc && (acc.style || STYLE_OPTIONS[0]) === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="su-favs">Favourite authors or books <span class="optional">(optional)</span></label>
              <input id="su-favs" name="favs" type="text" maxlength="120" placeholder="e.g. Jane Austen, Moby-Dick" value="${acc ? esc(acc.favs || "") : ""}">
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="su-pronouns">Pronouns <span class="optional">(optional)</span></label>
              <input id="su-pronouns" name="pronouns" type="text" maxlength="24" placeholder="e.g. she/her" value="${acc ? esc(acc.pronouns || "") : ""}" autocomplete="off">
            </div>
            <div class="field">
              <label for="su-theme">Profile card colour</label>
              <select id="su-theme" name="profileTheme">${PROFILE_THEMES.map((t) => `<option value="${t}" ${(acc && acc.profileTheme ? acc.profileTheme : "sunset") === t ? "selected" : ""}>${PROFILE_THEME_LABELS[t]}</option>`).join("")}</select>
              <div id="profile-card-preview" class="profile-card-preview"></div>
            </div>
          </div>
          <div class="field">
            <label for="su-bio">Bio <span class="optional">(up to 160 letters)</span></label>
            <textarea id="su-bio" name="bio" rows="2" maxlength="160" placeholder="A line or two about you and what you love to read.">${acc ? esc(acc.bio || "") : ""}</textarea>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="su-quote">Favourite quote <span class="optional">(optional)</span></label>
              <input id="su-quote" name="quote" type="text" maxlength="120" placeholder="e.g. So many books, so little time." value="${acc ? esc(acc.quote || "") : ""}" autocomplete="off">
            </div>
            <div class="field">
              <label for="su-reading">Currently reading <span class="optional">(optional)</span></label>
              <input id="su-reading" name="currentlyReading" type="text" maxlength="60" placeholder="e.g. Twisted Love" value="${acc ? esc(acc.currentlyReading || "") : ""}" autocomplete="off">
            </div>
          </div>
          <div class="field">
            <label for="su-social">Social handle <span class="optional">(optional)</span></label>
            <input id="su-social" name="social" type="text" maxlength="40" placeholder="e.g. @mayareads" value="${acc ? esc(acc.social || "") : ""}" autocomplete="off">
          </div>
                      <div class="field">
              <label for="su-favbook">Favourite book <span class="optional">(optional)</span></label>
              <input id="su-favbook" name="favoriteBook" type="text" maxlength="80" placeholder="e.g. Pride and Prejudice" value="${acc ? esc(acc.favoriteBook || "") : ""}" autocomplete="off">
            </div>
          <div class="field">
            <label id="su-genres-label">Favourite genres <span class="optional">(pick a few)</span></label>
            <div class="chips" role="group" aria-labelledby="su-genres-label">
              ${GENRES.filter((g) => allStories().some((s) => s.genre === g)).map((g) => `<button type="button" class="chip pick${picked.indexOf(g) >= 0 ? " active" : ""}" data-action="pick-genre" data-genre="${esc(g)}" aria-pressed="${picked.indexOf(g) >= 0}">${esc(g)}</button>`).join("")}
            </div>
          </div>

          <label class="check-row"><input type="checkbox" name="private" ${acc && acc.private ? "checked" : ""}><span>Keep my profile private (only you can see it)</span></label>
          <label class="check-row"><input type="checkbox" name="digest" ${acc && acc.digest ? "checked" : ""}><span>Send me a short reading pick by email</span></label>
            </div>
          </details>
          <div class="form-actions">
            <button class="btn btn-primary btn-lg" type="submit">${editing ? "Save changes" : "Create my account"}</button>
            <a class="btn btn-ghost btn-lg" href="${editing ? "#/account" : "#/home"}">Cancel</a>
          </div>
          <p class="signup-fine">${editing ? "Your details are saved on this device and sync when you sign in." : "You can change or delete these details later from your profile."}</p>
        </form>
      </section>
    </div>`;
  }

  function viewAdmin() {
    if (!state.cloudUser || state.cloudUser.email !== ADMIN_EMAIL) {
      return `<div class="container"><div class="empty"><h3>Not allowed.</h3><a class="btn btn-primary" href="#/home">Home</a></div></div>`;
    }
    if (!window.__adminRows) window.__adminRows = [];
    const now = Date.now();
    if (!window.__adminLoading && (now - (window.__adminFetchedAt || 0) > 3000)) {
      window.__adminLoading = true;
      cloudApi("/admin/users").then((res) => {
        window.__adminLoading = false;
        window.__adminFetchedAt = Date.now();
        if (!res.error && res.data && Array.isArray(res.data.users)) { window.__adminRows = res.data.users; render(); }
        else if (res.error) { window.__adminRows = [{ user_id: "error", data: { message: res.error }, updated_at: "" }]; render(); }
      });
    }
    const rows = window.__adminRows || [];
    const html = rows.map((r) => {
      const d = r.data || {};
      return `<div class="card" style="margin-bottom:12px;padding:12px"><div class="muted" style="font-size:12px">${esc(r.user_id)} · ${esc(r.updated_at || '')}</div><pre style="white-space:pre-wrap;font-size:12px;max-height:200px;overflow:auto">${esc(JSON.stringify(d, null, 2))}</pre></div>`;
    }).join("") || `<p class="muted">Loading… or no user data yet (table may not exist).</p>`;
    return `<div class="container"><div class="page-head"><h1>Admin · user data</h1><p class="page-sub">All users. Only you can see this.</p></div>${html}</div>`;
  }

  function viewAccount() {
    const acc = state.account;
    if (!acc) return viewSignup(new URLSearchParams());
    const joined = new Date(acc.joined || Date.now()).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    const place = locLabel(acc);
    const coords = acc.lat != null && acc.lng != null ? Number(acc.lat).toFixed(2) + ", " + Number(acc.lng).toFixed(2) : "";
    const genres = acc.genres || [];
    const ptheme = PROFILE_THEMES.indexOf(acc.profileTheme) >= 0 ? acc.profileTheme : "sunset";
    const isPrivate = !!acc.private;
    const savedCount = state.saved.length;
    const readingCount = Object.keys(state.progress).length;
    return `<div class="container">
      <div class="page-head">
        <h1>Your profile</h1>
        <p class="page-sub">This is how your Inkwell profile looks, and the details it keeps for you. ${state.cloudUser && state.cloudUser.email === ADMIN_EMAIL ? '<a href="#/admin">Admin: view all user data</a>' : ''}</p>
      </div>
      <div class="account">
        <section class="account-card acct-card-${ptheme}">
          <div class="acct-banner" aria-hidden="true"></div>
          <div class="acct-card-body">
            <div class="acct-avatar-wrap">${acc.avatar ? `<span class="avatar-photo acct-avatar"><img src="${esc(acc.avatar)}" alt="Your profile picture"></span>` : avatarHTML(acc, "acct-avatar")}</div>
            <div class="acct-name-row">
              <h1>${esc(acc.name)}</h1>
              <span class="privacy-badge ${isPrivate ? "private" : "public"}">${isPrivate ? "Private" : "Public"}</span>
            </div>
            <p class="acct-handle">@${esc(acc.username)}${acc.pronouns ? ` <span class="acct-pronouns">· ${esc(acc.pronouns)}</span>` : ""}</p>
            ${acc.bio ? `<p class="acct-bio">${esc(acc.bio)}</p>` : `<p class="acct-bio acct-empty">No bio yet. Choose Edit profile to add one.</p>`}
            ${acc.quote ? `<blockquote class="acct-quote">“${esc(acc.quote)}”</blockquote>` : ""}
            <div class="acct-stats">
              <div><strong>${savedCount}</strong><span>Saved</span></div>
              <div><strong>${readingCount}</strong><span>Reading</span></div>
              <div><strong>${genres.length}</strong><span>Genres</span></div>
            </div>
            ${acc.currentlyReading ? `<p class="acct-reading"><span class="muted">Currently reading</span><strong>${esc(acc.currentlyReading)}</strong></p>` : ""}
            ${genres.length ? `<div class="acct-genres">${genres.map((g) => `<span class="chip">${esc(g)}</span>`).join("")}</div>` : ""}
            <p class="acct-joined">Member since ${esc(joined)}</p>
            <div class="acct-actions">
              <a class="btn btn-primary" href="#/signup?edit=1">Edit profile</a>
              <button type="button" class="btn btn-ghost" data-action="toggle-private">${isPrivate ? "Make public" : "Make private"}</button>
              <button type="button" class="btn btn-ghost" data-action="signout">Sign out</button>
            </div>
            <p class="acct-privacy-note">${isPrivate ? "Your profile is private. Only you can see it in this browser." : "Your profile is public. Other readers can see your name, bio and favourite genres."}</p>
          </div>
        </section>
        <section class="panel acct-details">
          <h2>Your details</h2>
          <p>This is everything Inkwell knows about you.</p>
          <dl class="acct-list">
            <div class="acct-row"><dt>Name</dt><dd>${esc(acc.name)}</dd></div>
            <div class="acct-row"><dt>Username</dt><dd>@${esc(acc.username)}</dd></div>
            ${acc.pronouns ? `<div class="acct-row"><dt>Pronouns</dt><dd>${esc(acc.pronouns)}</dd></div>` : ""}
            <div class="acct-row"><dt>Email</dt><dd>${esc(acc.email)}</dd></div>
            ${acc.bio ? `<div class="acct-row"><dt>Bio</dt><dd>${esc(acc.bio)}</dd></div>` : ""}
            ${acc.quote ? `<div class="acct-row"><dt>Favourite quote</dt><dd>${esc(acc.quote)}</dd></div>` : ""}
            ${acc.currentlyReading ? `<div class="acct-row"><dt>Currently reading</dt><dd>${esc(acc.currentlyReading)}</dd></div>` : ""}
            ${acc.favoriteBook ? `<div class="acct-row"><dt>Favourite book</dt><dd>${esc(acc.favoriteBook)}</dd></div>` : ""}
            ${acc.social ? `<div class="acct-row"><dt>Social</dt><dd>${esc(acc.social)}</dd></div>` : ""}
            ${acc.age ? `<div class="acct-row"><dt>Age</dt><dd>${esc(acc.age)}</dd></div>` : ""}
            <div class="acct-row"><dt>Profile visibility</dt><dd>${isPrivate ? "Private (only you)" : "Public"}</dd></div>
            <div class="acct-row"><dt>Profile card colour</dt><dd>${esc(PROFILE_THEME_LABELS[ptheme])}</dd></div>
            <div class="acct-row"><dt>Reading goal</dt><dd>${acc.goal ? esc(acc.goal) : "Just for fun"}</dd></div>
            <div class="acct-row"><dt>Weekly reading goal</dt><dd>
              ${[0, 30, 60, 120].map((m) => `<button type="button" class="btn btn-ghost btn-sm ${ (state.settings.weeklyGoalMinutes || 0) === m ? "active" : ""}" data-action="set-goal" data-min="${m}">${m === 0 ? "Off" : m + " min"}</button>`).join(" ")}
            </dd></div>
            <div class="acct-row"><dt>Daily reading goal</dt><dd>
              ${[0, 5, 15, 30].map((m) => `<button type="button" class="btn btn-ghost btn-sm ${ (state.settings.dailyGoalMinutes || 0) === m ? "active" : ""}" data-action="set-daily-goal" data-min="${m}">${m === 0 ? "Off" : m + " min"}</button>`).join(" ")}
            </dd></div>
            <div class="acct-row"><dt>Reading style</dt><dd>${acc.style ? esc(acc.style) : STYLE_OPTIONS[0]}</dd></div>
            ${acc.favs ? `<div class="acct-row"><dt>Favourite authors or books</dt><dd>${esc(acc.favs)}</dd></div>` : ""}
            <div class="acct-row"><dt>Favourite genres</dt><dd>${genres.length ? `<span class="acct-genres">${genres.map((g) => `<span class="chip">${esc(g)}</span>`).join("")}</span>` : "Not chosen yet"}</dd></div>
            <div class="acct-row"><dt>Email reading picks</dt><dd>${acc.digest ? "On" : "Off"}</dd></div>
            <div class="acct-row"><dt>Joined</dt><dd>${esc(joined)}</dd></div>
          </dl>
                      <div class="acct-row"><dt>Backup</dt><dd><button type="button" class="btn btn-ghost btn-sm" data-action="export-data">Export my data</button> <label class="btn btn-ghost btn-sm" style="cursor:pointer">Import data<input type="file" accept="application/json" data-action="import-data" hidden></label></dd></div>
                      <div class="acct-row"><dt>Welcome tour</dt><dd><button type="button" class="btn btn-ghost btn-sm" data-action="replay-tour">Replay welcome tour</button></dd></div>
                      <div class="acct-row"><dt>Goodreads import</dt><dd><label class="btn btn-ghost btn-sm" style="cursor:pointer">Import CSV<input type="file" accept=".csv,text/csv" data-action="import-goodreads" hidden></label></dd></div>

        </section>
      </div>
    </div>`;
  }

  /* ---------------- Friends: real readers only ---------------- */

  function myUsername() {
    return state.account && state.account.username ? String(state.account.username).toLowerCase() : "";
  }

  const FRIEND_KEYS = ["friends", "pendingFriends", "chats", "incomingRequests", "sentRequests", "acceptedRequests", "handledRequests"];
  function saveUserFriends(username) {
    if (!username) return;
    try {
      const data = {};
      FRIEND_KEYS.forEach((k) => { data[k] = state[k]; });
      localStorage.setItem("inkwell:userdata:" + String(username).toLowerCase(), JSON.stringify(data));
    } catch (e) {}
  }
  function loadUserFriends(username) {
    const uname = String(username || "").toLowerCase();
    let data = null;
    try { data = JSON.parse(localStorage.getItem("inkwell:userdata:" + uname) || "null"); } catch (e) {}
    if (data) {
      state.friends = Array.isArray(data.friends) ? data.friends : [];
      state.pendingFriends = Array.isArray(data.pendingFriends) ? data.pendingFriends : [];
      state.chats = data.chats && typeof data.chats === "object" ? data.chats : {};
      state.incomingRequests = Array.isArray(data.incomingRequests) ? data.incomingRequests : [];
      state.sentRequests = Array.isArray(data.sentRequests) ? data.sentRequests : [];
      state.acceptedRequests = Array.isArray(data.acceptedRequests) ? data.acceptedRequests : [];
      state.handledRequests = Array.isArray(data.handledRequests) ? data.handledRequests : [];
    } else {
      state.friends = [];
      state.pendingFriends = [];
      state.chats = {};
      state.incomingRequests = [];
      state.sentRequests = [];
      state.acceptedRequests = [];
      state.handledRequests = [];
    }
    FRIEND_KEYS.forEach((k) => store.set(k, state[k]));
  }

  function readLocalRelay() {
    try { return JSON.parse(localStorage.getItem("inkwell:relay") || "{}") || {}; } catch (e) { return {}; }
  }
  function writeLocalRelay(r) {
    try { localStorage.setItem("inkwell:relay", JSON.stringify(r || {})); } catch (e) {}
  }
  function relayAdd(mapKey, username, entry) {
    const r = readLocalRelay();
    const key = String(username || "").toLowerCase();
    if (!key) return;
    if (!r[mapKey]) r[mapKey] = {};
    if (!Array.isArray(r[mapKey][key])) r[mapKey][key] = [];
    const sender = String(entry.from || entry.by || "").toLowerCase();
    if (!r[mapKey][key].some((x) => String(x.from || x.by || "").toLowerCase() === sender)) r[mapKey][key].push(entry);
    writeLocalRelay(r);
  }

  let __usersCache = { at: 0, rows: null };
  async function cloudFetchUsers(force) {
    if (!state.cloudUser) return null;
    if (!force && __usersCache.rows && Date.now() - __usersCache.at < 15000) return __usersCache.rows;
    try {
      const res = await cloudApi("/directory");
      if (res.error) { console.warn("friend lookup:", res.error); return null; }
      const rows = res.data && res.data.users;
      if (!Array.isArray(rows)) return null;
      __usersCache = { at: Date.now(), rows: rows };
      return rows;
    } catch (e) { console.warn(e); return null; }
  }

  function findLocalUser(uname) {
    if (!uname) return null;
    if (state.account && String(state.account.username || "").toLowerCase() === uname) {
      return { username: state.account.username, name: state.account.name || state.account.username, self: true };
    }
    const list = state.knownUsers || [];
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].username || "").toLowerCase() === uname) return { username: list[i].username, name: list[i].name || list[i].username, local: true };
    }
    return null;
  }

  async function findRealUser(uname) {
    const key = String(uname || "").trim().toLowerCase().replace(/^@+/, "");
    if (!key) return null;
    // Server lookup first (authoritative; scans user_data as fallback).
    if (state.cloudUser) {
      try {
        const r = await cloudApi("/social/lookup?username=" + encodeURIComponent(key));
        if (r && r.data && r.data.user) {
          const u = r.data.user;
          return { username: u.username, name: u.name || u.username, userId: u.userId };
        }
      } catch (e) {}
      // Fallback: scan the signed-in user directory so real readers are still found
      // if the lookup route is busy or the server is an older build.
      try {
        const rows = await cloudFetchUsers(true);
        if (Array.isArray(rows)) {
          for (let i = 0; i < rows.length; i++) {
            const acc = rows[i] && rows[i].data && rows[i].data.account;
            if (acc && String(acc.username || "").trim().toLowerCase() === key) {
              return { username: acc.username, name: acc.name || acc.username, userId: rows[i].user_id };
            }
          }
        }
      } catch (e) {}
    }
    const local = findLocalUser(key);
    if (local && !(state.cloudUser && local.local)) return local;
    return null;
  }

  async function socialApi(path, body) {
    if (!state.cloudUser) return { error: "Please sign in to use friends." };
    return cloudApi("/social" + path, body !== undefined ? { method: "POST", body: body } : {});
  }
  async function socialSyncProfile() {
    const u = myUsername();
    if (!state.cloudUser || !u) return;
    const name = (state.account && state.account.name) || u;
    try { await cloudApi("/social/profile", { method: "POST", body: { username: u, name: name } }); } catch (e) {}
  }
  function applySocialState(st) {
    if (!st) return;
    const serverFriends = (st.friends || []).map((f) => f.username).filter(Boolean);
    const merged = Array.isArray(state.friends) ? state.friends.slice() : [];
    serverFriends.forEach((u) => { if (!merged.some((x) => String(x).toLowerCase() === u.toLowerCase())) merged.push(u); });
    state.friends = merged;
    state.pendingFriends = (st.outgoing || []).map((o) => o.to).filter(Boolean);
    state.sentRequests = (st.outgoing || []).map((o) => ({ to: o.to, at: o.at ? new Date(o.at).getTime() : Date.now() }));
    const incoming = (st.incoming || []).map((i) => ({ from: i.from, name: i.name || i.from, at: i.at ? new Date(i.at).getTime() : Date.now() }));
    // Clear handledRequests for users who are sending new requests.
    incoming.forEach((i) => {
      const u = String(i.from || "").toLowerCase();
      if (u && Array.isArray(state.handledRequests)) state.handledRequests = state.handledRequests.filter((x) => String(x).toLowerCase() !== u);
    });
    (state.incomingRequests || []).forEach((x) => {
      const u = String(typeof x === "string" ? x : x.from || "").toLowerCase();
      if (!u) return;
      if (incoming.some((i) => i.from.toLowerCase() === u)) return;
      if (merged.some((f) => String(f).toLowerCase() === u)) return;
      incoming.push(x);
    });
    state.incomingRequests = incoming;
    state.unreadChats = st.unread || {};
  }
  async function loadChatMessages(friend, opts) {
    if (!state.cloudUser || !friend) return;
    const r = await socialApi("/messages?with=" + encodeURIComponent(friend));
    if (r.error || !r.data) return;
    const meId = state.cloudUser.id;
    const msgs = (r.data.messages || []).map((m) => ({ id: m.id, mine: m.from_user === meId, text: m.body, time: new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }));
    if (!state.chats) state.chats = {};
    const before = state.chats[friend] || [];
    const pending = before.filter((m) => m && m.pending);
    const merged = msgs.concat(pending);
    const key = (list) => JSON.stringify(list.map((m) => [m.mine, m.text, m.id || "p"]));
    const changed = key(merged) !== key(before);
    if (changed) {
      state.chats[friend] = merged;
      persist("chats");
      const cur = parseHash();
      if ((cur.parts[0] || "") === "friends" && cur.params.get("chat") === friend) render();
    }
    socialApi("/read", { with: friend });
  }

  let __friendSyncing = false;
  async function syncFriendRequests(force) {
    const me = myUsername();
    if (!me || __friendSyncing) return;
    __friendSyncing = true;
    let changed = false;
    try {
      if (!Array.isArray(state.incomingRequests)) state.incomingRequests = [];
      if (!Array.isArray(state.handledRequests)) state.handledRequests = [];
      if (!Array.isArray(state.friends)) state.friends = [];
      if (!Array.isArray(state.sentRequests)) state.sentRequests = [];
      if (!Array.isArray(state.pendingFriends)) state.pendingFriends = [];
      if (!state.chats) state.chats = {};
      const isFriend = (u) => state.friends.some((f) => String(f).toLowerCase() === u);
      const addIncoming = (fromU, fromName) => {
        const u = String(fromU || "").toLowerCase();
        if (!u || u === me || isFriend(u)) return false;
        if (state.incomingRequests.some((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() === u)) return false;
        // Allow re-requests from previously declined users.
        if (Array.isArray(state.handledRequests)) state.handledRequests = state.handledRequests.filter((x) => String(x).toLowerCase() !== u);
        state.incomingRequests.unshift({ from: fromU, name: fromName || fromU, at: Date.now() });
        if (typeof pushNotification === "function") pushNotification((fromName || fromU) + " (" + fromU + ") sent you a friend request");
        return true;
      };
      const acceptFriend = (who, whoName) => {
        const u = String(who || "").toLowerCase();
        if (!u || u === me || isFriend(u)) return false;
        state.friends.push(who);
        if (!state.chats[who]) state.chats[who] = [];
        if (typeof pushNotification === "function") pushNotification("You are now friends with " + (whoName || who));
        return true;
      };
      const hasSentTo = (u) => state.sentRequests.some((x) => String(x && x.to ? x.to : x).toLowerCase() === u) || state.pendingFriends.some((x) => String(x).toLowerCase() === u);
      const clearSentTo = (u) => {
        state.sentRequests = state.sentRequests.filter((x) => String(x && x.to ? x.to : x).toLowerCase() !== u);
        state.pendingFriends = state.pendingFriends.filter((x) => String(x).toLowerCase() !== u);
      };
      // 1) Requests from other reader profiles on this device.
      const relay = readLocalRelay();
      ((relay.requests && relay.requests[me]) || []).forEach((r) => { if (addIncoming(r.from, r.name)) changed = true; });
      ((relay.accepted && relay.accepted[me]) || []).forEach((r) => {
        const u = String(r.by || "").toLowerCase();
        if (hasSentTo(u)) {
          if (acceptFriend(r.by, r.name)) changed = true;
          clearSentTo(u);
          changed = true;
        }
      });
      // 2) Requests from cloud readers (server social API first).
      let serverState = null;
      if (state.cloudUser) {
        await socialSyncProfile();
        const sr = await socialApi("/state");
        if (!sr.error && sr.data) serverState = sr.data;
      }
      if (serverState) {
        const snap = JSON.stringify([state.friends, state.pendingFriends, state.incomingRequests, state.sentRequests, state.unreadChats]);
        applySocialState(serverState);
        if (JSON.stringify([state.friends, state.pendingFriends, state.incomingRequests, state.sentRequests, state.unreadChats]) !== snap) changed = true;
      } else {
      // Fallback: directory data from cloud reader profiles.
      const rows = await cloudFetchUsers(!!force);
      if (rows) {
        rows.forEach((row) => {
          const d = (row && row.data) || {};
          const a = d.account || {};
          const u = String(a.username || "").toLowerCase();
          if (!u || u === me) return;
          const theirSent = (Array.isArray(d.sentRequests) ? d.sentRequests : []).map((x) => String(x && x.to ? x.to : x).toLowerCase());
          if (theirSent.indexOf(me) >= 0) { if (addIncoming(a.username, a.name)) changed = true; }
          const theirAccepted = (Array.isArray(d.acceptedRequests) ? d.acceptedRequests : []).map((x) => String(x).toLowerCase());
          if (theirAccepted.indexOf(me) >= 0 && hasSentTo(u)) {
            if (acceptFriend(a.username, a.name)) changed = true;
            clearSentTo(u);
            changed = true;
          }
        });
      }
      }
      if (changed) {
        ["incomingRequests", "friends", "chats", "sentRequests", "pendingFriends"].forEach((k) => store.set(k, state[k]));
        if (typeof cloudPush === "function") cloudPush();
        if ((parseHash().parts[0] || "home") === "friends") render();
      }
    } catch (e) { console.warn(e); }
    __friendSyncing = false;
  }

  function viewFriends(params) {
    const friends = (state.friends || []).slice();
    const outgoing = (state.pendingFriends || []).slice();
    const incoming = (state.incomingRequests || []).slice();
    const chatWith = (params && params.get("chat")) || "";
    const messages = chatWith ? (state.chats[chatWith] || []) : [];
    const friendSearch = (params && params.get("q")) || "";
    const unreadChats = state.unreadChats || {};
    const myName = state.account && state.account.username ? String(state.account.username) : "";
    const avatar = (name) => `<span class="friend-avatar" aria-hidden="true">${esc((name || "?").charAt(0).toUpperCase())}</span>`;
    const lastMsg = (f) => { const m = (state.chats[f] || []).slice(-1)[0]; return m ? (m.mine ? "You: " : "") + m.text.slice(0, 40) : "No messages yet"; };
    const filteredFriends = friendSearch ? friends.filter((f) => f.toLowerCase().includes(friendSearch.toLowerCase())) : friends;
    const friendsHtml = friends.length
      ? (filteredFriends.length ? filteredFriends.map((f) => `<li class="friend-row"><div class="friend-meta">${avatar(f)}<button type="button" class="btn btn-ghost" data-action="open-chat" data-friend="${esc(f)}" style="font-weight:600">@${esc(f)}</button>${unreadChats[f] ? `<span class="friend-badge in">${unreadChats[f]} new</span>` : ""}<div class="muted" style="font-size:11px;margin-left:6px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(lastMsg(f))}</div></div><div class="friend-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="remove-friend" data-friend="${esc(f)}">Remove</button> <button type="button" class="btn btn-ghost btn-sm" data-action="block-friend" data-friend="${esc(f)}">Block</button></div></li>`).join("") : `<p class="muted" style="padding:8px 0">No friends match "${esc(friendSearch)}".</p>`)
      : `<div class="empty-state"><div class="empty-icon">👥</div><p class="muted">No friends yet. Send a request to a real reader below.</p></div>`;
    const incomingHtml = incoming.length
      ? incoming.map((r) => { const from = typeof r === "string" ? r : r.from; const nm = (r && r.name) || from; return `<li class="friend-row"><div class="friend-meta">${avatar(nm)}<span style="font-weight:600">@${esc(from)}</span><span class="friend-badge in">wants to be friends</span></div><div class="friend-actions"><button type="button" class="btn btn-primary btn-sm" data-action="accept-incoming" data-friend="${esc(from)}">Accept</button> <button type="button" class="btn btn-ghost btn-sm" data-action="decline-incoming" data-friend="${esc(from)}">Decline</button></div></li>`; }).join("")
      : `<div class="empty-state"><div class="empty-icon">📨</div><p class="muted">No incoming requests right now.</p></div>`;
    const outgoingHtml = outgoing.length
      ? outgoing.map((f) => `<li class="friend-row"><div class="friend-meta">${avatar(f)}<span style="font-weight:600">@${esc(f)}</span><span class="friend-badge out">waiting for reply</span></div><div class="friend-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="cancel-friend-request" data-friend="${esc(f)}">Cancel</button></div></li>`).join("")
      : `<div class="empty-state"><div class="empty-icon">⏳</div><p class="muted">No sent requests.</p></div>`;
    const isFriend = friends.indexOf(chatWith) >= 0;
    const chatHtml = (chatWith && isFriend)
      ? `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Chat with ${esc(chatWith)}</h2><button type="button" class="btn btn-ghost btn-sm" data-action="clear-chat" data-friend="${esc(chatWith)}">Clear</button></div>
          <div class="chat-log" id="chat-log" style="max-height:360px;overflow:auto;margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--surface)">
            ${messages.length ? messages.map((m) => `<div class="chat-msg ${m.mine ? "mine" : "theirs"}" style="margin:6px 0;display:flex;flex-direction:column;align-items:${m.mine ? "flex-end" : "flex-start"}"><span style="display:inline-block;padding:8px 12px;border-radius:14px;background:${m.mine ? "var(--accent)" : "var(--bg)"};color:${m.mine ? "#fff" : "var(--ink)"};max-width:80%;word-break:break-word">${esc(m.text)}</span><div style="font-size:10px;color:var(--muted);margin-top:3px">${esc(m.time)}</div></div>`).join("") : `<p class="muted" style="text-align:center;padding:20px 0">No messages yet. Say hi! 👋</p>`}
          </div>
          <form id="friends-chat-form" data-friend="${esc(chatWith)}">
            <div style="display:flex;gap:8px"><input name="text" type="text" placeholder="Type a message…" style="flex:1;padding:10px 14px;border-radius:999px" required><button type="submit" class="btn btn-primary btn-sm" style="border-radius:999px;padding:10px 18px">Send</button></div>
          </form>
        </section>`
      : "";
    const msg = state.friendMsg;
    const msgHtml = msg ? `<p class="friend-form-msg ${msg.ok ? "ok" : "err"}" id="friends-add-msg" role="status">${esc(msg.text)}</p>` : `<p class="friend-form-msg err" id="friends-add-msg" role="status" hidden></p>`;
    const requestIntro = !state.cloudUser
      ? "Sign in to send friend requests."
      : (myName ? `You are <strong>@${esc(myName)}</strong>. ` : "") + "Type a real reader's username, for example <strong>@mayareads</strong>.";
    const needsVerify = !!(state.cloudUser && state.cloudUser.verified === false);
    const requestForm = needsVerify
      ? `<p class="muted" style="margin:0 0 10px">Please confirm your email address before sending friend requests. <a href="#/signin">Open Sign in to enter your code.</a></p>`
      : !state.cloudUser
      ? `<a class="btn btn-primary btn-sm" href="#/signin">Sign in</a>`
      : myName
      ? `<form class="browse-search" id="friends-add-form" role="search" style="max-width:none;margin:0">
            <span class="search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span>
            <input type="search" name="username" placeholder="Friend's username (e.g. mayareads)" aria-label="Friend's username" autocomplete="off" required>
            <button class="btn btn-primary" type="submit">Send request</button>
          </form>${msgHtml}`
      : `<p class="muted" style="margin:0 0 10px">Create your reader profile first so friends can find your @username.</p><a class="btn btn-primary btn-sm" href="#/signup">Create profile</a>`;
    return `
      <div class="view friends-view">
        <h1>Friends${friends.length ? ` <span class="friends-count">${friends.length}</span>` : ""}</h1>
        <p class="muted">Send a request by username. A request works only if that reader exists. The other person must accept before you become friends.</p>
        <section class="card">
          <h2>Send a friend request</h2>
          <p class="muted" style="font-size:13px;margin:0 0 10px">${requestIntro}</p>
          ${requestForm}
        </section>
        <section class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 style="margin:0">Friend requests <span class="friends-count">${incoming.length}</span></h2>
            <button type="button" class="btn btn-ghost btn-sm" data-action="refresh-friends">Check for new requests</button>
          </div>
          <ul class="friends-list" style="list-style:none;padding:0;margin:12px 0 0;display:flex;flex-direction:column;gap:8px">${incomingHtml}</ul>
        </section>
        <section class="card">
          <h2>Sent requests <span class="friends-count">${outgoing.length}</span></h2>
          <ul class="friends-list" style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">${outgoingHtml}</ul>
        </section>
        <section class="card">
          <h2>Your friends${friends.length ? ` <span class="friends-count">${friends.length}</span>` : ""}</h2>
          ${friends.length >= 4 ? `<form class="browse-search" id="friends-search-form" role="search" style="max-width:none;margin:0 0 8px"><span class="search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg></span><input type="search" name="q" placeholder="Search friends" aria-label="Search friends" value="${esc(friendSearch)}"></form>` : ""}
          <ul class="friends-list" style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">${friendsHtml}</ul>
        </section>
        ${chatHtml}
      </div>`;
  }

  function handleSignupSubmit(form) {
    const data = new FormData(form);
    const existing = state.account;
    const errBox = form.querySelector(".form-error");
    const fail = (msg, field) => {
      if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
      if (field) field.focus();
    };
    if (errBox) errBox.hidden = true;

    const name = String(data.get("name") || "").trim().replace(/\s+/g, " ");
    const username = String(data.get("username") || "").trim().replace(/^@+/, "").toLowerCase();
    const email = String(data.get("email") || "").trim();
    if (name.length < 2) return fail("Please tell us your name.", form.querySelector('[name="name"]'));
    if (!/^[a-z0-9._]{3,20}$/.test(username)) return fail("Pick a username of 3–20 letters, numbers, dots or underscores.", form.querySelector('[name="username"]'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("Please enter a valid email address.", form.querySelector('[name="email"]'));

    const ageRaw = String(data.get("age") || "").trim();
    let age = null;
    if (ageRaw) {
      const n = Number(ageRaw);
      if (!isFinite(n) || n < 13 || n > 120 || Math.floor(n) !== n) return fail("Please enter an age between 13 and 120, or leave it empty.", form.querySelector('[name="age"]'));
      age = n;
    }
    const goal = String(data.get("goal") || "").trim().slice(0, 40);
    const styleRaw = String(data.get("style") || "").trim();
    const style = STYLE_OPTIONS.indexOf(styleRaw) >= 0 ? styleRaw : STYLE_OPTIONS[0];
    const favs = String(data.get("favs") || "").trim().slice(0, 120);
    const digest = !!data.get("digest");
    const pronouns = String(data.get("pronouns") || "").trim().slice(0, 24);
    const bio = String(data.get("bio") || "").trim().slice(0, 160);
    const quote = String(data.get("quote") || "").trim().slice(0, 120);
    const currentlyReading = String(data.get("currentlyReading") || "").trim().slice(0, 60);
    const social = String(data.get("social") || "").trim().slice(0, 40);
    const favoriteBook = String(data.get("favoriteBook") || "").trim().slice(0, 80);
    const streak = null;
    const profileRaw = String(data.get("profileTheme") || "");
    const profileTheme = PROFILE_THEMES.indexOf(profileRaw) >= 0 ? profileRaw : "sunset";
    const isPrivate = !!data.get("private");
    const avatarData = String(data.get("avatar") || "").slice(0, 220000);
    const styleEl = form.querySelector(".avatar-choice.active");
    const avatarStyle = styleEl && AVATAR_STYLES.indexOf(styleEl.dataset.style) >= 0 ? styleEl.dataset.style : (existing && existing.avatarStyle) || "sunset";

    const genres = Array.from(form.querySelectorAll(".chip.pick.active")).map((c) => c.dataset.genre).filter((g) => GENRES.indexOf(g) >= 0);
    const typedCity = String(data.get("city") || "").trim().slice(0, 40);
    const typedCountry = String(data.get("country") || "").trim().slice(0, 40);
    const same = (a, b) => !!a && !!b && normPlace(a) === normPlace(b);
    // Keep the detected position when the city box still matches it.
    let loc = null;
    if (draftLoc && (!typedCity || same(draftLoc.city, typedCity))) {
      loc = {
        city: typedCity || draftLoc.city || "",
        region: draftLoc.region || "",
        country: typedCountry || draftLoc.country || "",
        lat: draftLoc.lat,
        lng: draftLoc.lng
      };
    } else if (typedCity || typedCountry) {
      if (existing && same(existing.city, typedCity) && (!typedCountry || same(existing.country, typedCountry))) {
        loc = { city: typedCity || existing.city, region: existing.region, country: typedCountry || existing.country, lat: existing.lat, lng: existing.lng };
      } else {
        loc = { city: typedCity, region: "", country: typedCountry };
      }
    }
    if (!existing) loadUserFriends(username);
    state.account = {
      name: name.slice(0, 40),
      username: username,
      email: email.slice(0, 80),
      age: age,
      goal: goal,
      style: style,
      favs: favs,
      digest: digest,
      pronouns: pronouns,
      bio: bio,
      quote: quote,
      currentlyReading: currentlyReading,
      website: "",
      social: social,
      favoriteBook: favoriteBook,
      streak: streak,
      profileTheme: profileTheme,
      private: isPrivate,
      avatar: avatarData,
      avatarOriginal: String(data.get("avatarOriginal") || "").slice(0, 220000),
      avatarZoom: String(data.get("avatarZoom") || "1"),
      avatarPos: String(data.get("avatarPos") || "50% 50%"),
      avatarStyle: avatarStyle,
      genres: genres,
      city: loc ? (loc.city || "") : "",
      region: loc ? (loc.region || "") : "",
      country: loc ? (loc.country || "") : "",
      lat: loc ? loc.lat : null,
      lng: loc ? loc.lng : null,
      tz: localTimeZone(),
      joined: existing && existing.joined ? existing.joined : Date.now(),
      updated: Date.now()
    };
    if (!Array.isArray(state.knownUsers)) state.knownUsers = [];
    state.knownUsers = state.knownUsers.filter((u) => String(u.username || "").toLowerCase() !== username);
    state.knownUsers.push({ username: username, name: state.account.name, at: Date.now() });
    state.friendMsg = null;
    persist("knownUsers");
    persist("account");
    updateAccountNav();
    draftLoc = null;
    locRequest++;
    toast(existing ? "Details updated" : "Welcome to Inkwell, " + name.split(" ")[0] + "!");
    go(existing ? "#/account" : "#/home");
  }

  /* ---------------- Cloud auth (Inkwell accounts, worker API) ---------------- */

  let __cloudToken = "";
  try { __cloudToken = store.get("cloudToken", "") || ""; } catch (e) { __cloudToken = ""; }
  function saveCloudToken(t) {
    __cloudToken = t || "";
    try { if (t) store.set("cloudToken", t); else localStorage.removeItem("inkwell:cloudToken"); } catch (e) {}
    if (!t) { __usersCache = { at: 0, rows: null }; window.__adminRows = []; }
  }
  async function cloudApi(path, opts) {
    opts = opts || {};
    const headers = { "Content-Type": "application/json" };
    if (__cloudToken) headers.Authorization = "Bearer " + __cloudToken;
    let res;
    try {
      res = await fetch("/api" + path, {
        method: opts.method || "GET",
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
    } catch (e) {
      return { error: "Could not reach the account server. Check your connection and try again." };
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      if (res.status === 401 && path !== "/signin" && path !== "/signup" && path !== "/confirm" && path !== "/resend") { saveCloudToken(""); state.cloudUser = null; }
      return {
        error: (data && data.error) || "Something went wrong. Please try again.",
        status: res.status,
        needsConfirmation: !!(data && data.needsConfirmation),
        email: data && data.email,
        sent: data && data.sent,
        devCode: data && data.devCode,
        message: data && data.message
      };
    }
    return { data: data || {} };
  }

  async function cloudPull() {
    if (!state.cloudUser) return;
    try {
      const res = await cloudApi("/data");
      if (res.error) { console.warn(res.error); return; }
      const data = res.data;
      if (data && data.data) {
        _suppressCloudPush = true;
        const d = data.data;
        if (d.saved) state.saved = d.saved;
        if (d.votes) state.votes = d.votes;
        if (d.progress) state.progress = d.progress;
        if (d.settings) state.settings = Object.assign({}, state.settings, d.settings);
        if (d.bookmarks) state.bookmarks = d.bookmarks;
        if (d.comments) state.comments = d.comments;
        if (d.collections) state.collections = d.collections;
        if (d.readingSessions) state.readingSessions = d.readingSessions;
        if (d.readingMinutes) state.readingMinutes = d.readingMinutes;
        if (d.readingTimeByBook) state.readingTimeByBook = d.readingTimeByBook;
        if (d.recentSearches) state.recentSearches = d.recentSearches;
        if (d.mine) state.mine = d.mine;
        if (d.siteTheme) { state.siteTheme = d.siteTheme; applySiteTheme(); }
        if (d.siteCustom) state.siteCustom = d.siteCustom;
        if (d.siteMode) { state.siteMode = d.siteMode; applySiteMode(); }
        if (d.homeWidgets) state.homeWidgets = d.homeWidgets;
        if (d.highlights) state.highlights = d.highlights;
        if (d.friends) state.friends = d.friends;
        if (d.pendingFriends) state.pendingFriends = d.pendingFriends;
        if (d.chats) state.chats = d.chats;
        if (d.sentRequests) state.sentRequests = d.sentRequests;
        if (d.acceptedRequests) state.acceptedRequests = d.acceptedRequests;
        if (d.handledRequests) state.handledRequests = d.handledRequests;
        if (d.account && d.account.username && !state.account) {
          state.account = Object.assign({}, d.account, { joined: d.account.joined || Date.now() });
          store.set("account", state.account);
          updateAccountNav();
        }
        ["saved","progress","settings","bookmarks","comments","collections","readingSessions","readingMinutes","readingTimeByBook","recentSearches","mine","siteTheme","siteMode","siteCustom","homeWidgets","highlights","friends","pendingFriends","chats","sentRequests","acceptedRequests","handledRequests"].forEach((k) => store.set(k, state[k]));
        _suppressCloudPush = false;
        render();
        setTimeout(() => { try { syncFriendRequests(); } catch (e) {} }, 200);
      }
    } catch (e) { _suppressCloudPush = false; console.warn(e); }
  }

  let _pushTimer = null;
  function cloudPush() {
    if (!state.cloudUser) return;
    clearTimeout(_pushTimer);
    _pushTimer = setTimeout(async () => {
      try {
        await cloudApi("/data", { method: "PUT", body: {
          data: {
            saved: state.saved, votes: state.votes, progress: state.progress,
            settings: state.settings, bookmarks: state.bookmarks, comments: state.comments,
            collections: state.collections, readingSessions: state.readingSessions,
            readingMinutes: state.readingMinutes, readingTimeByBook: state.readingTimeByBook,
            recentSearches: state.recentSearches, mine: state.mine,
            siteTheme: state.siteTheme, siteMode: state.siteMode, siteCustom: state.siteCustom,
            homeWidgets: state.homeWidgets,
            highlights: state.highlights,
            friends: state.friends, pendingFriends: state.pendingFriends, chats: state.chats,
            account: state.account ? { username: state.account.username, name: state.account.name, bio: state.account.bio || "", avatarStyle: state.account.avatarStyle || "sunset", private: !!state.account.private, joined: state.account.joined || null } : null,
            sentRequests: state.sentRequests || [], acceptedRequests: state.acceptedRequests || [], handledRequests: state.handledRequests || []
          }
        } });
        if (state.account && state.account.username && typeof socialSyncProfile === "function") socialSyncProfile();
      } catch (e) { console.warn(e); }
    }, 800);
  }

  function applyCloudUser(data) {
    if (!data || !data.token || !data.user) return false;
    saveCloudToken(data.token);
    state.cloudUser = data.user;
    return true;
  }
  function setPendingConfirm(d, email) {
    email = email || (d && d.email) || "";
    state.cloudPending = {
      email: email,
      devCode: d && d.devCode,
      sent: !!(d && d.sent),
      message: ((d && (d.message || d.error)) || "") + (d && d.devCode ? " Code: " + d.devCode : "")
    };
    persist("cloudPending");
  }
  function clearPendingConfirm() {
    state.cloudPending = null;
    persist("cloudPending");
  }
  async function cloudSignIn(email, password) {
    const res = await cloudApi("/signin", { method: "POST", body: { email: email, password: password } });
    if (res.error) return { error: res.error };
    const d = res.data || {};
    if (d.needsConfirmation) { setPendingConfirm(d, email); updateAccountNav(); render(); return { data: d, needsConfirmation: true }; }
    if (!applyCloudUser(d)) return { error: "Sign in failed. Please try again." };
    clearPendingConfirm();
    await cloudPull();
    updateAccountNav();
    render();
    return { data: d };
  }
  async function cloudSignUp(email, password) {
    const res = await cloudApi("/signup", { method: "POST", body: { email: email, password: password } });
    if (res.error) return { error: res.error };
    const d = res.data || {};
    if (d.needsConfirmation) { setPendingConfirm(d, email); updateAccountNav(); render(); return { data: d, needsConfirmation: true }; }
    if (!applyCloudUser(d)) return { error: "Account could not be created. Please try again." };
    clearPendingConfirm();
    await cloudPull();
    updateAccountNav();
    render();
    return { data: d };
  }
  async function cloudConfirm(email, code) {
    const res = await cloudApi("/confirm", { method: "POST", body: { email: email, code: code } });
    if (res.error) return { error: res.error, needsConfirmation: !!res.needsConfirmation };
    const d = res.data || {};
    if (!applyCloudUser(d)) return { error: "Confirmation failed. Please try again." };
    clearPendingConfirm();
    await cloudPull();
    updateAccountNav();
    render();
    return { data: d };
  }
  async function cloudResend(email) {
    const res = await cloudApi("/resend", { method: "POST", body: { email: email } });
    if (res.error) return { error: res.error };
    const d = res.data || {};
    setPendingConfirm(d, email);
    updateAccountNav();
    render();
    return { data: d };
  }
  async function cloudSignOut() {
    if (state.cloudUser) await cloudApi("/signout", { method: "POST" });
    saveCloudToken("");
    state.cloudUser = null;
    clearPendingConfirm();
    updateAccountNav();
    render();
  }

  async function initCloudAuth() {
    if (window.__cloudAuthReady) return;
    window.__cloudAuthReady = true;
    if (!__cloudToken) return;
    const res = await cloudApi("/me");
    if (res.error || !res.data || !res.data.user) { saveCloudToken(""); updateAccountNav(); return; }
    state.cloudUser = res.data.user;
    await cloudPull();
    updateAccountNav();
    render();
  }
  initCloudAuth();

  // Push local state to cloud whenever it changes (best effort).
  const _origPersist = persist;
  // wrap persist to also push
  function persistCloud(key) { _origPersist(key); cloudPush(); }
  // replace persist references? persist is const function; we keep calling persist, so instead hook via monkey? We'll call cloudPush in key flows instead.

  /* ---------------- Events ---------------- */

  document.addEventListener("click", (e) => {
    // Gated form buttons (comment, feedback, write) still respond for guests with a clear message.
    const gatedFormBtn = e.target.closest("#comment-form button[type='submit'], #feedback-form button[type='submit'], #write-form button[type='submit']");
    if (gatedFormBtn && !state.cloudUser) { e.preventDefault(); toast("Sign in to access this feature."); return; }
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const action = el.dataset.action;
    const id = el.dataset.story;

    if (action === "load-more-books") {
      e.preventDefault();
      if (window.__catalogInfo && window.__catalogInfo.loading) return;
      el.disabled = true;
      const oldText = el.textContent;
      el.textContent = "Loading books…";
      loadExtraBooks(2, () => { skipScrollReset = true; el.disabled = false; el.textContent = oldText; render(); });
      return;
    }

    if (action === "open-chat") {
      e.preventDefault();
      const f = el.dataset.friend;
      if (state.unreadChats && state.unreadChats[f]) { delete state.unreadChats[f]; persist("unreadChats"); }
      go("#/friends?chat=" + encodeURIComponent(f));
      if (state.cloudUser) setTimeout(() => { loadChatMessages(f); }, 200);
      return;
    }
    if (action === "remove-friend") {
      e.preventDefault();
      const f = el.dataset.friend;
      if (!window.confirm("Remove @" + f + " from your friends?")) return;
      const low = String(f).toLowerCase();
      if (state.cloudUser) socialApi("/unfriend", { username: f }).then((r) => { if (!r.error) syncFriendRequests(true); });
      state.friends = (state.friends || []).filter((x) => x !== f);
      if (state.chats) delete state.chats[f];
      if (!Array.isArray(state.handledRequests)) state.handledRequests = [];
      // Allow the other reader to re-request after an unfriend (don't mark as handled).
      state.handledRequests = state.handledRequests.filter((x) => String(x).toLowerCase() !== low);
      state.acceptedRequests = (state.acceptedRequests || []).filter((x) => String(x).toLowerCase() !== low);
      state.incomingRequests = (state.incomingRequests || []).filter((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() !== low);
      persist("friends"); persist("chats"); persist("handledRequests"); persist("acceptedRequests"); persist("incomingRequests");
      toast("Removed @" + f);
      if (window.location.hash.indexOf("chat=" + encodeURIComponent(f)) >= 0) go("#/friends");
      render();
      return;
    }
    if (action === "block-friend") {
      e.preventDefault();
      const f = el.dataset.friend;
      const low = String(f).toLowerCase();
      if (!window.confirm("Block @" + f + "? They will not be able to send you requests.")) return;
      if (!Array.isArray(state.blocked)) state.blocked = [];
      if (state.blocked.indexOf(low) < 0) state.blocked.push(low);
      // Also unfriend.
      state.friends = (state.friends || []).filter((x) => String(x).toLowerCase() !== low);
      state.incomingRequests = (state.incomingRequests || []).filter((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() !== low);
      state.pendingFriends = (state.pendingFriends || []).filter((x) => String(x).toLowerCase() !== low);
      persist("blocked"); persist("friends"); persist("incomingRequests"); persist("pendingFriends");
      toast("Blocked @" + f);
      render();
      return;
    }
    if (action === "accept-incoming" || action === "accept-friend") {
      e.preventDefault();
      const f = el.dataset.friend;
      const low = String(f).toLowerCase();
      if ((state.friends || []).some((x) => String(x).toLowerCase() === low)) { toast("Already friends with @" + f); return; }
      const rec = (state.incomingRequests || []).filter((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() === low)[0];
      const name = rec && rec.name ? rec.name : f;
      if (!Array.isArray(state.friends)) state.friends = [];
      if (state.friends.indexOf(f) < 0) state.friends.push(f);
      if (!state.chats) state.chats = {};
      if (!state.chats[f]) state.chats[f] = [];
      state.incomingRequests = (state.incomingRequests || []).filter((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() !== low);
      if (!Array.isArray(state.handledRequests)) state.handledRequests = [];
      if (state.handledRequests.indexOf(low) < 0) state.handledRequests.push(low);
      if (!Array.isArray(state.acceptedRequests)) state.acceptedRequests = [];
      if (state.acceptedRequests.map((x) => String(x).toLowerCase()).indexOf(low) < 0) state.acceptedRequests.push(f);
      state.pendingFriends = (state.pendingFriends || []).filter((x) => String(x).toLowerCase() !== low);
      relayAdd("accepted", f, { by: state.account ? state.account.username : "", name: state.account ? state.account.name : "", at: Date.now() });
      persist("friends"); persist("pendingFriends"); persist("chats"); persist("acceptedRequests"); persist("incomingRequests"); persist("handledRequests");
      if (state.cloudUser) socialApi("/respond", { username: f, action: "accept" }).then((r) => { if (r.error) toast(r.error); else syncFriendRequests(true); });
      toast("You are now friends with @" + f);
      if (typeof pushNotification === "function") pushNotification("You are now friends with " + name);
      render();
      return;
    }
    if (action === "decline-incoming" || action === "decline-friend") {
      e.preventDefault();
      const f = el.dataset.friend;
      const low = String(f).toLowerCase();
      if (state.cloudUser) socialApi("/respond", { username: f, action: "decline" }).then((r) => { if (!r.error) syncFriendRequests(true); });
      state.incomingRequests = (state.incomingRequests || []).filter((x) => String(typeof x === "string" ? x : x.from || "").toLowerCase() !== low);
      if (!Array.isArray(state.handledRequests)) state.handledRequests = [];
      if (state.handledRequests.indexOf(low) < 0) state.handledRequests.push(low);
      // Remove from relay so declined request doesn't reappear.
      try {
        const me = myUsername();
        const r = readLocalRelay();
        if (r.requests && r.requests[me]) {
          r.requests[me] = r.requests[me].filter((x) => String(x.from || "").toLowerCase() !== low);
          writeLocalRelay(r);
        }
      } catch (e) {}
      persist("incomingRequests"); persist("handledRequests");
      toast("Request declined");
      render();
      return;
    }
    if (action === "refresh-friends") {
      e.preventDefault();
      toast("Checking for new requests…");
      syncFriendRequests(true).then(() => {
        if ((parseHash().parts[0] || "") === "friends") {
          state.friendMsg = { text: "Checked for new requests.", ok: true };
          render();
        }
      });
      return;
    }
    if (action === "cancel-friend-request") {
      e.preventDefault();
      const f = el.dataset.friend;
      const low = String(f).toLowerCase();
      if (state.cloudUser) socialApi("/cancel", { username: f }).then((r) => { if (!r.error) syncFriendRequests(true); });
      state.pendingFriends = (state.pendingFriends || []).filter((x) => x !== f);
      state.sentRequests = (state.sentRequests || []).filter((x) => String(x && x.to ? x.to : x).toLowerCase() !== low);
      const r = readLocalRelay();
      if (r.requests && r.requests[low]) { r.requests[low] = r.requests[low].filter((x) => String(x.from || "").toLowerCase() !== myUsername()); writeLocalRelay(r); }
      persist("pendingFriends"); persist("sentRequests");
      toast("Request cancelled");
      render();
      return;
    }
    if (action === "clear-chat") {
      e.preventDefault();
      const f = el.dataset.friend;
      if (state.chats && state.chats[f]) { state.chats[f] = []; persist("chats"); }
      toast("Chat cleared");
      render();
      return;
    }
    if (action === "cloud-changepw") {
      e.preventDefault();
      const npw = (document.getElementById("cloud-newpw") || {}).value || "";
      const msg = document.getElementById("cloud-msg");
      if (npw.length < 6) { if (msg) msg.textContent = "Password must be at least 6 characters."; return; }
      if (msg) msg.textContent = "Updating…";
      if (!state.cloudUser) { if (msg) msg.textContent = "Not signed in."; return; }
      (async () => {
        try {
          const res = await cloudApi("/password", { method: "POST", body: { password: npw } });
          if (res.error) { if (msg) msg.textContent = res.error; return; }
          if (msg) msg.textContent = "Password updated. You can now sign in with your new password.";
          const inp = document.getElementById("cloud-newpw"); if (inp) inp.value = "";
        } catch (err) { if (msg) msg.textContent = (err && err.message) || "Failed to update password."; }
      })();
      return;
    }
    if (action === "cloud-delete") {
      e.preventDefault();
      const ok = window.prompt('Type DELETE to confirm account deletion. This cannot be undone.') === 'DELETE';
      if (!ok) return;
      const msg = document.getElementById("cloud-msg");
      if (msg) msg.textContent = "Deleting…";
      if (!state.cloudUser) { if (msg) msg.textContent = "Not signed in."; return; }
      (async () => {
        const res = await cloudApi("/delete-account", { method: "POST" });
        if (res.error) { if (msg) msg.textContent = res.error; return; }
        saveCloudToken("");
        state.cloudUser = null;
        state.account = null;
        persist("account");
        toast("Account deleted.");
        updateAccountNav();
        render();
      })();
      return;
    }
    if (action === "toggle-password") {
      e.preventDefault();
      const target = (el && el.getAttribute("data-target")) || "";
      const input = target ? document.getElementById(target) : null;
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      if (el) { el.textContent = show ? "Hide" : "Show"; el.setAttribute("aria-label", show ? "Hide password" : "Show password"); }
      return;
    }
    if (action === "cloud-signin" || action === "cloud-signup") {
      e.preventDefault();
      const email = ((document.getElementById("cloud-email") || {}).value || "").trim();
      const pw = (document.getElementById("cloud-password") || {}).value || "";
      const msg = document.getElementById("cloud-msg");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { if (msg) msg.textContent = "Please enter a valid email address."; return; }
      if (pw.length < 6) { if (msg) msg.textContent = "Password must be at least 6 characters."; return; }
      if (msg) msg.textContent = "Working…";
      (async () => {
        let res;
        if (action === "cloud-signin") res = await cloudSignIn(email, pw);
        else res = await cloudSignUp(email, pw);
        if (res.error) {
          const m = String(res.error || "");
          if (msg) msg.textContent = m;
          return;
        }
        if (res.needsConfirmation) {
          if (msg) msg.textContent = (res.data && (res.data.message || res.data.devCode)) ? (res.data.message || ("Use this code: " + res.data.devCode)) : "Enter the 6-digit code.";
          updateAccountNav();
          render();
          return;
        }
        if (msg) msg.textContent = action === "cloud-signup" ? "Account created. You are signed in." : "Signed in.";
        updateAccountNav();
        render();
      })();
    } else if (action === "cloud-confirm") {
      e.preventDefault();
      const email = state.cloudPending ? state.cloudPending.email : "";
      const code = ((document.getElementById("cloud-code") || {}).value || "").trim();
      const msg = document.getElementById("cloud-msg");
      if (!code) { if (msg) msg.textContent = "Enter the 6-digit code."; return; }
      if (msg) msg.textContent = "Working…";
      (async () => {
        const res = await cloudConfirm(email, code);
        if (res.error) {
          if (msg) msg.textContent = res.error;
          if (res.needsConfirmation) { updateAccountNav(); render(); }
          return;
        }
        if (msg) msg.textContent = "Email confirmed. You are signed in.";
        updateAccountNav();
        render();
      })();
    } else if (action === "cloud-resend") {
      e.preventDefault();
      const email = state.cloudPending ? state.cloudPending.email : "";
      const msg = document.getElementById("cloud-msg");
      if (msg) msg.textContent = "Working…";
      (async () => {
        const res = await cloudResend(email);
        if (res.error) { if (msg) msg.textContent = res.error; return; }
        const d = res.data || {};
        if (msg) msg.textContent = d.message || (d.devCode ? "Use this code: " + d.devCode : "Code sent.");
        updateAccountNav();
        render();
      })();
    } else if (action === "cloud-cancel-confirm") {
      e.preventDefault();
      clearPendingConfirm();
      updateAccountNav();
      render();
    } else if (action === "cloud-signout") {
      e.preventDefault();
      cloudSignOut();
    } else if (action === "pip-widget") {
      e.preventDefault();
      openReadingWidget();
    } else if (action === "install-app") {
      e.preventDefault();
      if (deferredInstall) {
        const p = deferredInstall;
        deferredInstall = null;
        p.prompt();
        p.userChoice.then(() => showInstallButtons(false)).catch(() => {});
      } else {
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        toast(ios ? "On iPhone or iPad: tap Share, then Add to Home Screen." : "Open your browser menu and choose Install app.");
      }
    } else if (action === "site-theme-panel") {
      e.preventDefault();
      const panel = document.getElementById("site-theme-panel");
      const btn = document.getElementById("site-theme-btn");
      if (panel) {
        const open = panel.hidden;
        panel.hidden = !open;
        if (btn) btn.setAttribute("aria-expanded", String(open));
      }
    } else if (action === "set-site-mode") {
      e.preventDefault();
      if (el.dataset.mode !== "light" && el.dataset.mode !== "dark") return;
      state.siteMode = el.dataset.mode;
      persist("siteMode");
      applySiteMode();
      toast((el.dataset.mode === "dark" ? "Dark" : "Light") + " mode on");
    } else if (action === "set-site-theme") {
      e.preventDefault();
      if (SITE_THEMES.indexOf(el.dataset.theme) < 0) return;
      state.siteTheme = el.dataset.theme;
      persist("siteTheme");
      applySiteTheme();
      const rd = document.getElementById("reader");
      if (rd) rd.className = readerClasses(state.settings);
      applyReaderSettings();
      toast(SITE_THEME_LABELS[state.siteTheme] + " theme on");
    } else if (action === "set-site-accent") {
      e.preventDefault();
      if (!SITE_ACCENTS.some((a) => a.id === el.dataset.accent)) return;
      state.siteCustom = Object.assign({}, currentSiteCustom(), { accent: el.dataset.accent });
      persist("siteCustom");
      applySiteTheme();
      const acc = SITE_ACCENTS.filter((a) => a.id === el.dataset.accent)[0];
      toast((acc ? acc.label : "Theme") + " accent on");
    } else if (action === "toggle-site-glow") {
      e.preventDefault();
      const cur = currentSiteCustom();
      state.siteCustom = Object.assign({}, cur, { glow: !cur.glow });
      persist("siteCustom");
      applySiteTheme();
      toast(currentSiteCustom().glow ? "Background glow on" : "Background glow off");
    } else if (action === "set-site-motion") {
      e.preventDefault();
      const m = el.dataset.motion === "calm" ? "calm" : "smooth";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { motion: m });
      persist("siteCustom");
      applySiteTheme();
      toast(m === "calm" ? "Calm motion on" : "Smooth motion on");
    } else if (action === "set-site-font") {
      e.preventDefault();
      const f = SITE_FONT_STACKS[el.dataset.font] ? el.dataset.font : "default";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { font: f });
      persist("siteCustom");
      applySiteTheme();
      toast("Font changed");
    } else if (action === "set-site-width") {
      e.preventDefault();
      const w = SITE_WIDTHS.indexOf(el.dataset.width) >= 0 ? el.dataset.width : "comfortable";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { width: w });
      persist("siteCustom");
      applySiteTheme();
      toast("Page width: " + w);
    } else if (action === "set-site-corners") {
      e.preventDefault();
      const c = SITE_CORNER_OPTS.indexOf(el.dataset.corners) >= 0 ? el.dataset.corners : "round";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { corners: c });
      persist("siteCustom");
      applySiteTheme();
      toast("Corners: " + c);
    } else if (action === "set-site-textsize") {
      e.preventDefault();
      const sz = el.dataset.size === "large" ? "large" : "normal";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { textSize: sz });
      persist("siteCustom");
      applySiteTheme();
      toast("Text size: " + sz);
    } else if (action === "set-site-pattern") {
      e.preventDefault();
      const p = ["none", "dots", "grid"].indexOf(el.dataset.pattern) >= 0 ? el.dataset.pattern : "none";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { pattern: p });
      persist("siteCustom");
      applySiteTheme();
      toast("Background pattern: " + p);
    } else if (action === "set-site-links") {
      e.preventDefault();
      const l = el.dataset.links === "underline" ? "underline" : "color";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { links: l });
      persist("siteCustom");
      applySiteTheme();
      toast("Links: " + l);
    } else if (action === "toggle-site-dyslexia") {
      e.preventDefault();
      const cur = currentSiteCustom();
      const next = !cur.dyslexia;
      state.siteCustom = Object.assign({}, cur, { dyslexia: next });
      persist("siteCustom");
      applySiteTheme();
      toast(next ? "Dyslexia-friendly font on" : "Dyslexia-friendly font off");
    } else if (action === "toggle-site-compact") {
      e.preventDefault();
      const cur = currentSiteCustom();
      const next = !cur.compact;
      state.siteCustom = Object.assign({}, cur, { compact: next });
      persist("siteCustom");
      applySiteTheme();
      toast(next ? "Compact mode on" : "Compact mode off");
    } else if (action === "toggle-site-contrast") {
      e.preventDefault();
      const cur = currentSiteCustom();
      const next = !cur.contrast;
      state.siteCustom = Object.assign({}, cur, { contrast: next });
      persist("siteCustom");
      applySiteTheme();
      toast(next ? "High contrast on" : "High contrast off");
    } else if (action === "set-site-btn") {
      e.preventDefault();
      const v = SITE_BTN_OPTS.indexOf(el.dataset.btn) >= 0 ? el.dataset.btn : "gradient";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { btn: v });
      persist("siteCustom");
      applySiteTheme();
      toast("Button style: " + v);
    } else if (action === "set-site-bg") {
      e.preventDefault();
      const v = SITE_BG_OPTS.indexOf(el.dataset.bg) >= 0 ? el.dataset.bg : "vivid";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { bg: v });
      persist("siteCustom");
      applySiteTheme();
      toast("Background: " + v);
    } else if (action === "set-site-cardstyle") {
      e.preventDefault();
      const v = ["flat","glass","raised"].indexOf(el.dataset.cardstyle) >= 0 ? el.dataset.cardstyle : "glass";
      state.siteCustom = Object.assign({}, currentSiteCustom(), { cardStyle: v });
      persist("siteCustom");
      applySiteTheme();
      toast("Card style: " + v);
    } else if (action === "toggle-home-widget" || action === "remove-home-widget") {
      e.preventDefault();
      const wid = el.dataset.widget;
      let list = (state.homeWidgets || []).slice();
      const has = list.indexOf(wid) >= 0;
      if (action === "remove-home-widget" || has) list = list.filter((x) => x !== wid);
      else list.push(wid);
      state.homeWidgets = list;
      persist("homeWidgets");
      toast(action === "remove-home-widget" || has ? "Widget removed from home" : "Widget added to home");
      render();
    } else if (action === "save") {
      e.preventDefault();
      if (guestBlocked()) return;
      toggleSave(id);
    } else if (action === "vote") {
      e.preventDefault();
      if (guestBlocked()) return;
      toggleVote(id);
    } else if (action === "reader-options") {
      e.preventDefault();
      const panel = document.getElementById("reader-options");
      const btn = document.getElementById("options-btn");
      if (panel) {
        const open = panel.hidden;
        panel.hidden = !open;
        if (btn) btn.setAttribute("aria-expanded", String(open));
        if (open) { populateReadVoices(); const hp = document.getElementById("highlights-panel"); if (hp) hp.hidden = true; const ra = document.getElementById("read-aloud-panel"); if (ra) ra.hidden = true; document.querySelectorAll('.reader-dropdown-menu').forEach((m)=>{m.hidden=true;}); }
      }
    } else if (action === "font-dec" || action === "font-inc") {
      const c = currentSettings();
      state.settings.size = Math.min(SIZES.length - 1, Math.max(0, c.size + (action === "font-inc" ? 1 : -1)));
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-theme") {
      if (THEMES.indexOf(el.dataset.theme) < 0) return;
      state.settings.theme = el.dataset.theme;
      persist("settings");
      const reader = document.getElementById("reader");
      if (reader) {
        reader.classList.remove.apply(reader.classList, THEMES.map((t) => "theme-" + t));
        reader.classList.add("theme-" + el.dataset.theme);
      }
      const setActiveTheme = (sel, on) => document.querySelectorAll(sel).forEach((b) => {
        const active = b.dataset.theme === String(on);
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      setActiveTheme("#reader-options [data-action='set-theme']", el.dataset.theme);
    } else if (action === "set-pagesize") {
      if (PAGE_KEYS.indexOf(el.dataset.size) < 0) return;
      state.settings.pageSize = el.dataset.size;
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-font") {
      if (FONTS.indexOf(el.dataset.font) < 0) return;
      state.settings.font = el.dataset.font;
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-line") {
      const line = Number(el.dataset.line);
      if ([0, 1, 2].indexOf(line) < 0) return;
      state.settings.line = line;
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-align") {
      state.settings.align = el.dataset.align === "left" ? "left" : "justify";
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-read-rate") {
      const r = parseFloat(el.dataset.rate);
      if (!isFinite(r)) return;
      state.settings.readRate = r;
      persist("settings");
      toast("Read aloud speed: " + r + "×");
      document.querySelectorAll('#read-aloud-panel [data-action="set-read-rate"]').forEach((b) => {
        const on = parseFloat(b.dataset.rate) === r;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    } else if (action === "set-read-pitch") {
      const p = parseFloat(el.dataset.pitch);
      if (!isFinite(p)) return;
      state.settings.readPitch = p;
      persist("settings");
      toast("Read aloud pitch changed");
      document.querySelectorAll('#read-aloud-panel [data-action="set-read-pitch"]').forEach((b) => {
        const on = parseFloat(b.dataset.pitch) === p;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    } else if (action === "set-read-auto-advance") {
      state.settings.readAutoAdvance = el.dataset.on === "1";
      persist("settings");
      toast(state.settings.readAutoAdvance ? "Auto-advance on" : "Auto-advance off");
      document.querySelectorAll('#read-aloud-panel [data-action="set-read-auto-advance"]').forEach((b) => {
        const on = (b.dataset.on === "1") === state.settings.readAutoAdvance;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    } else if (action === "set-read-highlight") {
      state.settings.readHighlight = el.dataset.on === "1";
      persist("settings");
      toast(state.settings.readHighlight ? "Highlighting on" : "Highlighting off");
      document.querySelectorAll('#read-aloud-panel [data-action="set-read-highlight"]').forEach((b) => {
        const on = (b.dataset.on === "1") === state.settings.readHighlight;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    } else if (action === "set-read-voice") {
      // handled by change listener
    } else if (action === "preview-read-voice") {
      if (!window.speechSynthesis) { toast("Text-to-speech not supported"); return; }
      previewReadVoice();
      toast("Previewing voice");
    } else if (action === "set-para") {
      const para = Number(el.dataset.para);
      if ([0, 1, 2].indexOf(para) < 0) return;
      state.settings.para = para;
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "set-dropcap") {
      state.settings.dropcap = el.dataset.on === "1";
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "reset-reader") {
      state.settings = Object.assign({}, READER_DEFAULTS);
      persist("settings");
      applyReaderSettings();
      relayoutReader();
    } else if (action === "page-prev") {
      e.preventDefault();
      turnReaderPage(-1);
    } else if (action === "page-next") {
      e.preventDefault();
      turnReaderPage(1);
    } else if (action === "open-book-cover") {
      e.preventDefault();
      openBookCover();
    } else if (action === "create-collection") {
      if (guestBlocked()) return;
      const input = document.getElementById("new-coll-name");
      const name = input ? input.value.trim() : "";
      if (!name) { toast("Enter a collection name"); return; }
      state.collections = state.collections || [];
      state.collections.push({ id: "c" + Date.now(), name: name, ids: [] });
      persist("collections");
      toast("Collection created");
      render();
    } else if (action === "rename-collection") {
      const card = el.closest(".coll-card");
      const rename = card ? card.querySelector(".coll-rename") : null;
      if (rename) rename.style.display = "flex";
    } else if (action === "cancel-rename") {
      const card = el.closest(".coll-card");
      const rename = card ? card.querySelector(".coll-rename") : null;
      if (rename) rename.style.display = "none";
    } else if (action === "save-rename") {
      const cid = el.dataset.coll;
      const input = document.querySelector('.coll-rename-input[data-coll="' + cid + '"]');
      const name = input ? input.value.trim() : "";
      if (!name) { toast("Enter a name"); return; }
      const c = (state.collections || []).find((x) => x.id === cid);
      if (c) { c.name = name; persist("collections"); toast("Renamed"); render(); }
    } else if (action === "delete-collection") {
      const cid = el.dataset.coll;
      if (!confirm("Delete this collection? Books will not be removed from your library.")) return;
      state.collections = (state.collections || []).filter((x) => x.id !== cid);
      persist("collections");
      toast("Collection deleted");
      render();
    } else if (action === "remove-from-collection") {
      const cid = el.dataset.coll;
      const sid = el.dataset.story;
      const c = (state.collections || []).find((x) => x.id === cid);
      if (c) { c.ids = (c.ids || []).filter((x) => x !== sid); persist("collections"); toast("Removed"); render(); }
    } else if (action === "toggle-collections-panel") {
      const panel = document.getElementById("coll-panel");
      if (panel) panel.style.display = panel.style.display === "none" ? "" : "none";
    } else if (action === "create-collection-inline") {
      if (guestBlocked()) return;
      const sid = el.dataset.story;
      const input = document.getElementById("new-coll-name2");
      const name = input ? input.value.trim() : "";
      if (!name) { toast("Enter a collection name"); return; }
      const coll = { id: "c" + Date.now(), name: name, ids: sid ? [sid] : [] };
      state.collections = state.collections || [];
      state.collections.push(coll);
      persist("collections");
      toast("Collection created");
      render();
    } else if (action === "toggle-collection-membership") {
      const cid = el.dataset.coll;
      const sid = el.dataset.story;
      const c = (state.collections || []).find((x) => x.id === cid);
      if (!c) return;
      c.ids = c.ids || [];
      const i = c.ids.indexOf(sid);
      if (el.checked) { if (i < 0) c.ids.push(sid); }
      else { if (i >= 0) c.ids.splice(i, 1); }
      persist("collections");
      toast(el.checked ? "Added to collection" : "Removed from collection");
    } else if (action === "clear-recent-searches") {
      e.preventDefault();
      state.recentSearches = [];
      persist("recentSearches");
      const ac = document.getElementById("search-ac");
      if (ac) ac.remove();
    } else if (action === "card-collections") {
      e.preventDefault(); e.stopPropagation();
      if (guestBlocked()) return;
      showCardCollectionPicker(el, el.dataset.story);
    } else if (action === "toggle-focus") {
      const r = document.getElementById("reader");
      if (r) r.classList.toggle("is-focus");
    } else if (action === "toggle-highlights") {
      const panel = document.getElementById("highlights-panel");
      const ra = document.getElementById("read-aloud-panel");
      const opts = document.getElementById("reader-options");
      if (panel) {
        const open = panel.hidden;
        panel.hidden = !open;
        if (open) { if (ra) ra.hidden = true; if (opts) opts.hidden = true; document.querySelectorAll('.reader-dropdown-menu').forEach((m)=>{m.hidden=true;}); }
      }
    } else if (action === "toggle-reader-menu") {
      const menu = el.parentElement ? el.parentElement.querySelector(".reader-dropdown-menu") : document.querySelector(".reader-dropdown-menu");
      if (menu) {
        const open = menu.hidden;
        menu.hidden = !open;
        el.setAttribute("aria-expanded", String(open));
      }
    } else if (action === "show-info") {
      const info = el.dataset.info || "";
      if (info) toast(info, 4000);
    } else if (action === "copy-reader-link") {
      e.preventDefault();
      const url = location.href;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied")).catch(() => toast("Could not copy"));
      else toast("Could not copy");
    } else if (action === "toggle-read-aloud-panel") {
      const panel = document.getElementById("read-aloud-panel");
      if (panel) {
        const open = panel.hidden;
        panel.hidden = !open;
        if (open) { populateReadVoicesRA(); const hp = document.getElementById("highlights-panel"); if (hp) hp.hidden = true; const opts = document.getElementById("reader-options"); if (opts) opts.hidden = true; document.querySelectorAll('.reader-dropdown-menu').forEach((m)=>{m.hidden=true;}); }
      }
    } else if (action === "delete-highlight") {
      const id = el.dataset.highlight;
      const sid = window.__readerStory;
      const list = (state.highlights || {})[sid] || [];
      state.highlights[sid] = list.filter((h) => h.id !== id);
      persist("highlights");
      render();
    } else if (action === "edit-highlight-note") {
      const id = el.dataset.highlight;
      editingHighlight = { sid: window.__readerStory, id: id };
      render();
    } else if (action === "save-highlight-note") {
      const id = el.dataset.highlight;
      const sid = window.__readerStory;
      const list = (state.highlights || {})[sid] || [];
      const h = list.find((x) => x.id === id);
      if (!h) return;
      const ta = document.getElementById("hl-note-textarea-" + id);
      h.note = ta ? ta.value.trim() : h.note;
      editingHighlight = null;
      persist("highlights");
      render();
      toast("Note saved");
    } else if (action === "cancel-highlight-note") {
      editingHighlight = null;
      render();
    } else if (action === "share-highlight") {
      const id = el.dataset.highlight;
      const sid = el.dataset.story;
      const h = ((state.highlights || {})[sid] || []).find((x) => x.id === id);
      if (!h) return;
      const text = `“${h.text}” — ${sid}`;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("Quote copied")).catch(() => toast("Could not copy"));
      else toast("Copy: " + text);
    } else if (action === "read-aloud") {
      if (window.__speaking || window.__cloudSpeaking) {
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        window.__cloudSpeaking = false;
        window.__speaking = false;
        if (window.__cloudAbort) { try { window.__cloudAbort.abort(); } catch (e) {} }
        if (window.__cloudAudio) { try { window.__cloudAudio.pause(); window.__cloudAudio.src = ""; } catch (e) {} }
        window.__cloudAbort = null;
        window.__cloudAudio = null;
        document.body.classList.remove("read-aloud-focus");
        clearReadHighlight();
        toast("Stopped reading");
        return;
      }
      if (!window.speechSynthesis) { toast("Text-to-speech not supported"); return; }
      const s = findStory(window.__readerStory);
      const idx = typeof window.__readerChapter === "number" ? window.__readerChapter : 0;
      if (!s || !s.chapters || !s.chapters[idx]) { toast("Nothing to read"); return; }
      const ch = s.chapters[idx];
      const paras = String(ch.body || "").split(/\n\s*\n/).map((p) => p.trim().replace(/\s*\n\s*/g, " ")).filter(Boolean);
      if (!paras.length) { toast("This chapter has no text to read"); return; }
      const title = ch.title || ("Chapter " + (idx + 1));
      // Read aloud reads the whole chapter for everyone, signed in or not.
      let allowedParaIndices = null;
      const spokenParaIndices = [];
      const spokenTexts = [title];
      paras.forEach((p, i) => {
        if (allowedParaIndices && !allowedParaIndices.has(i)) return;
        spokenTexts.push(p);
        spokenParaIndices.push(i);
      });
      // Build the spoken text: chapter title, then the book text.
      const spokenParts = spokenTexts;
      const spokenText = spokenParts.join(". ");
      if (!spokenText.trim()) { toast("Nothing to read"); return; }
      // Cumulative character offsets to map speech position to a paragraph.
      const offsets = [];
      let acc = 0;
      spokenParts.forEach((p) => { offsets.push(acc); acc += p.length + 2; });
      const rs = currentSettings();
      const rate = (rs && rs.readRate) ? rs.readRate : 1;
      const pitch = (rs && rs.readPitch) ? rs.readPitch : 1;
      const volume = (rs && rs.readVolume) ? rs.readVolume : 1;
      const voiceName = (rs && rs.readVoice) ? rs.readVoice : "";
      const u = new SpeechSynthesisUtterance(spokenText.slice(0, 20000));
      u.rate = rate;
      u.pitch = pitch;
      u.volume = volume;
      if (voiceName && window.speechSynthesis) {
        const v = (window.speechSynthesis.getVoices() || []).find((x) => x.name === voiceName);
        if (v) u.voice = v;
      }
      window.__speaking = true;
      document.body.classList.add("read-aloud-focus");
      const markCurrent = (charIndex) => {
        // find which spoken part contains charIndex
        let partIdx = 0;
        for (let i = offsets.length - 1; i >= 0; i--) {
          if (charIndex >= offsets[i]) { partIdx = i; break; }
        }
        // partIdx 0 is the title (no paragraph element); >=1 maps to paras[partIdx-1]
        const spokenParaIndex = partIdx >= 1 ? (spokenParaIndices[partIdx - 1] != null ? spokenParaIndices[partIdx - 1] : -1) : -1;
        window.__readAloudParaIndex = spokenParaIndex;
        clearReadHighlight();
        if (spokenParaIndex >= 0) {
          // Auto-advance pages to the page containing this paragraph.
          const autoAdv = (currentSettings().readAutoAdvance !== false);
          if (autoAdv) {
            const pageIdxArr = window.__readerPageParaIndex || [];
            let targetPage = null;
            for (let pi = 0; pi < pageIdxArr.length; pi++) {
              if ((pageIdxArr[pi] || []).indexOf(spokenParaIndex) >= 0) { targetPage = pi; break; }
            }
            if (targetPage !== null && targetPage !== window.__readerPage) {
              window.__readerPage = targetPage;
              if (typeof renderReaderPage === "function") renderReaderPage();
            }
          }
          // Highlight every rendered chunk that belongs to the spoken paragraph.
          // (Mutating innerHTML here previously replaced a page chunk with the
          // whole paragraph, which broke pagination/layout.)
          if (currentSettings().readHighlight !== false) {
            Array.from(document.querySelectorAll(".book-page-inner p")).forEach((p) => {
              if (Number(p.dataset.spokenIdx) === spokenParaIndex) p.classList.add("is-reading");
            });
          }
        } else {
          // Highlight the chapter title while it is being read.
          const h1 = document.querySelector(".reader-hero h1");
          if (h1 && currentSettings().readHighlight !== false) h1.classList.add("is-reading");
        }
      };
      u.onboundary = (e) => { if (typeof e.charIndex === "number") markCurrent(e.charIndex); };
      u.onend = () => {
        window.__speaking = false;
        document.body.classList.remove("read-aloud-focus");
        clearReadHighlight();
      };
      u.onerror = () => {
        window.__speaking = false;
        document.body.classList.remove("read-aloud-focus");
        clearReadHighlight();
      };
      window.speechSynthesis.speak(u);
      toast("Reading aloud");
    } else if (action === "stop-read-aloud") {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      window.__cloudSpeaking = false;
      window.__speaking = false;
      if (window.__cloudAbort) { try { window.__cloudAbort.abort(); } catch (e) {} }
      if (window.__cloudAudio) { try { window.__cloudAudio.pause(); window.__cloudAudio.src = ""; } catch (e) {} }
      window.__cloudAbort = null;
      window.__cloudAudio = null;
      document.body.classList.remove("read-aloud-focus");
      clearReadHighlight();
      toast("Stopped reading");
    } else if (action === "tour-next") {
      tourIndex++;
      const o = document.getElementById("tour-overlay");
      if (tourIndex >= TOUR_STEPS.length) closeTour();
      else {
        const step = TOUR_STEPS[tourIndex];
        if (step && step.route) location.hash = step.route;
        if (o) setTimeout(() => renderTourStep(o), 400);
      }
    } else if (action === "tour-skip") {
      closeTour();
    } else if (action === "replay-tour") {
      try { localStorage.removeItem("inkwell:tourSeen"); } catch (e) {}
      showTour();
      toast("Welcome tour restarted");
    } else if (action === "bookmark-position") {
      if (guestBlocked()) return;
      const sid = el.dataset.story;
      showBookmarkPicker(sid, el);
    } else if (action === "locate") {
      requestLocation();
    } else if (action === "pick-genre") {
      el.classList.toggle("active");
      el.setAttribute("aria-pressed", String(el.classList.contains("active")));
    } else if (action === "toggle-private") {
      if (!state.account) return;
      state.account.private = !state.account.private;
      persist("account");
      toast(state.account.private ? "Your profile is now private" : "Your profile is now public");
      render();
    } else if (action === "export-data") {
      e.preventDefault();
      exportData();
    } else if (action === "import-data") {
      // handled by change listener
    } else if (action === "search-prev") {
      e.preventDefault();
      searchJump(-1);
    } else if (action === "search-next") {
      e.preventDefault();
      searchJump(1);
    } else if (action === "search-clear") {
      e.preventDefault();
      const inp = document.getElementById("reader-search");
      if (inp) inp.value = "";
      runReaderSearch("");
    } else if (action === "set-goal") {
      const m = parseInt(el.dataset.min, 10);
      if (!Number.isFinite(m)) return;
      state.settings.weeklyGoalMinutes = m;
      persist("settings");
      toast(m === 0 ? "Weekly goal turned off" : "Weekly goal set to " + m + " minutes");
      render();
    } else if (action === "set-daily-goal") {
      const m = parseInt(el.dataset.min, 10);
      if (!Number.isFinite(m)) return;
      state.settings.dailyGoalMinutes = m;
      persist("settings");
      toast(m === 0 ? "Daily goal turned off" : "Daily goal set to " + m + " minutes");
      render();
    } else if (action === "copy-story-link") {
      e.preventDefault();
      const url = location.origin + location.pathname + "#/story/" + (el.dataset.story || "");
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied")).catch(() => toast("Could not copy"));
      else toast("Could not copy");
    } else if (action === "download-offline") {
      if (guestBlocked()) return;
      const s = findStory(id);
      if (s) downloadForOffline(s);
    } else if (action === "pick-avatar-style") {
      const form = el.closest("form");
      if (!form) return;
      form.querySelectorAll(".avatar-choice").forEach((b) => {
        b.classList.toggle("active", b === el);
        b.setAttribute("aria-pressed", String(b === el));
      });
      const hidden = form.querySelector('[name="avatar"]');
      if (hidden) hidden.value = "";
      const clearBtn = form.querySelector('[data-action="clear-avatar"]');
      if (clearBtn) clearBtn.hidden = true;
      updateAvatarPreview(form);
    } else if (action === "clear-avatar") {
      const form = el.closest("form");
      if (!form) return;
      const hidden = form.querySelector('[name="avatar"]');
      if (hidden) hidden.value = "";
      const orig = form.querySelector('[name="avatarOriginal"]');
      if (orig) orig.value = "";
      const cust = form.querySelector("#avatar-customize");
      if (cust) cust.hidden = true;
      el.hidden = true;
      const first = form.querySelector(".avatar-choice");
      form.querySelectorAll(".avatar-choice").forEach((b, i) => { const on = i === 0; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
      updateAvatarPreview(form);
    } else     if (action === "signout") {
      if (state.account && state.account.username) saveUserFriends(state.account.username);
      state.account = null;
      state.friendMsg = null;
      persist("account");
      draftLoc = null;
      locRequest++;
      toast("Signed out");
      go("#/home");
    } else if (action === "delete-story") {
      deleteMyStory(id);
    } else if (action === "delete-progress") {
      delete state.progress[id];
      persist("progress");
      toast("Reading progress cleared");
      render();
    }
  });

  // Close the reading options panel on an outside click.
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("reader-options");
    if (!panel || panel.hidden) return;
    if (e.target.closest && (e.target.closest("#reader-options") || e.target.closest("#options-btn"))) return;
    closeReaderOptions();
  });

  // Close the site theme panel on an outside click.
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("site-theme-panel");
    if (!panel || panel.hidden) return;
    if (e.target.closest && (e.target.closest(".site-theme-wrap") || e.target.closest("#site-theme-btn") || e.target.closest(".theme-nav-btn"))) return;
    closeSiteThemePanel();
  });

  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (form.id === "search-form") {
      e.preventDefault();
      const q = form.querySelector('input[name="q"]').value.trim();
      if (q) {
        state.recentSearches = [q].concat((state.recentSearches || []).filter((x) => x !== q)).slice(0, 6);
        persist("recentSearches");
      }
      go(q ? "#/browse?q=" + encodeURIComponent(q) : "#/browse");
    } else if (form.id === "browse-form") {
      e.preventDefault();
      const p = parseHash().params;
      const q = form.querySelector('input[name="q"]').value.trim();
      if (q) {
        state.recentSearches = [q].concat((state.recentSearches || []).filter((x) => x !== q)).slice(0, 6);
        persist("recentSearches");
      }
      if (q) p.set("q", q); else p.delete("q");
      const qs = p.toString();
      go("#/browse" + (qs ? "?" + qs : ""));
    } else if (form.id === "friends-search-form") {
      e.preventDefault();
      const q = String(form.querySelector('input[name="q"]').value || "").trim();
      const p = new URLSearchParams(location.hash.split("?")[1] || "");
      if (q) p.set("q", q); else p.delete("q");
      go("#/friends" + (p.toString() ? "?" + p.toString() : ""));
    } else if (form.id === "friends-add-form") {
      e.preventDefault();
      const input = form.querySelector('input[name="username"]');
      const uname = String((input && input.value) || "").trim().toLowerCase().replace(/^@+/, "");
      const fail = (text) => { state.friendMsg = { text: text, ok: false }; render(); };
      if (!state.cloudUser) { fail("Sign in to send friend requests."); toast("Sign in to send friend requests."); return; }
      if (!state.account || !state.account.username) { state.friendMsg = { text: "Create your reader profile first.", ok: false }; render(); return; }
      if (!uname) return;
      const now = Date.now();
      if (state.lastFriendRequestAt && now - state.lastFriendRequestAt < 3000) { fail("Please wait a moment before sending another request."); return; }
      state.lastFriendRequestAt = now;
      if (uname.toLowerCase() === String(myUsername() || "").toLowerCase()) { fail("That is your own username. Enter a friend's username."); return; }
      if ((state.blocked || []).some((x) => String(x).toLowerCase() === uname)) { fail("You have blocked @" + uname + "."); return; }
      if ((state.friends || []).some((x) => String(x).toLowerCase() === uname)) { fail("You are already friends with @" + uname + "."); return; }
      if ((state.pendingFriends || []).some((x) => String(x).toLowerCase() === uname)) { fail("You already sent a request to @" + uname + "."); return; }
      state.friendMsg = { text: "Checking if @" + uname + " is a real reader…", ok: true };
      render();
      findRealUser(uname).then((user) => {
        if (!user) {
          state.friendMsg = { text: "User not found. No reader with the username @" + uname + " exists. Check the spelling and try again.", ok: false };
          toast("User not found: @" + uname);
          render();
          return;
        }
        const realName = user.username;
        const realDisplayName = user.name || user.username;
        const low = String(realName).toLowerCase();
        if (low === myUsername()) {
          state.friendMsg = { text: "That is your own username. Enter a friend's username.", ok: false };
          render();
          return;
        }
        if (!state.friends) state.friends = [];
        if (!state.pendingFriends) state.pendingFriends = [];
        if (!state.sentRequests) state.sentRequests = [];
        if (state.friends.some((x) => String(x).toLowerCase() === low)) {
          state.friendMsg = { text: "You are already friends with @" + realName + ".", ok: false };
          render();
          return;
        }
        if (state.pendingFriends.some((x) => String(x).toLowerCase() === low)) {
          state.friendMsg = { text: "You already sent a request to @" + realName + ".", ok: false };
          render();
          return;
        }
        const finishSend = (extra) => {
          state.handledRequests = (state.handledRequests || []).filter((x) => String(x).toLowerCase() !== low);
          state.pendingFriends.push(realName);
          if (!state.sentRequests.some((x) => String(x && x.to ? x.to : x).toLowerCase() === low)) state.sentRequests.push({ to: realName, at: Date.now() });
          if (extra) applySocialState(extra);
          state.friendMsg = { text: "Friend request sent to @" + realName + (realDisplayName && realDisplayName !== realName ? " (" + realDisplayName + ")" : "") + ". They must accept it before you become friends.", ok: true };
          persist("pendingFriends"); persist("sentRequests"); persist("handledRequests");
          toast("Request sent to @" + realName);
          if (typeof pushNotification === "function") pushNotification("Friend request sent to @" + realName);
          if (typeof cloudPush === "function") cloudPush();
          render();
        };
        if (state.cloudUser) {
          socialApi("/request", { username: realName }).then((r) => {
            if (r.error) { state.friendMsg = { text: r.error, ok: false }; render(); return; }
            finishSend(r.data && r.data.state);
          }).catch(() => { state.friendMsg = { text: "Could not send the request. Try again.", ok: false }; render(); });
          return;
        }
        relayAdd("requests", realName, { from: state.account.username, name: state.account.name || state.account.username, at: Date.now() });
        finishSend(null);
      }).catch(() => {
        state.friendMsg = { text: "Could not check that username. Try again.", ok: false };
        render();
      });
    } else if (form.id === "friends-chat-form") {
      e.preventDefault();
      const friend = form.dataset.friend;
      const text = String(form.querySelector('input[name="text"]').value || "").trim();
      if (!text || !friend) return;
      if (!state.chats) state.chats = {};
      if (!state.chats[friend]) state.chats[friend] = [];
      state.chats[friend].push({ mine: true, text, time: new Date().toLocaleTimeString(), pending: true });
      persist("chats");
      form.querySelector('input[name="text"]').value = "";
      render();
      setTimeout(() => { const inp = document.querySelector('#friends-chat-form input[name="text"]'); if (inp) { inp.focus(); try { inp.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} } }, 0);
      if (state.cloudUser) {
        socialApi("/messages", { to: friend, body: text }).then((r) => {
          if (r.error) {
            if (state.chats[friend]) state.chats[friend] = state.chats[friend].filter((m) => !(m.pending && m.text === text));
            persist("chats");
            toast(r.error);
            render();
            return;
          }
          loadChatMessages(friend);
        }).catch(() => { toast("Message not sent. Check your connection and try again."); });
      }
    } else if (form.id === "comment-form" || form.classList.contains("reply-form")) {
      e.preventDefault();
      submitComment(form);
    } else if (form.id === "write-form") {
      e.preventDefault();
      handleWriteSubmit(form);
    } else if (form.id === "signup-form") {
      e.preventDefault();
      handleSignupSubmit(form);
    } else if (form.id === "feedback-form") {
      e.preventDefault();
      handleFeedbackSubmit(form);
    }
  });

  // Toggle inline reply forms on comments.
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("[data-action='toggle-reply']") : null;
    if (!btn) return;
    const comment = btn.closest(".comment");
    const form = comment ? comment.querySelector(".reply-form") : null;
    if (form) form.hidden = !form.hidden;
  });

  document.addEventListener("change", (e) => {
    if (e.target && e.target.name === "profileTheme") {
      const form = e.target.closest("form");
      if (form) updateProfileCardPreview(form);
    }
    if (e.target && e.target.id === "sort-select") {
      const p = parseHash().params;
      p.set("sort", e.target.value);
      go("#/browse?" + p.toString());
    }
          if (e.target && e.target.id === "su-avatar-file") {
      const file = e.target.files && e.target.files[0];
      const form = e.target.closest("form");
      if (!file || !form) return;
      if (!/^image\//.test(file.type)) { toast("Please pick an image file"); e.target.value = ""; return; }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            // keep a resized original for later customisation
            const maxDim = 512;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const ow = Math.round(img.width * scale), oh = Math.round(img.height * scale);
            const oc = document.createElement("canvas");
            oc.width = ow; oc.height = oh;
            oc.getContext("2d").drawImage(img, 0, 0, ow, oh);
            const original = oc.toDataURL("image/jpeg", 0.85);
            const origHidden = form.querySelector('[name="avatarOriginal"]');
            if (origHidden) origHidden.value = original;
            const zoomHidden = form.querySelector('[name="avatarZoom"]');
            const posHidden = form.querySelector('[name="avatarPos"]');
            if (zoomHidden && !zoomHidden.value) zoomHidden.value = "1";
            if (posHidden && !posHidden.value) posHidden.value = "50% 50%";
            form.querySelectorAll(".avatar-choice").forEach((b) => { b.classList.remove("active"); b.setAttribute("aria-pressed", "false"); });
            applyAvatarCrop(form);
            const clearBtn = form.querySelector('[data-action="clear-avatar"]');
            if (clearBtn) clearBtn.hidden = false;
            const cust = form.querySelector("#avatar-customize");
            if (cust) cust.hidden = false;
            toast("Picture ready. Adjust zoom/position, then save.");
          } catch (err) { toast("Could not read that picture"); }
        };
        img.onerror = () => toast("Could not read that picture");
        img.src = reader.result;
      };
      reader.onerror = () => toast("Could not read that picture");
      reader.readAsDataURL(file);
    }
    if (e.target && (e.target.name === "avatarZoom" || e.target.name === "avatarPos")) {
      const form = e.target.closest("form");
      if (form) applyAvatarCrop(form);
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.closest && e.target.closest("#write-form")) updateWritePreview();
    if (e.target.closest && e.target.closest("#signup-form")) {
      const form = e.target.closest("form");
      updateAvatarPreview(form);
      updateProfileCardPreview(form);
    }
  });

  // Spotlight glow follows the pointer on book cards.
  document.addEventListener("pointermove", (e) => {
    const card = e.target && e.target.closest ? e.target.closest(".card") : null;
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
    card.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
  }, { passive: true });

  document.addEventListener("change", (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-action="import-data"]') : null;
    if (el && el.files && el.files.length) { importData(el.files[0]); el.value = ""; return; }
    const gr = e.target && e.target.closest ? e.target.closest('[data-action="import-goodreads"]') : null;
    if (gr && gr.files && gr.files.length) { importGoodreads(gr.files[0]); gr.value = ""; }
    if (e.target && (e.target.id === "read-voice-select" || e.target.id === "ra-voice-select")) {
      state.settings.readVoice = e.target.value;
      persist("settings");
      toast("Voice changed");
      // sync other select
      const other = e.target.id === "read-voice-select" ? document.getElementById("ra-voice-select") : document.getElementById("read-voice-select");
      if (other) other.value = e.target.value;
      // automatic preview
      previewReadVoice();
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "reader-search") {
      clearTimeout(window.__readerSearchTimer);
      window.__readerSearchTimer = setTimeout(() => runReaderSearch(e.target.value), 200);
    }
  });

  // Selection-based highlighting in the reader.
  function hideHlButton() {
    const b = document.getElementById("hl-float-btn");
    if (b) b.remove();
  }
  // Remove the button as soon as the selection is gone or leaves the reader text.
  document.addEventListener("selectionchange", () => {
    const b = document.getElementById("hl-float-btn");
    if (!b) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) { b.remove(); return; }
    const container = sel.getRangeAt(0).commonAncestorContainer;
    const node = container.nodeType === 3 ? container.parentNode : container;
    if (!node || !node.closest || !node.closest(".book-page-inner, .leaf-text")) b.remove();
  });
  document.addEventListener("pointerdown", (e) => {
    if (e.target && e.target.closest && e.target.closest("#hl-float-btn")) return;
    hideHlButton();
  }, true);
  window.addEventListener("scroll", hideHlButton, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideHlButton(); });

  document.addEventListener("mouseup", (e) => {
    if (e.target && e.target.closest && e.target.closest("#hl-float-btn")) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) { hideHlButton(); return; }
    const text = sel.toString().trim();
    if (!text || text.length < 3) { hideHlButton(); return; }
    const range = sel.getRangeAt(0);
    const container = range.commonAncestorContainer;
    const node = container.nodeType === 3 ? container.parentNode : container;
    if (!node || !node.closest || !node.closest(".book-page-inner, .leaf-text")) { hideHlButton(); return; }
    // remove existing floating button
    hideHlButton();
    const rect = range.getBoundingClientRect();
    const btn = document.createElement("button");
    btn.id = "hl-float-btn";
    btn.type = "button";
    btn.className = "btn btn-primary btn-sm";
    btn.textContent = "Highlight";
    btn.style.position = "fixed";
    btn.style.left = Math.max(8, Math.min(window.innerWidth - 96, rect.left + rect.width / 2 - 40)) + "px";
    btn.style.top = Math.max(8, rect.top - 36) + "px";
    btn.style.zIndex = "10000";
    // Keep the selection alive while the button is pressed.
    btn.addEventListener("pointerdown", (ev) => { ev.preventDefault(); });
    btn.addEventListener("mousedown", (ev) => { ev.preventDefault(); });
    btn.addEventListener("click", () => {
      const sid = window.__readerStory;
      if (!sid) return;
      state.highlights = state.highlights || {};
      state.highlights[sid] = state.highlights[sid] || [];
      state.highlights[sid].push({ id: "h" + Date.now(), chapter: window.__readerChapter, text: text.slice(0, 500), note: "", at: Date.now() });
      persist("highlights");
      hideHlButton();
      try { window.getSelection().removeAllRanges(); } catch (err) {}
      toast("Highlighted");
      render();
    });
    document.body.appendChild(btn);
    // auto-remove after a while
    clearTimeout(window.__hlBtnTimer);
    window.__hlBtnTimer = setTimeout(hideHlButton, 6000);
  });

  /* ---------------- Stats widget drag and drop ---------------- */

  let _dragWidget = null;
  let _touchDragActive = false;
  let _mouseDragActive = false;
  let _nativeDragStarted = false;
  function applyWidgetDrop(wid, overTileEl) {
    const list = (state.homeWidgets || []).slice();
    if (list.indexOf(wid) < 0) list.push(wid);
    if (overTileEl && overTileEl.dataset && overTileEl.dataset.widget && overTileEl.dataset.widget !== wid) {
      const from = list.indexOf(wid);
      if (from >= 0) list.splice(from, 1);
      const to = list.indexOf(overTileEl.dataset.widget);
      list.splice(to < 0 ? list.length : to, 0, wid);
    }
    state.homeWidgets = list;
    persist("homeWidgets");
    render();
    toast("Home screen updated");
  }
  // (Removed mousedown preventDefault: it was suppressing the click event on widget buttons in Chrome.)
  document.addEventListener("dragstart", (e) => {
    const tile = e.target && e.target.closest ? e.target.closest("[data-widget-drag]") : null;
    if (!tile) return;
    // Let buttons inside a tile (Add to home, Remove) keep working normally.
    // Do NOT preventDefault here: in Chrome that cancels the following click event.
    if (e.target.closest && e.target.closest("button")) { e.stopPropagation(); return; }
    _nativeDragStarted = true;
    _dragWidget = tile.dataset.widgetDrag;
    tile.classList.add("is-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "copyMove";
      try { e.dataTransfer.setData("text/plain", _dragWidget); } catch (err) {}
    }
  });
  document.addEventListener("dragover", (e) => {
    const zone = e.target && e.target.closest ? e.target.closest("[data-widget-drop]") : null;
    if (!zone || !_dragWidget) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((z) => { if (z !== zone) z.classList.remove("drag-over"); });
    zone.classList.add("drag-over");
  });
  document.addEventListener("dragleave", (e) => {
    const zone = e.target && e.target.closest ? e.target.closest("[data-widget-drop]") : null;
    if (zone && !(e.relatedTarget && zone.contains(e.relatedTarget))) zone.classList.remove("drag-over");
  });
  document.addEventListener("drop", (e) => {
    const zone = e.target && e.target.closest ? e.target.closest("[data-widget-drop]") : null;
    if (!zone || !_dragWidget) return;
    e.preventDefault();
    const wid = _dragWidget;
    const overTile = e.target.closest ? e.target.closest(".home-widget") : null;
    applyWidgetDrop(wid, overTile);
    _dragWidget = null;
  });
  document.addEventListener("dragend", () => {
    _nativeDragStarted = false;
    _dragWidget = null;
    document.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((el) => el.classList.remove("drag-over"));
  });

  /* ---- Touch drag support for stat widgets ---- */
  document.addEventListener("touchstart", (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const tile = e.target && e.target.closest ? e.target.closest("[data-widget-drag]") : null;
    if (!tile) return;
    if (!tile.classList.contains("home-widget")) return;
    _dragWidget = tile.dataset.widgetDrag;
    _touchDragActive = true;
    tile.classList.add("is-dragging");
    // prevent scrolling while dragging
    e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchmove", (e) => {
    if (!_touchDragActive || !_dragWidget) return;
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    e.preventDefault();
    // find drop zone under finger
    const el = document.elementFromPoint(t.clientX, t.clientY);
    const zone = el && el.closest ? el.closest("[data-widget-drop]") : null;
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((z) => { if (z !== zone) z.classList.remove("drag-over"); });
    if (zone) zone.classList.add("drag-over");
  }, { passive: false });
  document.addEventListener("touchend", (e) => {
    if (!_touchDragActive) return;
    const t = e.changedTouches && e.changedTouches[0];
    if (t && _dragWidget) {
      const el = document.elementFromPoint(t.clientX, t.clientY);
      const zone = el && el.closest ? el.closest("[data-widget-drop]") : null;
      if (zone) {
        const overTile = el && el.closest ? el.closest(".home-widget") : null;
        applyWidgetDrop(_dragWidget, overTile);
      }
    }
    _dragWidget = null;
    _touchDragActive = false;
    document.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((el) => el.classList.remove("drag-over"));
  }, { passive: false });
  document.addEventListener("touchcancel", () => {
    _dragWidget = null;
    _touchDragActive = false;
    document.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((el) => el.classList.remove("drag-over"));
  });

  /* ---- Mouse drag fallback for stat widgets (handles cases where native HTML5 drag does not fire) ---- */
  document.addEventListener("mousedown", (e) => {
    if (_nativeDragStarted) return;
    const tile = e.target && e.target.closest ? e.target.closest("[data-widget-drag]") : null;
    if (!tile) return;
    // Don't hijack button clicks.
    if (e.target && e.target.closest && e.target.closest("button") && e.target.closest("button") !== tile) return;
    _mouseDragActive = true;
    _dragWidget = tile.dataset.widgetDrag;
    tile.classList.add("is-dragging");
  });
  document.addEventListener("mousemove", (e) => {
    if (!_mouseDragActive || !_dragWidget) return;
    if (_nativeDragStarted) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const zone = el && el.closest ? el.closest("[data-widget-drop]") : null;
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((z) => { if (z !== zone) z.classList.remove("drag-over"); });
    if (zone) zone.classList.add("drag-over");
  });
  document.addEventListener("mouseup", (e) => {
    if (!_mouseDragActive) return;
    _mouseDragActive = false;
    if (_nativeDragStarted) {
      _dragWidget = null;
      document.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
      document.querySelectorAll("[data-widget-drop].drag-over").forEach((el) => el.classList.remove("drag-over"));
      return;
    }
    if (_dragWidget) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const zone = el && el.closest ? el.closest("[data-widget-drop]") : null;
      if (zone) {
        const overTile = el && el.closest ? el.closest(".home-widget") : null;
        applyWidgetDrop(_dragWidget, overTile);
      }
    }
    _dragWidget = null;
    document.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
    document.querySelectorAll("[data-widget-drop].drag-over").forEach((el) => el.classList.remove("drag-over"));
  });

  /* ---------------- Reading progress ---------------- */

  let lastPct = -1;

  function updateReadingProgress() {
    const route = parseHash();
    if (route.parts[0] !== "read") return;
    const id = route.parts[1];
    const idx = Number(route.parts[2] || 0);
    const bar = document.getElementById("read-progress");
    const pr = state.progress[id];
    if (!bar || !pr || pr.chapter !== idx) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100))) : 100;
    if (pct === lastPct) return;
    lastPct = pct;
    bar.style.width = pct + "%";
    if (pct !== pr.percent) {
      pr.percent = pct;
      pr.at = Date.now();
      persist("progress");
      recordReadingDay();
    }
  }

  window.addEventListener("scroll", updateReadingProgress, { passive: true });
  // A light timer keeps the bar and saved progress correct even if a scroll event is missed.
  setInterval(updateReadingProgress, 400);

  /* ---------------- Router ---------------- */

  let lastReaderKey = null;

  let lastNavKey = null;
  function positionBottomNavPill(animate) {
    const nav = document.querySelector(".bottom-nav");
    if (!nav) return;
    const pill = nav.querySelector(".bottom-nav-pill");
    if (!pill) return;
    // The bubble wraps the active tab, or the Theme button while its panel is open.
    const themeBtn = nav.querySelector('.theme-nav-btn[aria-expanded="true"]');
    const active = themeBtn || nav.querySelector("a.active");
    if (!active || !active.offsetWidth) { pill.style.opacity = "0"; return; }
    const growX = 4;
    const growY = 4;
    // Measure real boxes so the bubble stays centered inside the bar.
    const nr = nav.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    const borderL = nav.clientLeft || 0;
    const borderT = nav.clientTop || 0;
    const w = ar.width + growX * 2;
    const h = Math.min(ar.height + growY * 2, Math.max(ar.height, nav.clientHeight - 6));
    const x = ar.left - nr.left - borderL + nav.scrollLeft - growX;
    const y = ar.top - nr.top - borderT - (h - ar.height) / 2;
    pill.style.opacity = "1";
    pill.style.width = w + "px";
    pill.style.height = h + "px";
    if (!animate) pill.style.transition = "none";
    pill.style.transform = "translate(" + x + "px," + y + "px)";
    if (!animate) { void pill.offsetWidth; pill.style.transition = ""; }
  }
  window.addEventListener("resize", () => positionBottomNavPill(false));
  window.addEventListener("load", () => positionBottomNavPill(false));

  function setActiveNav(page) {
    let nav = page;
    if (page === "story" || page === "read") nav = "";
    if (page === "search" || page === "genres") nav = "browse";
    if (page === "settings" || page === "profile") nav = "account";
    if (page === "chat") nav = "friends";
    if (page === "signup" || page === "account") nav = "account";
    if (page === "friends") nav = "friends";
    if (page === "home" || page === "") nav = "home";
    document.querySelectorAll("[data-nav]").forEach((a) => {
      a.classList.toggle("active", a.dataset.nav === nav);
    });
    const animate = lastNavKey !== null && lastNavKey !== nav;
    lastNavKey = nav;
    // Keep the active item in view on the swipeable phone bar.
    const navBar = document.querySelector(".bottom-nav");
    const activeLink = navBar ? navBar.querySelector("a.active") : null;
    if (navBar && activeLink && navBar.scrollWidth > navBar.clientWidth + 1) {
      const maxLeft = navBar.scrollWidth - navBar.clientWidth;
      const target = activeLink.offsetLeft - (navBar.clientWidth - activeLink.offsetWidth) / 2;
      navBar.scrollTo({ left: Math.max(0, Math.min(target, maxLeft)), behavior: animate ? "smooth" : "auto" });
    }
    requestAnimationFrame(() => positionBottomNavPill(animate));
  }
  document.addEventListener("scroll", (e) => {
    const n = e.target;
    if (n && n.classList && n.classList.contains("bottom-nav")) positionBottomNavPill(false);
  }, true);
  // Drag the floating dock sideways with a mouse or pen too (phones swipe natively).
  (function initDockSwipe() {
    const nav = document.querySelector(".bottom-nav");
    if (!nav) return;
    let down = false, moved = false, startX = 0, startScroll = 0;
    nav.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return;
      if (e.button !== 0 || nav.scrollWidth <= nav.clientWidth + 1) return;
      down = true; moved = false; startX = e.clientX; startScroll = nav.scrollLeft;
    });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 6) return;
      if (!moved) { moved = true; nav.classList.add("dragging"); nav.style.scrollSnapType = "none"; }
      nav.scrollLeft = startScroll - dx;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = () => {
      if (!down) return;
      down = false;
      nav.classList.remove("dragging");
      nav.style.scrollSnapType = "";
      if (moved) { nav.dataset.dragged = "1"; setTimeout(() => { delete nav.dataset.dragged; }, 90); }
      moved = false;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    nav.addEventListener("click", (e) => {
      if (nav.dataset.dragged === "1") { e.preventDefault(); e.stopPropagation(); }
    }, true);
    nav.addEventListener("dragstart", (e) => e.preventDefault());
  })();
  // When the Theme panel opens or closes, slide the bubble onto the Theme tab and keep it in view.
  (function watchThemeBtnBubble() {
    const btn = document.getElementById("site-theme-btn");
    const nav = document.querySelector(".bottom-nav");
    if (!btn || !nav) return;
    const sync = () => {
      const open = btn.getAttribute("aria-expanded") === "true";
      const target = open ? btn : nav.querySelector("a.active");
      positionBottomNavPill(true);
      if (target && nav.scrollWidth > nav.clientWidth + 1) {
        const maxLeft = nav.scrollWidth - nav.clientWidth;
        const wanted = target.offsetLeft - (nav.clientWidth - target.offsetWidth) / 2;
        nav.scrollTo({ left: Math.max(0, Math.min(wanted, maxLeft)), behavior: "smooth" });
      }
    };
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ["aria-expanded"] });
  })();

  // Soft staggered rise-in for cards and sections that are on screen when a page opens.
  function initReveal() {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const vh = window.innerHeight || 900;
    const els = Array.prototype.slice.call(app.querySelectorAll(".card, .genre-tile, .row, .featured, .section-head, .story-hero, .reader-hero, .cta-band, .comments, .chapter-nav, .page-head"));
    els.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (!rect.height || rect.bottom < -10 || rect.top > vh - 24) return;
      const sibs = el.parentNode ? el.parentNode.children : [];
      const idx = Array.prototype.indexOf.call(sibs, el);
      el.style.setProperty("--rv-delay", Math.min(Math.max(idx, 0), 7) * 45 + "ms");
      el.classList.add("rv", "rv-in");
    });
  }

  // Rotate the three hero covers on their own every 6 seconds with a soft fade.
  function startHeroFan() {
    const sets = window.__heroSets || [];
    if (sets.length < 2) return;
    let i = window.__heroIdx || 0;
    window.__heroFanTimer = setInterval(() => {
      const fan = document.querySelector(".hero-fan");
      if (!fan || document.body.dataset.page !== "home") {
        clearInterval(window.__heroFanTimer);
        window.__heroFanTimer = null;
        return;
      }
      i = (i + 1) % sets.length;
      window.__heroIdx = i;
      fan.classList.add("fan-swap");
      setTimeout(() => {
        const f = document.querySelector(".hero-fan");
        if (!f) return;
        f.innerHTML = sets[i].map((s) => coverHTML(s, "cover-plain", true)).join("");
        f.classList.remove("fan-swap");
        f.classList.add("fan-in");
        setTimeout(() => { if (f) f.classList.remove("fan-in"); }, 650);
      }, 420);
    }, 6000);
  }

  function applyView(html, page, title) {
    // Keep the AI chat panel out of #app while replacing the page HTML.
    const __aiPanel = document.getElementById("ai-chat-panel");
    if (__aiPanel && app.contains(__aiPanel)) {
      __aiPanel.classList.remove("ai-chat-page");
      __aiPanel.hidden = true;
      document.body.appendChild(__aiPanel);
    }
    app.innerHTML = html;
    if (page === "ask") {
      const mount = document.getElementById("ask-chat-mount");
      if (__aiPanel && mount) {
        __aiPanel.hidden = false;
        __aiPanel.classList.add("ai-chat-page");
        mount.appendChild(__aiPanel);
        const aiLog = document.getElementById("ai-chat-log");
        if (aiLog && !aiLog.childElementCount) {
          const fabEl = document.getElementById("ai-chat-fab");
          if (fabEl) setTimeout(function () { try { fabEl.click(); } catch (e) {} }, 40);
        } else if (aiLog) {
          aiLog.scrollTop = aiLog.scrollHeight;
        }
      }
    }
    if (page === "education" || page === "study") {
      const info = window.__catalogInfo || {};
      if (!info.eduLoadedOnce) {
        setTimeout(() => {
          try {
            ensureEducationLoaded(() => {
              const p0 = parseHash().parts[0] || "";
              if (p0 === "education" || p0 === "study") { skipScrollReset = true; render(); }
            });
          } catch (e) {}
        }, 40);
      }
    }
    if (page === "browse") {
      setTimeout(() => {
        try {
          const gp = parseHash().params.get("genre") || "";
          if (gp && window.__genreFiles && window.__genreFiles[gp] && window.__genrePending && window.__genrePending(gp)) {
            ensureGenreLoaded(gp, () => {
              const cur = parseHash();
              if ((cur.parts[0] || "") === "browse" && (cur.params.get("genre") || "") === gp) { skipScrollReset = true; render(); }
            });
          } else if (gp && window.__catalogInfo && !(allStories().some((s) => s.genre === gp))) {
            try {
              window.__loadMoreBooks(window.__catalogInfo.extraTotal, () => {
                const cur = parseHash();
                if ((cur.parts[0] || "") === "browse" && (cur.params.get("genre") || "") === gp) { skipScrollReset = true; render(); }
              });
            } catch (e) {}
          }
        } catch (e) {}
      }, 40);
    }
    const chatLog = document.getElementById("chat-log");
    if (chatLog) { setTimeout(() => { chatLog.scrollTop = chatLog.scrollHeight; }, 0); }
    const staleHl = document.getElementById("hl-float-btn");
    if (staleHl) staleHl.remove();
    updateAccountNav();
    updatePipButtons();
    setActiveNav(page);
    if (page === "read") { paginateBook(); renderReaderPage(); startFloatTimer(); setTimeout(loadReaderIllustrations, 0); } else { stopFloatTimer(true); }
    document.body.dataset.page = page;
    document.title = title;
    if (page === "browse" && location.hash.indexOf("#/search") === 0) {
      const sp = document.querySelector("#browse-form input[name='q']");
      if (sp) setTimeout(() => { try { sp.focus({ preventScroll: true }); } catch (e) {} }, 60);
    }
    if (page === "write") updateWritePreview();
    if (page === "signup") {
      if (draftLoc) restoreLocUI();
      const form = document.getElementById("signup-form");
      if (form) { updateAvatarPreview(form); updateProfileCardPreview(form); }
    }
    if (window.__friendsPoll) { clearInterval(window.__friendsPoll); window.__friendsPoll = null; }
    if (page === "friends") {
      const cw = parseHash().params.get("chat") || "";
      if (cw && state.cloudUser && typeof loadChatMessages === "function") setTimeout(() => { loadChatMessages(cw, { silent: true }); }, 200);
      window.__friendsPoll = setInterval(() => {
        const cur = parseHash();
        if ((cur.parts[0] || "") !== "friends") { clearInterval(window.__friendsPoll); window.__friendsPoll = null; return; }
        if (!state.cloudUser) return;
        const chat = cur.params.get("chat") || "";
        if (chat) loadChatMessages(chat, { silent: true });
        syncFriendRequests();
      }, 8000);
    }
    if (page === "read") {
      const rparts = location.hash.replace(/^#\/?/, "").split("/");
      const s = findStory(rparts[1]);
      setTimeout(() => applyReaderCoverGlow(s), 80);
    }
    if (window.__heroFanTimer) { clearInterval(window.__heroFanTimer); window.__heroFanTimer = null; }
    if (page === "home" && document.querySelector(".hero-fan")) startHeroFan();
    initReveal();
    const ae = document.activeElement;
    const tag = ae && ae.tagName ? ae.tagName.toLowerCase() : "";
    if (tag !== "input" && tag !== "textarea" && tag !== "select") {
      try { app.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function viewEducation(params) {
    location.replace("#/home");
    return "";
    const subject = params.get("subject") || "";
    const info = window.__catalogInfo || { eduLoading: false };
    const all = allStories().filter((s) => s.genre === "Education" && (((s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl || (s.chapters && s.chapters.some((c) => c.body && c.body.trim())))));
    let list = all;
    if (cls) list = list.filter((s) => (s.tags || []).indexOf(cls) >= 0);
    if (subject) list = list.filter((s) => (s.tags || []).indexOf(subject.toLowerCase()) >= 0);
    list = list.slice().sort((a, b) => (b.reads || 0) - (a.reads || 0));
    const classes = ["class 6", "class 7", "class 8", "class 9", "class 10", "class 11", "class 12", "college & exams"];
    const subjects = ["Mathematics", "Physics", "Chemistry", "Biology", "Science", "Social Science", "History", "Geography", "English", "Hindi", "Economics", "Computer Science", "Commerce"];
    const urlFor = (over) => {
      const p = new URLSearchParams();
      const next = Object.assign({ class: cls, subject: subject, n: params.get("n") || "" }, over);
      Object.keys(next).forEach((k) => { if (next[k]) p.set(k, next[k]); });
      const qs = p.toString();
      return "#/education" + (qs ? "?" + qs : "");
    };
    const pageSize = 30;
    const requested = Number(params.get("n"));
    const shown = Math.min(list.length, Number.isFinite(requested) && requested > 0 ? Math.max(pageSize, requested) : pageSize);
    const eduLoading = !!(info.eduLoading || !info.eduLoadedOnce);
    return `<div class="container education-page">
      <div class="edu-hero">
        <p class="eyebrow">Study & reference</p>
        <h1>Education books for every class</h1>
        <p class="page-sub">NCERT, CBSE and other school textbooks, plus college and exam reference books. Pick a class or a subject to narrow the list.</p>
      </div>
      <div class="edu-filters">
        <div class="edu-filter-row"><span class="edu-filter-label">Class</span><div class="chips">
          <a class="chip ${!cls ? "active" : ""}" href="${urlFor({ class: "" })}${!cls ? "" : ""}">All classes</a>
          ${classes.map((c) => `<a class="chip ${cls === c ? "active" : ""}" href="${urlFor({ class: cls === c ? "" : c })}">${c === "college & exams" ? "College & exams" : "Class " + c.replace("class ", "")}</a>`).join("")}
        </div></div>
        <div class="edu-filter-row"><span class="edu-filter-label">Subject</span><div class="chips">
          <a class="chip ${!subject ? "active" : ""}" href="${urlFor({ subject: "" })}">All subjects</a>
          ${subjects.map((s) => `<a class="chip ${subject.toLowerCase() === s.toLowerCase() ? "active" : ""}" href="${urlFor({ subject: subject.toLowerCase() === s.toLowerCase() ? "" : s })}">${esc(s)}</a>`).join("")}
        </div></div>
      </div>
      <div class="results-bar">
        <p class="results-count">${eduLoading ? "Loading study books… " : ""}<strong>${list.length}</strong> ${list.length === 1 ? "book" : "books"}${cls ? ` for <strong>${esc(cls === "college & exams" ? "college & exams" : "Class " + cls.replace("class ", ""))}</strong>` : ""}${subject ? ` in <strong>${esc(subject)}</strong>` : ""}</p>
      </div>
      ${list.length
        ? `<div class="grid">${list.slice(0, shown).map((s) => cardHTML(s)).join("")}</div>
        ${shown < list.length ? `<div class="load-more-wrap"><a class="btn btn-ghost" href="${urlFor({ n: Math.min(list.length, shown + pageSize) })}${cls || subject ? "" : ""}">Load more (${list.length - shown} remaining)</a></div>` : ""}`
        : `<div class="empty"><h3>${eduLoading ? "Loading study books…" : "No books here yet"}</h3><p>${eduLoading ? "The study books are loading now. This takes a few seconds." : "Try another class or subject."}</p></div>`}
      <div class="spacer-56"></div>
    </div>`;
  }

  function viewAsk() {
    return `<div class="container ask-page">
      <div class="page-head ask-head">
        <p class="eyebrow">Ask Inkwell</p>
        <h1>Your book assistant</h1>
        <p class="muted">Ask about any book, author or genre. The main AI model answers first. If it is busy, a free model answers instead.</p>
      </div>
      <div id="ask-chat-mount" class="ask-chat-mount"></div>
    </div>`;
  }

  function viewAnalytics() {
    const stories = allStories();
    const totalWords = stories.reduce((n, s) => n + ((window.WORD_COUNTS && window.WORD_COUNTS[s.id]) || s.wordCount || (s.chapters || []).reduce((a, c) => a + words(c.body || ""), 0)), 0);
    const totalReads = stories.reduce((n, s) => n + (s.reads || 0), 0);
    const totalVotes = stories.reduce((n, s) => n + (s.votes || 0), 0);
    const genres = GENRES.length;
    const completed = stories.filter((s) => s.complete).length;
    const ongoing = stories.length - completed;
    const avgWords = Math.round(totalWords / Math.max(1, stories.length));
    const acc = state.account;
    const saved = state.saved || [];
    const progress = state.progress || {};
    const readingList = Object.keys(progress).map((id) => ({ id, p: progress[id] })).filter((x) => findStory(x.id));
    const voted = Object.keys(state.votes || {}).filter((k) => state.votes[k]);
    const commentsCount = Object.keys(state.comments || {}).reduce((n, k) => n + (state.comments[k] || []).length, 0);
    const feedbackCount = (state.feedback || []).length;

    return `<div class="container">
      <div class="page-head">
        <h1>Your data (this browser)</h1>
        <p class="page-sub">A live view of your Inkwell library and your own reading data. All data stays in this browser.</p>
      </div>

      <section class="story-section">
        <h2>Library at a glance</h2>
        <div class="stats">
          <div class="stat"><strong>${fmt(stories.length)}</strong><span>Stories</span></div>
          <div class="stat"><strong>${fmt(totalReads)}</strong><span>Total reads</span></div>
          <div class="stat"><strong>${fmt(totalVotes)}</strong><span>Total votes</span></div>
          <div class="stat"><strong>${fmt(totalWords)}</strong><span>Total words</span></div>
          <div class="stat"><strong>${genres}</strong><span>Genres</span></div>
          <div class="stat"><strong>${completed}</strong><span>Complete</span></div>
          <div class="stat"><strong>${ongoing}</strong><span>Ongoing</span></div>
          <div class="stat"><strong>${fmt(avgWords)}</strong><span>Avg words / story</span></div>
        </div>
      </section>

      <section class="story-section">
        <h2>Stories by genre</h2>
        <div class="genre-grid">
          ${GENRES.filter((g) => stories.some((s) => s.genre === g)).map((g) => {
            const n = stories.filter((s) => s.genre === g).length;
            const m = GENRE_META[g] || GENRE_META.Fantasy;
            const reads = stories.filter((s) => s.genre === g).reduce((a, s) => a + (s.reads || 0), 0);
            return `<a class="genre-tile" href="#/browse?genre=${encodeURIComponent(g)}" style="--g-bg:${m.bg};--g-fg:${m.fg}"><span class="genre-icon">${m.icon}</span><span class="genre-name">${esc(g)}</span><span class="genre-count">${n} stories · ${fmt(reads)} reads</span><span class="genre-arrow">${ICON.arrowRight}</span></a>`;
          }).join("")}
        </div>
      </section>

      <section class="story-section">
        <h2>Top 10 most read</h2>
        <div class="toc">
          ${stories.slice().sort((a, b) => b.reads - a.reads).slice(0, 10).map((s, i) => `<a class="toc-item" href="#/story/${s.id}"><span class="toc-num">${i + 1}</span><span class="toc-title">${esc(s.title)} <span class="muted">by ${esc(s.author.name)}</span></span><span class="toc-words">${fmt(s.reads)} reads</span>${ICON.arrowRight}</a>`).join("")}
        </div>
      </section>

      <section class="story-section">
        <h2>Your data</h2>
        ${acc ? `<p><strong>Name:</strong> ${esc(acc.name || "")}</p>
        <p><strong>Email:</strong> ${esc(acc.email || "")}</p>
        <p><strong>Location:</strong> ${esc([acc.city, acc.country].filter(Boolean).join(", ") || "—")}</p>
        <p><strong>Joined:</strong> ${esc(acc.joinedAt || "—")}</p>
        <p><strong>Favourite genres:</strong> ${esc((acc.genres || []).join(", ") || "—")}</p>
        <p><strong>Currently reading:</strong> ${esc(acc.currentlyReading || "—")}</p>` : `<p class="muted">No account yet. <a href="#/signup">Create one</a> to track your data.</p>`}
        <div class="stats mt-16">
          <div class="stat"><strong>${saved.length}</strong><span>Saved books</span></div>
          <div class="stat"><strong>${readingList.length}</strong><span>In progress</span></div>
          <div class="stat"><strong>${voted.length}</strong><span>Votes cast</span></div>
          <div class="stat"><strong>${commentsCount}</strong><span>Your comments</span></div>
          <div class="stat"><strong>${feedbackCount}</strong><span>Feedback sent</span></div>
        </div>
      </section>

      ${readingList.length ? `<section class="story-section">
        <h2>Your reading progress</h2>
        <div class="toc">
          ${readingList.map((x) => {
            const s = findStory(x.id);
            return `<a class="toc-item" href="#/read/${x.id}/${x.p.chapter || 0}"><span class="toc-num">${(x.p.chapter || 0) + 1}</span><span class="toc-title">${esc(s.title)}</span><span class="toc-words">${x.p.percent || 0}%</span>${ICON.arrowRight}</a>`;
          }).join("")}
        </div>
      </section>` : ""}

      <section class="story-section">
        <h2>Reading over time (last 14 days)</h2>
        <div class="reading-chart-wrap">
          <div class="reading-chart" id="reading-chart">
            ${(() => {
              const days = [];
              const today = new Date();
              let max = 1;
              for (let i = 13; i >= 0; i--) {
                const d = new Date(today); d.setDate(today.getDate() - i);
                const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
                const mins = (state.readingMinutes || {})[key] || 0;
                if (mins > max) max = mins;
                days.push({ label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), mins });
              }
              return days.map((d) => {
                const h = Math.max(2, Math.round((d.mins / max) * 100));
                return `<div class="bar" style="height:${h}%"><span class="bar-label">${d.label}</span></div>`;
              }).join("");
            })()}
          </div>
        </div>
        <p class="muted" style="margin-top:22px">Minutes read per day, from your reading sessions in this browser.</p>
      </section>

      ${saved.length ? `<section class="story-section">
        <h2>Your saved books</h2>
        <div class="grid">${saved.map(findStory).filter(Boolean).map((s) => cardHTML(s)).join("")}</div>
      </section>` : ""}
    </div>`;
  }

  const TOUR_STEPS = [
    { title: "Welcome to Inkwell", text: "Save stories to your library, track reading progress, and drop bookmarks as you read. Everything stays in this browser.", route: "#/home" },
    { title: "Browse stories", text: "Open Browse to find a story. Click any card to open its page, then tap Read to start reading.", route: "#/browse" },
    { title: "Save & collect", text: "On a story page, tap + Collection to group books into a reading list. Your saved books and collections live in Library.", route: "#/story/pride-prejudice" },
    { title: "Your library", text: "Library keeps your saved books, progress, and collections in one place.", route: "#/library" },
    { title: "Make it yours", text: "Open the Theme button in the bottom bar to switch light or dark mode, pick a colour kit, and tune glow, motion, fonts and more.", route: "#/home" },
    { title: "Daily reading goal", text: "Set a daily or weekly reading goal in Settings to track your progress on the home page.", route: "#/home" }
  ];
  let tourIndex = 0;
  function showTour() {
    if (document.getElementById("tour-overlay")) return;
    tourIndex = 0;
    const overlay = document.createElement("div");
    overlay.id = "tour-overlay";
    overlay.className = "tour-overlay";
    document.body.appendChild(overlay);
    const step = TOUR_STEPS[tourIndex];
    const page = parseHash().parts[0] || "home";
    if (step && step.route && page === "home") location.hash = step.route;
    setTimeout(() => renderTourStep(overlay), 400);
  }
  function renderTourStep(overlay) {
    const step = TOUR_STEPS[tourIndex];
    const dots = TOUR_STEPS.map((_, i) => `<span class="dot ${i === tourIndex ? "active" : ""}"></span>`).join("");
    const pct = Math.round(((tourIndex + 1) / TOUR_STEPS.length) * 100);
    overlay.innerHTML = `<div class="tour-card">
      <span class="tour-badge">Welcome · ${tourIndex + 1}/${TOUR_STEPS.length}</span>
      <h3>${esc(step.title)}</h3>
      <p>${esc(step.text)}</p>
      <div class="tour-progress"><span style="width:${pct}%"></span></div>
      <div class="tour-steps">${dots}</div>
      <div class="tour-actions">
        <button type="button" class="btn btn-ghost btn-sm tour-skip" data-action="tour-skip">Skip</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="tour-next">${tourIndex === TOUR_STEPS.length - 1 ? "Done" : "Next →"}</button>
      </div>
    </div>`;
    // Attach direct handlers so the buttons work even if delegated dispatch misses.
    const skipBtn = overlay.querySelector("[data-action='tour-skip']");
    const nextBtn = overlay.querySelector("[data-action='tour-next']");
    if (skipBtn) skipBtn.addEventListener("click", (e) => { e.preventDefault(); closeTour(); });
    if (nextBtn) nextBtn.addEventListener("click", (e) => {
      e.preventDefault();
      tourIndex++;
      const o = document.getElementById("tour-overlay");
      if (tourIndex >= TOUR_STEPS.length) closeTour();
      else {
        const step = TOUR_STEPS[tourIndex];
        if (step && step.route) location.hash = step.route;
        if (o) setTimeout(() => renderTourStep(o), 400);
      }
    });
  }
  function closeTour() {
    const o = document.getElementById("tour-overlay");
    if (o) o.remove();
    try { localStorage.setItem("inkwell:tourSeen", "1"); } catch (e) {}
  }

  let skipScrollReset = false;
  function loadReaderIllustrations() {
    const sec = document.getElementById("reader-illustrations");
    const grid = document.getElementById("illustrations-grid");
    if (!sec || !grid) return;
    const gid = sec.dataset.gid;
    if (!gid) { sec.remove(); return; }
    const cacheKey = "ill:" + gid;
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null"); } catch (e) {}
    const show = (imgs) => {
      if (!imgs || !imgs.length) { sec.remove(); return; }
      grid.innerHTML = imgs.map((i) => `<figure class="ill-figure"><img src="${esc(i.url)}" alt="${esc(i.alt || "")}" loading="lazy"><figcaption>${esc(i.alt || "")}</figcaption></figure>`).join("");
    };
    if (cached) { show(cached); return; }
    fetch("/api/book-images?gid=" + encodeURIComponent(gid))
      .then((r) => r.json())
      .then((d) => {
        const imgs = (d && d.images) || [];
        try { sessionStorage.setItem(cacheKey, JSON.stringify(imgs)); } catch (e) {}
        show(imgs);
      })
      .catch(() => { sec.remove(); });
  }

  function render() {
    try {
    const route = parseHash();
    const rawPage = route.parts[0] || "home";
    // Old or shared links for these pages land on the real page instead of a dead end.
    const ROUTE_ALIASES = { search: "browse", genres: "browse", settings: "account", profile: "account", chat: "friends", assistant: "ask", ai: "ask", bookmarks: "library" };
    if (rawPage === "search" && !route.params.get("q") && route.parts.length > 1) {
      route.params.set("q", decodeURIComponent(route.parts.slice(1).join(" ")));
    }
    const page = ROUTE_ALIASES[rawPage] || rawPage;
    const isSearch = rawPage === "search";
    document.body.classList.toggle("in-reader", page === "read");
    document.body.classList.toggle("in-browse", page === "browse");
    document.body.classList.toggle("ask-open", page === "ask");
    if (page === "read") { try { closeSiteThemePanel(); } catch (e) {} }
    let html = "";
    let pageNotFound = false;

    if (page === "home") html = viewHome();
    else if (page === "browse") html = viewBrowse(route.params);
    else if (page === "story") html = viewStory(route.parts[1]);
    else if (page === "read") {
      const key = (route.parts[1] || "") + ":" + (route.parts[2] || "0");
      if (lastReaderKey !== null && lastReaderKey !== key) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      lastReaderKey = key;
      lastPct = -1;
      html = viewReader(route.parts[1], route.parts[2] || 0);
    }
    else if (page === "write") html = viewWrite(route.params);
    else if (page === "library") html = viewLibrary(route.params);
    else if (page === "signup") html = viewSignup(route.params);
    else if (page === "signin") html = viewSignIn();
    else if (page === "account") html = viewAccount();
    else if (page === "stats") html = viewStats();
    else if (page === "admin") html = viewAdmin();
    else if (page === "feedback") html = viewFeedback(route.params);
    else if (page === "education" || page === "study") html = viewEducation(route.params);
    else if (page === "ask") html = viewAsk();
    else if (page === "friends") { html = viewFriends(route.params); setTimeout(() => { try { syncFriendRequests(); } catch (e) {} }, 0); }
    else if (page === "analytics") html = viewAnalytics();
    else if (page === "year") html = viewYearInReview();
    else { html = viewNotFound("That page doesn't exist.", "Page not found"); pageNotFound = true; }

    if (skipScrollReset) {
      skipScrollReset = false;
    } else if (page !== "read") {
      lastReaderKey = null;
      lastPct = -1;
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }

    if (page !== "signup") { draftLoc = null; locRequest++; }

    // page title
    let title = "Inkwell — read stories you can't put down";
    if (page === "browse") title = (isSearch ? "Search" : "Browse stories") + " — Inkwell";
    else if (page === "year") title = "Your year in review — Inkwell";
    else if (page === "admin") title = "Admin — Inkwell";
    else if (page === "library") title = "Your library — Inkwell";
    else if (page === "signup") title = (state.account && route.params.get("edit") ? "Edit your details" : "Create your account") + " — Inkwell";
    else if (page === "signin") title = (state.cloudUser ? "Your account" : "Sign in") + " — Inkwell";
    else if (page === "account") title = "Your account — Inkwell";
    else if (page === "stats") title = "Your stats — Inkwell";
    else if (page === "feedback") title = "Feedback — Inkwell";
    else if (page === "education" || page === "study") title = "Education & reference books — Inkwell";
    else if (page === "friends") title = "Friends — Inkwell";
    else if (page === "ask") title = "Ask Inkwell — AI assistant";
    else if (page === "analytics") title = "Your data (this browser) — Inkwell";
    else if (page === "write") title = (route.params.get("story") ? "Add a chapter" : "Write a story") + " — Inkwell";
    else if (page === "story") {
      const s = findStory(route.parts[1]);
      if (s) title = s.title + " by " + s.author.name + " — Inkwell";
    } else if (page === "read") {
      const s = findStory(route.parts[1]);
      if (s) {
        const idx = Number(route.parts[2] || 0);
        const ch = s.chapters[idx];
        if (ch) {
          const genericSingle = s.chapters.length === 1 && /^chapter\s*1$/i.test(String(ch.title || "").trim());
          title = genericSingle ? s.title + " — Inkwell" : ch.title + " — " + s.title + " — Inkwell";
        }
      }
    }

    if (pageNotFound) title = "Page not found — Inkwell";

    const prevPage = document.body.dataset.page || "";
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canTransition = !!document.startViewTransition && !document.hidden && !reduce && prevPage && prevPage !== page && page !== "read" && prevPage !== "read";
    if (canTransition) {
      const run = () => applyView(html, page, title);
      try {
        const vt = document.startViewTransition(run);
        if (vt) {
          if (vt.ready && vt.ready.catch) vt.ready.catch(() => {});
          if (vt.updateCallbackDone && vt.updateCallbackDone.catch) vt.updateCallbackDone.catch(() => {});
          if (vt.finished && vt.finished.catch) vt.finished.catch(() => {});
        }
      } catch (e) {
        applyView(html, page, title);
      }
    } else {
      applyView(html, page, title);
    }
    } catch (err) {
      console.error("Render error:", err);
      const app = document.getElementById("app");
      if (app) app.innerHTML = `<div class="container"><div class="empty"><h3>Something went wrong.</h3><p>We hit an error rendering this page. <a href="#/home">Go home</a> or try refreshing.</p><pre style="white-space:pre-wrap;font-size:12px;color:var(--muted)">${esc(String(err && err.message || err))}</pre></div></div>`;
    }
  }

  // cursor page-turn in the reader: grab a page and bend it in 3D
  (function () {
    let drag = null;
    let suppressClick = false;

    function setupDragLeaf(delta) {
      const spread = document.getElementById("book-spread");
      if (!spread) return null;
      const cur = window.__readerPage || 0;
      const target = drag && drag.target != null ? drag.target : cur;
      const frontHTML = delta > 0 ? leafPageHTML(cur + 1) : leafPageHTML(target + 1);
      const backHTML = delta > 0 ? leafPageHTML(target) : leafPageHTML(cur);
      const leaf = makePageLeaf(delta, frontHTML, backHTML);
      leaf.classList.remove("leaf-next", "leaf-prev");
      leaf.classList.add("leaf-drag");
      leaf.style.transform = delta > 0 ? "rotateY(0deg)" : "rotateY(-180deg)";
      spread.appendChild(leaf);
      spread.classList.add("is-turning");
      if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch (err) {} }
      return leaf;
    }

    function paintDrag(leaf, delta, progress) {
      const e = Math.max(0, Math.min(1, progress));
      const angle = delta > 0 ? -180 * e : -180 * (1 - e);
      const lift = Math.sin(Math.PI * e);
      // bend the sheet: it dips away from the viewer mid-turn and twists slightly
      const skew = (delta > 0 ? -1 : 1) * lift * 2.8;
      const bulge = lift * 22;
      leaf.style.transform = "rotateY(" + angle.toFixed(2) + "deg) translateZ(" + bulge.toFixed(1) + "px) skewY(" + skew.toFixed(2) + "deg)";
      // Use an overlay for shading, not filter: filter flattens the 3D faces and mirrors the text.
      leaf.style.setProperty("--dim", (0.16 * lift).toFixed(3));
      leaf.style.setProperty("--bend", lift.toFixed(3));
    }

    function finishDrag(commit) {
      if (!drag) return;
      const d = drag;
      drag = null;
      document.body.classList.remove("is-turning-page");
      if (!d.leaf) return;
      const leaf = d.leaf;
      const spread = document.getElementById("book-spread");
      leaf.style.transition = "transform .64s cubic-bezier(.32, .72, .24, 1)";
      if (commit) {
        window.__turning = true;
        leaf.style.transform = d.delta > 0 ? "rotateY(-180deg) translateZ(0px)" : "rotateY(0deg) translateZ(0px)";
        leaf.style.setProperty("--dim", "0.1");
        leaf.style.setProperty("--bend", "0");
        const target = d.target;
        setTimeout(() => { swapReaderSpread(target); }, 320);
        setTimeout(() => { leaf.style.transition = ""; endReaderTurn(leaf, spread); }, 700);
      } else {
        leaf.style.transform = d.delta > 0 ? "rotateY(0deg) translateZ(0px)" : "rotateY(-180deg) translateZ(0px)";
        leaf.style.setProperty("--dim", "0");
        leaf.style.setProperty("--bend", "0");
        setTimeout(() => { endReaderTurn(leaf, spread); }, 660);
      }
    }

    document.addEventListener("mousedown", (e) => {
      if (!location.hash.startsWith("#/read/") || window.__turning) return;
      if (e.button !== 0) return;
      const page = e.target && e.target.closest ? e.target.closest(".book-page") : null;
      if (!page) { drag = null; return; }
      const sel = window.getSelection() ? window.getSelection().toString() : "";
      if (sel && sel.trim()) return;
      drag = {
        x: e.clientX, y: e.clientY,
        side: page.classList.contains("book-page-right") ? "right" : "left",
        sel: sel, leaf: null, active: false, target: null, delta: 1, progress: 0,
        rect: page.getBoundingClientRect()
      };
    });

    document.addEventListener("mousemove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < 10 || Math.abs(dy) > Math.abs(dx)) return;
        const sel = window.getSelection() ? window.getSelection().toString() : "";
        if (sel && sel !== drag.sel) { drag = null; return; }
        const pages = window.__readerPages || [];
        const cur = window.__readerPage || 0;
        let target = null, delta = 1;
        if (drag.side === "right" && dx < 0) {
          target = cur + 2;
          if (target >= pages.length) target = pages.length - (pages.length % 2 === 0 ? 2 : 1);
          if (target < 0) target = 0;
          delta = 1;
        } else if (drag.side === "left" && dx > 0) {
          target = cur - 2;
          if (target < 0) target = 0;
          delta = -1;
        }
        if (target === null || target === cur) { drag = null; return; }
        drag.delta = delta;
        drag.target = target;
        drag.leaf = setupDragLeaf(delta);
        if (!drag.leaf) { drag = null; return; }
        drag.active = true;
        document.body.classList.add("is-turning-page");
      }
      if (!drag.active || !drag.leaf) return;
      // keep the page clean: drop any text selection the browser started before the drag
      if (window.getSelection && window.getSelection().rangeCount) { try { window.getSelection().removeAllRanges(); } catch (err) {} }
      const w = Math.max(160, drag.rect.width);
      let progress = drag.delta > 0 ? (drag.x - e.clientX) / (w * 0.9) : (e.clientX - drag.x) / (w * 0.9);
      progress = Math.max(0, Math.min(1, progress));
      drag.progress = progress;
      paintDrag(drag.leaf, drag.delta, progress);
    });

    document.addEventListener("mouseup", (e) => {
      if (!drag) return;
      if (!drag.active) { drag = null; return; }
      suppressClick = true;
      const dy = e.clientY - drag.y;
      const commit = (drag.progress || 0) > 0.2 && Math.abs(dy) < 140;
      finishDrag(commit);
      setTimeout(() => { suppressClick = false; }, 60);
    });

    // click on the outer page margin turns the page (next or previous)
    document.addEventListener("click", (e) => {
      if (!location.hash.startsWith("#/read/")) return;
      if (suppressClick) { suppressClick = false; return; }
      const sel = window.getSelection();
      if (sel && sel.toString().trim()) return;
      const page = e.target && e.target.closest ? e.target.closest(".book-page") : null;
      if (!page || window.__turning) return;
      const rect = page.getBoundingClientRect();
      const frac = (e.clientX - rect.left) / rect.width;
      if (page.classList.contains("book-page-left") && frac < 0.2) turnReaderPage(-1);
      else if (page.classList.contains("book-page-right") && frac > 0.8) turnReaderPage(1);
    });
    // never select text while a page is turning
    document.addEventListener("selectstart", (e) => {
      if (window.__turning || document.body.classList.contains("is-turning-page")) e.preventDefault();
    });
    // touch swipe
    let touchStart = null;
    document.addEventListener("touchstart", (e) => {
      if (!location.hash.startsWith("#/read/")) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const spread = document.getElementById("book-spread");
      if (!spread || !spread.contains(t.target)) return;
      touchStart = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    document.addEventListener("touchend", (e) => {
      if (!touchStart) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) { touchStart = null; return; }
      const dx = t.clientX - touchStart.x;
      const dy = t.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 40 && !window.__turning) {
        if (dx < 0) turnReaderPage(1); else turnReaderPage(-1);
      }
    }, { passive: true });
  })();

  // keyboard page-turn in the reader
  window.addEventListener("keydown", (e) => {
    if (!location.hash.startsWith("#/read/")) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) { e.preventDefault(); const btn = document.querySelector('[data-action="save"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "B")) { e.preventDefault(); const btn = document.querySelector('[data-action="bookmark-position"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "f" || e.key === "F")) { e.preventDefault(); const btn = document.querySelector('[data-action="toggle-focus"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "r" || e.key === "R")) { e.preventDefault(); const btn = document.querySelector('[data-action="read-aloud"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "o" || e.key === "O")) { e.preventDefault(); const btn = document.getElementById("options-btn"); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "c" || e.key === "C")) { e.preventDefault(); const btn = document.querySelector('[data-action="copy-reader-link"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "p" || e.key === "P")) { e.preventDefault(); const btn = document.querySelector('[data-action="pip-widget"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "h" || e.key === "H")) { e.preventDefault(); const btn = document.querySelector('[data-action="toggle-highlights"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "v" || e.key === "V")) { e.preventDefault(); const btn = document.querySelector('[data-action="toggle-read-aloud-panel"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "+" || e.key === "=")) { e.preventDefault(); const btn = document.querySelector('[data-action="font-inc"]'); if (btn) btn.click(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "-" || e.key === "_")) { e.preventDefault(); const btn = document.querySelector('[data-action="font-dec"]'); if (btn) btn.click(); return; }
    if (e.key === "Escape") { closeReaderOptions(); return; }
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "ArrowLeft") { turnReaderPage(-1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { turnReaderPage(1); e.preventDefault(); }
    else if (e.key === "b" || e.key === "B") { const btn = document.querySelector('[data-action="bookmark-position"]'); if (btn) { btn.click(); e.preventDefault(); } }
    else if (e.key === "f" || e.key === "F") { const btn = document.querySelector('[data-action="toggle-focus"]'); if (btn) { btn.click(); e.preventDefault(); } }
    else if (e.key === "n" || e.key === "N") { const btn = document.querySelector('.chapter-nav a[data-chapter-nav="next"]'); if (btn) { btn.click(); e.preventDefault(); } }
    else if (e.key === "p" || e.key === "P") { const btn = document.querySelector('.chapter-nav a[data-chapter-nav="prev"]'); if (btn) { btn.click(); e.preventDefault(); } }
    else if (e.key === "/") { const inp = document.getElementById("reader-search"); if (inp) { inp.focus(); e.preventDefault(); } }
  });

  // Command palette (Ctrl/Cmd+K)
  function openCmdPalette() {
    const pal = document.getElementById("cmd-palette");
    if (!pal) return;
    pal.hidden = false;
    const input = document.getElementById("cmd-palette-input");
    if (input) { input.value = ""; input.focus(); }
    renderCmdPalette("", 0);
  }
  function closeCmdPalette() {
    const pal = document.getElementById("cmd-palette");
    if (pal) pal.hidden = true;
  }
  function renderCmdPalette(q, activeIdx) {
    const list = document.getElementById("cmd-palette-list");
    if (!list) return;
    const navItems = [
      { label: "Home", hint: "#/home", action: () => { location.hash = "#/home"; } },
      { label: "Browse", hint: "#/browse", action: () => { location.hash = "#/browse"; } },
      { label: "Library", hint: "#/library", action: () => { location.hash = "#/library"; } },
      { label: "Stats", hint: "#/stats", action: () => { location.hash = "#/stats"; } },
      { label: "Year in Review", hint: "#/year", action: () => { location.hash = "#/year"; } },
      { label: "Account", hint: "#/signin", action: () => { location.hash = "#/signin"; } },
      { label: "Ask Inkwell (AI)", hint: "#/ask", action: () => { location.hash = "#/ask"; } },
      { label: "Education & reference books", hint: "#/education", action: () => { location.hash = "#/education"; } },
      { label: "Friends", hint: "#/friends", action: () => { location.hash = "#/friends"; } },
      { label: "My data", hint: "#/analytics", action: () => { location.hash = "#/analytics"; } },
      { label: "Feedback", hint: "#/feedback", action: () => { location.hash = "#/feedback"; } },
      { label: "Settings", hint: "#/settings", action: () => { location.hash = "#/settings"; } },
    ];
    const ql = q.trim().toLowerCase();
    let items = navItems.filter((it) => !ql || it.label.toLowerCase().indexOf(ql) >= 0);
    // No page name matched: offer a full catalog search for what was typed.
    if (!items.length && ql) {
      items = [{ label: "Search for “" + q.trim() + "”", hint: "#/search", action: () => { location.hash = "#/search?q=" + encodeURIComponent(q.trim()); } }];
    }
    // Search titles/authors if query is long enough
    if (ql.length >= 2) {
      const matches = allStories().filter((s) => {
        const hay = (s.title + " " + (s.author && s.author.name || "") + " " + (s.tags || []).join(" ") + " " + (s.genre || "")).toLowerCase();
        return hay.indexOf(ql) >= 0;
      }).slice(0, 8);
      matches.forEach((s) => {
        items.push({ label: s.title, hint: s.author && s.author.name || "", action: () => { location.hash = "#/story/" + s.id; } });
      });
    }
    list.innerHTML = items.map((it, i) =>
      `<li class="${i === activeIdx ? "active" : ""}" data-idx="${i}">${esc(it.label)}<span class="cmd-hint">${esc(it.hint)}</span></li>`
    ).join("") || `<li class="muted">No results</li>`;
    list.__cmdItems = items;
  }
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
      e.preventDefault();
      const pal = document.getElementById("cmd-palette");
      if (pal && !pal.hidden) closeCmdPalette(); else openCmdPalette();
    }
  });
  document.addEventListener("click", (e) => {
    const pal = document.getElementById("cmd-palette");
    if (!pal || pal.hidden) return;
    if (e.target && (e.target.classList.contains("cmd-palette-backdrop") || e.target.id === "cmd-palette")) closeCmdPalette();
  });
  document.addEventListener("input", (e) => {
    const input = e.target;
    if (!input || input.id !== "cmd-palette-input") return;
    renderCmdPalette(input.value, 0);
  });
  document.addEventListener("keydown", (e) => {
    const pal = document.getElementById("cmd-palette");
    if (!pal || pal.hidden) return;
    const input = document.getElementById("cmd-palette-input");
    const list = document.getElementById("cmd-palette-list");
    const items = (list && list.__cmdItems) || [];
    if (e.key === "Escape") { e.preventDefault(); closeCmdPalette(); return; }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const cur = list.querySelector("li.active");
      let idx = cur ? Number(cur.dataset.idx) + 1 : 0;
      if (idx >= items.length) idx = 0;
      renderCmdPalette(input.value, idx);
      const el = list.querySelector('li[data-idx="' + idx + '"]');
      if (el) el.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const cur = list.querySelector("li.active");
      let idx = cur ? Number(cur.dataset.idx) - 1 : items.length - 1;
      if (idx < 0) idx = items.length - 1;
      renderCmdPalette(input.value, idx);
      const el = list.querySelector('li[data-idx="' + idx + '"]');
      if (el) el.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const cur = list.querySelector("li.active");
      const idx = cur ? Number(cur.dataset.idx) : 0;
      const item = items[idx];
      if (item && item.action) { closeCmdPalette(); item.action(); }
    }
  });
  document.addEventListener("click", (e) => {
    const li = e.target && e.target.closest ? e.target.closest("#cmd-palette-list li") : null;
    if (!li) return;
    const pal = document.getElementById("cmd-palette");
    if (!pal || pal.hidden) return;
    const idx = Number(li.dataset.idx);
    const list = document.getElementById("cmd-palette-list");
    const items = (list && list.__cmdItems) || [];
    const item = items[idx];
    if (item && item.action) { closeCmdPalette(); item.action(); }
  });

  // Close reader dropdown on outside click / Escape, and after a menu item is used.
  document.addEventListener("click", (e) => {
    document.querySelectorAll(".reader-dropdown-menu").forEach((m) => {
      if (m.hidden) return;
      const dd = m.closest(".reader-dropdown");
      const item = e.target && e.target.closest ? e.target.closest(".reader-dropdown-menu button, .reader-dropdown-menu [data-action]") : null;
      if (item && m.contains(item)) {
        m.hidden = true;
        const btn = dd ? dd.querySelector('[data-action="toggle-reader-menu"]') : null;
        if (btn) btn.setAttribute("aria-expanded", "false");
        return;
      }
      if (dd && dd.contains(e.target)) return;
      m.hidden = true;
      const btn = dd ? dd.querySelector('[data-action="toggle-reader-menu"]') : null;
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  });
  document.addEventListener("click", (e) => {
    ["highlights-panel", "read-aloud-panel"].forEach((id) => {
      const panel = document.getElementById(id);
      if (!panel || panel.hidden) return;
      const action = id === "highlights-panel" ? "toggle-highlights" : "toggle-read-aloud";
      const btn = document.querySelector('[data-action="' + action + '"]');
      if (e.target && ((btn && btn.contains(e.target)) || panel.contains(e.target))) return;
      panel.hidden = true;
    });
  });
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("reader-options");
    if (!panel || panel.hidden) return;
    const btn = document.getElementById("options-btn");
    if (e.target && ((btn && btn.contains(e.target)) || panel.contains(e.target))) return;
    panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".reader-dropdown-menu").forEach((m) => {
        if (!m.hidden) {
          m.hidden = true;
          const dd = m.closest(".reader-dropdown");
          const btn = dd ? dd.querySelector('[data-action="toggle-reader-menu"]') : null;
          if (btn) btn.setAttribute("aria-expanded", "false");
        }
      });
    }
  });

  // Search autocomplete (header)
  // Reader find-in-chapter keyboard shortcuts.
  document.addEventListener("keydown", (e) => {
    const inp = document.getElementById("reader-search");
    if (!inp || document.activeElement !== inp) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const btn = document.querySelector('[data-action="' + (e.shiftKey ? "search-prev" : "search-next") + '"]');
      if (btn) btn.click();
    } else if (e.key === "Escape") {
      inp.value = "";
      const btn = document.querySelector('[data-action="search-clear"]');
      if (btn) btn.click();
      inp.blur();
    }
  });
  document.addEventListener("input", (e) => {
    const input = e.target;
    if (!input || input.name !== "q" || !input.closest || !input.closest(".header-search")) return;
    if (window.__acTimer) clearTimeout(window.__acTimer);
    window.__acTimer = setTimeout(() => showSearchAutocomplete(input), 120);
  });
  document.addEventListener("focusin", (e) => {
    const input = e.target;
    if (input && input.name === "q" && input.closest && input.closest(".header-search")) showSearchAutocomplete(input);
  });
  document.addEventListener("focusin", (e) => {
    const inp = e.target;
    if (inp && inp.name === "text" && inp.closest && inp.closest("#friends-chat-form")) {
      setTimeout(() => { try { inp.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} }, 300);
    }
  });
  document.addEventListener("click", (e) => {
    const ac = document.getElementById("search-ac");
    if (!ac) return;
    if (e.target && (e.target.closest && e.target.closest(".header-search"))) return;
    ac.remove();
  });
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("site-theme-panel");
    if (!panel || panel.hidden) return;
    const btn = document.getElementById("site-theme-btn");
    if (e.target && ((btn && btn.contains(e.target)) || panel.contains(e.target))) return;
    panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("notif-panel");
    if (!panel || panel.hidden) return;
    const bell = document.getElementById("notif-bell");
    if (e.target && ((bell && bell.contains(e.target)) || panel.contains(e.target))) return;
    panel.hidden = true;
  });
  document.addEventListener("click", (e) => {
    const panel = document.getElementById("ai-chat-panel");
    if (!panel || panel.hidden) return;
    if (panel.classList.contains("ai-chat-page")) return;
    const fab = document.getElementById("ai-chat-fab");
    if (e.target && ((fab && fab.contains(e.target)) || panel.contains(e.target))) return;
    panel.hidden = true;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const panel = document.getElementById("ai-chat-panel");
    if (panel && !panel.hidden && !panel.classList.contains("ai-chat-page")) { panel.hidden = true; e.preventDefault(); }
  });
  document.addEventListener("keydown", (e) => {
    const input = e.target;
    if (!input || input.name !== "q" || !input.closest || !input.closest(".header-search")) return;
    const ac = document.getElementById("search-ac");
    if (!ac) return;
    const items = Array.from(ac.querySelectorAll(".search-ac-item"));
    if (!items.length) return;
    const active = ac.querySelector(".search-ac-item.active");
    let idx = active ? items.indexOf(active) : -1;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      idx = (idx + 1) % items.length;
      items.forEach((it, i) => it.classList.toggle("active", i === idx));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      idx = (idx - 1 + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle("active", i === idx));
    } else if (e.key === "Enter") {
      if (active) { e.preventDefault(); active.click(); }
    } else if (e.key === "Escape") {
      ac.remove();
    }
  });
  document.addEventListener("click", (e) => {
    const ac = document.getElementById("search-ac");
    if (ac && !e.target.closest(".header-search")) ac.remove();
  });

  // (highlights and notes removed)

  window.addEventListener("hashchange", () => {
    const r = parseHash();
    if ((r.parts[0] || "") !== "read" && window.__readingTimer) {
      clearInterval(window.__readingTimer);
      window.__readingTimer = null;
    }
    // Stop read-aloud when leaving the reader.
    if (window.__speaking || window.__cloudSpeaking) {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      window.__cloudSpeaking = false;
      window.__speaking = false;
      if (window.__cloudAbort) { try { window.__cloudAbort.abort(); } catch (e) {} }
      if (window.__cloudAudio) { try { window.__cloudAudio.pause(); window.__cloudAudio.src = ""; } catch (e) {} }
      window.__cloudAbort = null;
      window.__cloudAudio = null;
      document.body.classList.remove("read-aloud-focus");
      clearReadHighlight();
    }
    editingHighlight = null;
    render();
  });

  applySiteTheme();
  applySiteMode();
  window.addEventListener("offline", () => toast("You are offline. Downloaded books still work."));
  window.addEventListener("online", () => toast("Back online."));
  // Reader auto-hide chrome: hide bar after 3s idle; tap/move reveals.
  (function setupReaderAutoHide() {
    let timer = null;
    function reveal() {
      const r = document.querySelector(".reader");
      if (r) r.classList.remove("chromes-hidden");
      if (timer) clearTimeout(timer);
      if (document.body.classList.contains("in-reader")) {
        timer = setTimeout(() => {
          const rr = document.querySelector(".reader");
          if (rr && document.body.classList.contains("in-reader")) rr.classList.add("chromes-hidden");
        }, 3000);
      }
    }
    function resetTimer() { reveal(); }
    ["mousemove", "touchstart", "keydown", "scroll"].forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    document.addEventListener("click", (e) => {
      const r = document.querySelector(".reader");
      if (r && r.classList.contains("chromes-hidden") && e.target.closest(".reader")) {
        r.classList.remove("chromes-hidden");
        resetTimer();
      }
    });
    // Re-arm on route change.
    window.addEventListener("hashchange", () => { setTimeout(reveal, 50); });
  })();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js?v=217").catch(() => {});
  }
  // PWA install prompt (Android/Chrome/Edge) plus a clear iOS Safari hint.
  function showInstallButtons(show) {
    ["nav-install-btn", "footer-install-btn"].forEach((bid) => { const b = document.getElementById(bid); if (b) b.hidden = !show; });
  }
  function isStandaloneApp() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    showInstallButtons(true);
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    showInstallButtons(false);
    toast("InkWell app installed");
  });
  const iosDevice = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isStandaloneApp() && iosDevice) showInstallButtons(true);
  window.__deferredDone = false;
  if (!location.hash) location.hash = "#/home";
  render();
  // Load the large book batches after first paint, then refresh the current page.
  window.__deferredDone = false;
  const DEFERRED_DATA = [
    { src: "js/data-catalog-0.js", key: "CATALOG_BOOKS_0" },
    { src: "js/data-catalog-1.js", key: "CATALOG_BOOKS_1" },
    { src: "js/data-catalog-2.js", key: "CATALOG_BOOKS_2" },
    { src: "js/data-catalog-3.js", key: "CATALOG_BOOKS_3" },
    { src: "js/data-catalog-4.js", key: "CATALOG_BOOKS_4" },
    { src: "js/data-catalog-5.js", key: "CATALOG_BOOKS_5" },
    { src: "js/data-catalog-6.js", key: "CATALOG_BOOKS_6" },
    { src: "js/data-catalog-7.js", key: "CATALOG_BOOKS_7" },
    { src: "js/data-catalog-8.js", key: "CATALOG_BOOKS_8" },
    { src: "js/data-catalog-9.js", key: "CATALOG_BOOKS_9" },
    { src: "js/data-catalog-10.js", key: "CATALOG_BOOKS_10" },
    { src: "js/data-catalog-11.js", key: "CATALOG_BOOKS_11" },
    { src: "js/data-catalog-12.js", key: "CATALOG_BOOKS_12" },
    { src: "js/data-catalog-13.js", key: "CATALOG_BOOKS_13" },
    { src: "js/data-catalog-14.js", key: "CATALOG_BOOKS_14" },
    { src: "js/data-catalog-15.js", key: "CATALOG_BOOKS_15" },
    { src: "js/data-catalog-16.js", key: "CATALOG_BOOKS_16" },
    { src: "js/data-catalog-17.js", key: "CATALOG_BOOKS_17" },
    { src: "js/data-catalog-18.js", key: "CATALOG_BOOKS_18" },
    { src: "js/data-catalog-19.js", key: "CATALOG_BOOKS_19" },
    { src: "js/data-catalog-20.js", key: "CATALOG_BOOKS_20" },
    { src: "js/data-catalog-21.js", key: "CATALOG_BOOKS_21" },
    { src: "js/data-catalog-OL-30.js", key: "CATALOG_BOOKS_OL_30" },
    { src: "js/data-catalog-OL-31.js", key: "CATALOG_BOOKS_OL_31" },
    { src: "js/data-catalog-OL-32.js", key: "CATALOG_BOOKS_OL_32" },
    { src: "js/data-catalog-OL-33.js", key: "CATALOG_BOOKS_OL_33" },
    { src: "js/data-catalog-OL-34.js", key: "CATALOG_BOOKS_OL_34" },
    { src: "js/data-catalog-OL-35.js", key: "CATALOG_BOOKS_OL_35" },
    { src: "js/data-catalog-OL-36.js", key: "CATALOG_BOOKS_OL_36" },
    { src: "js/data-catalog-OL-37.js", key: "CATALOG_BOOKS_OL_37" },
    { src: "js/data-catalog-OL-38.js", key: "CATALOG_BOOKS_OL_38" },
    { src: "js/data-catalog-OL-39.js", key: "CATALOG_BOOKS_OL_39" },
    { src: "js/data-catalog-OL-40.js", key: "CATALOG_BOOKS_OL_40" },
    { src: "js/data-catalog-OL-41.js", key: "CATALOG_BOOKS_OL_41" },
    { src: "js/data-catalog-OL-42.js", key: "CATALOG_BOOKS_OL_42" },
    { src: "js/data-catalog-OL-43.js", key: "CATALOG_BOOKS_OL_43" },
    { src: "js/data-catalog-OL-44.js", key: "CATALOG_BOOKS_OL_44" },
    { src: "js/data-catalog-OL-45.js", key: "CATALOG_BOOKS_OL_45" },
    { src: "js/data-catalog-OL-46.js", key: "CATALOG_BOOKS_OL_46" },
    { src: "js/data-catalog-OL-47.js", key: "CATALOG_BOOKS_OL_47" },
    { src: "js/data-catalog-OL-48.js", key: "CATALOG_BOOKS_OL_48" },
    { src: "js/data-catalog-OL-49.js", key: "CATALOG_BOOKS_OL_49" },
    { src: "js/data-catalog-OL-50.js", key: "CATALOG_BOOKS_OL_50" },
    { src: "js/data-catalog-OL-51.js", key: "CATALOG_BOOKS_OL_51" },
    { src: "js/data-catalog-OL-52.js", key: "CATALOG_BOOKS_OL_52" },
    { src: "js/data-catalog-OL-53.js", key: "CATALOG_BOOKS_OL_53" },
    { src: "js/data-catalog-OL-54.js", key: "CATALOG_BOOKS_OL_54" },
    { src: "js/data-more-books-5.js", key: "MORE_REAL_STORIES_5" },
    { src: "js/data-more-books-6.js", key: "MORE_REAL_STORIES_6" },
    { src: "js/data-more-books-7.js", key: "MORE_REAL_STORIES_7" },
    { src: "js/data-more-books-8.js", key: "MORE_REAL_STORIES_8" },
    { src: "js/data-more-books-9.js", key: "MORE_REAL_STORIES_9" },
    { src: "js/data-more-books-10.js", key: "MORE_REAL_STORIES_10" },
    { src: "js/data-more-books-11.js", key: "MORE_REAL_STORIES_11" },
    { src: "js/data-more-books-12.js", key: "MORE_REAL_STORIES_12" },
    { src: "js/data-more-books-13.js", key: "MORE_REAL_STORIES_13" },
    { src: "js/data-more-books-14.js", key: "MORE_REAL_STORIES_14" },
    { src: "js/data-more-books-15.js", key: "MORE_REAL_STORIES_15" },
    { src: "js/data-more-books-16.js", key: "MORE_REAL_STORIES_16" },
    { src: "js/data-more-books-17.js", key: "MORE_REAL_STORIES_17" },
    { src: "js/data-more-books-18.js", key: "MORE_REAL_STORIES_18" },
    { src: "js/data-more-books-19.js", key: "MORE_REAL_STORIES_19" },
    { src: "js/data-more-books-20.js", key: "MORE_REAL_STORIES_20" },
    { src: "js/data-more-books-21.js", key: "MORE_REAL_STORIES_21" },
    { src: "js/data-more-books-22.js", key: "MORE_REAL_STORIES_22" },
    { src: "js/data-more-books-23.js", key: "MORE_REAL_STORIES_23" },
    { src: "js/data-more-books-24.js", key: "MORE_REAL_STORIES_24" },
    { src: "js/data-more-books-25.js", key: "MORE_REAL_STORIES_25" },
    { src: "js/data-more-books-26.js", key: "MORE_REAL_STORIES_26" },
    { src: "js/data-more-books-27.js", key: "MORE_REAL_STORIES_27" },
    { src: "js/data-more-books-28.js", key: "MORE_REAL_STORIES_28" },
    { src: "js/data-more-books-29.js", key: "MORE_REAL_STORIES_29" },
    { src: "js/data-more-books-30.js", key: "MORE_REAL_STORIES_30" },
    { src: "js/data-more-books-31.js", key: "MORE_REAL_STORIES_31" },
    { src: "js/data-more-books-32.js", key: "MORE_REAL_STORIES_32" },
    { src: "js/data-more-books-33.js", key: "MORE_REAL_STORIES_33" },
  ];
  // Extra 120k books (Internet Archive + Gutenberg) stay off the phone until the
  // reader asks for them on the Browse page.
  const GENRE_FILES = { "Dark Romance": "DRM", "Humor": "HUM", "Teen Fiction": "TEE", "Thriller": "THR", "Horror": "HOR", "Mystery": "MYS", "Fantasy": "FAN", "Historical Fiction": "HIS", "Psychological Thriller": "PST", "Gaming": "GAM", "Stocks & Money": "STK", "Daily Life": "DAY" };
  const GENRE_COUNTS = { DRM: 3, HUM: 4, TEE: 3, THR: 4, HOR: 4, MYS: 1, FAN: 1, HIS: 2, PST: 3, GAM: 6, STK: 4, DAY: 4 };
  window.__genreFiles = GENRE_FILES;
  const __genreItems = {};
  Object.keys(GENRE_FILES).forEach((g) => {
    const p = GENRE_FILES[g];
    __genreItems[g] = [];
    for (let n = 1; n <= GENRE_COUNTS[p]; n++) __genreItems[g].push({ src: "js/data-catalog-" + p + "-" + n + ".js", key: "CATALOG_BOOKS_" + p + "_" + n });
  });
  const EXTRA_DATA = [];
  // New genre books come first, so "Load more books" adds them first.
  Object.keys(__genreItems).forEach((g) => __genreItems[g].forEach((i) => EXTRA_DATA.push(i)));
  for (let __ia = 1; __ia <= 33; __ia++) EXTRA_DATA.push({ src: "js/data-catalog-IA2-" + __ia + ".js", key: "CATALOG_BOOKS_IA2_" + __ia });
  for (let __pg = 1; __pg <= 16; __pg++) EXTRA_DATA.push({ src: "js/data-catalog-PG2-" + __pg + ".js", key: "CATALOG_BOOKS_PG2_" + __pg });
  for (let __edu = 1; __edu <= 11; __edu++) EXTRA_DATA.push({ src: "js/data-catalog-EDU-" + __edu + ".js", key: "CATALOG_BOOKS_EDU_" + __edu });
  for (let __edu2 = 100; __edu2 <= 112; __edu2++) EXTRA_DATA.push({ src: "js/data-catalog-EDU-" + __edu2 + ".js", key: "CATALOG_BOOKS_EDU_" + __edu2 });
  window.__catalogInfo = { extraLoaded: 0, extraTotal: EXTRA_DATA.length, loading: false, eduLoading: false };
  window.__genrePending = function (g) { const l = __genreItems[g]; return !!(l && l.some((i) => !i.__loaded)); };
  function loadItems(items, onAllDone) {
    let left = items.length, finished = false;
    if (!left) { if (onAllDone) onAllDone(); return; }
    const one = () => {
      if (--left > 0 || finished) return;
      finished = true;
      window.__catalogInfo.extraLoaded = EXTRA_DATA.filter((i) => i.__loaded).length;
      if (onAllDone) onAllDone();
    };
    items.forEach((item) => {
      item.__loaded = true;
      if (Array.isArray(window[item.key])) { ingestStories(window[item.key]); one(); return; }
      const sc = document.createElement("script");
      sc.src = item.src + "?v=" + ASSET_VERSION;
      sc.async = true;
      sc.onload = () => { ingestStories(window[item.key]); one(); };
      sc.onerror = () => { one(); };
      document.head.appendChild(sc);
    });
  }
  // Load extra batches only when asked (Browse page button).
  function loadExtraBooks(count, cb) {
    const info = window.__catalogInfo;
    if (!info || info.loading || info.eduLoading) return;
    const batch = EXTRA_DATA.filter((i) => !i.__loaded).slice(0, count || 2);
    if (!batch.length) { if (cb) cb(); return; }
    info.loading = true;
    loadItems(batch, () => {
      info.loading = false;
      window.__deferredDone = true;
      if (cb) cb(); else refreshAfterDeferred(true);
    });
  }
  window.__loadMoreBooks = loadExtraBooks;
  // Load one genre's books the first time the reader opens that category.
  const __genreLoading = {};
  function ensureGenreLoaded(genre, cb) {
    const list = __genreItems[genre];
    const info = window.__catalogInfo;
    if (!list || !info) { if (cb) cb(); return; }
    const batch = list.filter((i) => !i.__loaded);
    if (!batch.length) { if (cb) cb(); return; }
    if (__genreLoading[genre]) return;
    __genreLoading[genre] = true;
    loadItems(batch, () => {
      delete __genreLoading[genre];
      window.__deferredDone = true;
      if (cb) cb(); else refreshAfterDeferred(true);
    });
  }
  window.__loadGenre = ensureGenreLoaded;
  // Education books load by themselves when the Study section opens.
  function ensureEducationLoaded(cb) {
    const info = window.__catalogInfo;
    if (!info) return;
    const batch = EXTRA_DATA.filter((i) => /^js\/data-catalog-EDU-/.test(i.src) && !i.__loaded);
    if (!batch.length) { info.eduLoading = false; info.eduLoadedOnce = true; if (cb) cb(); return; }
    if (info.eduLoading) return;
    info.eduLoading = true;
    loadItems(batch, () => {
      info.eduLoading = false;
      info.eduLoadedOnce = true;
      window.__deferredDone = true;
      if (cb) cb(); else refreshAfterDeferred(true);
    });
  }
  window.__loadEducation = ensureEducationLoaded;
  let __refreshTimer = null;
  function refreshAfterDeferred(immediate) {
    if (__refreshTimer) { clearTimeout(__refreshTimer); __refreshTimer = null; }
    const run = () => {
      const p = (parseHash().parts[0] || "home");
      if (p === "read") {
        if (!document.querySelector(".reader")) { skipScrollReset = true; render(); }
        return;
      }
      if (p === "story") {
        if (!document.querySelector(".reader")) { skipScrollReset = true; render(); }
        return;
      }
      // Do not re-render from background catalog loads; this causes flicker.
      // Pages re-render when their own data finishes loading.
      if (["home", "browse", "library", "stats", "year"].includes(p) && window.__deferredDone) {
        skipScrollReset = true;
        render();
      }
      // Education never re-renders from background loads.
      // (Its loader calls render when finished.)
    };
    const safeRun = () => { if (!document.hidden) run(); };
    if (immediate) safeRun();
    else __refreshTimer = setTimeout(safeRun, 900);
  }
  // Load deferred book batches with limited concurrency for smoother, faster loads.
  let __deferredCursor = 0;
  let __deferredInFlight = 0;
  const __DEFERRED_CONCURRENCY = 8;
  let __deferredFinished = false;
  function pumpDeferred() {
    while (__deferredInFlight < __DEFERRED_CONCURRENCY && __deferredCursor < DEFERRED_DATA.length) {
      const idx = __deferredCursor++;
      const item = DEFERRED_DATA[idx];
      __deferredInFlight++;
      if (Array.isArray(window[item.key])) {
        if (ingestStories(window[item.key])) refreshAfterDeferred();
        __deferredInFlight--;
        if (__deferredCursor >= DEFERRED_DATA.length && __deferredInFlight === 0 && !__deferredFinished) {
          __deferredFinished = true;
          window.__deferredDone = true;
          refreshAfterDeferred(true);
        }
        continue;
      }
      const sc = document.createElement("script");
      sc.src = item.src + "?v=" + ASSET_VERSION;
      sc.async = true;
      sc.onload = () => {
        if (ingestStories(window[item.key])) refreshAfterDeferred();
        __deferredInFlight--;
        if (__deferredCursor >= DEFERRED_DATA.length && __deferredInFlight === 0 && !__deferredFinished) {
          __deferredFinished = true;
          window.__deferredDone = true;
          refreshAfterDeferred(true);
        } else {
          // Yield to the browser between batches so pages stay smooth on slower devices.
          setTimeout(pumpDeferred, 40);
        }
      };
      sc.onerror = () => {
        // Missing/blocked batch: skip it at once so it never stalls the rest.
        __deferredInFlight--;
        if (__deferredCursor >= DEFERRED_DATA.length && __deferredInFlight === 0 && !__deferredFinished) {
          __deferredFinished = true;
          window.__deferredDone = true;
          refreshAfterDeferred(true);
        } else {
          setTimeout(pumpDeferred, 20);
        }
      };
      document.head.appendChild(sc);
    }
  }
  // AI chat widget logic.
  (function setupAiChat() {
    const fab = document.getElementById("ai-chat-fab");
    const panel = document.getElementById("ai-chat-panel");
    if (!fab || !panel) return;
    const log = document.getElementById("ai-chat-log");
    const form = document.getElementById("ai-chat-form");
    const history = [];
    let lastPicks = [], lastPool = [], lastBook = null;
    // Unsupervised preference learning from behavior and chat.
    const PREF_KEY = "inkwell-ai-prefs";
    function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch (e) { return {}; } }
    function savePrefs(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {} }
    function bumpPref(kind, key, delta) {
      if (!key) return;
      const p = loadPrefs();
      p[kind] = p[kind] || {};
      p[kind][key] = (p[kind][key] || 0) + (delta || 1);
      savePrefs(p);
    }
    function topKeys(kind, n) {
      const p = loadPrefs();
      const o = p[kind] || {};
      return Object.keys(o).sort((a, b) => (o[b] || 0) - (o[a] || 0)).slice(0, n || 3);
    }
    const savedMsgs = JSON.parse(localStorage.getItem("inkwell-ai-chat") || "[]");
    // Restore conversation context so the AI remembers earlier turns.
    savedMsgs.slice(-14).forEach((m) => history.push({ role: m.who === "bot" ? "assistant" : "user", content: String(m.text || "") }));
    function persistChat() {
      const items = Array.from(log.querySelectorAll(".ai-chat-msg")).map((d) => ({ who: d.classList.contains("bot") ? "bot" : "user", text: d.dataset.raw || d.textContent }));
      try { localStorage.setItem("inkwell-ai-chat", JSON.stringify(items.slice(-40))); } catch (e) {}
    }
    function escMd(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
    function renderMd(text) {
      let t = escMd(text);
      // bold **text**
      t = t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      // italic *text*
      t = t.replace(/(^|\s)\*(?!\s)([^*]+?)\*(?=\s|$)/g, "$1<em>$2</em>");
      // images ![alt](url)
      t = t.replace(/!\[([^\]]*)\]\((https?:[^)]+)\)/g, (m, alt, url) => "<img src=\"" + url + "\" alt=\"" + alt + "\" loading=\"lazy\" style=\"max-width:100%;border-radius:12px;margin-top:6px;display:block\" onerror=\"this.style.display='none'\">" );
      // links [label](url) — only safe schemes
      t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, label, url) => {
        url = String(url).trim();
        if (/^(https?:|#\/)/.test(url)) return "<a href=\"" + url + "\" target=\"_blank\" rel=\"noopener\">" + label + "</a>";
        return label;
      });
      // newlines
      t = t.replace(/\n/g, "<br>");
      return t;
    }
    function addMsg(text, who) {
      const div = document.createElement("div");
      div.className = "ai-chat-msg " + who;
      div.dataset.raw = String(text == null ? "" : text);
      if (who === "bot") div.innerHTML = renderMd(text);
      else div.textContent = text;
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
      persistChat();
      return div;
    }
    // Restore previous conversation.
    if (savedMsgs.length) {
      savedMsgs.forEach((m) => addMsg(m.text, m.who));
    }
    const cancelBtn = document.getElementById("ai-chat-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", () => { if (aiAbort) aiAbort.abort(); });
    fab.addEventListener("click", () => { if ((parseHash().parts[0] || "") !== "ask") go("#/ask"); panel.hidden = false; setTimeout(() => { const inp = form.querySelector('input[name="q"]'); if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) {} } }, 50); if (!panel.hidden && !log.childElementCount) { addMsg("Hi! I'm Inkwell's book assistant. I know about every book here. Ask me to recommend a book, find an author, or suggest something for your mood.", "bot"); const chips = document.createElement("div"); chips.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;padding:4px 0"; ["Recommend a mystery", "Short books for beginners", "Books like Dracula", "Top authors", "Romance picks", "Something funny"].forEach((c) => { const b = document.createElement("button"); b.type = "button"; b.textContent = c; b.style.cssText = "padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:12px;cursor:pointer"; b.addEventListener("click", () => { const inp = form.querySelector('input[name="q"]'); inp.value = c; form.requestSubmit(); }); chips.appendChild(b); }); log.appendChild(chips); log.scrollTop = log.scrollHeight; } });
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-action='close-ai-chat']");
      if (t) { if ((parseHash().parts[0] || "") === "ask") go("#/home"); else panel.hidden = true; }
      const c = e.target.closest("[data-action='clear-ai-chat']");
      if (c) { log.innerHTML = ""; try { localStorage.removeItem("inkwell-ai-chat"); } catch (e) {} history.length = 0; addMsg("Chat cleared. Ask me anything about books.", "bot"); }
    });
    log.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (a && a.getAttribute("href") && a.getAttribute("href").indexOf("#/story/") === 0) {
        setTimeout(() => { panel.hidden = true; }, 100);
      }
    });
    // Build a focused catalog context for a question.
    function catalogContext(q) {
      const stories = allStories();
      const total = stories.length;
      const genres = {};
      stories.forEach((s) => { const g = s.genre || "Other"; genres[g] = (genres[g] || 0) + 1; });
      const genreList = Object.keys(genres).sort((a,b) => genres[b]-genres[a]).slice(0, 8).map((g) => g + " (" + genres[g] + ")").join(", ");
      const ql = q.toLowerCase();
      const words = ql.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      const matches = stories.filter((s) => {
        const t = (s.title || "").toLowerCase();
        const a = (s.author && s.author.name ? s.author.name : "").toLowerCase();
        const g = (s.genre || "").toLowerCase();
        const d = (s.desc || "").toLowerCase();
        return words.some((w) => t.includes(w) || a.includes(w) || g.includes(w) || d.includes(w));
      }).slice(0, 20).map((s) => s.title + " by " + (s.author && s.author.name ? s.author.name : "Unknown") + " [" + (s.genre || "") + "]" + (s.desc ? " - " + String(s.desc).slice(0, 150) : ""));
      const topAuthors = {};
      stories.forEach((s) => { const a = s.author && s.author.name ? s.author.name : ""; if (a) topAuthors[a] = (topAuthors[a] || 0) + 1; });
      const authorList = Object.keys(topAuthors).sort((a,b) => topAuthors[b]-topAuthors[a]).slice(0, 8).join(", ");
      // A small rotating sample so the bot can suggest variety.
      const sample = stories.slice(Math.floor(Math.random() * Math.max(1, stories.length - 6)), Math.floor(Math.random() * Math.max(1, stories.length - 6)) + 6).slice(0, 6).map((s) => s.title + " by " + (s.author && s.author.name ? s.author.name : "Unknown"));
      return "Library has " + total + " books. Genres: " + genreList + ". Top authors: " + authorList + ".\nRelevant books:\n" + (matches.length ? matches.join("\n") : "(none matched; use general knowledge)") + "\nOther books you could suggest: " + sample.join(", ");
    }
    // Catalog-grounded answers. Every title comes from the real library.
    function aiStories() {
      return (typeof allStories === "function" ? allStories() : []).filter((s) => s && s.id && s.title && !s.mine);
    }
    function aiAuthor(s) { return (s.author && s.author.name) ? s.author.name : "Unknown"; }
    function aiCurrentBook() {
      try {
        const p = parseHash();
        if (p.parts[0] === "read" || p.parts[0] === "story") return findStory(p.parts[1]) || null;
      } catch (e) {}
      return null;
    }
    function aiFindByTitle(stories, phrase) {
      const p = String(phrase || "").trim().toLowerCase().replace(/^["'“]+|["'”?.!]+$/g, "");
      if (!p) return null;
      // Try exact match first (case-insensitive, trimmed).
      let hit = stories.find((s) => String(s.title || "").trim().toLowerCase() === p);
      if (hit) return hit;
      // Try matching the first word/phrase if p has extra words (e.g. "dracula by bram stoker").
      const words = p.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        for (let len = words.length; len >= 1; len--) {
          const sub = words.slice(0, len).join(" ");
          hit = stories.find((s) => String(s.title || "").trim().toLowerCase() === sub);
          if (hit) return hit;
        }
      }
      // Try startsWith match.
      hit = stories.find((s) => String(s.title || "").trim().toLowerCase().startsWith(p));
      if (hit) return hit;
      // Try includes match.
      hit = stories.find((s) => String(s.title || "").trim().toLowerCase().includes(p));
      if (hit) return hit;
      const ws = p.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      if (!ws.length) return null;
      let best = null, bestScore = 0;
      for (const s of stories) {
        const t = String(s.title || "").toLowerCase();
        const score = ws.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
        if (score > bestScore) { best = s; bestScore = score; }
      }
      return bestScore >= Math.ceil(ws.length * 0.6) ? best : null;
    }
    function aiPick(list, n) {
      const out = [];
      for (const s of list) { if (out.length >= n) break; if (!out.some((x) => x.id === s.id)) out.push(s); }
      return out;
    }
    function localAnswer(q) {
      const stories = aiStories();
      if (!stories.length) return { text: "The library is still loading. Please try again in a moment.", books: [] };
      const ql = String(q || "").toLowerCase().trim();
      const userName = (state.account && (state.account.name || state.account.username)) ? (state.account.name || state.account.username) : "";
      const greet = userName ? ("Hi " + userName + "! ") : "Hi! ";
      const cur = aiCurrentBook();
      const say = (text, books) => {
        const picks = aiPick(books || [], 4);
        if (picks.length) { lastPicks = picks; lastBook = picks[0]; }
        // Unsupervised learning: reinforce genres/authors we show.
        picks.forEach((bk) => { if (bk.genre) bumpPref("genres", bk.genre, 0.5); const a = aiAuthor(bk); if (a) bumpPref("authors", a, 0.5); });
        return { text, books: picks };
      };
      const line = (s, why) => "• " + s.title + " — " + aiAuthor(s) + (why ? " (" + why + ")" : "");

      if (/\b(friend|friends|request|chat)\b/.test(ql) && /\b(how|what|where|work|works|send|add|accept|help|can|do)\b/.test(ql)) {
        return say("Open Friends from the Account tab, or go to #/friends. Sign in with a confirmed email, then send a request by @username. When the other reader accepts, you can chat in Inkwell. Only you can see your own requests and chats.", []);
      }
      if (/\b(email|code|verif|verification|confirm|signup|sign in|account)\b/.test(ql) && /\b(email|code|verif|confirm|account|sign)\b/.test(ql)) {
        return say("Create an account on the Sign up page with your email and a password. Inkwell sends a 6-digit code to your email. Enter the code to confirm your address, then you are signed in. Reading stays free without an account.", []);
      }
      if (/\b(help|what can you do)\b/.test(ql) && ql.length < 40) {
        return say(greet + "I can find real books from the library. Ask for a genre, a mood, an author, \"books like …\", or just chat with me.", []);
      }
      // Friendly greetings
      if (/^(hi|hello|hey|hiya|howdy|good (morning|afternoon|evening|night)|greetings)\b/.test(ql) && ql.length < 40) {
        return say(greet + "I am Inkwell, your reading assistant. Ask me to find books, authors, or genres. What are you in the mood to read?", []);
      }
      // Chapter count for a specific book
      if (/\bchapter/.test(ql)) {
        const phrase = ql.replace(/how many chapters (does|do|has|have|in)?/g, "").replace(/chapters?/g, "").replace(/\b(does|do|has|have|in|the|a|an)\b/g, " ").trim();
        let t = aiFindByTitle(stories, phrase);
        if (!t && phrase) {
          const w = phrase.split(/\s+/)[0];
          if (w && w !== phrase) t = aiFindByTitle(stories, w);
        }
        if (t) return say(t.title + " by " + aiAuthor(t) + " has " + ((t.chapters || []).length || "an unknown number of") + " chapters.", [t]);
      }

      const likeM = /^i (?:like|love|enjoy|prefer)\b/.test(ql) ? null : ql.match(/(?:books? like|similar to|more like|same as|like)\s+(.{2,60})/);
      if (likeM) {
        let target = aiFindByTitle(stories, likeM[1]);
        if (!target && /\b(this|it)\b/.test(likeM[1]) && cur) target = cur;
        if (target) {
          // Match by genre first, then also include books by the same author or with similar descriptions.
          const sameGenre = stories.filter((s) => s.id !== target.id && s.genre && s.genre === target.genre && aiAuthor(s) !== aiAuthor(target));
          const sameAuthor = stories.filter((s) => s.id !== target.id && aiAuthor(s) === aiAuthor(target) && s.id !== target.id);
          const combined = sameGenre.concat(sameAuthor.filter((s) => !sameGenre.some((g) => g.id === s.id)));
          const picks = aiPick(combined.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
          if (picks.length) return say("If you liked " + target.title + " by " + aiAuthor(target) + ", try these " + (target.genre || "") + " books:\n" + picks.map((s) => line(s)).join("\n"), picks);
        }
      }

      const authors = {};
      stories.forEach((s) => { const a = aiAuthor(s); if (a && a !== "Unknown") authors[a.toLowerCase()] = a; });
      const authorHit = Object.keys(authors).filter((a) => a.length >= 4 && ql.includes(a)).sort((a, b) => b.length - a.length)[0];
      if (authorHit && !/\b(like|similar)\b/.test(ql) && !/^who\s+(wrote|authored|is the author of)\b/.test(ql)) {
        const picks = aiPick(stories.filter((s) => aiAuthor(s).toLowerCase() === authorHit).sort((a, b) => (b.reads || 0) - (a.reads || 0)), 5);
        if (picks.length) return say("Books by " + authors[authorHit] + ":\n" + picks.map((s) => line(s, s.genre)).join("\n"), picks);
      }

      // Stats / counts (only when not asking about a specific book's chapters)
      if (/\b(how many|count|total|number of)\b/.test(ql) && !/\bchapter/.test(ql)) {
        const nBooks = stories.length;
        const nGenres = new Set(stories.map((x) => x.genre).filter(Boolean)).size;
        const nAuthors = new Set(stories.map((x) => aiAuthor(x)).filter((a) => a && a !== "Unknown")).size;
        return say("The library holds " + nBooks.toLocaleString() + " stories across " + nGenres + " genres by " + nAuthors.toLocaleString() + " authors. All free to read.", []);
      }
      // List genres
      if (/\b(list|show|all|what).*(genre)/.test(ql) || /\bgenres?\b/.test(ql) && /\b(list|show|all|what|which)\b/.test(ql)) {
        const counts = {};
        stories.forEach((x) => { if (x.genre) counts[x.genre] = (counts[x.genre] || 0) + 1; });
        const lines = Object.keys(counts).sort().map((g) => g + " (" + counts[g] + ")").join(", ");
        return say("Genres in the library: " + lines + ".", []);
      }
      // Top authors
      if (/\b(top|most popular|best|leading)\b/.test(ql) && /\bauthor/.test(ql)) {
        const m = {};
        stories.forEach((x) => { const a = aiAuthor(x); if (!a || a === "Unknown") return; m[a] = (m[a] || 0) + (x.reads || 0); });
        const top = Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 5);
        return say("Top authors by reads:\n" + top.map((a, i) => (i + 1) + ". " + a).join("\n"), []);
      }
      // Longest / shortest
      if (/\b(longest|shortest|longest book|shortest book)\b/.test(ql)) {
        const byLen = stories.slice().sort((a, b) => ((a.chapters || []).length - (b.chapters || []).length));
        const pick = /shortest/.test(ql) ? byLen[0] : byLen[byLen.length - 1];
        if (pick) return say((/shortest/.test(ql) ? "Shortest" : "Longest") + " pick: " + pick.title + " by " + aiAuthor(pick) + " (" + (pick.chapters || []).length + " chapters).", [pick]);
      }
      // Random
      if (/\brandom\b/.test(ql)) {
        const r = stories[Math.floor(Math.random() * stories.length)];
        return say("Here is a random pick: " + r.title + " by " + aiAuthor(r) + " (" + (r.genre || "") + ").", [r]);
      }
      // Who wrote
      const whoM = ql.match(/who (wrote|authored|is the author of)\s+(.+)/);
      if (whoM) {
        let t = aiFindByTitle(stories, whoM[2]);
        if (!t) {
          // Try with just the first word/phrase in case of extra words.
          const w = whoM[2].trim().split(/\s+/)[0];
          if (w && w !== whoM[2].trim()) t = aiFindByTitle(stories, w);
        }
        if (t) return say(t.title + " was written by " + aiAuthor(t) + ".", [t]);
      }
      // Title info
      const titleHit = aiFindByTitle(stories, ql.replace(/^(what is|tell me about|about|info on|describe)\s+/i, "").replace(/\s+about$/i, "").trim());
      if (titleHit && /\b(about|describe|info|summary|plot|what is|genre|complete)\b/.test(ql)) {
        const s = titleHit;
        return say(s.title + " by " + aiAuthor(s) + " (" + (s.genre || "") + ", " + (s.complete ? "complete" : "in progress") + "). " + (s.desc || ""), [s]);
      }

      // Friendly small talk
      if (/\b(how are you|how r u|how do you feel)\b/.test(ql)) {
        return say(greet + "I am doing great, thanks for asking. I am here to help you find a good book. What mood are you in today?", []);
      }
      if (/\b(thank|thanks|thx|appreciate)\b/.test(ql)) {
        return say("You are very welcome! Come back any time. I am always here to help you find your next read.", []);
      }
      if (/\b(bye|goodbye|good night|see you|later)\b/.test(ql)) {
        return say("Goodbye! Happy reading. Come back soon.", []);
      }
      if (/\b(who are you|what are you|your name)\b/.test(ql)) {
        return say("I am Inkwell, your reading friend. I know every book in this library and I love helping people find their next story.", []);
      }
      if (/\b(joke|funny|make me laugh)\b/.test(ql)) {
        return say("Here is one: why did the book join the police? Because it wanted to go undercover. Want a funny book to match? Try the Humor genre.", []);
      }
      // Mood-based picks
            if (/\b(sad|down|blue|depressed|lonely|unhappy|melancholy|gloomy)\b/.test(ql)) {
        const pool = stories.filter((x) => /humor|comedy|romance|adventure|fantasy/i.test(x.genre || ""));
        const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
        return say(greet + "I am sorry you feel that way. A warm story might help. Here are some uplifting picks:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      if (/\b(bored|nothing to read|boring)\b/.test(ql)) {
        const picks = aiPick(stories.slice().sort(()=>Math.random()-0.5), 4);
        return say(greet + "Let us fix that. Try one of these:\n" + picks.map((x)=>line(x,x.genre)).join("\n"), picks);
      }
      if (/\b(cant sleep|can't sleep|insomnia|night)\b/.test(ql)) {
        const picks = aiPick(stories.filter((x)=>/short/i.test(x.desc||"") || (x.chapters||[]).length<=5).sort((a,b)=>(b.reads||0)-(a.reads||0)), 4);
        return say(greet + "A short, calm story might help. Try these:\n" + (picks.length?picks.map((x)=>line(x,x.genre)).join("\n"):"a short story from the library."), picks);
      }
      // Greeting with name
      if (/\b(hi|hello|hey)\b/.test(ql) && ql.length < 20) {
        return say(greet + "What would you like to read today? Ask for a genre, an author, a mood, or \"books like …\".", []);
      }

      // Conversation memory: more / another / next
      if (/\b(more|another|next|else|different)\b/.test(ql) && !/\b(books like|similar)\b/.test(ql)) {
        const pool = stories.filter((x) => !(lastPicks || []).some((p) => p.id === x.id));
        const picks = aiPick(pool.sort(() => Math.random() - 0.5), 4);
        if (picks.length) return say("Here are a few more:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      // Tell me more about the last book
      if (/\b(tell me more|more about|details|describe it|about it)\b/.test(ql) && lastBook) {
        const s = lastBook;
        return say(s.title + " by " + aiAuthor(s) + " (" + (s.genre || "") + ", " + (s.complete ? "complete" : "in progress") + "). " + (s.desc || "No description available.") + "\nRead it here: #/story/" + s.id, [s]);
      }
      // Shorter / longer
      if (/\b(shorter|short)\b/.test(ql) && lastPicks && lastPicks.length) {
        const picks = aiPick(lastPicks.filter((x) => (x.chapters || []).length <= 3).concat(stories.filter((x) => (x.chapters || []).length <= 3)).slice(0, 8), 4);
        if (picks.length) return say("Here are shorter reads:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      if (/\b(longer|long)\b/.test(ql) && lastPicks && lastPicks.length) {
        const picks = aiPick(stories.filter((x) => (x.chapters || []).length >= 20).sort((a, b) => (b.chapters || []).length - (a.chapters || []).length), 4);
        if (picks.length) return say("Here are longer reads:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      // Yes / ok / sure
      if (/^(yes|yeah|yep|ok|okay|sure|please|go ahead)$/i.test(ql.trim())) {
        return say("Great! Here is another pick for you:\n" + (lastPicks && lastPicks[1] ? line(lastPicks[1], lastPicks[1].genre) : "Try asking for a genre or author."), lastPicks && lastPicks.length ? lastPicks.slice(1) : []);
      }

      // Explicit preference learning: "I like X", "I don't like X"
      const likeMatch = ql.match(/\b(i (?:like|love|enjoy|prefer)|my favorite is|favorite)\s+(.+)/);
      if (likeMatch) {
        const term = likeMatch[2].trim();
        const genresPresent = Array.from(new Set(stories.map((x) => x.genre).filter(Boolean)));
        const matchedGenre = genresPresent.find((g) => term.includes(String(g).toLowerCase()) || String(g).toLowerCase().includes(term));
        const matchedAuthor = Array.from(new Set(stories.map((x) => aiAuthor(x)).filter(Boolean))).find((a) => term.includes(String(a).toLowerCase()));
        if (matchedGenre) { bumpPref("genres", matchedGenre, 2); return say("Got it! I will remember you like " + matchedGenre + ". Ask me \"recommend for me\" any time.", stories.filter((x) => x.genre === matchedGenre)); }
        if (matchedAuthor) { bumpPref("authors", matchedAuthor, 2); return say("Got it! I will remember you like " + matchedAuthor + ". Ask me \"recommend for me\" any time.", stories.filter((x) => aiAuthor(x) === matchedAuthor)); }
        return say("I will remember that. Try naming a genre (mystery, romance) or an author.", []);
      }
      const dislikeMatch = ql.match(/\b(i (?:don't|do not|dont) like|i hate|i dislike)\s+(.+)/);
      if (dislikeMatch) {
        const term = dislikeMatch[2].trim();
        const genresPresent = Array.from(new Set(stories.map((x) => x.genre).filter(Boolean)));
        const matchedGenre = genresPresent.find((g) => term.includes(String(g).toLowerCase()));
        const matchedAuthor = Array.from(new Set(stories.map((x) => aiAuthor(x)).filter(Boolean))).find((a) => term.includes(String(a).toLowerCase()));
        if (matchedGenre) { bumpPref("genres", matchedGenre, -2); return say("Okay, I will show you less " + matchedGenre + ".", []); }
        if (matchedAuthor) { bumpPref("authors", matchedAuthor, -2); return say("Okay, I will show you less " + matchedAuthor + ".", []); }
        return say("Noted. I will try to avoid that.", []);
      }
      // Personalized recommendation using learned prefs
      if (/\b(recommend for me|for me|my taste|what should i read|suggest for me|pick for me|for my taste)\b/.test(ql)) {
        const topG = topKeys("genres", 3);
        const topA = topKeys("authors", 3);
        const scored = stories.map((st) => {
          let sc = (st.reads || 0) / 1e6;
          if (topG.indexOf(st.genre) >= 0) sc += 5 - topG.indexOf(st.genre);
          if (topA.indexOf(aiAuthor(st)) >= 0) sc += 5 - topA.indexOf(aiAuthor(st));
          const p = loadPrefs();
          if ((p.genres || {})[st.genre] < 0) sc -= 10;
          if ((p.authors || {})[aiAuthor(st)] < 0) sc -= 10;
          return { st, sc };
        }).sort((a, b) => b.sc - a.sc);
        const pool = scored.slice(0, 40).map((x) => x.st);
        const picks = aiPick(pool.sort(() => Math.random() - 0.5), 4);
        if (!topG.length && !topA.length) {
          return say("I do not know your taste yet. Tell me what you like: \"I like mystery\" or \"I love Jane Austen\". Then ask again.", []);
        }
        const label = topG.length ? topG.join(", ") : "your favorites";
        return say("Based on what I learned about you (" + label + "):\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      // Show learned profile
      if (/\b(my profile|what do you know about me|my preferences|my likes)\b/.test(ql)) {
        const topG = topKeys("genres", 5);
        const topA = topKeys("authors", 5);
        if (!topG.length && !topA.length) return say("I have not learned your taste yet. Tell me: \"I like mystery\" or \"I love Jane Austen\".", []);
        return say("What I learned about you:\nGenres: " + (topG.join(", ") || "none") + "\nAuthors: " + (topA.join(", ") || "none"), []);
      }
      // Reset learning
      if (/\b(forget (?:me|my taste|everything)|reset (?:profile|learning)|clear (?:profile|preferences))\b/.test(ql)) {
        try { localStorage.removeItem(PREF_KEY); } catch (e) {}
        return say("Done. I forgot your preferences. We can start fresh.", []);
      }

      // Surprise me
      if (/\b(surprise me|surprise|random book|random pick)\b/.test(ql)) {
        const r = stories[Math.floor(Math.random() * stories.length)];
        return say(greet + "Here is a surprise pick: " + r.title + " by " + aiAuthor(r) + " (" + (r.genre || "") + "). Hope you enjoy it!", [r]);
      }
      // Popular / trending
      if (/\b(popular|trending|most read|most popular|top books|best books)\b/.test(ql)) {
        const top = stories.slice().sort((a, b) => (b.reads || 0) - (a.reads || 0)).slice(0, 5);
        return say("Most popular reads in the library:\n" + top.map((s, i) => (i + 1) + ". " + line(s, s.genre)).join("\n"), top);
      }
      // Reading time for a title
      const rtM = ql.match(/how long (?:to read|does it take|is)\s+(.+)/);
      if (rtM) {
        const t = aiFindByTitle(stories, rtM[1]);
        if (t) {
          const mins = Math.round(((t.chapters || []).length * 8) + 10);
          const hrs = Math.floor(mins / 60);
          const rem = mins % 60;
          return say(t.title + " takes about " + (hrs ? hrs + " hr " : "") + rem + " min to read (" + (t.chapters || []).length + " chapters).", [t]);
        }
      }
      // Moods
      if (/\b(happy|cheerful|uplifting|joyful|feel good)\b/.test(ql)) {
        const pool = stories.filter((x) => /humor|comedy|romance|adventure/i.test(x.genre || ""));
        const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
        return say(greet + "Here are some feel-good picks:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      if (/\b(scared|scary|spooky|creepy|thrilling)\b/.test(ql)) {
        const pool = stories.filter((x) => /horror|thriller|mystery|gothic/i.test(x.genre || ""));
        const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
        return say(greet + "Here are some spooky picks:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      if (/\b(romantic|in love|love story)\b/.test(ql)) {
        const pool = stories.filter((x) => /romance/i.test(x.genre || ""));
        const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
        return say(greet + "Here are some romantic picks:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      if (/\b(adventurous|exciting|action)\b/.test(ql)) {
        const pool = stories.filter((x) => /adventure|action|fantasy/i.test(x.genre || ""));
        const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
        return say(greet + "Here are some adventurous picks:\n" + picks.map((x) => line(x, x.genre)).join("\n"), picks);
      }
      // More small talk
      if (/\b(what'?s up|whats up|how'?s it going|how are things|good morning|good evening|good afternoon)\b/.test(ql)) {
        return say(greet + "Not much, just reading. What can I find for you today?", []);
      }
      if (/\b(tell me a story|story time|tell a story)\b/.test(ql)) {
        const r = stories[Math.floor(Math.random() * stories.length)];
        return say("Once upon a time... there was a book called " + r.title + " by " + aiAuthor(r) + ". Want to read it? #/story/" + r.id, [r]);
      }
      if (/\b(are you (real|human|ai|a bot|robot))\b/.test(ql)) {
        return say("I am Inkwell, your reading friend. I am not human, but I love books as much as you do.", []);
      }
      if (/\b(can you help|help me)\b/.test(ql) && ql.length < 40) {
        return say(greet + "Of course! Ask me for a genre, an author, a mood, \"books like …\", or just chat. I am here for you.", []);
      }

      const genreAliases = [
        [/mystery|detective|crime|thriller|whodunit|suspense|noir/, ["Mystery", "Thriller", "Crime", "Detective"]],
        [/romance|romantic|love story|date|heart/, ["Romance"]],
        [/horror|scary|ghost|gothic|haunt|spooky|creepy/, ["Horror", "Gothic", "Ghost"]],
        [/sci-?fi|science fiction|space|future|robot|alien|cyber/, ["Science Fiction", "Sci-Fi", "Fantasy"]],
        [/fantasy|magic|dragon|fairy|myth|wizard|witch/, ["Fantasy", "Mythology"]],
        [/adventure|journey|quest|travel|explore/, ["Adventure"]],
        [/histor|past|war|victorian|regency|ancient|medieval/, ["Historical", "History", "Classic"]],
        [/poem|poetry|verse|rhyme/, ["Poetry"]],
        [/funny|humor|humour|comedy|laugh|light|witty/, ["Humor", "Comedy", "Satire"]],
        [/classic|classical|old|timeless|vintage/, ["Classic"]],
        [/philosoph|think|idea|wisdom|ethics/, ["Philosophy"]],
        [/science|nature|animals|bird|plant|biology/, ["Science", "Nature"]],
        [/short|quick|easy|beginner|small|tiny|brief/, ["SHORT"]],
        [/long|epic|lengthy|thick|huge/, ["LONG"]],
        [/drama|tragedy|emotional|tear/, ["Drama"]],
        [/biography|memoir|life story|autobiography/, ["Biography", "Non-fiction"]],
        [/children|kids|young|juvenile|fairy tale/, ["Children", "Juvenile"]],
        [/western|cowboy|ranch|frontier/, ["Western"]],
        [/non-?fiction|true story|real/, ["Non-fiction"]]
      ];
      const genresPresent = Array.from(new Set(stories.map((s) => s.genre).filter(Boolean)));
      let wanted = [];
      for (const [re, gs] of genreAliases) { if (re.test(ql)) { wanted = gs; break; } }
      if (!wanted.length) {
        const direct = genresPresent.filter((g) => ql.includes(String(g).toLowerCase()));
        if (direct.length) wanted = direct;
      }
      const asksRec = /\b(recommend|suggest|best|top|good|pick|read|give|find|show|want|need|looking for|look for|i want|i need|what should|tonight|next|some|any|please)\b/.test(ql);
      if (wanted.length && (asksRec || wanted[0] === "SHORT" || wanted[0] === "LONG")) {
        const isShort = wanted[0] === "SHORT";
        const isLong = wanted[0] === "LONG";
        let pool = isShort ? stories.filter((s) => (s.chapters || []).length <= 3) : (isLong ? stories.filter((s) => (s.chapters || []).length >= 8) : stories.filter((s) => wanted.indexOf(s.genre) >= 0));
        // Handle "not X" / "without X" / "except X" filtering.
        const notM = ql.match(/\b(?:not|without|except|no)\s+(\w+)/);
        if (notM) {
          const excluded = notM[1].toLowerCase();
          pool = pool.filter((s) => !String(s.genre || "").toLowerCase().includes(excluded) && !String(s.title || "").toLowerCase().includes(excluded));
        }
        if (!pool.length && !isShort) pool = stories.filter((s) => wanted.indexOf(s.genre) >= 0);
        if (pool.length) {
          const picks = aiPick(pool.sort((a, b) => (b.reads || 0) - (a.reads || 0)), 4);
          const label = isShort ? "short" : (isLong ? "long" : (wanted.filter((g) => genresPresent.indexOf(g) >= 0).join(" / ") || wanted[0]));
          const isTonight = /\btonight\b/.test(ql);
          const body = picks.map((s) => line(s, s.genre)).join("\n");
          return say((isTonight ? "For tonight, try this one first:\n" : "Here are " + label + " picks from the library:\n") + body, picks);
        }
      }

      const stop = new Set(["books", "book", "read", "reading", "recommend", "recommendation", "suggest", "something", "like", "about", "good", "best", "top", "for", "the", "and", "some", "what", "should", "give", "find", "show", "any", "with", "that", "this", "are", "was", "you", "your", "have", "from", "want", "need", "please", "not", "without", "except", "no"]);
      // Detect "X not Y" / "X without Y" exclusion pattern.
      const exclM = ql.match(/\b(?:not|without|except)\s+(\w+)/);
      const excludedTerm = exclM ? exclM[1].toLowerCase() : null;
      const words = ql.split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !stop.has(w) && w !== excludedTerm);
      if (words.length) {
        const scored = [];
        for (const s of stories) {
          const t = s.title.toLowerCase();
          const a = aiAuthor(s).toLowerCase();
          const g = String(s.genre || "").toLowerCase();
          // Skip books that match the excluded term.
          if (excludedTerm && (t.includes(excludedTerm) || g.includes(excludedTerm))) continue;
          let score = 0;
          for (const w of words) { if (t.includes(w)) score += 3; if (a.includes(w)) score += 2; if (g.includes(w)) score += 1; }
          if (score) scored.push([score, s]);
        }
        scored.sort((x, y) => y[0] - x[0] || (y[1].reads || 0) - (x[1].reads || 0));
        const bestScore = scored.length ? scored[0][0] : 0;
        // If matches are weak/irrelevant, offer helpful suggestions instead of random books.
        if (bestScore < 4) {
          const genres = Array.from(new Set(stories.map((s) => s.genre).filter(Boolean))).slice(0, 6).join(", ");
          const authors = Array.from(new Set(stories.map((s) => aiAuthor(s)).filter((a) => a && a !== "Unknown"))).slice(0, 4).join(", ");
          return say("I could not find an exact match for that. Try asking for a genre (" + genres + "), an author (" + authors + "), \"books like Dracula\", \"short books\", \"top authors\", or \"how many books\".", []);
        }
        const picks = aiPick(scored.map((x) => x[1]), 4);
        if (picks.length) return say("I found these in the library:\n" + picks.map((s) => line(s, s.genre)).join("\n"), picks);
      }

      const popular = stories.slice().sort((a, b) => (b.reads || 0) - (a.reads || 0));
      const picks = aiPick(popular, 4);
      const genres = Array.from(new Set(stories.map((s) => s.genre).filter(Boolean))).slice(0, 6).join(", ");
      return say("I could not find an exact match for that. Here are some popular reads:\n" + picks.map((s) => line(s, s.genre)).join("\n") + "\nTry: a genre (" + genres + "), an author name, \"books like Dracula\", \"short books\", \"top authors\", or \"how many books\".", picks);
    }
    // Detect "my favourite books are X, Y" and save them to the user's library.
    function trySaveFavorites(q) {
      if (!/fav|favorite|favourite|i\s+(love|like|enjoy|adore)/i.test(q)) return [];
      const m = q.match(/(?:are|is|:|=)\s*(.+)$/i);
      const tail = m ? m[1] : q;
      const candidates = tail.split(/,|\band\b|\n|;|\"|'/).map((s) => s.trim().replace(/^[\"'\s]+|[\"'\s]+$/g, "")).filter((s) => s.length > 2);
      const stories = allStories();
      const savedNow = [];
      candidates.forEach((c) => {
        const cl = c.toLowerCase();
        const match = stories.find((s) => {
          const t = (s.title || "").toLowerCase();
          return t === cl || t.includes(cl) || cl.includes(t);
        });
        if (match && (state.saved || []).indexOf(match.id) < 0) {
          if (!state.saved) state.saved = [];
          state.saved.push(match.id);
          savedNow.push(match.title);
        }
      });
      if (savedNow.length) { persist("saved"); }
      return savedNow;
    }

    let aiBusy = false;
    let aiAbort = null;
    let lastQuestion = "";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (aiBusy) return;
      const input = form.querySelector('input[name="q"]');
      const q = (input.value || "").trim();
      if (!q) return;
      lastQuestion = q;
      if (!navigator.onLine) { addMsg("You're offline. The book assistant needs a connection for new answers, but you can still browse your saved books.", "bot"); return; }
      aiBusy = true;
      aiAbort = new AbortController();
      if (cancelBtn) cancelBtn.hidden = false;
      addMsg(q, "user");
      input.value = "";
      history.push({ role: "user", content: q });
      const savedNow = trySaveFavorites(q);
      if (savedNow.length) {
        addMsg("Saved to your library: " + savedNow.join(", ") + ".", "bot");
      }
      // Image generation (free, no key): Pollinations image API.
    const imgMatch = q.match(/(?:make|draw|generate|create)\s+(?:an?\s+)?(?:image|picture|photo|illustration)\s+(?:of\s+)?(.+)/i) || q.match(/(?:image|picture|photo|illustration)\s+of\s+(.+)/i) || q.match(/^draw\s+(?:an?\s+)?(.+)/i) || q.match(/(?:make|generate|create)\s+(?:a\s+)?(.+?)\s+image/i);
    if (imgMatch) {
      const prompt = imgMatch[1].trim().slice(0, 200);
      if (!prompt) { addMsg("Tell me what to draw, for example: make an image of a dragon reading a book.", "bot"); aiBusy = false; if (cancelBtn) cancelBtn.hidden = true; return; }
      const seed = Date.now();
      const imgUrl = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=384&height=384&nologo=true&seed=" + seed;
      addMsg("Here is an image of " + prompt + ".\n![image](" + imgUrl + ")", "bot");
      history.push({ role: "assistant", content: "Image: " + prompt });
      persistChat();
      aiBusy = false; if (cancelBtn) cancelBtn.hidden = true; return;
    }
    if (/\b(video|movie|clip|animation)\b/i.test(q) && /\b(make|create|generate|draw)\b/i.test(q)) {
      addMsg("I can make images, but video generation is not available yet. Ask me for an image instead.", "bot");
      aiBusy = false; if (cancelBtn) cancelBtn.hidden = true; return;
    }
    const thinking = addMsg("Thinking…", "bot");
      try {
        let finalAnswer = "";
        let books = [];
        // Try the LLM chat API first for natural conversation.
        let chatOk = false;
        try {
          const chatRes = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: history.slice(-8), book: (aiCurrentBook() && aiCurrentBook().title) || null }),
            signal: aiAbort ? aiAbort.signal : undefined
          });
          if (chatRes.ok) {
            const chatData = await chatRes.json();
            if (chatData && chatData.reply) {
              finalAnswer = chatData.reply.trim().slice(0, 1400);
              chatOk = true;
              const localRes = localAnswer(q);
              if (localRes && localRes.books && localRes.books.length) books = localRes.books;
            }
          }
        } catch (e) { /* fall through */ }
        // Free fallback (no API key needed): Pollinations text API with a system prompt.
        if (!chatOk) {
          const sys = "You are Inkwell, a friendly, accurate reading and general-knowledge assistant. The library holds more than 235,000 free books. Answer in simple English, 2 to 6 sentences. Think carefully before you answer. If unsure, say so. Never invent book titles or quotes.";
          const past = history.slice(-3, -1).map((m) => (m.role === "user" ? "User: " : "Assistant: ") + String(m.content || "").slice(0, 240)).join("\n");
          const full = (past ? past + "\n" : "") + "User: " + q;
          const urls = [
            "https://text.pollinations.ai/" + encodeURIComponent(full) + "?model=openai&system=" + encodeURIComponent(sys) + "&temperature=0.4",
            "https://text.pollinations.ai/" + encodeURIComponent(q) + "?system=" + encodeURIComponent(sys)
          ];
          for (let u = 0; u < urls.length && !chatOk; u++) {
            try {
              const pr = await fetch(urls[u], { signal: aiAbort ? aiAbort.signal : undefined });
              if (pr.ok) {
                const txt = (await pr.text()).trim();
                if (txt && txt.length > 4 && !/^\s*\{/.test(txt)) { finalAnswer = txt.slice(0, 1400); chatOk = true; }
              }
            } catch (e) { /* try next */ }
          }
        }
        // Fall back to local rule-based model.
        if (!finalAnswer) {
          const res = localAnswer(q);
          finalAnswer = (res && res.text ? res.text : "I could not reach the AI service. Check your connection and try again.").trim().slice(0, 1400);
          if (res && res.books && res.books.length) books = res.books;
        }
        thinking.textContent = finalAnswer;
        if (books && books.length) {
          const row = document.createElement("div");
          row.className = "ai-chat-links";
          books.forEach((b) => {
            const a = document.createElement("a");
            a.href = "#/story/" + encodeURIComponent(b.id);
            a.textContent = b.title.length > 34 ? b.title.slice(0, 32) + "…" : b.title;
            a.title = b.title;
            row.appendChild(a);
          });
          log.appendChild(row);
          log.scrollTop = log.scrollHeight;
        }
        persistChat();
        history.push({ role: "assistant", content: finalAnswer });
      } catch (err) {
        if (err && err.name === "AbortError") { thinking.textContent = "Cancelled."; }
        else {
          thinking.textContent = "Sorry, something went wrong. Please try again.";
          const rb = document.createElement("button");
          rb.type = "button"; rb.textContent = "Retry";
          rb.style.cssText = "margin-top:6px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:12px;cursor:pointer";
          rb.addEventListener("click", () => { if (input && lastQuestion) { input.value = lastQuestion; form.requestSubmit(); } });
          log.appendChild(rb); log.scrollTop = log.scrollHeight;
        }
      }
      aiBusy = false;
      aiAbort = null;
      if (cancelBtn) cancelBtn.hidden = true;
    });
  })();

  // Notification system.
  (function setupNotifications() {
    const bell = document.getElementById("notif-bell");
    const panel = document.getElementById("notif-panel");
    const log = document.getElementById("notif-log");
    const badge = document.getElementById("notif-badge");
    if (!bell || !panel || !log) return;
    function unreadCount() { return (state.notifications || []).filter((n) => !n.read).length; }
    function renderBadge() {
      const c = unreadCount();
      if (c > 0) { badge.style.display = "flex"; badge.textContent = c > 9 ? "9+" : String(c); }
      else { badge.style.display = "none"; }
    }
    function renderLog() {
      const items = (state.notifications || []).slice().reverse();
      log.innerHTML = items.length
        ? items.map((n) => `<div class="ai-chat-msg bot" style="max-width:100%;${n.read ? "opacity:.6" : ""}">${esc(n.text)}<div style="font-size:10px;color:var(--muted);margin-top:2px">${esc(n.time || "")}</div></div>`).join("")
        : `<p class="muted" style="padding:12px">No notifications yet.</p>`;
    }
    function push(text) {
      if (!state.notifications) state.notifications = [];
      state.notifications.push({ id: Date.now() + Math.random().toString(36).slice(2,7), text: text, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), read: false });
      if (state.notifications.length > 50) state.notifications = state.notifications.slice(-50);
      persist("notifications");
      renderBadge();
      renderLog();
    }
    window.pushNotification = push;
    bell.addEventListener("click", () => { panel.hidden = !panel.hidden; if (!panel.hidden) { (state.notifications || []).forEach((n) => n.read = true); persist("notifications"); renderBadge(); renderLog(); } });
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-action]");
      if (!t) return;
      const a = t.dataset.action;
      if (a === "close-notif") { panel.hidden = true; }
      else if (a === "mark-all-read") { (state.notifications || []).forEach((n) => n.read = true); persist("notifications"); renderBadge(); renderLog(); }
      else if (a === "clear-notifs") { state.notifications = []; persist("notifications"); renderBadge(); renderLog(); }
    });
    if (!(state.notifications || []).length) push("Welcome to Inkwell! Tap a book to start reading.");
    // Notify about new books added since last visit.
    try {
      const last = parseInt(localStorage.getItem("inkwell:lastBookCount") || "0", 10);
      const now = (typeof allStories === "function") ? allStories().length : 0;
      if (last && now > last) push("New books added: " + (now - last) + " new titles are now available.");
      localStorage.setItem("inkwell:lastBookCount", String(now));
      // Notify about new themes added since last visit.
      try {
        const lastThemes = parseInt(localStorage.getItem("inkwell:lastThemeCount") || "0", 10);
        const themeCount = (typeof SITE_THEMES !== "undefined") ? SITE_THEMES.length : 0;
        if (lastThemes && themeCount > lastThemes) push("New themes added: " + (themeCount - lastThemes) + " new themes are now available.");
        if (themeCount) localStorage.setItem("inkwell:lastThemeCount", String(themeCount));
      } catch (e) {}
      // Notify about new features/updates since last visit.
      try {
        const lastFeatureVersion = localStorage.getItem("inkwell:lastFeatureVersion") || "";
        const featureVersion = "423";
        if (lastFeatureVersion && lastFeatureVersion !== featureVersion) push("New features added: Inkwell has been updated with new tools and improvements.");
        localStorage.setItem("inkwell:lastFeatureVersion", featureVersion);
      } catch (e) {}
    } catch (e) {}
    // Notify when a new service worker version is available.
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("controllerchange", function () {
          if (typeof pushNotification === "function") pushNotification("Inkwell was updated. Refresh to see the latest changes.");
        });
      }
    } catch (e) {}
    renderBadge();
  })();

  // If the tab was hidden while the library loaded, refresh as soon as it is shown.
  try {
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && window.__deferredDone) refreshAfterDeferred(true);
    });
  } catch (e) {}

  function loadDeferredData() { pumpDeferred(); }
  if (window.requestIdleCallback) requestIdleCallback(() => loadDeferredData(), { timeout: 300 });
  else setTimeout(() => loadDeferredData(), 100);
  try {
    const firstPage = parseHash().parts[0] || "home";
    if (!localStorage.getItem("inkwell:tourSeen") && firstPage === "home") setTimeout(showTour, 1200);
  } catch (e) {}
})();
