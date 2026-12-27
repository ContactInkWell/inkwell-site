/* Add every remaining real Project Gutenberg book from tmp/pg_catalog.csv,
   with real Gutenberg cover images and real text via /api/book-text?gid=.
   Run: "$FREEBUFF_BUN" scripts/add-120k-gutenberg.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const CSV = path.join(ROOT, "tmp", "pg_catalog.csv");
const CHUNK = 1500;

const PALETTES = [
  ["#1d1a2b", "#4a3566", "#e8c468", "#f6f1e4"], ["#10222c", "#1f5162", "#f0b35e", "#f3efe4"],
  ["#2a1417", "#6d2531", "#ffd6a5", "#fff3e6"], ["#12211a", "#2b6248", "#cfe28f", "#f4f8ec"],
  ["#1a1a1f", "#40414f", "#d7c6a3", "#f5f1e8"], ["#14203a", "#2f4f8f", "#9ad0ff", "#eef3ff"],
  ["#2b2113", "#7a5a2b", "#f4d9a0", "#f8f2e2"], ["#0f2420", "#21615a", "#ffd28a", "#effaf6"],
  ["#291419", "#7a2b3a", "#e8b06a", "#fff1e4"]
];
const MOTIFS = ["contour", "hill", "lines", "stars", "arches", "steam", "curtain", "sun", "static"];
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
function parseCsv(text) {
  const rows = []; let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); cur = ""; rows.push(row); row = []; }
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function genreFor(subject) {
  const s = String(subject || "").toLowerCase();
  if (/science fiction/.test(s)) return "Science Fiction";
  if (/detective|mystery|murder/.test(s)) return "Mystery";
  if (/horror|ghost|vampire|gothic/.test(s)) return "Horror";
  if (/fantasy|fairy tale|magic/.test(s)) return "Fantasy";
  if (/romance|love stor/.test(s)) return "Romance";
  if (/humor|humour|comic|satire|wit and humor/.test(s)) return "Humor";
  if (/thriller|spy|suspense/.test(s)) return "Thriller";
  if (/adventure|sea stories|western|shipwreck/.test(s)) return "Adventure";
  if (/poetry|poems|drama|plays|tragedy|comedy/.test(s)) return "Drama";
  if (/essay|philosophy|history|biography|science|politics|religion/.test(s)) return "Non-fiction";
  return "Drama";
}

const existingKnown = (() => {
  globalThis.window = {};
  for (const f of fs.readdirSync(JS).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f))) {
    try { new Function("window", fs.readFileSync(path.join(JS, f), "utf8"))(globalThis.window); } catch (e) {}
  }
  const gids = new Set(), ids = new Set(), titles = new Set();
  for (const k of Object.keys(globalThis.window)) {
    const arr = globalThis.window[k];
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s || !s.id || !s.title) continue;
      if (s.gid) gids.add(String(s.gid));
      ids.add(String(s.id).toLowerCase());
      titles.add(norm(s.title) + "|" + norm(s.author && s.author.name ? s.author.name : s.author));
    }
  }
  return { gids, ids, titles };
})();


const raw = fs.readFileSync(CSV, "utf8").replace(/^\uFEFF/, "");
const rows = parseCsv(raw);
const header = rows.shift();
const idx = {}; header.forEach((h, i) => { idx[h.trim()] = i; });
const list = [];
let skipped = 0;
for (const r of rows) {
  const type = String(r[idx["Type"]] || "");
  const lang = String(r[idx["Language"]] || "");
  if (!/^Text$/i.test(type)) continue;
  if (lang && lang !== "en") continue;
  const gid = String(r[idx["Text#"]] || "").trim();
  const title = String(r[idx["Title"]] || "").replace(/\s+/g, " ").trim();
  const authorRaw = String(r[idx["Authors"]] || "").replace(/\s+/g, " ").trim() || "Unknown";
  const author = authorRaw.split(",").slice(0, 2).join(" ").trim() || "Unknown";
  if (!gid || !/^\d+$/.test(gid) || !title) { skipped++; continue; }
  if (existingKnown.gids.has(gid)) { skipped++; continue; }
  const key = norm(title) + "|" + norm(author);
  let slug = slugify(title) || "gutenberg-" + gid;
  let id = slug;
  if (existingKnown.ids.has(id) || existingKnown.titles.has(key)) { skipped++; continue; }
  let n = 2; while (existingKnown.ids.has(id)) id = slug + "-" + (n++);
  existingKnown.ids.add(id); existingKnown.titles.add(key); existingKnown.gids.add(gid);
  const h = hash(id);
  const subject = String(r[idx["Subjects"]] || "");
  const genre = genreFor(subject);
  const firstSubject = subject.split(";")[0].trim().slice(0, 80);
  list.push({
    id: id,
    gid: Number(gid),
    title: title.slice(0, 180),
    author: { name: author.slice(0, 80), handle: slugify(author).split("-")[0] || "unknown" },
    genre: genre,
    tags: [genre.toLowerCase(), "public domain", "classic"],
    desc: "Public domain " + genre.toLowerCase() + " by " + author + ". Project Gutenberg eBook #" + gid + (firstSubject ? ". " + firstSubject : "") + ".",
    complete: true,
    reads: 0,
    votes: 0,
    updated: "Classic",
    palette: PALETTES[h % PALETTES.length],
    motif: MOTIFS[(h >> 3) % MOTIFS.length],
    cover: "https://www.gutenberg.org/cache/epub/" + gid + "/pg" + gid + ".cover.medium.jpg",
    chapters: [{ title: "Chapter 1", body: "", comments: [] }],
    textUrl: "/api/book-text?gid=" + gid
  });
}
for (let n = 1; n * CHUNK < list.length + CHUNK; n++) {
  const part = list.slice((n - 1) * CHUNK, n * CHUNK);
  if (!part.length) break;
  fs.writeFileSync(path.join(JS, "data-catalog-PG2-" + n + ".js"), "/* Remaining Project Gutenberg books with real covers. */\nwindow.CATALOG_BOOKS_PG2_" + n + " = " + JSON.stringify(part) + ";\n", "utf8");
}
console.log("Gutenberg rows scanned:", rows.length, "new books:", list.length, "files:", Math.ceil(list.length / CHUNK), "skipped:", skipped);
