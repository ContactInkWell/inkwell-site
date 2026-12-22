/* One-off tool: add another batch of public-domain Project Gutenberg books to Inkwell (full text).
   Run from the project root: "$FREEBUFF_BUN" scripts/add-more-public-books.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OUT_FILE = path.join(ROOT, "js", "data-more-books-4.js");
const MAX_NEW = 40;
const UA = { headers: { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getText(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(500);
  }
  return null;
}
async function getJson(url) {
  try {
    const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) { return null; }
}
async function getBuffer(url) {
  try {
    const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch (e) { return null; }
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "");

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

async function searchGutenberg(title, author) {
  const url = "https://www.gutenberg.org/ebooks/search/?query=" + encodeURIComponent(title + " " + author);
  const html = await getText(url);
  if (!html) return [];
  const out = [];
  const parts = html.split('class="booklink"').slice(1);
  for (const p of parts.slice(0, 8)) {
    const idm = p.match(/href="\/ebooks\/(\d+)"/);
    const tm = p.match(/<span class="title">([^<]*)/);
    const am = p.match(/<span class="subtitle">([^<]*)/);
    if (idm && tm) out.push({ id: idm[1], title: decode(tm[1]).trim(), author: am ? decode(am[1]).trim() : "" });
  }
  return out;
}

function pickBest(results, title, author) {
  const tw = tokens(title);
  const aw = tokens(author);
  let best = null;
  for (const r of results) {
    const rt = new Set(tokens(r.title));
    const ra = norm(r.author);
    let hit = 0;
    tw.forEach((w) => { if (rt.has(w)) hit++; });
    const titleSim = tw.length ? hit / tw.length : 0;
    const authorOk = aw.length ? aw.some((w) => w.length > 2 && ra.includes(w)) : true;
    if (!authorOk) continue;
    if (titleSim < 0.6) continue;
    const score = titleSim + (authorOk ? 0.5 : 0);
    if (!best || score > best.score) best = { id: r.id, score, title: r.title, author: r.author, titleSim };
  }
  return best;
}

function cleanGutenberg(raw) {
  let t = String(raw).replace(/\r\n?/g, "\n");
  const sm = t.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (sm) t = t.slice(sm.index + sm[0].length);
  const em = t.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (em > 0) t = t.slice(0, em);
  t = t.replace(/\[Illustration:[^\]]*\]/gi, " ");
  t = t.replace(/\[Sidenote:[^\]]*\]/gi, " ");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return t;
}

function fullText(text) {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  return paras.join("\n\n");
}

async function wikiSummary(title) {
  for (const t of [title, title + " (novel)", title + " (play)"]) {
    const j = await getJson("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(t.replace(/ /g, "_")));
    if (j && j.type === "standard" && j.extract && j.extract.length > 70) {
      let ex = j.extract.replace(/\s+/g, " ").trim();
      if (ex.length > 280) {
        const cut = ex.slice(0, 277);
        const dot = cut.lastIndexOf(". ");
        ex = dot > 120 ? cut.slice(0, dot + 1) : cut.trimEnd() + "…";
      }
      return ex;
    }
  }
  return "";
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0, done = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx], e.message); out[idx] = null; }
      done++;
      if (done % 5 === 0) console.log("progress", done, "/", items.length);
      await sleep(100);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

const LISTS = ["STORIES", "EXTRA_STORIES", "MORE_STORIES", "NEW_STORIES_A", "NEW_STORIES_B", "NEW_STORIES_D", "NEW_STORIES_E", "NEW_STORIES_F", "REAL_STORIES", "MORE_REAL_STORIES", "MORE_REAL_STORIES_2", "MORE_REAL_STORIES_3", "MORE_REAL_STORIES_4"];

/* [title, author, genre] — all public domain. */
const BOOKS = [
  ["The Mysterious Island", "Jules Verne", "Adventure"],
  ["The Last of the Mohicans", "James Fenimore Cooper", "Adventure"],
  ["The Deerslayer", "James Fenimore Cooper", "Adventure"],
  ["The House of the Seven Gables", "Nathaniel Hawthorne", "Drama"],
  ["Twice-Told Tales", "Nathaniel Hawthorne", "Drama"],
  ["The Innocence of Father Brown", "G. K. Chesterton", "Mystery"],
  ["The Man Who Was Thursday", "G. K. Chesterton", "Thriller"],
  ["The Club of Queer Trades", "G. K. Chesterton", "Mystery"],
  ["The Napoleon of Notting Hill", "G. K. Chesterton", "Fantasy"],
  ["Orthodoxy", "G. K. Chesterton", "Non-fiction"],
  ["My Man Jeeves", "P. G. Wodehouse", "Humor"],
  ["The Iron Heel", "Jack London", "Science Fiction"],
  ["Burning Daylight", "Jack London", "Adventure"],
  ["The People of the Abyss", "Jack London", "Non-fiction"],
  ["The First Men in the Moon", "H. G. Wells", "Science Fiction"],
  ["The Food of the Gods", "H. G. Wells", "Science Fiction"],
  ["The Lair of the White Worm", "Bram Stoker", "Horror"],
  ["The Jewel of Seven Stars", "Bram Stoker", "Horror"],
  ["The Last Man", "Mary Shelley", "Science Fiction"],
  ["Mathilda", "Mary Shelley", "Drama"],
  ["The Monk", "Matthew Lewis", "Horror"],
  ["The Mysteries of Udolpho", "Ann Radcliffe", "Mystery"],
  ["The Italian", "Ann Radcliffe", "Mystery"],
  ["The Hunchback of Notre-Dame", "Victor Hugo", "Drama"],
  ["Ninety-Three", "Victor Hugo", "Historical Fiction"],
  ["Toilers of the Sea", "Victor Hugo", "Adventure"],
  ["Pere Goriot", "Honore de Balzac", "Drama"],
  ["Eugenie Grandet", "Honore de Balzac", "Drama"],
  ["Cousin Bette", "Honore de Balzac", "Drama"],
  ["Salammbo", "Gustave Flaubert", "Historical Fiction"],
  ["Sentimental Education", "Gustave Flaubert", "Drama"],
  ["Nana", "Emile Zola", "Drama"],
  ["L'Assommoir", "Emile Zola", "Drama"],
  ["Therese Raquin", "Emile Zola", "Thriller"],
  ["Bel-Ami", "Guy de Maupassant", "Drama"],
  ["Barchester Towers", "Anthony Trollope", "Drama"],
  ["The Eustace Diamonds", "Anthony Trollope", "Drama"],
  ["The Mill on the Floss", "George Eliot", "Drama"],
  ["Daniel Deronda", "George Eliot", "Drama"],
  ["The Law and the Lady", "Wilkie Collins", "Mystery"],
  ["The Haunted Hotel", "Wilkie Collins", "Horror"],
  ["Lorna Doone", "R. D. Blackmore", "Romance"],
  ["Rupert of Hentzau", "Anthony Hope", "Adventure"],
  ["The Master of Ballantrae", "Robert Louis Stevenson", "Adventure"],
  ["Stalky & Co.", "Rudyard Kipling", "Adventure"],
  ["The Chessmen of Mars", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Land That Time Forgot", "Edgar Rice Burroughs", "Science Fiction"],
  ["The House by the Churchyard", "Sheridan Le Fanu", "Horror"],
  ["Ghost Stories of an Antiquary", "M. R. James", "Horror"],
  ["Tales of Soldiers and Civilians", "Ambrose Bierce", "Drama"],
  ["Sixes and Sevens", "O. Henry", "Humor"],
  ["The Innocents Abroad", "Mark Twain", "Humor"],
  ["The Lost Prince", "Frances Hodgson Burnett", "Adventure"],
  ["A Tangled Web", "L. M. Montgomery", "Drama"],
  ["The Reluctant Dragon", "Kenneth Grahame", "Fantasy"],
  ["The Water of the Wondrous Isles", "William Morris", "Fantasy"],
  ["Time and the Gods", "Lord Dunsany", "Fantasy"],
  ["Kwaidan", "Lafcadio Hearn", "Horror"],
  ["The Chronicles of Clovis", "Saki", "Humor"],
  ["Beasts and Super-Beasts", "Saki", "Humor"],
  ["The Narrative of Arthur Gordon Pym", "Edgar Allan Poe", "Adventure"],
  ["Typee", "Herman Melville", "Adventure"],
  ["Bayou Folk", "Kate Chopin", "Drama"],
  ["The Wings of the Dove", "Henry James", "Drama"],
  ["What Maisie Knew", "Henry James", "Drama"],
  ["New Grub Street", "George Gissing", "Drama"],
  ["The Odd Women", "George Gissing", "Drama"],
  ["The Old Wives' Tale", "Arnold Bennett", "Drama"],
  ["Nostromo", "Joseph Conrad", "Adventure"],
  ["The Secret Agent", "Joseph Conrad", "Thriller"],
  ["Typhoon", "Joseph Conrad", "Adventure"],
  ["The Elusive Pimpernel", "Baroness Orczy", "Adventure"],
  ["The Black Swan", "Rafael Sabatini", "Adventure"],
  ["Bardelys the Magnificent", "Rafael Sabatini", "Adventure"],
  ["Riders of the Purple Sage", "Zane Grey", "Adventure"],
  ["The Virginian", "Owen Wister", "Adventure"]
];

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
const hashStr = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

function loadWindow() {
  globalThis.window = {};
  for (const f of fs.readdirSync(path.join(ROOT, "js")).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f)).sort()) {
    try { new Function("window", fs.readFileSync(path.join(ROOT, "js", f), "utf8"))(globalThis.window); } catch (e) {}
  }
}

