/* Add another shelf of public-domain books from Project Gutenberg to Inkwell.
   Run from the project root: "$FREEBUFF_BUN" scripts/add-more-books-3.js
   Writes js/data-more-books-2.js (window.MORE_REAL_STORIES_3), texts and covers.
   Uses full texts (no word cap). Safe to re-run: existing books are skipped. */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OUT_FILE = path.join(ROOT, "js", "data-more-books-2.js");
const MAP_FILE = path.join(ROOT, "scripts", ".gutenberg-map.json");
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
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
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
  const html = await getText(url, 2);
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

function scoreCandidate(r, title, author) {
  const tw = tokens(title);
  const aw = tokens(author);
  const rt = new Set(tokens(r.title));
  const ra = norm(r.author);
  const hit = tw.filter((w) => rt.has(w)).length;
  const titleSim = tw.length ? hit / tw.length : 0;
  const authorOk = aw.length ? aw.some((w) => w.length > 2 && ra.includes(w)) : true;
  return { titleSim, authorOk };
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

async function fetchRaw(id) {
  let raw = await getText(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${id}/${id}-0.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${id}/${id}.txt`, 1);
  if (!raw || raw.length < 5000) return null;
  return raw;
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

// [slug, title, author, genre, description, tags, optional gutenberg search title]
const NEW_BOOKS = [
  ["the-adventures-of-huckleberry-finn", "The Adventures of Huckleberry Finn", "Mark Twain", "Adventure", "Huck Finn runs away down the Mississippi with the enslaved Jim, and the river teaches them both what freedom means.", ["mississippi", "journey", "classic"]],
  ["the-adventures-of-tom-sawyer", "The Adventures of Tom Sawyer", "Mark Twain", "Adventure", "A boy in a small river town paints a fence, visits a graveyard at midnight and witnesses a murder he cannot forget.", ["mississippi", "childhood", "classic"]],
  ["the-war-of-the-worlds", "The War of the Worlds", "H. G. Wells", "Science Fiction", "Cylinders fall on England, and the Martians rise from them with heat rays and a hunger for the world.", ["aliens", "invasion", "classic"]],
  ["the-invisible-man", "The Invisible Man", "H. G. Wells", "Science Fiction", "A stranger wrapped in bandages arrives at a quiet village inn. He has found the secret of invisibility, and it is taking him apart.", ["science", "thriller", "classic"]],
  ["the-island-of-doctor-moreau", "The Island of Doctor Moreau", "H. G. Wells", "Science Fiction", "A shipwrecked man is taken to a private island where a doctor performs strange experiments on animals.", ["island", "science", "classic"]],
  ["the-first-men-in-the-moon", "The First Men in the Moon", "H. G. Wells", "Science Fiction", "A scientist invents a gravity-blocking material, and two men travel inside a glass sphere to the Moon.", ["moon", "space", "classic"]],
  ["twenty-thousand-leagues-under-the-seas", "Twenty Thousand Leagues Under the Seas", "Jules Verne", "Adventure", "Captain Nemo takes three captives aboard the Nautilus for a voyage under the oceans of the world.", ["sea", "submarine", "classic"]],
  ["the-mysterious-island", "The Mysterious Island", "Jules Verne", "Adventure", "Five men escape a siege by balloon and land on an island that seems to answer their needs in strange ways.", ["island", "survival", "classic"]],
  ["the-black-arrow", "The Black Arrow", "Robert Louis Stevenson", "Adventure", "A young man is caught between two families and the Wars of the Roses, with a mysterious outlaw archer on his trail.", ["england", "history", "classic"]],
  ["the-master-of-ballantrae", "The Master of Ballantrae", "Robert Louis Stevenson", "Adventure", "Two brothers, one loyal and one charming, carry a bitter quarrel from Scotland to the wilds of America.", ["scotland", "brothers", "classic"]],
  ["the-scarlet-pimpernel", "The Scarlet Pimpernel", "Baroness Orczy", "Adventure", "A league of English gentlemen rescues French nobles from the guillotine, led by a man nobody suspects.", ["france", "revolution", "classic"]],
  ["the-house-of-mirth", "The House of Mirth", "Edith Wharton", "Drama", "Lily Bart moves through New York high society, where beauty and wit are not enough to keep a place.", ["new york", "society", "classic"]],
  ["the-turn-of-the-screw", "The Turn of the Screw", "Henry James", "Horror", "A young governess takes charge of two children in an isolated house, and sees figures that should not be there.", ["ghost", "gothic", "classic"]],
  ["the-portrait-of-a-lady", "The Portrait of a Lady", "Henry James", "Drama", "Isabel Archer arrives in Europe with a fortune and a free mind, and learns how costly both can be.", ["europe", "marriage", "classic"]],
  ["the-ambassadors", "The Ambassadors", "Henry James", "Drama", "An American is sent to Paris to bring a young man home, and finds his own view of life slowly changing.", ["paris", "society", "classic"]],
  ["the-bostonians", "The Bostonians", "Henry James", "Drama", "A southern lawyer and a Boston reformer compete for the heart and future of a gifted young speaker.", ["boston", "drama", "classic"]],
  ["david-copperfield", "David Copperfield", "Charles Dickens", "Drama", "From a happy childhood to hardship in London, David tells the story of his own life and the people who shaped it.", ["victorian", "family", "classic"]],
  ["a-tale-of-two-cities", "A Tale of Two Cities", "Charles Dickens", "Historical Fiction", "London and Paris in the shadow of revolution, where one man's sacrifice gives another a second chance.", ["revolution", "france", "classic"]],
  ["the-pickwick-papers", "The Pickwick Papers", "Charles Dickens", "Humor", "Mr Pickwick and his friends travel around England and fall into one comic trouble after another.", ["victorian", "comedy", "classic"]],
  ["a-christmas-carol", "A Christmas Carol", "Charles Dickens", "Drama", "Ebenezer Scrooge is visited on Christmas Eve by three spirits who show him his past, present and future.", ["christmas", "ghost", "classic"]],
  ["the-mystery-of-edwin-drood", "The Mystery of Edwin Drood", "Charles Dickens", "Mystery", "Dickens' last novel: a young man disappears in a cathedral town, and a dark secret hides beneath the choir.", ["mystery", "victorian", "classic"]],
  ["the-tenant-of-wildfell-hall", "The Tenant of Wildfell Hall", "Anne Bronte", "Drama", "A young widow keeps her past to herself, until her diary reveals the marriage she escaped.", ["victorian", "marriage", "classic"]],
  ["the-mill-on-the-floss", "The Mill on the Floss", "George Eliot", "Drama", "Maggie Tulliver grows up bright and restless beside the river, bound to the brother she loves.", ["england", "family", "classic"]],
  ["adam-bede", "Adam Bede", "George Eliot", "Drama", "A carpenter in a country town courts a pretty dairy maid, while a secret from her past returns.", ["england", "village", "classic"]],
  ["the-woman-in-white", "The Woman in White", "Wilkie Collins", "Mystery", "A young woman dressed in white stops a lawyer on a moonlit road, and her warning changes his life.", ["mystery", "gothic", "classic"]],
  ["the-moonstone", "The Moonstone", "Wilkie Collins", "Mystery", "A cursed diamond from India vanishes from an English country house on the night of a birthday party.", ["mystery", "detective", "classic"]],
  ["the-mysteries-of-udolpho", "The Mysteries of Udolpho", "Ann Radcliffe", "Horror", "A young heiress is held in a gloomy mountain castle, where every corridor seems to guard a secret.", ["gothic", "castle", "classic"]],
  ["the-castle-of-otranto", "The Castle of Otranto", "Horace Walpole", "Horror", "The first gothic novel: an ancient prophecy, a tyrant prince and an enormous helmet that falls from the sky.", ["gothic", "castle", "classic"]],
  ["madame-bovary", "Madame Bovary", "Gustave Flaubert", "Drama", "A country doctor's wife dreams of a grander life, and borrows to make her dreams real.", ["france", "marriage", "classic"]],
  ["pere-goriot", "Pere Goriot", "Honore de Balzac", "Drama", "A poor lodger and a young law student share a Paris boarding house, where money and ambition meet.", ["paris", "society", "classic"]],
  ["the-black-tulip", "The Black Tulip", "Alexandre Dumas", "Historical Fiction", "A grower in Holland chases the impossible prize of a black tulip while a jealous neighbour plots.", ["netherlands", "history", "classic"]],
  ["the-red-and-the-black", "The Red and the Black", "Stendhal", "Drama", "Julien Sorel, a carpenter's son with great ambition, climbs through church and society in post-Napoleonic France.", ["france", "ambition", "classic"]],
  ["the-charterhouse-of-parma", "The Charterhouse of Parma", "Stendhal", "Drama", "A young Italian nobleman is caught in the battle of Waterloo, then in the politics of a small court.", ["italy", "history", "classic"]],
  ["germinal", "Germinal", "Emile Zola", "Drama", "Etienne Lantier joins a coal miners' strike in northern France, where hope and hunger both grow underground.", ["france", "mining", "classic"]],
  ["resurrection", "Resurrection", "Leo Tolstoy", "Drama", "A prince serving on a jury sees the woman he once wronged, and decides to change his life.", ["russia", "justice", "classic"]],
  ["the-kreutzer-sonata", "The Kreutzer Sonata", "Leo Tolstoy", "Drama", "On a long train journey a man tells the story of his marriage, and of the music that destroyed it.", ["russia", "marriage", "classic"]],
  ["fathers-and-sons", "Fathers and Sons", "Ivan Turgenev", "Drama", "A young nihilist visits his father's estate and clashes with the older generation over everything.", ["russia", "family", "classic"]],
  ["dead-souls", "Dead Souls", "Nikolai Gogol", "Humor", "Chichikov drives across Russia buying the names of dead serfs, and every landowner he meets is stranger than the last.", ["russia", "satire", "classic"]],
  ["the-brothers-karamazov", "The Brothers Karamazov", "Fyodor Dostoevsky", "Drama", "Three brothers, a faithless father and a murder in a small Russian town bring the deepest questions to the surface.", ["russia", "family", "classic"]],
  ["the-idiot", "The Idiot", "Fyodor Dostoevsky", "Drama", "Prince Myshkin, honest to a fault, returns to Petersburg and is drawn into a circle of pride and passion.", ["russia", "society", "classic"]],
  ["demons", "The Possessed", "Fyodor Dostoevsky", "Drama", "A quiet Russian province becomes the stage for a group of revolutionaries and the ruin they bring.", ["russia", "politics", "classic"], "The Possessed"],
  ["the-gambler", "The Gambler", "Fyodor Dostoevsky", "Drama", "In a German spa town, Alexei watches a fortune rise and fall on the roulette table.", ["roulette", "money", "classic"]],
  ["white-nights", "White Nights", "Fyodor Dostoevsky", "Romance", "A lonely dreamer meets a young woman on four white nights in Petersburg, and falls in love with her hope.", ["russia", "love", "classic"]],
  ["eugene-onegin", "Eugene Onegin", "Alexander Pushkin", "Romance", "A bored young nobleman inherits an estate, toys with his friend's love and receives a letter he cannot forget.", ["russia", "verse", "classic"]],
  ["a-hero-of-our-time", "A Hero of Our Time", "Mikhail Lermontov", "Adventure", "Pechorin, a clever and restless officer, leaves a trail of broken hearts across the Caucasus.", ["caucasus", "adventure", "classic"]],
  ["three-sisters", "Three Sisters", "Anton Chekhov", "Drama", "Three sisters long for Moscow while life in a provincial town slowly passes them by.", ["russia", "play", "classic"]],
  ["the-seagull", "The Seagull", "Anton Chekhov", "Drama", "A country estate full of writers and actors becomes the stage for love, envy and a failed dream.", ["russia", "play", "classic"]],
  ["the-sorrows-of-young-werther", "The Sorrows of Young Werther", "Johann Wolfgang von Goethe", "Romance", "A sensitive young artist falls hopelessly in love with a woman who is already promised to another.", ["germany", "love", "classic"]],
  ["the-divine-comedy", "The Divine Comedy", "Dante Alighieri", "Fantasy", "Dante journeys through Hell, Purgatory and Paradise, guided first by Virgil and then by Beatrice.", ["italy", "afterlife", "classic"]],
  ["the-decameron", "The Decameron", "Giovanni Boccaccio", "Humor", "Ten young people flee plague-struck Florence and tell one hundred stories of love, trickery and fortune.", ["italy", "stories", "classic"]],
  ["metamorphoses", "Metamorphoses", "Ovid", "Fantasy", "Ovid's great poem of transformation: gods, lovers and mortals change shape in myth after myth.", ["rome", "mythology", "classic"]],
  ["the-canterbury-tales", "The Canterbury Tales", "Geoffrey Chaucer", "Humor", "A group of pilgrims ride to Canterbury and pass the road with stories that are funny, rude and moving.", ["england", "pilgrims", "classic"]],
  ["le-morte-d-arthur", "Le Morte d'Arthur", "Thomas Malory", "Fantasy", "The birth of King Arthur, the Round Table, the quest for the Holy Grail and the fall of Camelot.", ["arthur", "knights", "classic"]],
  ["paradise-lost", "Paradise Lost", "John Milton", "Fantasy", "Milton's epic of the fall of Satan, the creation of the world and the first sin of Adam and Eve.", ["epic", "verse", "classic"]],
  ["the-pilgrims-progress", "The Pilgrim's Progress", "John Bunyan", "Fantasy", "Christian leaves the City of Destruction with a burden on his back and walks toward the Celestial City.", ["allegory", "journey", "classic"]],
  ["tristram-shandy", "The Life and Opinions of Tristram Shandy, Gentleman", "Laurence Sterne", "Humor", "A comic novel that keeps wandering off its own path, with digressions, blank pages and a narrator who cannot keep up.", ["comedy", "experiment", "classic"]],
  ["the-history-of-tom-jones", "The History of Tom Jones, a Foundling", "Henry Fielding", "Humor", "A foundling grows up honest and hot-blooded, and his search for love takes him from the country to London.", ["england", "comedy", "classic"]],
  ["the-last-man", "The Last Man", "Mary Shelley", "Science Fiction", "A plague sweeps the earth in the twenty-first century, and the last survivors search for meaning.", ["plague", "apocalypse", "classic"]],
  ["the-man-who-laughs", "The Man Who Laughs", "Victor Hugo", "Drama", "A boy abandoned on a snowy English shore carries a permanent smile cut into his face by others.", ["england", "tragedy", "classic"]],
  ["main-street", "Main Street", "Sinclair Lewis", "Drama", "Carol Milford moves to a small Minnesota town and tries to bring beauty and change to its main street.", ["america", "society", "classic"]],
  ["babbitt", "Babbitt", "Sinclair Lewis", "Drama", "A successful Midwestern real estate man begins to question the boosterism and conformity of his own town.", ["america", "satire", "classic"]],
  ["the-custom-of-the-country", "The Custom of the Country", "Edith Wharton", "Drama", "Undine Spragg leaves a small town and climbs New York and Paris society with fearless vanity.", ["society", "ambition", "classic"]],
  ["uncle-toms-cabin", "Uncle Tom's Cabin", "Harriet Beecher Stowe", "Drama", "Tom, an enslaved man, is sold away from his family, and the lives of everyone around him are tested by slavery.", ["america", "history", "classic"]],
  ["the-souls-of-black-folk", "The Souls of Black Folk", "W. E. B. Du Bois", "Non-fiction", "Fourteen essays on race in America, on double consciousness, and on the music and hopes of a people.", ["america", "essays", "classic"]],
  ["narrative-of-the-life-of-frederick-douglass", "Narrative of the Life of Frederick Douglass", "Frederick Douglass", "Non-fiction", "Douglass remembers his life in slavery and how learning to read gave him the will to be free.", ["america", "memoir", "classic"]],
  ["on-the-origin-of-species", "On the Origin of Species", "Charles Darwin", "Non-fiction", "Darwin sets out the evidence for natural selection and changes the way we understand life on earth.", ["science", "evolution", "classic"]],
  ["the-voyage-of-the-beagle", "The Voyage of the Beagle", "Charles Darwin", "Non-fiction", "Darwin's journal of five years at sea, full of fossils, animals, islands and careful wonder.", ["science", "travel", "classic"]],
  ["a-journal-of-the-plague-year", "A Journal of the Plague Year", "Daniel Defoe", "Historical Fiction", "London in 1665 is closing its doors as a watcher describes the plague week by week.", ["london", "plague", "classic"]],
  ["the-gods-of-mars", "The Gods of Mars", "Edgar Rice Burroughs", "Science Fiction", "John Carter returns to Mars after ten years and finds his way into a forbidden valley of the planet.", ["mars", "adventure", "classic"]],
  ["the-warlord-of-mars", "The Warlord of Mars", "Edgar Rice Burroughs", "Science Fiction", "John Carter follows Dejah Thoris across the frozen north of Mars and fights to win her back.", ["mars", "adventure", "classic"]],
  ["the-return-of-tarzan", "The Return of Tarzan", "Edgar Rice Burroughs", "Adventure", "Tarzan leaves the jungle for Paris, then returns to Africa to answer a call for help.", ["africa", "jungle", "classic"]],
  ["the-story-of-the-treasure-seekers", "The Story of the Treasure Seekers", "E. Nesbit", "Teen Fiction", "Six children try to restore their family's fortune, and each plan goes better than anyone expected.", ["family", "children", "classic"]],
  ["the-phoenix-and-the-carpet", "The Phoenix and the Carpet", "E. Nesbit", "Fantasy", "Five children find a magic carpet that can carry them anywhere, and a talking phoenix who comes with it.", ["magic", "children", "classic"]],
  ["the-legend-of-sleepy-hollow", "The Legend of Sleepy Hollow", "Washington Irving", "Horror", "Schoolmaster Ichabod Crane wants to marry Katrina Van Tassel, but the quiet village has a ghost of its own.", ["ghost", "autumn", "classic"]],
  ["the-blue-castle", "The Blue Castle", "L. M. Montgomery", "Romance", "Valancy Stirling, quiet and lonely at twenty-nine, decides at last to live and love on her own terms.", ["canada", "romance", "classic"]],
  ["the-five-little-peppers", "Five Little Peppers and How They Grew", "Margaret Sidney", "Teen Fiction", "Five children and their mother make a warm home from very little, and a lucky meeting changes everything.", ["family", "children", "classic"]]
];

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0, done = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx] && items[idx][0], e.message); out[idx] = null; }
      done++;
      if (done % 10 === 0) console.log("progress", done, "/", items.length);
      await sleep(200);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

(async () => {
  globalThis.window = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js", "js/data-more-books.js", OUT_FILE]) {
    if (fs.existsSync(path.join(ROOT, f))) new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(globalThis.window);
  }
  const existing = (globalThis.window.MORE_REAL_STORIES_3 || []).slice();
  const haveId = new Set([].concat(globalThis.window.REAL_STORIES || [], globalThis.window.MORE_REAL_STORIES || [], globalThis.window.MORE_REAL_STORIES_2 || [], existing).map((s) => s.id));
  const map = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) : {};
  const jobs = NEW_BOOKS.filter((b) => !haveId.has(b[0]));
  console.log("Adding", jobs.length, "new books...");

  async function validate(id, title, author) {
    const raw = await fetchRaw(id);
    if (!raw) return null;
    const clean = cleanGutenberg(raw);
    const text = fullText(clean);
    const wc = text.split(/\s+/).filter(Boolean).length;
    if (wc < 4000) return null;
    const head = norm(text.slice(0, 6000));
    const tw = tokens(title);
    const hit = tw.filter((w) => head.includes(w)).length;
    if (tw.length && hit / tw.length < 0.6) return null;
    return { id: id, text: text, wc: wc };
  }

  const results = await mapLimit(jobs, 4, async (b) => {
    const [slug, title, author, genre, desc, tags, searchTitle] = b;
    const queryTitle = searchTitle || title;
    // try the catalogue map first (already known Gutenberg IDs)
    const known = Object.keys(map).length ? null : null;
    const tryIds = [];
    // direct known IDs for famous books (fast path)
    const DIRECT = {
      "the-adventures-of-huckleberry-finn": "76", "the-adventures-of-tom-sawyer": "74", "the-war-of-the-worlds": "36",
      "the-invisible-man": "5230", "the-island-of-doctor-moreau": "159", "the-first-men-in-the-moon": "1013",
      "twenty-thousand-leagues-under-the-seas": "164", "the-mysterious-island": "1268", "the-black-arrow": "848",
      "the-master-of-ballantrae": "865", "the-scarlet-pimpernel": "60", "the-house-of-mirth": "284",
      "the-turn-of-the-screw": "209", "the-portrait-of-a-lady": "2833", "the-ambassadors": "432", "the-bostonians": "1996",
      "david-copperfield": "766", "a-tale-of-two-cities": "98", "the-pickwick-papers": "580", "a-christmas-carol": "46",
      "the-mystery-of-edwin-drood": "564", "the-tenant-of-wildfell-hall": "969", "the-mill-on-the-floss": "6688",
      "adam-bede": "507", "the-woman-in-white": "5838", "the-moonstone": "155", "the-mysteries-of-udolpho": "3268",
      "the-castle-of-otranto": "696", "madame-bovary": "2413", "pere-goriot": "1237", "the-black-tulip": "965",
      "the-red-and-the-black": "798", "the-charterhouse-of-parma": "796", "germinal": "56528", "resurrection": "1938",
      "the-kreutzer-sonata": "689", "fathers-and-sons": "47948", "dead-souls": "1081", "the-brothers-karamazov": "28054",
      "the-idiot": "2638", "demons": "8117", "the-gambler": "2197", "white-nights": "3820", "eugene-onegin": "23997",
      "a-hero-of-our-time": "4083", "three-sisters": "7986", "the-seagull": "7968", "the-sorrows-of-young-werther": "2527",
      "the-divine-comedy": "8800", "the-decameron": "3725", "metamorphoses": "21765", "the-canterbury-tales": "2383",
      "le-morte-d-arthur": "1251", "paradise-lost": "20", "the-pilgrims-progress": "131", "tristram-shandy": "1079",
      "the-history-of-tom-jones": "6595", "the-last-man": "18247", "the-man-who-laughs": "12587", "main-street": "543",
      "babbitt": "1156", "the-custom-of-the-country": "3810", "uncle-toms-cabin": "203", "the-souls-of-black-folk": "408",
      "narrative-of-the-life-of-frederick-douglass": "23", "on-the-origin-of-species": "1228", "the-voyage-of-the-beagle": "944",
      "a-journal-of-the-plague-year": "376", "the-gods-of-mars": "64", "the-warlord-of-mars": "68",
      "the-return-of-tarzan": "85", "the-story-of-the-treasure-seekers": "778", "the-phoenix-and-the-carpet": "836",
      "the-legend-of-sleepy-hollow": "41", "the-blue-castle": "67979", "the-five-little-peppers": "404"
    };
    if (DIRECT[slug]) tryIds.push(DIRECT[slug]);
    let best = null;
    for (const id of tryIds) {
      const v = await validate(id, title, author);
      if (v) { best = v; break; }
    }
    if (!best) {
      const found = await searchGutenberg(queryTitle, author);
      const ordered = found
        .map((r) => ({ r: r, s: scoreCandidate(r, queryTitle, author) }))
        .filter((x) => x.s.titleSim >= 0.6 && (x.s.authorOk || !tokens(author).length))
        .sort((a, b) => (b.s.titleSim + (b.s.authorOk ? 0.4 : 0)) - (a.s.titleSim + (a.s.authorOk ? 0.4 : 0)))
        .slice(0, 4);
      for (const x of ordered) {
        const v = await validate(x.r.id, title, author);
        if (v) { best = v; break; }
      }
    }
    if (!best) return { slug, title, ok: false, why: "no match" };
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), best.text + "\n", "utf8");
    map[slug] = { gid: best.id, title: title, author: author, words: best.wc };
    let cover = "";
    for (const cid of [best.id]) {
      const buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${cid}/pg${cid}.cover.medium.jpg`);
      if (buf) {
        fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
        cover = "assets/covers/" + slug + ".jpg";
        break;
      }
    }
    return { slug, title, author, genre, desc, tags, ok: true, wc: best.wc, cover, gid: best.id };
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
  fs.writeFileSync(OUT_FILE, "/* Inkwell — more public-domain books, series 3 (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES_3 = " + JSON.stringify(existing, null, 2) + ";\n", "utf8");
  fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1), "utf8");
  console.log("Added:", ok.length, "of", jobs.length, "; total new list:", existing.length);
})();
