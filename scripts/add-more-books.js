/* Add more public-domain books from Project Gutenberg to Inkwell.
   Run from the project root: "$FREEBUFF_BUN" scripts/add-more-books.js
   Writes js/data-more-books.js (window.MORE_REAL_STORIES_2), assets/texts/<id>.txt and assets/covers/<id>.jpg.
   Safe to re-run: books already in the catalogue are skipped. */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OUT_FILE = path.join(ROOT, "js", "data-more-books.js");
const MAX_WORDS = 80000;
const UA = { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "its", "his", "her", "their", "other"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(900 * (i + 1));
  }
  return null;
}

async function getBuffer(url) {
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 1500 ? buf : null;
  } catch (e) { return null; }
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
    const hit = tw.filter((w) => rt.has(w)).length;
    const titleSim = tw.length ? hit / tw.length : 0;
    const authorOk = aw.length ? aw.some((w) => w.length > 2 && ra.includes(w)) : true;
    if (titleSim < 0.75) continue;
    if (!authorOk) continue;
    const score = titleSim + 0.4;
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
    if (count + w > maxWords) break;
    out.push(p);
    count += w;
    if (count >= maxWords) break;
  }
  return out.join("\n\n");
}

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
const slugify = (s) => norm(s).replace(/\s+/g, "");

// [slug, title, author, genre, description, tags]
const NEW_BOOKS = [
  ["a-study-in-scarlet", "A Study in Scarlet", "Arthur Conan Doyle", "Mystery", "Dr Watson meets Sherlock Holmes for the first time, and the two follow a trail of clues from a corpse in an empty house to a story of revenge that spans two continents.", ["sherlock", "holmes", "detective", "classic"]],
  ["the-hunchback-of-notre-dame", "The Hunchback of Notre-Dame", "Victor Hugo", "Historical Fiction", "In medieval Paris, the bell-ringer Quasimodo and the dancer Esmeralda are caught between the cathedral that shelters them and a city that fears them.", ["gothic", "paris", "classic", "tragedy"]],
  ["beowulf", "Beowulf", "Anonymous", "Adventure", "The oldest great poem in English: a hero crosses the sea to fight a monster, then faces the monster's mother, and at last a dragon.", ["epic", "monster", "hero", "classic"]],
  ["black-beauty", "Black Beauty", "Anna Sewell", "Drama", "A horse tells the story of his own life, from a gentle country meadow to the hard streets of London.", ["animals", "horse", "victorian", "classic"]],
  ["heidi", "Heidi", "Johanna Spyri", "Teen Fiction", "A young orphan goes to live with her grandfather high in the Swiss mountains, and brings warmth to everyone she meets.", ["alps", "family", "children", "classic"]],
  ["kim", "Kim", "Rudyard Kipling", "Adventure", "An orphaned boy in British India becomes a player in the Great Game of spies while traveling with a Tibetan lama in search of a sacred river.", ["india", "spy", "journey", "classic"]],
  ["captains-courageous", "Captains Courageous", "Rudyard Kipling", "Adventure", "A spoiled rich boy falls overboard from an ocean liner and is taken in by a fishing crew, who teach him what work and friendship mean.", ["sea", "fishing", "coming of age", "classic"]],
  ["the-jungle", "The Jungle", "Upton Sinclair", "Drama", "A Lithuanian family comes to Chicago for a better life and finds the stockyards, where every dream is tested.", ["chicago", "industry", "immigrant", "classic"]],
  ["the-legend-of-sleepy-hollow", "The Legend of Sleepy Hollow", "Washington Irving", "Horror", "Schoolmaster Ichabod Crane wants to marry Katrina Van Tassel, but the quiet village has a ghost of its own: the Headless Horseman.", ["ghost", "autumn", "short story", "classic"]],
  ["the-fall-of-the-house-of-usher", "The Fall of the House of Usher", "Edgar Allan Poe", "Horror", "A visitor arrives at the crumbling home of his childhood friend Roderick Usher, and the house itself seems to share in its master's dread.", ["gothic", "short story", "poe", "classic"]],
  ["little-men", "Little Men", "Louisa May Alcott", "Teen Fiction", "Jo March and her husband run a school for boys at Plumfield, where every child brings a new lesson for the whole household.", ["school", "family", "sequel", "classic"]],
  ["the-merry-adventures-of-robin-hood", "The Merry Adventures of Robin Hood", "Howard Pyle", "Adventure", "Robin Hood and his band of outlaws rob the rich, help the poor and outwit the Sheriff of Nottingham in the greenwood.", ["outlaws", "sherwood", "illustrated", "classic"]],
  ["the-story-of-king-arthur-and-his-knights", "The Story of King Arthur and His Knights", "Howard Pyle", "Fantasy", "The sword in the stone, the Round Table and the knights of Camelot, retold and illustrated for young readers.", ["arthur", "camelot", "knights", "classic"]],
  ["the-swiss-family-robinson", "The Swiss Family Robinson", "Johann David Wyss", "Adventure", "A shipwrecked family builds a new life on a tropical island, using wit, courage and the resources of the land around them.", ["island", "shipwreck", "family", "classic"]],
  ["the-yellow-wallpaper", "The Yellow Wallpaper", "Charlotte Perkins Gilman", "Psychological Thriller", "A young mother is told to rest in a room with yellow wallpaper. As the days pass, the pattern on the wall begins to move.", ["short story", "gothic", "feminist", "classic"]],
  ["the-enchanted-april", "The Enchanted April", "Elizabeth von Arnim", "Romance", "Four tired women in 1920s London answer an advert for a castle in Italy, and discover a month of sun, rest and unexpected friendship.", ["italy", "friendship", "holiday", "classic"]],
  ["a-room-with-a-view", "A Room with a View", "E. M. Forster", "Romance", "Lucy Honeychurch travels to Florence, where an honest young man changes the way she sees art, love and her own future.", ["italy", "england", "tourism", "classic"]],
  ["the-wealth-of-nations", "The Wealth of Nations", "Adam Smith", "Non-fiction", "The founding work of modern economics: Smith explains how trade, work and self-interest shape the wealth of nations.", ["economics", "history", "philosophy", "classic"]],
  ["the-federalist-papers", "The Federalist Papers", "Alexander Hamilton", "Non-fiction", "Essays written to persuade Americans to approve the new Constitution, explaining the design and purpose of the young nation's government.", ["politics", "america", "history", "classic"]],
  ["cyrano-de-bergerac", "Cyrano de Bergerac", "Edmond Rostand", "Drama", "A brilliant swordfighter and poet with a famously large nose loves his cousin Roxane from a distance, and lends his words to a soldier who can court her.", ["romance", "france", "play", "classic"]],
  ["the-cherry-orchard", "The Cherry Orchard", "Anton Chekhov", "Drama", "An aristocratic family faces the loss of its beloved cherry orchard, while refusing to see the change coming." , ["russia", "family", "play", "classic"]],
  ["the-door-in-the-wall-and-other-stories", "The Door in the Wall and Other Stories", "H. G. Wells", "Science Fiction", "Short stories of wonder and unease: a man remembers a door that opened on a green garden, and other strange glimpses of the impossible.", ["short stories", "wells", "wonder", "classic"]],
  ["scaramouche", "Scaramouche", "Rafael Sabatini", "Adventure", "A lawyer becomes a clown, then a duelist, then a leader of the French Revolution, in this tale of wit and revenge.", ["france", "revolution", "sword", "classic"]],
  ["the-aeneid", "The Aeneid", "Virgil", "Adventure", "The Roman epic of Aeneas, who flees the ruins of Troy to find a new home, facing storms, love and war before Rome can be born.", ["rome", "epic", "mythology", "classic"]],
  ["elective-affinities", "Elective Affinities", "Johann Wolfgang von Goethe", "Drama", "Two married couples, drawn together by chemistry and friendship, test the bonds of marriage, love and loyalty.", ["germany", "romance", "philosophy", "classic"]]
];

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx] && items[idx][0], e.message); out[idx] = null; }
      await sleep(250);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

