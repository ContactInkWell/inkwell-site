/* One-off tool: add another batch of public-domain books to Inkwell.
   Run from the project root: "$FREEBUFF_BUN" scripts/more-books.js */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const NEW_WORDS = 20000;
const MAX_NEW = 150;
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
  ["The Mystery of a Hansom Cab", "Fergus Hume", "Mystery"],
  ["The Leavenworth Case", "Anna Katharine Green", "Mystery"],
  ["The Eye of Osiris", "R. Austin Freeman", "Mystery"],
  ["The Four Just Men", "Edgar Wallace", "Thriller"],
  ["Trent's Last Case", "E. C. Bentley", "Mystery"],
  ["The Riddle of the Sands", "Erskine Childers", "Thriller"],
  ["The Mystery of Edwin Drood", "Charles Dickens", "Mystery"],
  ["The Man Who Knew Too Much", "G. K. Chesterton", "Mystery"],
  ["The Mystery of Cloomber", "Arthur Conan Doyle", "Mystery"],
  ["The Case-Book of Sherlock Holmes", "Arthur Conan Doyle", "Mystery"],
  ["Bleak House", "Charles Dickens", "Drama"],
  ["Little Dorrit", "Charles Dickens", "Drama"],
  ["Hard Times", "Charles Dickens", "Drama"],
  ["Nicholas Nickleby", "Charles Dickens", "Drama"],
  ["Dombey and Son", "Charles Dickens", "Drama"],
  ["The Old Curiosity Shop", "Charles Dickens", "Drama"],
  ["Barnaby Rudge", "Charles Dickens", "Drama"],
  ["Martin Chuzzlewit", "Charles Dickens", "Humor"],
  ["Our Mutual Friend", "Charles Dickens", "Drama"],
  ["Twenty Years After", "Alexandre Dumas", "Adventure"],
  ["The Black Tulip", "Alexandre Dumas", "Drama"],
  ["The Vicomte de Bragelonne", "Alexandre Dumas", "Adventure"],
  ["The Scarlet Pimpernel", "Baroness Orczy", "Adventure"],
  ["The Elusive Pimpernel", "Baroness Orczy", "Adventure"],
  ["Scaramouche", "Rafael Sabatini", "Adventure"],
  ["Captain Blood", "Rafael Sabatini", "Adventure"],
  ["The Sea-Hawk", "Rafael Sabatini", "Adventure"],
  ["The Sea-Wolf", "Jack London", "Adventure"],
  ["The Wrecker", "Robert Louis Stevenson", "Adventure"],
  ["The Ebb-Tide", "Robert Louis Stevenson", "Adventure"],
  ["The White Company", "Arthur Conan Doyle", "Adventure"],
  ["Sir Nigel", "Arthur Conan Doyle", "Adventure"],
  ["The Mysterious Island", "Jules Verne", "Adventure"],
  ["Five Weeks in a Balloon", "Jules Verne", "Adventure"],
  ["In Search of the Castaways", "Jules Verne", "Adventure"],
  ["From the Earth to the Moon", "Jules Verne", "Science Fiction"],
  ["Off on a Comet", "Jules Verne", "Science Fiction"],
  ["Robur the Conqueror", "Jules Verne", "Science Fiction"],
  ["The Master of the World", "Jules Verne", "Science Fiction"],
  ["Ayesha: The Return of She", "H. Rider Haggard", "Adventure"],
  ["Montezuma's Daughter", "H. Rider Haggard", "Adventure"],
  ["Cleopatra", "H. Rider Haggard", "Adventure"],
  ["The People of the Mist", "H. Rider Haggard", "Adventure"],
  ["The Gods of Mars", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Warlord of Mars", "Edgar Rice Burroughs", "Science Fiction"],
  ["Thuvia, Maid of Mars", "Edgar Rice Burroughs", "Science Fiction"],
  ["At the Earth's Core", "Edgar Rice Burroughs", "Science Fiction"],
  ["Pellucidar", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Land That Time Forgot", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Return of Tarzan", "Edgar Rice Burroughs", "Adventure"],
  ["The Son of Tarzan", "Edgar Rice Burroughs", "Adventure"],
  ["The War in the Air", "H. G. Wells", "Science Fiction"],
  ["The World Set Free", "H. G. Wells", "Science Fiction"],
  ["A Modern Utopia", "H. G. Wells", "Science Fiction"],
  ["Martin Eden", "Jack London", "Drama"],
  ["The Iron Heel", "Jack London", "Science Fiction"],
  ["The Scarlet Plague", "Jack London", "Science Fiction"],
  ["The Monk", "Matthew Lewis", "Horror"],
  ["The Castle of Otranto", "Horace Walpole", "Horror"],
  ["Vathek", "William Beckford", "Horror"],
  ["Melmoth the Wanderer", "Charles Maturin", "Horror"],
  ["The Italian", "Ann Radcliffe", "Horror"],
  ["The King in Yellow", "Robert W. Chambers", "Horror"],
  ["The Beetle", "Richard Marsh", "Horror"],
  ["The Narrative of Arthur Gordon Pym of Nantucket", "Edgar Allan Poe", "Horror"],
  ["The Great God Pan", "Arthur Machen", "Horror"],
  ["The Captain of the Polestar", "Arthur Conan Doyle", "Horror"],
  ["At the Back of the North Wind", "George MacDonald", "Fantasy"],
  ["The Light Princess and Other Fairy Tales", "George MacDonald", "Fantasy"],
  ["Lilith", "George MacDonald", "Fantasy"],
  ["The Green Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Yellow Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Violet Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Lilac Fairy Book", "Andrew Lang", "Fantasy"],
  ["The Arabian Nights Entertainments", "Andrew Lang", "Fantasy"],
  ["A Wonder-Book for Girls and Boys", "Nathaniel Hawthorne", "Fantasy"],
  ["Tanglewood Tales", "Nathaniel Hawthorne", "Fantasy"],
  ["Grimms' Fairy Tales", "Jacob Grimm", "Fantasy"],
  ["Hans Andersen's Fairy Tales", "Hans Christian Andersen", "Fantasy"],
  ["The Story of the Treasure Seekers", "E. Nesbit", "Teen Fiction"],
  ["The Wouldbegoods", "E. Nesbit", "Teen Fiction"],
  ["The Magic City", "E. Nesbit", "Fantasy"],
  ["The House of Arden", "E. Nesbit", "Fantasy"],
  ["The Road to Oz", "L. Frank Baum", "Fantasy"],
  ["The Patchwork Girl of Oz", "L. Frank Baum", "Fantasy"],
  ["The Lost Princess of Oz", "L. Frank Baum", "Fantasy"],
  ["Glinda of Oz", "L. Frank Baum", "Fantasy"],
  ["The Tin Woodman of Oz", "L. Frank Baum", "Fantasy"],
  ["Tik-Tok of Oz", "L. Frank Baum", "Fantasy"],
  ["Anne of Avonlea", "L. M. Montgomery", "Teen Fiction"],
  ["Anne of the Island", "L. M. Montgomery", "Teen Fiction"],
  ["Anne's House of Dreams", "L. M. Montgomery", "Teen Fiction"],
  ["Emily of New Moon", "L. M. Montgomery", "Teen Fiction"],
  ["Little Men", "Louisa May Alcott", "Teen Fiction"],
  ["Jo's Boys", "Louisa May Alcott", "Teen Fiction"],
  ["Eight Cousins", "Louisa May Alcott", "Teen Fiction"],
  ["An Old-Fashioned Girl", "Louisa May Alcott", "Teen Fiction"],
  ["Pollyanna", "Eleanor H. Porter", "Teen Fiction"],
  ["Rebecca of Sunnybrook Farm", "Kate Douglas Wiggin", "Teen Fiction"],
  ["A Girl of the Limberlost", "Gene Stratton-Porter", "Drama"],
  ["What Katy Did", "Susan Coolidge", "Teen Fiction"],
  ["The Professor", "Charlotte Bronte", "Romance"],
  ["The Custom of the Country", "Edith Wharton", "Drama"],
  ["The Reef", "Edith Wharton", "Drama"],
  ["The American", "Henry James", "Drama"],
  ["The Europeans", "Henry James", "Drama"],
  ["The Bostonians", "Henry James", "Drama"],
  ["The Ambassadors", "Henry James", "Drama"],
  ["The Blithedale Romance", "Nathaniel Hawthorne", "Drama"],
  ["The Marble Faun", "Nathaniel Hawthorne", "Drama"],
  ["My Antonia", "Willa Cather", "Drama"],
  ["O Pioneers!", "Willa Cather", "Drama"],
  ["The Song of the Lark", "Willa Cather", "Drama"],
  ["Sister Carrie", "Theodore Dreiser", "Drama"],
  ["McTeague", "Frank Norris", "Drama"],
  ["The Red Badge of Courage", "Stephen Crane", "Drama"],
  ["Maggie: A Girl of the Streets", "Stephen Crane", "Drama"],
  ["Mary Barton", "Elizabeth Gaskell", "Drama"],
  ["Ruth", "Elizabeth Gaskell", "Drama"],
  ["Sylvia's Lovers", "Elizabeth Gaskell", "Drama"],
  ["Framley Parsonage", "Anthony Trollope", "Drama"],
  ["The Small House at Allington", "Anthony Trollope", "Drama"],
  ["Phineas Finn", "Anthony Trollope", "Drama"],
  ["Can You Forgive Her?", "Anthony Trollope", "Drama"],
  ["Jude the Obscure", "Thomas Hardy", "Drama"],
  ["Under the Greenwood Tree", "Thomas Hardy", "Romance"],
  ["The Woodlanders", "Thomas Hardy", "Drama"],
  ["Daniel Deronda", "George Eliot", "Drama"],
  ["Romola", "George Eliot", "Drama"],
  ["Three Men on the Bummel", "Jerome K. Jerome", "Humor"],
  ["The Man Who Was Thursday", "G. K. Chesterton", "Thriller"],
  ["The Club of Queer Trades", "G. K. Chesterton", "Humor"],
  ["Roughing It", "Mark Twain", "Humor"],
  ["A Tramp Abroad", "Mark Twain", "Humor"],
  ["The Gilded Age", "Mark Twain", "Drama"],
  ["The American Claimant", "Mark Twain", "Humor"],
  ["She Stoops to Conquer", "Oliver Goldsmith", "Humor"],
  ["The School for Scandal", "Richard Brinsley Sheridan", "Humor"],
  ["Tartuffe", "Moliere", "Humor"],
  ["The Misanthrope", "Moliere", "Humor"],
  ["As You Like It", "William Shakespeare", "Humor"],
  ["The Comedy of Errors", "William Shakespeare", "Humor"],
  ["The Merry Wives of Windsor", "William Shakespeare", "Humor"],
  ["Antony and Cleopatra", "William Shakespeare", "Drama"],
  ["Richard III", "William Shakespeare", "Drama"],
  ["Henry V", "William Shakespeare", "Drama"],
  ["The Winter's Tale", "William Shakespeare", "Drama"],
  ["Measure for Measure", "William Shakespeare", "Drama"],
  ["The Coming Race", "Edward Bulwer-Lytton", "Science Fiction"],
  ["The Last Man", "Mary Shelley", "Science Fiction"],
  ["We", "Yevgeny Zamyatin", "Science Fiction"],
  ["A Crystal Age", "W. H. Hudson", "Science Fiction"],
  ["The Lost Continent", "Edgar Rice Burroughs", "Science Fiction"],
  ["The Wealth of Nations", "Adam Smith", "Non-fiction"],
  ["Democracy in America", "Alexis de Tocqueville", "Non-fiction"],
  ["The Federalist Papers", "Alexander Hamilton", "Non-fiction"],
  ["The Rights of Man", "Thomas Paine", "Non-fiction"],
  ["The Age of Reason", "Thomas Paine", "Non-fiction"],
  ["The Subjection of Women", "John Stuart Mill", "Non-fiction"],
  ["Utilitarianism", "John Stuart Mill", "Non-fiction"],
  ["The Descent of Man", "Charles Darwin", "Non-fiction"],
  ["The Expression of the Emotions in Man and Animals", "Charles Darwin", "Non-fiction"],
  ["Essays: Second Series", "Ralph Waldo Emerson", "Non-fiction"],
  ["The Conduct of Life", "Ralph Waldo Emerson", "Non-fiction"],
  ["The Varieties of Religious Experience", "William James", "Non-fiction"],
  ["Pragmatism", "William James", "Non-fiction"],
  ["Twelve Years a Slave", "Solomon Northup", "Non-fiction"],
  ["Incidents in the Life of a Slave Girl", "Harriet Jacobs", "Non-fiction"],
  ["The Life of Olaudah Equiano", "Olaudah Equiano", "Non-fiction"],
  ["The Travels of Marco Polo", "Marco Polo", "Non-fiction"],
  ["The Sayings of Confucius", "Confucius", "Non-fiction"],
  ["The Malay Archipelago", "Alfred Russel Wallace", "Non-fiction"],
  ["A Week on the Concord and Merrimack Rivers", "Henry David Thoreau", "Non-fiction"],
  ["The Maine Woods", "Henry David Thoreau", "Non-fiction"],
  ["The Discourses of Epictetus", "Epictetus", "Non-fiction"],
  ["The Life of Samuel Johnson", "James Boswell", "Non-fiction"]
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
