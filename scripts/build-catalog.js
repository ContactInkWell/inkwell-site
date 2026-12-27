/* Build a 20,000-book library from the real Project Gutenberg catalogue.
   Every new book gets its real Gutenberg id, real cover URL and real text via /api/book-text.
   Run: "$FREEBUFF_BUN" scripts/build-catalog.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const CATALOG = path.join(ROOT, "tmp", "pg_catalog.csv");
const TARGET_TOTAL = 100000;
const CHUNK = 1600;

const win = {};
for (const f of fs.readdirSync(JS).filter((f) => /^data-.*\.js$/.test(f)).sort()) {
  if (/^data-(counts|chapters|catalog-\d+)\.js$/.test(f)) continue;
  try { new Function("window", fs.readFileSync(path.join(JS, f), "utf8"))(win); } catch (e) {}
}
for (const f of fs.readdirSync(JS)) if (/^data-catalog-\d+\.js$/.test(f)) fs.unlinkSync(path.join(JS, f));
const TEXT_FILES = new Set(win.TEXT_FILES || []);
const BOOK_LISTS = Object.keys(win).filter((k) => Array.isArray(win[k]) && win[k][0] && win[k][0].id);

const cleanText = (t) => String(t || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol", "its", "his", "her"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
const titleKey = (title, author) => norm(title) + "|" + norm(author);
const textBase = (s) => {
  const tu = (s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl || "";
  return String(tu).split("/").pop().split("?")[0];
};

// ---- 1. Books that already work (have a local text file in dist/assets/texts) ----
const all = [];
for (const k of BOOK_LISTS) for (const s of win[k]) if (s && s.id) all.push({ ...s, _set: k });
const seenIds = new Set();
const existing = [];
const existingTitles = [];
for (const s of all) {
  if (seenIds.has(s.id)) continue;
  seenIds.add(s.id);
  const base = textBase(s);
  if (!base || !TEXT_FILES.has(base)) continue;
  const key = titleKey(s.title, s.author && s.author.name ? s.author.name : s.author);
  if (existingTitles.some((x) => x.key === key)) continue;
  existing.push(s);
  existingTitles.push({ key, toks: new Set(tokens(s.title)) });
}
const BASE_KEYS = ["STORIES", "EXTRA_STORIES", "MORE_STORIES", "NEW_STORIES_A", "NEW_STORIES_B", "NEW_STORIES_D", "NEW_STORIES_E", "NEW_STORIES_F", "REAL_STORIES", "MORE_REAL_STORIES", "MORE_REAL_STORIES_2", "MORE_REAL_STORIES_3", "MORE_REAL_STORIES_4"];
const baseIds = new Set();
for (const k of BASE_KEYS) for (const s of (win[k] || [])) if (s && s.id) baseIds.add(s.id);
const extrasVisible = existing.filter((s) => !baseIds.has(s.id));
if (extrasVisible.length) {
  const list = extrasVisible.map((s) => { const c = { ...s }; delete c._set; return c; });
  fs.writeFileSync(path.join(JS, "data-catalog-0.js"), "/* Books recovered from the old deferred batches (already have real local text). */\nwindow.CATALOG_BOOKS_0 = " + JSON.stringify(list) + ";\n", "utf8");
} else {
  try { fs.unlinkSync(path.join(JS, "data-catalog-0.js")); } catch (e) {}
}
console.log("Existing working books:", existing.length, "| recovered extras:", extrasVisible.length);

// ---- 2. Real Gutenberg catalogue candidates ----
const gids = new Set();
try {
  const map = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/.gutenberg-map.json"), "utf8"));
  for (const v of Object.values(map)) String(v.gid || "").split("+").forEach((g) => { if (g) gids.add(g); });
} catch (e) {}
for (const s of existing) if (s.gid) gids.add(String(s.gid));

function parseCsv(text) {
  const rows = []; let row = [], cur = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); cur = ""; rows.push(row); row = []; }
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const rows = parseCsv(fs.readFileSync(CATALOG, "utf8"));
const head = rows[0].map((h) => h.trim());
const ci = {}; head.forEach((h, i) => (ci[h] = i));

