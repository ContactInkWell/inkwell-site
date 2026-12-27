/* Add ~120,000 real Internet Archive books with real cover images.
   Run from project root: "$FREEBUFF_BUN" scripts/add-120k-ia.js
   Each page of 5,000 books becomes one deferred catalog batch:
   js/data-catalog-IA2-<page>.js -> window.CATALOG_BOOKS_IA2_<page> */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const PAGES = Number(process.env.PAGES || 24);
const ROWS = 5000;
const START = Number(process.env.START_PAGE || 1);
const logFile = path.join(ROOT, "tmp", "add-ia.log");
const log = (m) => { const line = new Date().toISOString() + " " + m; fs.appendFileSync(logFile, line + "\n"); console.log(line); };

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
function genreFor(subject, title) {
  const s = (Array.isArray(subject) ? subject.join(" ") : String(subject || "")) + " " + (title || "");
  const t = s.toLowerCase();
  if (/science fiction|sci-fi|space|robot/.test(t)) return "Science Fiction";
  if (/mystery|detective|crime|murder|sherlock/.test(t)) return "Mystery";
  if (/horror|ghost|vampire|gothic|monster/.test(t)) return "Horror";
  if (/fantasy|fairy|magic|dragon/.test(t)) return "Fantasy";
  if (/romance|love stor/.test(t)) return "Romance";
  if (/humor|humour|comic|satire/.test(t)) return "Humor";
  if (/thriller|spy|suspense/.test(t)) return "Thriller";
  if (/adventure|western|sea stor|travel/.test(t)) return "Adventure";
  if (/poetry|poems|drama|plays|theatre|theater/.test(t)) return "Drama";
  if (/history|biography|science|philosophy|religion|politics|essay|nonfiction|non-fiction/.test(t)) return "Non-fiction";
  const m = t.match(/\[([^\]]+)\]/);
  if (m) {
    const map = { "novels": "Drama", "short stories": "Drama", "poetry": "Drama", "drama": "Drama", "humor": "Humor", "mystery": "Mystery", "horror": "Horror", "science fiction": "Science Fiction", "fantasy": "Fantasy", "romance": "Romance", "adventure": "Adventure", "children's literature": "Teen Fiction", "fairy tales": "Fantasy" };
    if (map[m[1]]) return map[m[1]];
  }
  return "Drama";
}

function existingKeys() {
  globalThis.window = {};
  for (const f of fs.readdirSync(JS).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f))) {
    try { new Function("window", fs.readFileSync(path.join(JS, f), "utf8"))(globalThis.window); } catch (e) {}
  }
  const ids = new Set();
  const titles = new Set();
  for (const k of Object.keys(globalThis.window)) {
    const arr = globalThis.window[k];
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s || !s.id || !s.title) continue;
      ids.add(String(s.id).toLowerCase());
      titles.add(norm(s.title) + "|" + norm(s.author && s.author.name ? s.author.name : s.author));
    }
  }
  return { ids, titles };
}

async function fetchPage(page) {
  const url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent("mediatype:texts AND language:eng AND title:*") +
    "&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=subject&fl[]=year&sort[]=downloads+desc&rows=" + ROWS + "&page=" + page + "&output=json";
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      return (j.response && j.response.docs) || [];
    } catch (e) {
      log("page " + page + " try " + (i + 1) + " failed: " + e.message);
      await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
    }
  }
  return null;
}

(async () => {
  log("start: pages " + START + ".." + (START + PAGES - 1));
  const seen = existingKeys();
  let added = 0, skipped = 0;
  for (let p = START; p < START + PAGES; p++) {
    const outFile = path.join(JS, "data-catalog-IA2-" + p + ".js");
    if (fs.existsSync(outFile)) { log("page " + p + " exists, skip"); continue; }
    const docs = await fetchPage(p);
    if (!docs) { log("page " + p + " FAILED after retries"); continue; }
    const list = [];
    for (const d of docs) {
      const title = String(d.title || "").replace(/\s+/g, " ").trim();
      if (!title || !d.identifier) { skipped++; continue; }
      const creatorRaw = Array.isArray(d.creator) ? d.creator.join(", ") : (d.creator || "Unknown");
      const creator = String(creatorRaw).replace(/\s+/g, " ").trim().slice(0, 80) || "Unknown";
      const key = norm(title) + "|" + norm(creator);
      const ident = String(d.identifier);
      let slug = slugify(title) || slugify(ident);
      let id = slug;
      if (seen.ids.has(id) || seen.titles.has(key)) { skipped++; continue; }
      let n = 2;
      while (seen.ids.has(id)) { id = slug + "-" + (n++); }
      seen.ids.add(id); seen.titles.add(key);
      const h = hash(id);
      const palette = PALETTES[h % PALETTES.length];
      const motif = MOTIFS[(h >> 3) % MOTIFS.length];
      const genre = genreFor(d.subject, title);
      const year = d.year ? String(Array.isArray(d.year) ? d.year[0] : d.year).slice(0, 4) : "";
      list.push({
        id: id,
        gid: null,
        olKey: "",
        title: title.slice(0, 180),
        author: { name: creator, handle: slugify(creator).split("-")[0] || "unknown" },
        genre: genre,
        tags: ["archive.org", "classic"],
        desc: "Public-domain " + genre.toLowerCase() + " by " + creator + (year ? " (" + year + ")" : "") + ". Internet Archive item " + ident + ".",
        complete: false,
        reads: 0,
        votes: 0,
        updated: "Classic",
        palette: palette,
        motif: motif,
        cover: "https://archive.org/services/img/" + encodeURIComponent(ident),
        chapters: [{ title: "Chapter 1", body: "", comments: [] }],
        textUrl: ""
      });
    }
    if (list.length) {
      fs.writeFileSync(outFile, "/* Real Internet Archive books (with real cover images). */\nwindow.CATALOG_BOOKS_IA2_" + p + " = " + JSON.stringify(list) + ";\n", "utf8");
    }
    added += list.length;
    log("page " + p + ": docs=" + docs.length + " added=" + list.length + " totalAdded=" + added + " skipped=" + skipped);
  }
  log("DONE totalAdded=" + added + " skipped=" + skipped);
})();
