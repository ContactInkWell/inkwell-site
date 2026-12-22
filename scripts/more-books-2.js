/* One-off tool: add another batch of public-domain books to Inkwell.
   Run from the project root: "$FREEBUFF_BUN" scripts/more-books-2.js */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const NEW_WORDS = 20000;
const MAX_NEW = 180;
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

function takeWords(text, maxWords) {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  let count = 0;
  for (const p of paras) {
    const w = p.split(" ").length;
    if (count + w > maxWords && count >= maxWords * 0.85) break;
    if (count + w > maxWords) {
      out.push(p.split(" ").slice(0, Math.max(0, maxWords - count)).join(" "));
      count = maxWords;
      break;
    }
    out.push(p);
    count += w;
    if (count >= maxWords) break;
  }
  return out.join("\n\n");
}

async function fetchBook(title, author) {
  const results = await searchGutenberg(title, author);
  const best = pickBest(results, title, author);
  if (!best) return null;
  let raw = await getText(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${best.id}/${best.id}-0.txt`, 1);
  if (!raw || raw.length < 5000) return null;
  return { id: best.id, raw, matched: best };
}

async function wikiSummary(title) {
  for (const t of [title, title + " (novel)"]) {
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
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx], e.message); out[idx] = null; }
      await sleep(60);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

/* [title, author, genre] */
const BOOKS = [
  ["The Cricket on the Hearth", "Charles Dickens", "Humor"],
  ["The Haunted Man and the Ghost's Bargain", "Charles Dickens", "Drama"],
  ["Armadale", "Wilkie Collins", "Mystery"],
  ["No Name", "Wilkie Collins", "Mystery"],
  ["The Law and the Lady", "Wilkie Collins", "Mystery"],
  ["The Haunted Hotel", "Wilkie Collins", "Horror"],
  ["Basil", "Wilkie Collins", "Drama"],
  ["The Dead Secret", "Wilkie Collins", "Mystery"],
  ["In a Glass Darkly", "Sheridan Le Fanu", "Horror"],
  ["The House by the Churchyard", "Sheridan Le Fanu", "Horror"],
  ["Wylder's Hand", "Sheridan Le Fanu", "Mystery"],
  ["The Devil's Dictionary", "Ambrose Bierce", "Humor"],
  ["Tales of Soldiers and Civilians", "Ambrose Bierce", "Drama"],
  ["The Three Impostors", "Arthur Machen", "Horror"],
  ["The Mystery of the Sea", "Bram Stoker", "Adventure"],
  ["The Snake's Pass", "Bram Stoker", "Drama"],
  ["The Exploits of Brigadier Gerard", "Arthur Conan Doyle", "Adventure"],
  ["The Firm of Girdlestone", "Arthur Conan Doyle", "Drama"],
  ["Micah Clarke", "Arthur Conan Doyle", "Adventure"],
  ["The Refugees", "Arthur Conan Doyle", "Adventure"],
  ["Rodney Stone", "Arthur Conan Doyle", "Drama"],
  ["The Tragedy of the Korosko", "Arthur Conan Doyle", "Adventure"],
  ["Round the Red Lamp", "Arthur Conan Doyle", "Drama"],
  ["The Stark Munro Letters", "Arthur Conan Doyle", "Drama"],
  ["The Wheels of Chance", "H. G. Wells", "Humor"],
  ["Love and Mr Lewisham", "H. G. Wells", "Drama"],
  ["The History of Mr Polly", "H. G. Wells", "Humor"],
  ["Kipps", "H. G. Wells", "Humor"],
  ["Tono-Bungay", "H. G. Wells", "Drama"],
  ["Ann Veronica", "H. G. Wells", "Drama"],
  ["The Wonderful Visit", "H. G. Wells", "Fantasy"],
  ["Round the Moon", "Jules Verne", "Science Fiction"],
  ["The Adventures of Captain Hatteras", "Jules Verne", "Adventure"],
  ["The Fur Country", "Jules Verne", "Adventure"],
  ["Dick Sand, A Captain at Fifteen", "Jules Verne", "Adventure"],
  ["Two Years' Holiday", "Jules Verne", "Adventure"],
  ["Eight Hundred Leagues on the Amazon", "Jules Verne", "Adventure"],
  ["The Begum's Fortune", "Jules Verne", "Science Fiction"],
  ["The Child of the Cavern", "Jules Verne", "Adventure"],
  ["Facing the Flag", "Jules Verne", "Science Fiction"],
  ["The Tribulations of a Chinaman in China", "Jules Verne", "Adventure"],
  ["The Queen's Necklace", "Alexandre Dumas", "Drama"],
  ["The Forty-Five Guardsmen", "Alexandre Dumas", "Adventure"],
  ["The Regent's Daughter", "Alexandre Dumas", "Drama"],
  ["Eric Brighteyes", "H. Rider Haggard", "Adventure"],
  ["Nada the Lily", "H. Rider Haggard", "Adventure"],
  ["The Brethren", "H. Rider Haggard", "Adventure"],
  ["Red Eve", "H. Rider Haggard", "Adventure"],
  ["The World's Desire", "H. Rider Haggard", "Adventure"],
  ["The Yellow God", "H. Rider Haggard", "Adventure"],
  ["The People That Time Forgot", "Edgar Rice Burroughs", "Science Fiction"],
  ["Out of Time's Abyss", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Beasts of Tarzan", "Edgar Rice Burroughs", "Adventure"],
  ["Tarzan and the Jewels of Opar", "Edgar Rice Burroughs", "Adventure"],
  ["Jungle Tales of Tarzan", "Edgar Rice Burroughs", "Adventure"],
  ["The Monster Men", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Chessmen of Mars", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Mucker", "Edgar Rice Burroughs", "Adventure"],
  ["Dorothy and the Wizard in Oz", "L. Frank Baum", "Fantasy"],
  ["Rinkitink in Oz", "L. Frank Baum", "Fantasy"],
  ["The Scarecrow of Oz", "L. Frank Baum", "Fantasy"],
  ["The Magic of Oz", "L. Frank Baum", "Fantasy"],
  ["The Sea Fairies", "L. Frank Baum", "Fantasy"],
  ["Sky Island", "L. Frank Baum", "Fantasy"],
  ["The Enchanted Island of Yew", "L. Frank Baum", "Fantasy"],
  ["Harding's Luck", "E. Nesbit", "Fantasy"],
  ["The New Treasure Seekers", "E. Nesbit", "Teen Fiction"],
  ["Wet Magic", "E. Nesbit", "Fantasy"],
  ["The Magic World", "E. Nesbit", "Fantasy"],
  ["The Wonderful Garden", "E. Nesbit", "Fantasy"],
  ["The Crimson Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Brown Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Orange Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Olive Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Grey Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Pink Fairy Book", "Andrew Lang", "Fantasy"],
  ["Rose in Bloom", "Louisa May Alcott", "Teen Fiction"],
  ["Jack and Jill", "Louisa May Alcott", "Teen Fiction"],
  ["Under the Lilacs", "Louisa May Alcott", "Teen Fiction"],
  ["Good Wives", "Louisa May Alcott", "Teen Fiction"],
  ["Hospital Sketches", "Louisa May Alcott", "Non-fiction"],
  ["Rainbow Valley", "L. M. Montgomery", "Teen Fiction"],
  ["Rilla of Ingleside", "L. M. Montgomery", "Teen Fiction"],
  ["Emily Climbs", "L. M. Montgomery", "Teen Fiction"],
  ["Emily's Quest", "L. M. Montgomery", "Teen Fiction"],
  ["The Story Girl", "L. M. Montgomery", "Teen Fiction"],
  ["The Golden Road", "L. M. Montgomery", "Teen Fiction"],
  ["Kilmeny of the Orchard", "L. M. Montgomery", "Romance"],
  ["Pollyanna Grows Up", "Eleanor H. Porter", "Teen Fiction"],
  ["Just David", "Eleanor H. Porter", "Drama"],
  ["Freckles", "Gene Stratton-Porter", "Drama"],
  ["The Harvester", "Gene Stratton-Porter", "Romance"],
  ["The Shuttle", "Frances Hodgson Burnett", "Drama"],
  ["The Making of a Marchioness", "Frances Hodgson Burnett", "Romance"],
  ["Emily Fox-Seton", "Frances Hodgson Burnett", "Romance"],
  ["Diary of a Pilgrimage", "Jerome K. Jerome", "Humor"],
  ["The Second Thoughts of an Idle Fellow", "Jerome K. Jerome", "Humor"],
  ["Novel Notes", "Jerome K. Jerome", "Humor"],
  ["Told After Supper", "Jerome K. Jerome", "Humor"],
  ["Many Cargoes", "W. W. Jacobs", "Humor"],
  ["Sea Urchins", "W. W. Jacobs", "Humor"],
  ["Night Watches", "W. W. Jacobs", "Humor"],
  ["Dialstone Lane", "W. W. Jacobs", "Humor"],
  ["Love Among the Chickens", "P. G. Wodehouse", "Humor"],
  ["A Prefect's Uncle", "P. G. Wodehouse", "Humor"],
  ["The Pothunters", "P. G. Wodehouse", "Humor"],
  ["Cabbages and Kings", "O. Henry", "Humor"],
  ["The Four Million", "O. Henry", "Drama"],
  ["The Trimmed Lamp", "O. Henry", "Drama"],
  ["Heart of the West", "O. Henry", "Adventure"],
  ["Roads of Destiny", "O. Henry", "Drama"],
  ["Options", "O. Henry", "Humor"],
  ["Whirligigs", "O. Henry", "Humor"],
  ["The Gentle Grafter", "O. Henry", "Humor"],
  ["Following the Equator", "Mark Twain", "Non-fiction"],
  ["Personal Recollections of Joan of Arc", "Mark Twain", "Drama"],
  ["Tom Sawyer Abroad", "Mark Twain", "Adventure"],
  ["Tom Sawyer Detective", "Mark Twain", "Mystery"],
  ["The Stolen White Elephant", "Mark Twain", "Humor"],
  ["Love's Labour's Lost", "William Shakespeare", "Humor"],
  ["The Two Gentlemen of Verona", "William Shakespeare", "Humor"],
  ["Coriolanus", "William Shakespeare", "Drama"],
  ["Henry IV Part 1", "William Shakespeare", "Drama"],
  ["Henry IV Part 2", "William Shakespeare", "Drama"],
  ["All's Well That Ends Well", "William Shakespeare", "Humor"],
  ["The Taming of the Shrew", "William Shakespeare", "Humor"],
  ["Troilus and Cressida", "William Shakespeare", "Drama"],
  ["Hedda Gabler", "Henrik Ibsen", "Drama"],
  ["Ghosts", "Henrik Ibsen", "Drama"],
  ["Peer Gynt", "Henrik Ibsen", "Drama"],
  ["An Enemy of the People", "Henrik Ibsen", "Drama"],
  ["Major Barbara", "George Bernard Shaw", "Humor"],
  ["Man and Superman", "George Bernard Shaw", "Humor"],
  ["Arms and the Man", "George Bernard Shaw", "Humor"],
  ["Saint Joan", "George Bernard Shaw", "Drama"],
  ["Candida", "George Bernard Shaw", "Humor"],
  ["The Miser", "Moliere", "Humor"],
  ["The Imaginary Invalid", "Moliere", "Humor"],
  ["Faust", "Goethe", "Drama"],
  ["Medea", "Euripides", "Drama"],
  ["Oedipus King of Thebes", "Sophocles", "Drama"],
  ["Salome", "Oscar Wilde", "Drama"],
  ["Greenmantle", "John Buchan", "Adventure"],
  ["Mr Standfast", "John Buchan", "Adventure"],
  ["The Power-House", "John Buchan", "Thriller"],
  ["The Old Man in the Corner", "Baroness Orczy", "Mystery"],
  ["I Will Repay", "Baroness Orczy", "Adventure"],
  ["The League of the Scarlet Pimpernel", "Baroness Orczy", "Adventure"],
  ["The Ball and the Cross", "G. K. Chesterton", "Humor"],
  ["Manalive", "G. K. Chesterton", "Humor"],
  ["The Hole in the Wall", "Arthur Morrison", "Mystery"],
  ["A Child of the Jago", "Arthur Morrison", "Drama"],
  ["That Affair Next Door", "Anna Katharine Green", "Mystery"],
  ["Lost Man's Lane", "Anna Katharine Green", "Mystery"],
  ["The Daffodil Mystery", "Edgar Wallace", "Thriller"],
  ["The Clue of the Twisted Candle", "Edgar Wallace", "Thriller"],
  ["The Great Impersonation", "E. Phillips Oppenheim", "Thriller"],
  ["The Mysterious Mr. Sabin", "E. Phillips Oppenheim", "Thriller"],
  ["The Well at the World's End", "William Morris", "Fantasy"],
  ["The Wood Beyond the World", "William Morris", "Fantasy"],
  ["The House of the Wolfings", "William Morris", "Fantasy"],
  ["The Gods of Pegana", "Lord Dunsany", "Fantasy"],
  ["A Dreamer's Tales", "Lord Dunsany", "Fantasy"],
  ["The Book of Wonder", "Lord Dunsany", "Fantasy"],
  ["The Golden Age", "Kenneth Grahame", "Humor"],
  ["Dream Days", "Kenneth Grahame", "Humor"],
  ["Sylvie and Bruno", "Lewis Carroll", "Fantasy"],
  ["Excursions", "Henry David Thoreau", "Non-fiction"],
  ["Representative Men", "Ralph Waldo Emerson", "Non-fiction"],
  ["Society and Solitude", "Ralph Waldo Emerson", "Non-fiction"],
  ["The Social Contract", "Jean-Jacques Rousseau", "Non-fiction"],
  ["Leviathan", "Thomas Hobbes", "Non-fiction"],
  ["Two Treatises of Government", "John Locke", "Non-fiction"],
  ["The Essays of Elia", "Charles Lamb", "Non-fiction"],
  ["Confessions of an English Opium-Eater", "Thomas De Quincey", "Non-fiction"],
  ["Sartor Resartus", "Thomas Carlyle", "Non-fiction"],
  ["Past and Present", "Thomas Carlyle", "Non-fiction"],
  ["Unto This Last", "John Ruskin", "Non-fiction"],
  ["A Lady's Life in the Rocky Mountains", "Isabella Bird", "Non-fiction"],
  ["A History of New York", "Washington Irving", "Humor"],
  ["The Alhambra", "Washington Irving", "Non-fiction"],
  ["The Life and Voyages of Christopher Columbus", "Washington Irving", "Non-fiction"],
  ["The Naturalist on the River Amazons", "Henry Walter Bates", "Non-fiction"],
  ["The Variation of Animals and Plants under Domestication", "Charles Darwin", "Non-fiction"]
];

const PALETTES = [
  ["#1d1a2b", "#4a3566", "#e8c468", "#f6f1e4"],
  ["#10222c", "#1f5162", "#f0b35e", "#f3efe4"],
  ["#2a1417", "#6d2531", "#ffd6a5", "#fff3e6"],
  ["#12211a", "#2b6248", "#cfe28f", "#f4f8ec"],
  ["#1a1a1f", "#40414f", "#d7c6a3", "#f5f1e8"],
  ["#241226", "#5c2e63", "#f3b4d1", "#fbf0fa"],
  ["#14203a", "#2f4f8f", "#9ad0ff", "#eef3ff"],
  ["#2b2113", "#7a5a2b", "#f4d9a0", "#f8f2e2"],
  ["#0f2420", "#21615a", "#ffd28a", "#effaf6"],
  ["#291419", "#7a2b3a", "#e8b06a", "#fff1e4"]
];
const MOTIFS = ["contour", "hill", "lines", "stars", "arches", "steam", "curtain", "sun", "static"];
const hashStr = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

function writeCounts() {
  globalThis.window = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js"]) {
    if (fs.existsSync(path.join(ROOT, f))) new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(globalThis.window);
  }
  const all = (globalThis.window.REAL_STORIES || []).concat(globalThis.window.MORE_REAL_STORIES || []);
  const counts = {};
  for (const s of all) {
    if (!s.textUrl) continue;
    const file = path.join(ROOT, s.textUrl);
    if (!fs.existsSync(file)) continue;
    counts[s.id] = fs.readFileSync(file, "utf8").trim().split(/\s+/).filter(Boolean).length;
  }
  fs.writeFileSync(path.join(ROOT, "js/data-counts.js"), "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(counts, null, 2) + ";\n", "utf8");
  const vals = Object.values(counts);
  console.log("Word counts:", vals.length, "books; min", Math.min(...vals), "max", Math.max(...vals), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length));
}

(async () => {
  const newPath = path.join(ROOT, "js/data-more-real.js");
  globalThis.window = {};
  new Function("window", fs.readFileSync(newPath, "utf8"))(globalThis.window);
  new Function("window", fs.readFileSync(path.join(ROOT, "js/data-real.js"), "utf8"))(globalThis.window);
  const existing = globalThis.window.MORE_REAL_STORIES || [];
  const real = globalThis.window.REAL_STORIES || [];
  const takenSlugs = new Set(existing.map((s) => s.id).concat(real.map((s) => s.id)));
  const takenTitles = new Set(existing.concat(real).map((s) => tokens(s.title).join(" ")));
  const jobs = BOOKS.filter((b) => !takenTitles.has(tokens(b[0]).join(" "))).slice(0, MAX_NEW);
  console.log("Candidates:", jobs.length, "| existing:", existing.length + real.length);
  const usedIds = new Set();
  const results = await mapLimit(jobs, 8, async (b) => {
    const [title, author, genre] = b;
    const found = await fetchBook(title, author);
    if (!found) return { title, ok: false, why: "not found" };
    if (usedIds.has(found.id)) return { title, ok: false, why: "dup gutenberg id " + found.id };
    usedIds.add(found.id);
    const clean = cleanGutenberg(found.raw);
    const sliced = takeWords(clean, NEW_WORDS);
    const wc = sliced.split(/\s+/).length;
    if (wc < 5000) return { title, ok: false, why: "too short " + wc };
    let slug = slugify(title);
    if (!slug) slug = "book-" + found.id;
    if (takenSlugs.has(slug)) slug = slug + "-" + found.id;
    if (takenSlugs.has(slug)) return { title, ok: false, why: "slug taken " + slug };
    takenSlugs.add(slug);
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), sliced + "\n", "utf8");
    let cover = "";
    let buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${found.id}/pg${found.id}.cover.medium.jpg`);
    if (!buf || buf.length < 4000) buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${found.id}/pg${found.id}.cover.small.jpg`);
    if (buf && buf.length > 4000) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    let desc = await wikiSummary(title);
    if (!desc) desc = "A classic " + genre.toLowerCase() + " work by " + author + ", published in the public domain.";
    if (desc.length > 300) desc = desc.slice(0, 297).trimEnd() + "…";
    return { slug, ok: true, found, wc, cover, title, author, genre, desc };
  });
  const done = results.filter((r) => r && r.ok);
  for (const r of results.filter((r) => r && !r.ok)) console.log("  skip:", r.title, "-", r.why);
  const list = existing.slice();
  let i = 0;
  for (const r of done) {
    const idx = existing.length + i++;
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
  fs.writeFileSync(newPath, "/* Inkwell — more real public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES = " + JSON.stringify(list, null, 2) + ";\n", "utf8");
  console.log("Added:", done.length, "| more-real total:", list.length, "| covers:", done.filter((d) => d.cover).length);
  writeCounts();
  console.log("DONE");
})();
