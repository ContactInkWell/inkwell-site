/* One-off tool: add another batch of public-domain Project Gutenberg books to Inkwell.
   Cleans author names, normalises titles, checks genres and removes duplicate titles during import.
   Run from the project root: "$FREEBUFF_BUN" scripts/add-500-interesting.js */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OUT_FILE = path.join(ROOT, "js", "data-more-books-10.js");
const CATALOG = process.argv[2] || "tmp/pg_catalog.csv";
const TARGET = Number(process.env.TARGET || 500);
const MIN_WORDS = Number(process.env.MIN_WORDS || 12000);
const MAX_WORDS = Number(process.env.MAX_WORDS || 110000);
const MAX_PER_AUTHOR = 4;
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
// Alias-aware author key: first initial + surname (so "Elizabeth Gaskell" and
// "Elizabeth Cleghorn Gaskell", or "H. P. Lovecraft" and "Howard Phillips Lovecraft", count as one author).
function authorKey(name) {
  const k = norm(name).replace(/^(sir|dame|mrs|mr|miss|dr|rev|prof|baron|baroness|count|countess|general|col|colonel|capt|captain|lord|lady|madame|mme|freiherr|m)\s+/, "").trim();
  const t = k.split(" ").filter(Boolean);
  if (t.length <= 1) return k;
  return t[0][0] + " " + t[t.length - 1];
}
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