(async () => {
  loadWindow();
  const existing = [];
  const seen = new Set();
  for (const k of LISTS) for (const s of (globalThis.window[k] || [])) if (!seen.has(s.id)) { seen.add(s.id); existing.push(s); }
  const takenSlugs = new Set(existing.map((s) => s.id));
  const takenTitles = new Set(existing.map((s) => tokens(s.title).join(" ")));
  const jobs = BOOKS.filter((b) => !takenTitles.has(tokens(b[0]).join(" "))).slice(0, MAX_NEW);
  console.log("Existing books:", existing.length, "| candidates:", jobs.length);
  const usedGids = new Set();
  const results = await mapLimit(jobs, 4, async (b) => {
    const [title, author, genre] = b;
    const found = await searchGutenberg(title, author);
    const best = pickBest(found, title, author);
    if (!best) return { title, ok: false, why: "not found" };
    if (usedGids.has(best.id)) return { title, ok: false, why: "dup gid " + best.id };
    usedGids.add(best.id);
    let raw = await getText(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.txt`, 1);
    if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${best.id}/${best.id}-0.txt`, 1);
    if (!raw || raw.length < 5000) return { title, ok: false, why: "no raw " + best.id };
    const text = fullText(cleanGutenberg(raw));
    const wc = text.split(/\s+/).filter(Boolean).length;
    if (wc < 5000) return { title, ok: false, why: "too short " + wc };
    let slug = slugify(title);
    if (!slug) slug = "book-" + best.id;
    if (takenSlugs.has(slug)) slug = slug + "-" + best.id;
    if (takenSlugs.has(slug)) return { title, ok: false, why: "slug taken " + slug };
    takenSlugs.add(slug);
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), text + "\n", "utf8");
    let cover = "";
    let buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.cover.medium.jpg`);
    if (!buf || buf.length < 4000) buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.cover.small.jpg`);
    if (buf && buf.length > 4000) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    let desc = await wikiSummary(title);
    if (!desc) desc = "A classic " + genre.toLowerCase() + " work by " + author + ", in the public domain.";
    if (desc.length > 300) desc = desc.slice(0, 297).trimEnd() + "…";
    return { slug, ok: true, found: best, wc, cover, title, author, genre, desc };
  });
  const done = results.filter((r) => r && r.ok);
  for (const r of results.filter((r) => r && !r.ok)) console.log("  skip:", r.title, "-", r.why);
  const list = [];
  let i = 0;
  for (const r of done) {
    const idx = i++;
    const handle = slugify(r.author.split(/\s+/).pop());
    list.push({
      id: r.slug,
      title: r.title,
      author: { name: r.author, handle: handle },
      genre: r.genre,
      tags: [r.genre.toLowerCase(), "public domain", "classic"],
      desc: r.desc,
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
  }
  fs.writeFileSync(OUT_FILE, "/* Inkwell — more real public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES_4 = " + JSON.stringify(list, null, 2) + ";\n", "utf8");
  console.log("Added:", done.length, "| covers:", done.filter((d) => d.cover).length);
  done.forEach((d) => console.log("  +", d.slug, d.wc, "words", d.cover ? "cover" : "no cover", "(gid " + d.found.id + ")"));
  console.log("DONE");
})();
