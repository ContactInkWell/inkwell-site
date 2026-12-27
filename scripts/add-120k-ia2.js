/* Add real Internet Archive books with real covers, by subject queries
   (each query = one deferred batch, up to 5,000 books).
   Run: "$FREEBUFF_BUN" scripts/add-120k-ia2.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const ROWS = 5000;
const START_IDX = Number(process.env.START_IDX || 0);
const END_IDX = Number(process.env.END_IDX || 60);
const QUERIES = [
  "subject:fiction", "subject:history", "subject:science", "subject:poetry", "subject:biography",
  "subject:novel", "subject:literature", "collection:americana", "collection:opensource",
  "collection:library_of_congress", "subject:philosophy", "subject:religion", "subject:travel",
  "subject:adventure", "subject:mystery", "subject:romance", "subject:drama", "subject:essays",
  "subject:children's literature", "subject:fantasy", "subject:politics", "subject:economics",
  "subject:education", "subject:art", "subject:music", "subject:medicine", "subject:law",
  "subject:technology", "subject:agriculture", "subject:astronomy",
  "subject:cooking", "subject:travel", "subject:gardening", "subject:sports", "subject:chess",
  "subject:language", "subject:linguistics", "subject:mathematics", "subject:physics", "subject:chemistry",
  "subject:biology", "subject:geology", "subject:engineering", "subject:business", "subject:psychology",
  "subject:sociology", "subject:anthropology", "subject:archaeology", "subject:mythology", "subject:folklore",
  "subject:military", "subject:navy", "subject:aviation", "subject:architecture", "collection:smithsonian",
  "collection:getty", "collection:metmuseum"
];
const logFile = path.join(ROOT, "tmp", "add-ia2.log");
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
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55).replace(/-+$/g, "");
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
  const ids = new Set(), titles = new Set();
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
async function fetchQuery(q) {
  const url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent("mediatype:texts AND language:eng AND " + q) +
    "&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=subject&fl[]=year&sort[]=downloads+desc&rows=" + ROWS + "&page=1&output=json";
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      return (j.response && j.response.docs) || [];
    } catch (e) {
      log(q + " try " + (i + 1) + " failed: " + e.message);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  return null;
}
(async () => {
  log("start idx " + START_IDX + ".." + (END_IDX - 1));
  const seen = existingKeys();
  let added = 0, skipped = 0;
  for (let i = START_IDX; i < Math.min(END_IDX, QUERIES.length); i++) {
    const fileNo = i + 3;
    const outFile = path.join(JS, "data-catalog-IA2-" + fileNo + ".js");
    if (fs.existsSync(outFile)) { log("query " + i + " file exists, skip"); continue; }
    const docs = await fetchQuery(QUERIES[i]);
    if (!docs) { log("query " + i + " FAILED"); continue; }
    const list = [];
    for (const d of docs) {
      const title = String(d.title || "").replace(/\s+/g, " ").trim();
      const ident = String(d.identifier || "");
      if (!title || !ident) { skipped++; continue; }
      const creatorRaw = Array.isArray(d.creator) ? d.creator[0] : (d.creator || "Unknown");
      const creator = String(creatorRaw).replace(/\s+/g, " ").trim().slice(0, 70) || "Unknown";
      const key = norm(title) + "|" + norm(creator);
      let slug = slugify(title) || slugify(ident);
      let id = slug, n = 2;
      if (seen.ids.has(id) || seen.titles.has(key)) { skipped++; continue; }
      while (seen.ids.has(id)) id = slug + "-" + (n++);
      seen.ids.add(id); seen.titles.add(key);
      const h = hash(id);
      const genre = genreFor(d.subject, title);
      const year = d.year ? String(Array.isArray(d.year) ? d.year[0] : d.year).slice(0, 4) : "";
      list.push({
        id: id, gid: null, olKey: "", title: title.slice(0, 160),
        author: { name: creator, handle: slugify(creator).split("-")[0] || "unknown" },
        genre: genre, tags: ["archive.org", "classic"],
        desc: genre + " by " + creator + (year ? " (" + year + ")" : "") + ".",
        complete: false, reads: 0, votes: 0, updated: "Classic",
        palette: PALETTES[h % PALETTES.length], motif: MOTIFS[(h >> 3) % MOTIFS.length],
        cover: "https://archive.org/services/img/" + encodeURIComponent(ident),
        chapters: [{ title: "Chapter 1", body: "", comments: [] }], textUrl: ""
      });
    }
    if (list.length) fs.writeFileSync(outFile, "/* Real Internet Archive books with real cover images. */\nwindow.CATALOG_BOOKS_IA2_" + fileNo + " = " + JSON.stringify(list) + ";\n", "utf8");
    added += list.length;
    log("query " + i + " (" + QUERIES[i] + "): docs=" + docs.length + " added=" + list.length + " totalAdded=" + added + " skipped=" + skipped);
  }
  log("DONE totalAdded=" + added + " skipped=" + skipped);
})();