function genreFor(text, subject) {
  const s = (text + " " + subject).toLowerCase();
  if (/science fiction|sci-fi|time travel|space flight/.test(s)) return "Science Fiction";
  if (/detective|mystery|murder|sherlock|private investigator/.test(s)) return "Mystery";
  if (/horror|ghost|vampire|monster|gothic/.test(s)) return "Horror";
  if (/fantasy|fairy tale|fairy tales|magic|elves|dragons/.test(s)) return "Fantasy";
  if (/romance|love stories|romantic/.test(s)) return "Romance";
  if (/humor|humour|comic|satire|wit and humor/.test(s)) return "Humor";
  if (/thriller|spy|suspense/.test(s)) return "Thriller";
  if (/adventure|sea stories|western|frontier|shipwreck/.test(s)) return "Adventure";
  if (/historical fiction/.test(s)) return "Historical Fiction";
  if (/poetry|poems|drama|plays|tragedy|comedy/.test(s)) return "Drama";
  if (/essay|philosophy|history|biography|science|politics|religion/.test(s)) return "Non-fiction";
  return "Drama";
}
const PALETTES = [
  ["#1d1a2b", "#4a3566", "#e8c468", "#f6f1e4"],
  ["#10222c", "#1f5162", "#f0b35e", "#f3efe4"],
  ["#2a1417", "#6d2531", "#ffd6a5", "#fff3e6"],
  ["#12211a", "#2b6248", "#cfe28f", "#f4f8ec"],
  ["#1a1a1f", "#40414f", "#d7c6a3", "#f5f1e8"],
  ["#14203a", "#2f4f8f", "#9ad0ff", "#eef3ff"],
  ["#2b2113", "#7a5a2b", "#f4d9a0", "#f8f2e2"],
  ["#0f2420", "#21615a", "#ffd28a", "#effaf6"],
  ["#291419", "#7a2b3a", "#e8b06a", "#fff1e4"]
];
const MOTIFS = ["contour", "hill", "lines", "stars", "arches", "steam", "curtain", "sun", "static"];

