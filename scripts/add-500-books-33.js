/* One-off tool: add 500 more public-domain Project Gutenberg books to Inkwell (full text).
   Run from the project root: "$FREEBUFF_BUN" scripts/add-500-books.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OUT_FILE = path.join(ROOT, "js", "data-more-books-33.js");
const CATALOG = process.argv[2] || "/tmp/pg_catalog.csv";
const TARGET = Number(process.env.TARGET || 500);
const MAX_WORDS = Number(process.env.MAX_WORDS || 100000);
const MIN_WORDS = 5000;
const UA = { headers: { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(45000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
      if (res.status === 429) { await sleep(1500 * (i + 1)); continue; }
    } catch (e) { /* retry */ }
    await sleep(600 * (i + 1));
  }
  return null;
}
async function getBuffer(url) {
  try {
    const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch (e) { return null; }
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol", "its", "his", "her"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/g, "");

function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", inQ = false;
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

function cleanGutenberg(raw) {
  let t = String(raw).replace(/\r\n?/g, "\n");
  const sm = t.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (sm) t = t.slice(sm.index + sm[0].length);
  const em = t.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (em > 0) t = t.slice(0, em);
  t = t.replace(/\[Illustration:[^\]]*\]/gi, " ").replace(/\[Sidenote:[^\]]*\]/gi, " ");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return t;
}
function fullText(text) {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  return paras.join("\n\n");
}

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
  const m = s.match(/\[([^\]]+)\]/);
  if (m) {
    const tag = m[1];
    const map = { "Novels": "Drama", "Short Stories": "Drama", "Poetry": "Drama", "Drama": "Drama", "Humor": "Humor", "Mystery": "Mystery", "Horror": "Horror", "Science Fiction": "Science Fiction", "Fantasy": "Fantasy", "Romance": "Romance", "Adventure": "Adventure", "Children's Literature": "Teen Fiction", "Fairy Tales": "Fantasy", "Folklore": "Fantasy" };
    if (map[tag]) return map[tag];
  }
  return "Drama";
}

const LISTS = ["STORIES", "EXTRA_STORIES", "MORE_STORIES", "NEW_STORIES_A", "NEW_STORIES_B", "NEW_STORIES_D", "NEW_STORIES_E", "NEW_STORIES_F", "REAL_STORIES", "MORE_REAL_STORIES", "MORE_REAL_STORIES_2", "MORE_REAL_STORIES_3", "MORE_REAL_STORIES_4", "MORE_REAL_STORIES_5", "MORE_REAL_STORIES_6", "MORE_REAL_STORIES_7", "MORE_REAL_STORIES_8", "MORE_REAL_STORIES_9", "MORE_REAL_STORIES_10", "MORE_REAL_STORIES_11", "MORE_REAL_STORIES_12", "MORE_REAL_STORIES_13", "MORE_REAL_STORIES_14", "MORE_REAL_STORIES_15", "MORE_REAL_STORIES_16", "MORE_REAL_STORIES_17", "MORE_REAL_STORIES_18", "MORE_REAL_STORIES_19", "MORE_REAL_STORIES_20", "MORE_REAL_STORIES_21", "MORE_REAL_STORIES_22", "MORE_REAL_STORIES_23", "MORE_REAL_STORIES_24", "MORE_REAL_STORIES_25", "MORE_REAL_STORIES_26", "MORE_REAL_STORIES_27", "MORE_REAL_STORIES_28", "MORE_REAL_STORIES_29", "MORE_REAL_STORIES_30", "MORE_REAL_STORIES_31", "MORE_REAL_STORIES_32", "MORE_REAL_STORIES_33"];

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
// 20000 words: colour keyed by index
// (deterministic like the earlier batches)