function decodeEntities(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}
const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "en", "for", "from", "if", "in", "into", "nor", "of", "on", "onto", "or", "over", "per", "the", "to", "up", "via", "vs", "with", "within", "without", "upon", "o", "de", "du", "des", "la", "le", "van", "von", "der", "da", "di", "del", "y", "el", "al", "et"]);
const KEEP_ACRONYMS = new Set(["i", "ii", "iii", "iv", "vi", "vii", "viii", "ix", "xi", "xii", "xiii", "xiv", "xv", "xvi", "xvii", "xviii", "xix", "xx", "us", "usa", "uk", "n", "s", "e", "w", "ne", "nw", "se", "sw"]);
function titleWord(w, forceCap) {
  if (!w) return w;
  if (/^[^A-Za-z0-9]+$/.test(w)) return w;
  const m = w.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'’.\-]+)([^A-Za-z0-9]*)$/);
  if (!m) return w;
  const [, pre, core, post] = m;
  const lower = core.toLowerCase();
  const letters = core.replace(/[^A-Za-z]/g, "");
  const allUpper = letters.length > 1 && letters === letters.toUpperCase();
  if (letters && allUpper) {
    if (KEEP_ACRONYMS.has(lower)) return pre + letters + post;
    if (["the", "and", "of", "a", "an", "in", "or", "to", "for"].includes(lower)) { /* fall through */ }
    else if (core.includes(".")) return pre + core + post; // dotted acronyms: A.D., U.S.A.
    else if (letters.length <= 3 && !/[AEIOUY]/.test(letters)) return pre + letters + post; // JRR, NYC
  }
  // Keep deliberate mixed case (McDonald, eBay) and digit+capital tokens (124C).
  const coreLetters = core.replace(/[^A-Za-z]/g, "");
  if (coreLetters.length > 1 && /[a-z]/.test(coreLetters.slice(1)) && /[A-Z]/.test(coreLetters.slice(1))) return pre + core + post;
  if (/[0-9]/.test(core) && /[A-Z]/.test(core)) return pre + core + post;
  if (!forceCap && SMALL_WORDS.has(lower)) {
    if (core !== core.toUpperCase()) return pre + core + post; // keep The / A as written
    if (core.length === 1) return pre + core + post;
    return pre + lower + post;
  }
  if (core.includes("-")) {
    const parts = core.split("-").map((p, i) => {
      const pl = p.toLowerCase();
      if (i > 0 && !forceCap && SMALL_WORDS.has(pl)) return p !== p.toUpperCase() ? p : pl;
      return titleWord(p, forceCap || i === 0);
    });
    return pre + parts.join("-") + post;
  }
  if (/['’]/.test(core)) {
    const ap = core.match(/^([^'’]+)(['’])(.*)$/);
    if (ap) {
      const base = ap[1], rest = ap[3];
      let b;
      if (!forceCap && SMALL_WORDS.has(base.toLowerCase())) b = base !== base.toUpperCase() ? base : base.toLowerCase();
      else b = /[a-z]/.test(base.slice(1)) && /[A-Z]/.test(base.slice(1)) ? base : base[0].toUpperCase() + base.slice(1).toLowerCase();
      let r = rest;
      if (/^[a-z]{1,2}$/.test(rest)) r = rest.toLowerCase();
      else if (rest) r = /[a-z]/.test(rest.slice(1)) && /[A-Z]/.test(rest.slice(1)) ? rest : rest[0].toUpperCase() + rest.slice(1).toLowerCase();
      return pre + b + ap[2] + r + post;
    }
  }
  return pre + core[0].toUpperCase() + lower.slice(1) + post;
}
function titleCase(t) {
  const words = String(t || "").trim().split(/\s+/);
  if (!words.length) return t;
  const out = [];
  let force = true;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    out.push(titleWord(w, force || i === words.length - 1));
    const bare = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
    force = /[:;?!]$/.test(w) || (/[.]$/.test(w) && bare.length > 2) || bare === "" || (/^["'(\[]/.test(w) && force);
  }
  return out.join(" ");
}
function cleanTitle(t) {
  t = decodeEntities(t).replace(/\s+/g, " ").trim();
  if (t.length > 62) {
    const short = t.split(/;\s*/)[0].trim();
    if (short.length >= 12) t = short;
  }
  return titleCase(t);
}
function cleanAuthor(a) {
  a = String(a || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b\d{3,4}\??\s*(?:BCE|BC|AD|CE)?\s*(?:-\s*\d{0,4}\??\s*(?:BCE|BC|AD|CE)?)?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  a = a.replace(/^,+|,+$/g, "").trim();
  if (a.includes(",")) {
    const parts = a.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const last = parts[0];
      const rest = parts.slice(1);
      a = rest.join(" ") + " " + last;
    }
  }
  a = a.replace(/\s+/g, " ").replace(/^,+|,+$/g, "").trim();
  return a;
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

function genreFor(title, shelves, subjects) {
  const shelf = String(shelves || "").toLowerCase();
  const subj = String(subjects || "").toLowerCase();
  const tl = String(title || "").toLowerCase();
  const s = shelf + " " + subj;
  const combinedSFF = /science-fiction & fantasy/.test(shelf);
  if (/horror|ghost stories|vampire|werewolf|monsters|terror|supernatural|occult/i.test(s) || /ghost|haunted|horror|vampire|werewolf/i.test(tl)) return "Horror";
  if (/drama|plays?\b|theat(er|re)|stage/i.test(subj) || /\bplays\b|drama/i.test(shelf)) return "Drama";
  const sfSignal = /science fiction|sci-fi|time travel|space flight|space travel|interplanetary|spaceships?|space ships?|invisible man|war of the worlds|time machine|martians?|future life|robots?|androids?|cyborgs?|utopias?|dystopias?/i.test(subj + " " + tl);
  const fantasySignal = /fairy tales?|fantasy literature|imaginary place|(^|; )fantasy(;|$)|magic --|magicians?|wizards?|witches|dragons?|elves|dwarfs?|enchant|fables|mythology|legends|folklore|wonderland/i.test(s) || /fairy|fable|(^|\W)oz(\W|$)|wonderland|magic|wizard|dragon|enchant|undine|nymph|sylph/i.test(tl);
  if (sfSignal && !/fairy tales?|fantasy literature|oz \(imaginary/i.test(subj)) return "Science Fiction";
  if (fantasySignal) return "Fantasy";
  if (combinedSFF) return "Fantasy";
  if (/crime|thriller|mystery|detective|sherlock holmes/i.test(s) || /mystery|murder|detective|sherlock|case of|clue/i.test(tl)) return "Mystery";
  if (/romance/i.test(s) || /romance|courtship/i.test(tl)) return "Romance";
  if (/historical novels|historical fiction/i.test(s) || /historical/i.test(tl)) return "Historical Fiction";
  if (/humour|humor|comic|wit and humor/i.test(s) || /humor|comic|funny/i.test(tl)) return "Humor";
  if (/adventure|sea stories|western/i.test(s) || /adventure|voyage|treasure|island|journey|expedition/i.test(tl)) return "Adventure";
  if (/children's fiction|children's literature|juvenile/i.test(s)) return "Teen Fiction";
  if (/poetry|poems|verse/i.test(shelves + " " + subjects) || /\bpoems?\b|poetry|ballads|sonnets/i.test(tl)) return "Poetry";
  if (/philosoph|ethics|metaphysic|logic|epistemolog/i.test(s)) return "Philosophy";
  if (/biograph|autobiograph|memoir|correspondence|letters/i.test(s)) return "Biography";
  if (/history|antiquities|civilization|world war|revolution/i.test(s) && !/historical fiction|historical novels/i.test(s)) return "History";
  if (/\bscience\b|astronomy|physics|chemistry|biology|natural history|mathematic|geology|botany|zoology/i.test(s)) return "Science";
  if (/essays|politics|religion|travel/i.test(s) && !/fiction|novel|stories|tales|poetry|poems|drama/i.test(subj)) return "Non-fiction";
  return "Classics";
}

const LISTS = ["STORIES", "EXTRA_STORIES", "MORE_STORIES", "NEW_STORIES_A", "NEW_STORIES_B", "NEW_STORIES_D", "NEW_STORIES_E", "NEW_STORIES_F", "REAL_STORIES", "MORE_REAL_STORIES", "MORE_REAL_STORIES_2", "MORE_REAL_STORIES_3", "MORE_REAL_STORIES_4", "MORE_REAL_STORIES_5", "MORE_REAL_STORIES_6", "MORE_REAL_STORIES_7", "MORE_REAL_STORIES_8", "MORE_REAL_STORIES_9", "MORE_REAL_STORIES_10"];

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

const SHELF_BONUS = [
  [/Bestsellers, American/, 9],
  [/Best Books Ever/, 9],
  [/Harvard Classics/, 9],
  [/Nobel Prizes/, 9],
  [/Classics of Literature/, 8],
  [/Science-Fiction & Fantasy/, 7],
  [/Crime, Thrillers and Mystery/, 7],
  [/Adventure/, 6],
  [/Romance/, 6],
  [/Humour/, 6],
  [/Historical Novels/, 6],
  [/Short Stories/, 5],
  [/Mythology, Legends & Folklore/, 5],
  [/Novels/, 5],
  [/Children's Fiction/, 4],
  [/Children & Young Adult/, 3],
  [/Poetry/, 3],
  [/Plays\/Films\/Dramas/, 3],
  [/British Literature|American Literature/, 3],
  [/Horror/, 6]
];
const FAMOUS = ["austen", "dickens", "verne", "wells", "doyle", "chesterton", "london", "burroughs", "baum", "nesbit", "stevenson", "kipling", "conrad", "trollope", "gaskell", "collins", "le fanu", "stoker", "haggard", "hope", "orczy", "sabatini", "buchan", "zola", "balzac", "flaubert", "maupassant", "dumas", "hugo", "tolstoy", "dostoevsky", "chekhov", "gogol", "turgenev", "pushkin", "twain", "alcott", "montgomery", "burnett", "porter", "carroll", "grahame", "potter", "lang", "morris", "dunsany", "machen", "blackwood", "james", "bierce", "o henry", "saki", "wodehouse", "bennett", "gissing", "hardy", "eliot", "bronte", "thackeray", "reade", "blackmore", "marryat", "ballantyne", "kingston", "henty", "defoe", "swift", "scott", "poe", "hawthorne", "melville", "wharton", "james", "crane", "chopin", "gilman", "sinclair", "dreiser", "fitzgerald", "shelley", "wilde", "shakespeare", "moliere", "ibsen", "shaw", "euripides", "sophocles", "goethe", "voltaire", "rousseau", "homer", "plato", "aristotle", "darwin", "thoreau", "emerson", "washington", "douglass", "franklin", "wollstonecraft", "shelley", "radcliffe", "lewis", "godwin", "smollett", "fielding", "richardson", "burney", "edgeworth", "fernier", "sue", "gautier", "dumas", "sienkiewicz", "ouida", "corelli", "braddon", "wood", "oliphant", "yonge", "sewell", "alcott", "stowe", "beecher", "lincoln", "irving", "cooper", "fenimore", "simms", "kennedy", "johnston", "cable", "page", "harris", "johnson", "dunbar", "chestnutt", "hopkins", "chesnutt", "wells", "burroughs", "serviss", "bellamy", "morris", "hudson", "merritt", "haggard", "conan", "howard", "lovecraft", "blackwood", "hodgson", "machen", "shiel", "stoker", "reynolds", "hamilton", "laumer", "christie", "sayers", "woolf", "joyce", "lawrence", "forster", "maugham", "huxley", "kafka", "cather", "gibbon", "cervantes", "dante", "boccaccio", "chaucer", "milton", "sterne", "stendhal", "george sand", "gorky", "lermontov", "zane grey", "max brand", "owen wister", "bret harte", "sax rohmer", "talbot mundy", "emilio salgari", "karl may", "gibran", "tagore"];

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
  const exactTitles = new Set(existing.map((s) => norm(s.title).replace(/^(the|a|an) /, "")));
  const existingKeys = [...exactTitles];
  const takenGids = new Set();
  try {
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/.gutenberg-map.json"), "utf8"));
    for (const v of Object.values(map)) String(v.gid || "").split("+").forEach((g) => { if (g) takenGids.add(g); });
  } catch (e) {}

  const csv = fs.readFileSync(CATALOG, "utf8").replace(/^\uFEFF/, "");
  const rows = parseCsv(csv);
  const head = rows[0].map((s) => s.trim());
  const ci = {};
  head.forEach((h, i) => { ci[h] = i; });
  const cands = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 6) continue;
    const id = String(row[ci["Text#"]] || "").trim();
    const type = String(row[ci["Type"]] || "").trim();
    const lang = String(row[ci["Language"]] || "").trim();
    const titleRaw = String(row[ci["Title"]] || "").trim();
    const authorsRaw = String(row[ci["Authors"]] || "").trim();
    const subjects = String(row[ci["Subjects"]] || "").trim();
    const shelves = String(row[ci["Bookshelves"]] || "").trim();
    if (!/^\d+$/.test(id) || type !== "Text" || lang !== "en") continue;
    if (!titleRaw || !authorsRaw) continue;
    if (takenGids.has(id)) continue;
    if (/^(none|anonymous|various|unknown|united states|great britain|society|association|commission|committee|congress|department)/i.test(authorsRaw)) continue;
    const title = cleanTitle(titleRaw);
    if (title.length < 3) continue;
    if (/(complete works|volume|vol\.|part \d|selections|dictionary|encyclop|index|catalog|annual report|magazine|gazette|almanac|directory|proceedings|transactions|bulletin|statutes|laws of|report of|journal of|review|reader|grammar|spelling|arithmetic|cookbook|cook book|handbook|manual of|guide to|text-book|textbook|primer|speller|congressional|report\b|speech|address|constitution|treatise|pamphlet|circular|sermon|lecture|almanac|chapters \d+|html edition|illustrated by|original manuscript|retold by|in words of one|abridged|adapted|translated into|rendered into|junior deluxe|young folks|edition\b|with a proem|with explanatory|preface|quarto|a study\b|sequel to|prospects of)/i.test(title)) continue;
    if (title.length > 100) continue;
    if (/journey (to|into) the (centre|center|interior) of the earth/i.test(title)) continue;
    if (/^(hamlet|macbeth|othello|king lear|julius caesar|tempest|odyssey|iliad|aeneid|beowulf|dracula|frankenstein|emma|persuasion|jane eyre|wuthering heights|moby dick|pride and prejudice)\b/i.test(title) && /shakespeare|homer|virgil|shelley|stoker|austen|bronte|melville/i.test(authorsRaw)) continue;
    // Score how interesting / classic the book is.
    let score = 0;
    for (const [re, w] of SHELF_BONUS) if (re.test(shelves + " " + subjects)) score = Math.max(score, w);
    const authorKey = norm(authorsRaw);
    if (FAMOUS.some((a) => authorKey.includes(norm(a)))) score += 7;
    if (/^(PR|PS|PQ|PT|PG|PZ)/.test(String(row[ci["LoCC"]] || "").trim())) score += 1;
    if (score < Number(process.env.MIN_SCORE || 4)) continue;
    const ctoks = tokens(title);
    if (!ctoks.length) continue;
    // Exact and fuzzy duplicate check against the current catalogue.
    const tkey = norm(title).replace(/^(the|a|an) /, "");
    if (exactTitles.has(tkey)) continue;
    let dup = false;
    for (const set of existingTitleToks) {
      let hit = 0;
      for (const w of ctoks) if (set.has(w)) hit++;
      const need = ctoks.length >= 3 ? Math.max(2, Math.ceil(ctoks.length * 0.6)) : Math.max(2, Math.ceil(ctoks.length * 0.75));
      if (hit >= need) { dup = true; break; }
    }
    if (dup) continue;
    // Prefix containment: "Captains Courageous: A Story of..." is the same book as "Captains Courageous".
    for (const t of existingKeys) {
      if (t.split(" ").length < 2) continue;
      if (tkey.startsWith(t + " ") || (tkey.split(" ").length >= 2 && t.startsWith(tkey + " "))) { dup = true; break; }
    }
    if (dup) continue;
    const author = cleanAuthor(authorsRaw.split(";")[0]);
    if (!author) continue;
    cands.push({ id, title, author, subjects, shelves, score });
  }
  // Best and most classic first; older Gutenberg IDs are usually good editions.
  cands.sort((a, b) => b.score - a.score || Number(a.id) - Number(b.id));
  console.log("Existing:", existing.length, "| candidates:", cands.length, "| target:", TARGET);

  const APPEND = process.env.APPEND === "1" && Array.isArray(globalThis.window.MORE_REAL_STORIES_10);
  const priorList = APPEND ? globalThis.window.MORE_REAL_STORIES_10.slice() : [];
  // Seed the author cap from the whole library (all existing books, including any kept batch-6 titles).
  const perAuthor = new Map();
  for (const b of existing) {
    const k = authorKey(b.author && b.author.name);
    if (k) perAuthor.set(k, (perAuthor.get(k) || 0) + 1);
  }
  const done = [];
  const pendingAuthor = new Map();
  let cursor = 0, active = 0, failed = 0;
  const newTitleToks = [];
  const newKeys = [];
  const pendingTitle = []; // { c, key, toks } reserved while a download is in flight
  await new Promise((resolve) => {
    const launch = () => {
      if (done.length >= TARGET) { resolve(); return; }
      while (active < 24 && cursor < cands.length && done.length + active < TARGET) {
        const c = cands[cursor++];
        const ck = authorKey(c.author);
        if ((perAuthor.get(ck) || 0) + (pendingAuthor.get(ck) || 0) >= MAX_PER_AUTHOR) continue;
        if (takenGids.has(c.id)) continue;
        // Reserve the title before download so two in-flight workers cannot add the same book.
        const cTitleKey = norm(c.title).replace(/^(the|a|an) /, "");
        const cToks = tokens(c.title);
        let pendDup = false;
        for (const p of pendingTitle) {
          if (p.key === cTitleKey) { pendDup = true; break; }
          let hit = 0;
          for (const w of cToks) if (p.toks.has(w)) hit++;
          if (hit >= Math.max(2, Math.ceil(cToks.length * 0.75))) { pendDup = true; break; }
          if (p.key.split(" ").length >= 2 && cTitleKey.startsWith(p.key + " ")) { pendDup = true; break; }
          if (cTitleKey.split(" ").length >= 2 && p.key.startsWith(cTitleKey + " ")) { pendDup = true; break; }
        }
        if (pendDup) continue;
        takenGids.add(c.id);
        const reservation = { key: cTitleKey, toks: new Set(cToks) };
        pendingTitle.push(reservation);
        pendingAuthor.set(ck, (pendingAuthor.get(ck) || 0) + 1);
        active++;
        processBook(c, reservation).then((res) => {
          active--;
          pendingAuthor.set(ck, (pendingAuthor.get(ck) || 0) - 1);
          const pi = pendingTitle.indexOf(reservation);
          if (pi >= 0) pendingTitle.splice(pi, 1);
          if (res) {
            done.push(res);
            perAuthor.set(authorKey(c.author), (perAuthor.get(authorKey(c.author)) || 0) + 1);
            newTitleToks.push(new Set(tokens(c.title)));
            newKeys.push(norm(c.title).replace(/^(the|a|an) /, ""));
            if (done.length % 25 === 0) console.log("added", done.length, "/", TARGET);
          } else failed++;
          if (done.length >= TARGET) { resolve(); return; }
          if (cursor >= cands.length && active === 0) { resolve(); return; }
          launch();
        }).catch(() => {
          active--;
          pendingAuthor.set(ck, (pendingAuthor.get(ck) || 0) - 1);
          const pi = pendingTitle.indexOf(reservation);
          if (pi >= 0) pendingTitle.splice(pi, 1);
          failed++; launch();
        });
      }
      if (cursor >= cands.length && active === 0) resolve();
    };
    launch();
  });

  async function processBook(c, reservation) {
    let raw = await getText(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.txt`, 2);
    if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${c.id}/${c.id}-0.txt`, 1);
    if (!raw || raw.length < 5000) return null;
    const text = fullText(cleanGutenberg(raw));
    const wc = text.split(/\s+/).filter(Boolean).length;
    if (wc < MIN_WORDS || wc > MAX_WORDS) return null;
    if (!/[a-zA-Z]{4}/.test(text.slice(0, 800))) return null;
    // Final duplicate guard against accepted titles from this batch.
    const ctoks = tokens(c.title);
    for (const set of newTitleToks) {
      let hit = 0;
      for (const w of ctoks) if (set.has(w)) hit++;
      if (hit >= Math.max(2, Math.ceil(ctoks.length * 0.75))) return null;
    }
    const nk = norm(c.title).replace(/^(the|a|an) /, "");
    for (const k of newKeys) {
      if (k === nk) return null;
      if (k.split(" ").length >= 2 && nk.startsWith(k + " ")) return null;
      if (nk.split(" ").length >= 2 && k.startsWith(nk + " ")) return null;
    }
    // Also guard against titles reserved by other in-flight downloads.
    for (const p of pendingTitle) {
      if (p === reservation) continue;
      if (p.key === nk) return null;
      if (p.key.split(" ").length >= 2 && nk.startsWith(p.key + " ")) return null;
      if (nk.split(" ").length >= 2 && p.key.startsWith(nk + " ")) return null;
    }
    let slug = slugify(c.title);
    if (!slug || slug.length < 3) slug = "book-" + c.id;
    if (takenSlugs.has(slug)) slug = slug + "-" + c.id;
    if (takenSlugs.has(slug)) return null;
    let cover = "";
    let buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.cover.medium.jpg`);
    if (!buf || buf.length < 4000) buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${c.id}/pg${c.id}.cover.small.jpg`);
    const isImage = buf && buf.length > 4000 && ((buf[0] === 0xff && buf[1] === 0xd8) || (buf[0] === 0x89 && buf[1] === 0x50) || buf.slice(8, 12).toString() === "WEBP");
    if (!isImage) return null;
    // All checks passed: now write the files.
    takenSlugs.add(slug);
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), text + "\n", "utf8");
    if (buf) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    const genre = genreFor(c.title, c.shelves, c.subjects);
    return { slug, gid: c.id, wc, cover, title: c.title, author: c.author, genre };
  }

  const list = priorList.slice();
  done.slice(0, TARGET).forEach((r, idx0) => {
    const idx = list.length + idx0;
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
  fs.writeFileSync(OUT_FILE, "/* Inkwell — more real public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES_10 = " + JSON.stringify(list, null, 2) + ";\n", "utf8");
  console.log("Added:", done.length, "| skipped/failed:", failed, "| covers:", done.filter((d) => d.cover).length);
  console.log("DONE");
})();