const need = TARGET_TOTAL - existing.length;
const cands = [];
for (let r = 1; r < rows.length; r++) {
  const row = rows[r];
  if (!row || row.length < 6) continue;
  const id = String(row[ci["Text#"]] || "").trim();
  const type = String(row[ci["Type"]] || "").trim();
  const lang = String(row[ci["Language"]] || "").trim();
  const title = String(row[ci["Title"]] || "").replace(/\s+/g, " ").trim();
  const authors = String(row[ci["Authors"]] || "").trim();
  const subjects = String(row[ci["Subjects"]] || "").trim();
  const locc = String(row[ci["LoCC"]] || "").trim();
  const shelves = String(row[ci["Bookshelves"]] || "").trim();
  if (!/^\d+$/.test(id) || type !== "Text" || !/(^|;)en($|;)/.test(lang)) continue;
  if (!title || !authors || gids.has(id)) continue;
  if (/^(none|anonymous|various|unknown)$/i.test(authors)) continue;
  if (title.length > 110) continue;
  if (/(complete works|volume|vol\.|part \d|selections|dictionary|thesaurus|encyclop|index|catalog|catalogue|annual report|magazine|gazette|almanac|directory|proceedings|transactions|bulletin|statutes|laws of|report of|journal of|review|reader|grammar|spelling|arithmetic|cookbook|handbook|manual of|guide to|jargon file|book of mormon|doctrine and covenants|pearl of great price|who.s who|year.?book|blue book|bibliography|periodical|concordance)/i.test(title)) continue;
  const isLit = /fiction|novel|stories|short stories|poetry|poems|drama|plays|mystery|detective|horror|ghost|fantasy|fairy|romance|adventure|humor|humour|children|folklore|legend|myth/i.test(shelves + " " + subjects) || /^(P|PR|PS|PQ|PT|PG|PZ)/.test(locc);
  const isNonFic = /finance|stock|business|economics|money|invest|game|sport|science|history|philosophy|politics|religion|biography|essay|psychology|medicine|health|travel|cook|art|music/i.test(shelves + " " + subjects);
  if (!isLit && !isNonFic) continue;
  const rawAuthor = authors.split(";")[0].replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*\)/g, " ").trim();
  const aparts = rawAuthor.split(",").map((x) => x.replace(/\b\d{3,4}\s*-?\s*(\d{2,4})?\b/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const author = (aparts.length >= 2 ? aparts.slice(1).join(" ") + " " + aparts[0] : (aparts[0] || rawAuthor)).replace(/\s+/g, " ").trim() || authors;
  const titleToks = tokens(title);
  if (!titleToks.length) continue;
  let dup = false;
  for (const ex of existingTitles) {
    let hit = 0;
    for (const w of titleToks) if (ex.toks.has(w)) hit++;
    if (hit >= Math.max(2, Math.ceil(titleToks.length * 0.6))) { dup = true; break; }
  }
  if (dup) continue;
  cands.push({ id, title, author, subjects, shelves });
}
cands.sort((a, b) => Number(a.id) - Number(b.id));
console.log("Candidates:", cands.length, "| need:", need);

const takenSlugs = new Set(existing.map((s) => s.id));
const takenKeys = new Set(existing.map((s) => titleKey(s.title, s.author && s.author.name ? s.author.name : s.author)));
const perAuthor = new Map();
const chosen = [];
for (const c of cands) {
  if (chosen.length >= need) break;
  const ak = norm(c.author);
  if ((perAuthor.get(ak) || 0) >= 8) continue;
  const key = titleKey(c.title, c.author);
  if (takenKeys.has(key)) continue;
  takenKeys.add(key);
  perAuthor.set(ak, (perAuthor.get(ak) || 0) + 1);
  let slug = slugify(c.title);
  if (!slug || slug.length < 3) slug = "book-" + c.id;
  if (takenSlugs.has(slug)) slug = slug + "-" + c.id;
  takenSlugs.add(slug);
  const gid = c.id;
  const genre = genreFor(c.title + " " + c.shelves, c.subjects + " " + c.shelves);
  const firstSubject = c.subjects.split(";")[0].trim().slice(0, 90);
  const desc = "Public domain " + genre.toLowerCase() + " by " + c.author + ". Project Gutenberg eBook #" + gid + (firstSubject ? ". " + firstSubject + "." : ".");
  chosen.push({
    id: slug,
    gid: Number(gid),
    title: c.title,
    author: { name: c.author, handle: slugify(c.author.split(" ").pop()) || "author" },
    genre,
    tags: [genre.toLowerCase(), "public domain", "classic"],
    desc,
    complete: true,
    reads: 0,
    votes: 0,
    updated: "Classic",
    palette: PALETTES[chosen.length % PALETTES.length],
    motif: MOTIFS[chosen.length % MOTIFS.length],
    cover: "https://www.gutenberg.org/cache/epub/" + gid + "/pg" + gid + ".cover.medium.jpg",
    chapters: [{ title: "Chapter 1", body: "", comments: [] }],
    textUrl: "/api/book-text?gid=" + gid
  });
}
console.log("Chosen new books:", chosen.length, "| total with existing:", chosen.length + existing.length);
for (const f of fs.readdirSync(JS)) if (/^data-catalog-[1-9]\d*\.js$/.test(f)) fs.unlinkSync(path.join(JS, f));
let fileNo = 1;
for (let i = 0; i < chosen.length; i += CHUNK) {
  const chunk = chosen.slice(i, i + CHUNK);
  const file = path.join(JS, "data-catalog-" + fileNo + ".js");
  fs.writeFileSync(file, "/* Project Gutenberg catalogue batch " + fileNo + " — real metadata, real Gutenberg covers, text via /api/book-text */\nwindow.CATALOG_BOOKS_" + fileNo + " = " + JSON.stringify(chunk) + ";\n", "utf8");
  console.log("wrote", path.basename(file), chunk.length, "books", Math.round(fs.statSync(file).size / 1024) + "KB");
  fileNo++;
}
console.log("FILES", fileNo - 1, "TOTAL", chosen.length + existing.length);