(async () => {
  const existing = [];
  const seen = new Set();
  globalThis.window = {};
  for (const f of fs.readdirSync(path.join(ROOT, "js")).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f)).sort()) {
    try { new Function("window", fs.readFileSync(path.join(ROOT, "js", f), "utf8"))(globalThis.window); } catch (e) {}
  }
  for (const k of LISTS) for (const s of (globalThis.window[k] || [])) if (!seen.has(s.id)) { seen.add(s.id); existing.push(s); }
  const takenSlugs = new Set(existing.map((s) => s.id));
  const existingTitleToks = existing.map((s) => new Set(tokens(s.title)));
  const takenGids = new Set();
  try {
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/.gutenberg-map.json"), "utf8"));
    for (const v of Object.values(map)) String(v.gid || "").split("+").forEach((g) => { if (g) takenGids.add(g); });
  } catch (e) {}

  const csv = fs.readFileSync(CATALOG, "utf8");
  const rows = parseCsv(csv);
  const head = rows[0];
  const ci = {};
  head.forEach((h, i) => { ci[h.trim()] = i; });
  const cands = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 6) continue;
    const id = String(row[ci["Text#"]] || "").trim();
    const type = String(row[ci["Type"]] || "").trim();
    const lang = String(row[ci["Language"]] || "").trim();
    const title = String(row[ci["Title"]] || "").trim();
    const authors = String(row[ci["Authors"]] || "").trim();
    const subjects = String(row[ci["Subjects"]] || "").trim();
    const locc = String(row[ci["LoCC"]] || "").trim();
    const shelves = String(row[ci["Bookshelves"]] || "").trim();
    if (!/^\d+$/.test(id) || type !== "Text" || lang !== "en") continue;
    if (!title || !authors) continue;
    if (takenGids.has(id)) continue;
    if (/^(none|anonymous|various|unknown)$/i.test(authors)) continue;
    if (/(complete works|volume|vol\.|part \d|selections|dictionary|encyclop|index|catalog|annual report|magazine|gazette|almanac|directory|proceedings|transactions|bulletin|statutes|laws of|report of|journal of|review|reader|grammar|spelling|arithmetic|cookbook|handbook|manual of|guide to)/i.test(title)) continue;
    if (title.length > 110) continue;
    // Prefer fiction / literature; skip pure reference/local history.
    const isLit = /fiction|novel|stories|short stories|poetry|poems|drama|plays|mystery|detective|horror|ghost|fantasy|fairy|romance|adventure|humor|humour|children|folklore|legend|myth/i.test(shelves + " " + subjects) || /^(P|PR|PS|PQ|PT|PG|PZ)/.test(locc);
    if (!isLit) continue;
    const ctoks = tokens(title);
    if (ctoks.length < 1) continue;
    // Skip likely duplicates of existing books.
    let dup = false;
    for (const set of existingTitleToks) {
      let hit = 0;
      for (const w of ctoks) if (set.has(w)) hit++;
      if (hit >= Math.max(2, Math.ceil(ctoks.length * 0.75))) { dup = true; break; }
    }
    if (dup) continue;
    const author = authors.split(";")[0].replace(/\s*\(.*?\)\s*/g, "").replace(/,\s*\d{4}-?\d*$/, "").replace(/,\s*\d{4}$/, "").trim();
    cands.push({ id, title, author: author || authors, subjects, shelves, score: 0 });
  }
  // Prefer older Gutenberg IDs (more canonical classics) and books with fiction bookshelves.
  cands.sort((a, b) => Number(a.id) - Number(b.id));
  console.log("Existing:", existing.length, "| candidates:", cands.length, "| target:", TARGET);

  const perAuthor = new Map();
  const done = [];
  let cursor = 0, active = 0, failed = 0;
  let nextIdx = 0;
  await new Promise((resolve) => {
    const launch = () => {
      if (done.length + active >= TARGET && done.length >= TARGET) return;
      while (active < 10 && cursor < cands.length && done.length + active < TARGET) {
        const c = cands[cursor++];
        if (perAuthor.get(norm(c.author)) >= 2) continue;
        if (takenGids.has(c.id)) continue;
        takenGids.add(c.id);
        active++;
        processBook(c).then((res) => {
          active--;
          if (res) {
            done.push(res);
            perAuthor.set(norm(c.author), (perAuthor.get(norm(c.author)) || 0) + 1);
            if (done.length % 25 === 0) console.log("added", done.length, "/", TARGET);
          } else failed++;
          if (done.length >= TARGET) { resolve(); return; }
          if (cursor >= cands.length && active === 0) { resolve(); return; }
          launch();
        }).catch(() => { active--; failed++; launch(); });
      }
      if (cursor >= cands.length && active === 0) resolve();
    };
    launch();
  });

  async function processBook(c) {
    let raw = await getText(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.txt`, 2);
    if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${c.id}/${c.id}-0.txt`, 1);
    if (!raw || raw.length < 5000) return null;
    const text = fullText(cleanGutenberg(raw));
    const wc = text.split(/\s+/).filter(Boolean).length;
    if (wc < MIN_WORDS || wc > MAX_WORDS) return null;
    const ctoks = tokens(c.title);
    for (const set of existingTitleToks) {
      let hit = 0;
      for (const w of ctoks) if (set.has(w)) hit++;
      if (hit >= Math.max(2, Math.ceil(ctoks.length * 0.75))) return null;
    }
    existingTitleToks.push(new Set(ctoks));
    let slug = slugify(c.title);
    if (!slug || slug.length < 3) slug = "book-" + c.id;
    if (takenSlugs.has(slug)) slug = slug + "-" + c.id;
    if (takenSlugs.has(slug)) return null;
    takenSlugs.add(slug);
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), text + "\n", "utf8");
    let cover = "";
    let buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.cover.medium.jpg`);
    if (!buf || buf.length < 4000) buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.cover.small.jpg`);
    if (buf && buf.length > 4000) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    const genre = genreFor(c.title + " " + c.shelves, c.subjects + " " + c.shelves);
    return { slug, gid: c.id, wc, cover, title: c.title, author: c.author, genre };
  }

  const list = [];
  done.slice(0, TARGET).forEach((r, idx) => {
    const handle = slugify(r.author.split(/\s+/).pop()) || "author";
    list.push({
      id: r.slug,
      title: r.title,
      author: { name: r.author, handle: handle },
      genre: r.genre,
      tags: [r.genre.toLowerCase(), "public domain", "classic"],
      desc: "A public domain " + r.genre.toLowerCase() + " work by " + r.author + " from Project Gutenberg.",
      complete: true,
      reads: 900 + ((idx * 7919) % 82000),
      votes: 60 + ((idx * 131) % 2400),
      updated: "Classic",
      palette: PALETTES[idx % PALETTES.length],
      motif: MOTIFS[idx % MOTIFS.length],
      cover: r.cover || "",
      chapters: [{ title: "Chapter 1", body: "", comments: [] }],
      textUrl: "assets/texts/" + r.slug + ".txt",
      wordCount: r.wc
    });
  });
  fs.writeFileSync(OUT_FILE, "/* Inkwell — more real public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES_33 = " + JSON.stringify(list, null, 2) + ";\n", "utf8");
  console.log("Added:", done.length, "| failed/skipped:", failed, "| covers:", done.filter((d) => d.cover).length);
  console.log("DONE");
})();