(async () => {
  globalThis.window = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js", OUT_FILE]) {
    if (fs.existsSync(path.join(ROOT, f))) new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(globalThis.window);
  }
  const have = new Set((globalThis.window.REAL_STORIES || []).concat(globalThis.window.MORE_REAL_STORIES || [], globalThis.window.MORE_REAL_STORIES_2 || []).map((s) => s.id));
  const existing = (globalThis.window.MORE_REAL_STORIES_2 || []).slice();
  const jobs = NEW_BOOKS.filter((b) => !have.has(b[0]));
  console.log("Adding", jobs.length, "books...");
  const results = await mapLimit(jobs, 3, async (b) => {
    const [slug, title, author, genre, desc, tags] = b;
    const found = await searchGutenberg(title, author);
    const best = pickBest(found, title, author);
    if (!best) return { slug, title, ok: false, why: "no search match" };
    let raw = await getText(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.txt`, 1);
    if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${best.id}/${best.id}-0.txt`, 1);
    if (!raw || raw.length < 5000) return { slug, title, ok: false, why: "no text" };
    const clean = cleanGutenberg(raw);
    const head = norm(clean.slice(0, 6000));
    const tw = tokens(title);
    const hit = tw.filter((w) => head.includes(w)).length;
    if (tw.length && hit / tw.length < 0.75) return { slug, title, ok: false, why: "title check failed for gid " + best.id + " (" + best.title + ")" };
    const full = takeWords(clean, MAX_WORDS);
    const wc = full.split(/\s+/).filter(Boolean).length;
    if (wc < 4000) return { slug, title, ok: false, why: "too short (" + wc + ")" };
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), full + "\n", "utf8");
    let cover = "";
    const buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${best.id}/pg${best.id}.cover.medium.jpg`);
    if (buf) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    return { slug, title, author, genre, desc, tags, ok: true, wc, cover, gid: best.id };
  });
  const ok = results.filter((r) => r && r.ok);
  for (const r of results.filter((r) => r && !r.ok)) console.log("  skip", r.slug, "-", r.why);
  for (const r of ok) {
    const handle = slugify(r.author.split(/[,\s]+/).filter(Boolean).pop());
    existing.push({
      id: r.slug,
      title: r.title,
      author: { name: r.author, handle: handle },
      genre: r.genre,
      tags: (r.tags || []).concat(["public domain"]),
      desc: r.desc,
      complete: true,
      reads: 1200 + ((existing.length * 7919) % 82000),
      votes: 80 + ((existing.length * 131) % 2400),
      updated: "Classic",
      palette: PALETTES[existing.length % PALETTES.length],
      motif: MOTIFS[existing.length % MOTIFS.length],
      cover: r.cover || "",
      chapters: [{ title: "Chapter 1", body: "", comments: [] }],
      textUrl: "assets/texts/" + r.slug + ".txt",
      wordCount: r.wc
    });
  }
  fs.writeFileSync(OUT_FILE, "/* Inkwell — more public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES_2 = " + JSON.stringify(existing, null, 2) + ";\n", "utf8");
  console.log("Added:", ok.length, "of", jobs.length, "; total new list:", existing.length);
})();
