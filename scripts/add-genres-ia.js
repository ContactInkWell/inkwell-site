/* Add more real Internet Archive books for popular genres, a separate Education
   section (NCERT, CBSE and school/college reference), and other topics
   (Gaming, Stocks & Money, Daily Life). Real covers come from archive.org.
   Run: "$FREEBUFF_BUN" scripts/add-genres-ia.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const ROWS = Number(process.env.ROWS || 1500);
const logFile = path.join(ROOT, "tmp", "add-genres.log");
const log = (m) => { const line = new Date().toISOString() + " " + m; fs.appendFileSync(logFile, line + "\n"); console.log(line); };

const SECTIONS = [
  { genre: "Dark Romance", prefix: "GEN", queries: ["dark romance", "billionaire romance", "mafia romance", "romantic suspense"] },
  { genre: "Humor", prefix: "GEN", queries: ["humorous stories", "humor fiction", "comic novel", "satire"] },
  { genre: "Teen Fiction", prefix: "GEN", queries: ["young adult fiction", "teen fiction", "juvenile fiction"] },
  { genre: "Thriller", prefix: "GEN", queries: ["subject:thrillers", "thriller fiction", "spy fiction", "suspense fiction"] },
  { genre: "Horror", prefix: "GEN", queries: ["subject:horror", "horror stories", "ghost stories", "gothic fiction"] },
  { genre: "Mystery", prefix: "GEN", queries: ["mystery fiction", "detective fiction", "crime fiction"] },
  { genre: "Fantasy", prefix: "GEN", queries: ["subject:fantasy", "fantasy fiction", "fairy tales"] },
  { genre: "Historical Fiction", prefix: "GEN", queries: ["historical fiction", "historical novels"] },
  { genre: "Psychological Thriller", prefix: "GEN", queries: ["psychological fiction", "psychological thriller", "suspense fiction"] },
  { genre: "Gaming", prefix: "GEN", queries: ["video games", "gaming", "game design", "chess"] },
  { genre: "Stocks & Money", prefix: "GEN", queries: ["stock market", "investing", "personal finance", "economics"] },
  { genre: "Daily Life", prefix: "GEN", queries: ["self-help", "cooking", "gardening", "home economics", "etiquette"] },
  { genre: "Education", prefix: "EDU", rows: 900, queries: [
    "NCERT", "NCERT class 6", "NCERT class 7", "NCERT class 8", "NCERT class 9", "NCERT class 10", "NCERT class 11", "NCERT class 12",
    "CBSE", "school textbook", "mathematics textbook", "physics textbook", "chemistry textbook", "biology textbook",
    "english grammar textbook", "indian history textbook", "geography textbook", "economics textbook", "computer science textbook",
    "competitive exam guide"
  ] }
];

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

async function fetchQuery(q, rows) {
  const url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent("mediatype:texts AND " + q) +
    "&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=subject&fl[]=year&sort[]=downloads+desc&rows=" + rows + "&page=1&output=json";
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const j = await res.json();
      return (j.response && j.response.docs) || [];
    } catch (e) {
      try { log(q + " try " + (i + 1) + " failed: " + e.message); } catch (e2) {}
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  return null;
}

function classTag(title, subject) {
  const s = (title + " " + subject).toLowerCase();
  let m = s.match(/class\s*(6|7|8|9|10|11|12)\b/);
  if (m) return "class " + m[1];
  m = s.match(/\bclass[-_ ]?(vi|vii|viii|ix|x|xi|xii)\b/);
  if (m) { const map = { vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 }; return "class " + map[m[1]]; }
  return "";
}
function subjectTag(title, subject) {
  const s = (title + " " + subject).toLowerCase();
  if (/mathematic|\bmaths?\b/.test(s)) return "Mathematics";
  if (/physics/.test(s)) return "Physics";
  if (/chemistry/.test(s)) return "Chemistry";
  if (/biology|botany|zoology/.test(s)) return "Biology";
  if (/social science|civics|political science/.test(s)) return "Social Science";
  if (/history/.test(s)) return "History";
  if (/geography/.test(s)) return "Geography";
  if (/english|grammar|literature/.test(s)) return "English";
  if (/hindi/.test(s)) return "Hindi";
  if (/economics/.test(s)) return "Economics";
  if (/computer|informatics|programming/.test(s)) return "Computer Science";
  if (/accountancy|commerce|business studies/.test(s)) return "Commerce";
  if (/science/.test(s)) return "Science";
  return "";
}

(async () => {
  log("start");
  const seen = existingKeys();
  const fileCount = {};
  let totalAdded = 0;
  const makeItem = (d, genre, section) => {
    const title = String(d.title || "").replace(/\s+/g, " ").trim();
    const ident = String(d.identifier || "");
    if (!title || !ident) return null;
    const creatorRaw = Array.isArray(d.creator) ? d.creator[0] : (d.creator || "Unknown");
    const creator = String(creatorRaw).replace(/\s+/g, " ").trim().slice(0, 70) || "Unknown";
    const key = norm(title) + "|" + norm(creator);
    if (seen.titles.has(key)) return null;
    let slug = slugify(title) || slugify(ident);
    let id = slug, n = 2;
    if (seen.ids.has(id)) return null;
    while (seen.ids.has(id)) id = slug + "-" + (n++);
    seen.ids.add(id); seen.titles.add(key);
    const h = hash(id);
    const subj = Array.isArray(d.subject) ? d.subject.join("; ") : String(d.subject || "");
    const year = d.year ? String(Array.isArray(d.year) ? d.year[0] : d.year).slice(0, 4) : "";
    const tags = ["archive.org", "classic"];
    let desc = genre + " by " + creator + (year ? " (" + year + ")" : "") + ".";
    if (genre === "Education") {
      tags.push("education");
      const cl = classTag(title, subj);
      const sb = subjectTag(title, subj);
      if (/ncert/i.test(title + " " + subj)) tags.push("ncert");
      if (/cbse/i.test(title + " " + subj)) tags.push("cbse");
      if (cl) tags.push(cl);
      if (sb) tags.push(sb.toLowerCase());
      if (!cl) tags.push("college & exams");
      desc = "Study and reference book" + (sb ? " for " + sb : "") + (cl ? " (" + cl + ")" : "") + ": " + title + " by " + creator + (year ? " (" + year + ")" : "") + ".";
    }
    return {
      id: id, gid: null, olKey: "", title: title.slice(0, 160),
      author: { name: creator, handle: slugify(creator).split("-")[0] || "unknown" },
      genre: genre, tags: tags, desc: desc,
      complete: false, reads: 0, votes: 0, updated: "Classic",
      palette: PALETTES[h % PALETTES.length], motif: MOTIFS[(h >> 3) % MOTIFS.length],
      cover: "https://archive.org/services/img/" + encodeURIComponent(ident),
      chapters: [{ title: "Chapter 1", body: "", comments: [] }], textUrl: ""
    };
  };

  const tasks = [];
  for (const sec of SECTIONS) {
    const rows = sec.rows || ROWS;
    for (const q of sec.queries) tasks.push({ sec, q, rows });
  }
  const POOL = 4;
  let cursor = 0;
  const results = [];
  async function worker() {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      const docs = await fetchQuery("language:eng AND (" + t.q + ")", t.rows);
      results.push({ t, docs });
    }
  }
  await Promise.all(Array.from({ length: POOL }, worker));

  // Save in section order so class/subject coverage is spread across files.
  for (const sec of SECTIONS) {
    const prefix = sec.prefix || "GEN";
    const items = [];
    for (const q of sec.queries) {
      const r = results.find((x) => x.t.sec === sec && x.t.q === q);
      const docs = (r && r.docs) || [];
      let addedHere = 0;
      for (const d of docs) {
        const it = makeItem(d, sec.genre, sec);
        if (it) { items.push(it); addedHere++; }
      }
      log(sec.genre + " | " + q + ": docs=" + docs.length + " added=" + addedHere);
    }
    if (!items.length) continue;
    const chunk = prefix === "EDU" ? 400 : 1200;
    let n = (fileCount[prefix] || 0) + 1;
    for (let i = 0; i < items.length; i += chunk) {
      const part = items.slice(i, i + chunk);
      const out = path.join(JS, "data-catalog-" + prefix + "-" + n + ".js");
      fs.writeFileSync(out, "/* Real Internet Archive books with real covers (" + sec.genre + "). */\nwindow.CATALOG_BOOKS_" + prefix + "_" + n + " = " + JSON.stringify(part) + ";\n", "utf8");
      n++;
      totalAdded += part.length;
    }
    fileCount[prefix] = n - 1;
    log(sec.genre + ": saved " + items.length + " books");
  }
  log("DONE added=" + totalAdded + " files=" + JSON.stringify(fileCount));
})();
