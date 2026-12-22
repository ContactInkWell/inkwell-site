/* One-off tool: expand the existing Inkwell texts and add new public-domain books from Project Gutenberg.
   Run from the project root: "$FREEBUFF_BUN" scripts/grow-books.js */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const COVER_DIR = path.join(ROOT, "assets", "covers");
const OLD_WORDS = 28000;
const NEW_WORDS = 18000;
const UA = { headers: { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" } };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getText(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA.headers, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(600);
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
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));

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
  if (!raw || raw.length < 5000) {
    raw = await getText(`https://www.gutenberg.org/files/${best.id}/${best.id}-0.txt`, 1);
  }
  if (!raw || raw.length < 5000) return null;
  return { id: best.id, raw, matched: best };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx], e.message); out[idx] = null; }
      await sleep(120);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

/* ---------------- Step 1: expand the existing texts ---------------- */
async function expandExisting() {
  globalThis.window = {};
  new Function("window", fs.readFileSync(path.join(ROOT, "js/data-real.js"), "utf8"))(globalThis.window);
  const books = globalThis.window.REAL_STORIES.slice();
  const seen = new Set();
  const jobs = [];
  for (const s of books) {
    const author = typeof s.author === "string" ? s.author : s.author.name;
    if (!s.textUrl) continue;
    const file = path.basename(s.textUrl);
    if (seen.has(file)) continue;
    seen.add(file);
    jobs.push({ file, title: s.title, author });
  }
  console.log("Expanding", jobs.length, "existing texts...");
  const results = await mapLimit(jobs, 4, async (job) => {
    const filePath = path.join(TEXT_DIR, job.file);
    const old = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8").trim() : "";
    const oldWords = old ? old.split(/\s+/).length : 0;
    const found = await fetchBook(job.title, job.author);
    if (!found) return { file: job.file, ok: false, oldWords, why: "not found" };
    const clean = cleanGutenberg(found.raw);
    const sliced = takeWords(clean, OLD_WORDS);
    const newWords = sliced.split(/\s+/).length;
    if (newWords <= oldWords) return { file: job.file, ok: false, oldWords, newWords, why: "not longer" };
    if (!fs.existsSync(path.join(process.env.TEMP || ".", "inkwell-old-texts"))) {
      fs.mkdirSync(path.join(process.env.TEMP || ".", "inkwell-old-texts"), { recursive: true });
    }
    fs.copyFileSync(filePath, path.join(process.env.TEMP || ".", "inkwell-old-texts", job.file));
    fs.writeFileSync(filePath, sliced + "\n", "utf8");
    return { file: job.file, ok: true, oldWords, newWords, gid: found.id, match: found.matched.title };
  });
  let ok = 0;
  for (const r of results.filter(Boolean)) { if (r.ok) ok++; else console.log("  skip", JSON.stringify(r)); }
  console.log("Expanded:", ok, "/", jobs.length);
}

/* ---------------- Step 2: add new books ---------------- */

// [slug, title, author, genre, description, tags]
const NEW_BOOKS = [
  ["the-moonstone", "The Moonstone", "Wilkie Collins", "Mystery", "A stolen Indian diamond, a cursed household and a family secret: Sergeant Cuff follows a trail of clues through a country house full of suspects.", ["classic", "detective", "british"]],
  ["the-woman-in-white", "The Woman in White", "Wilkie Collins", "Mystery", "Walter Hartright meets a mysterious woman dressed in white on a lonely road, and uncovers a conspiracy of identity, money and madness.", ["classic", "sensation", "gothic"]],
  ["the-sign-of-four", "The Sign of the Four", "Arthur Conan Doyle", "Mystery", "Sherlock Holmes and Dr. Watson chase a buried treasure and a one-legged man across London in their second recorded case.", ["sherlock", "detective", "classic"]],
  ["the-return-of-sherlock-holmes", "The Return of Sherlock Holmes", "Arthur Conan Doyle", "Mystery", "Holmes returns from the dead to solve thirteen more London mysteries, including the empty house and the six Napoleons.", ["sherlock", "detective", "classic"]],
  ["the-memoirs-of-sherlock-holmes", "The Memoirs of Sherlock Holmes", "Arthur Conan Doyle", "Mystery", "Eleven stories of deduction, ending with Holmes and Professor Moriarty at the Reichenbach Falls.", ["sherlock", "detective", "classic"]],
  ["his-last-bow", "His Last Bow", "Arthur Conan Doyle", "Mystery", "Eight late adventures of Sherlock Holmes, from the disappearance of Lady Frances Carfax to a wartime spy story.", ["sherlock", "detective", "classic"]],
  ["the-valley-of-fear", "The Valley of Fear", "Arthur Conan Doyle", "Mystery", "Holmes decodes a cipher from a criminal lodge, and the answer lies in a mining town ruled by fear.", ["sherlock", "detective", "classic"]],
  ["the-secret-adversary", "The Secret Adversary", "Agatha Christie", "Mystery", "Tommy and Tuppence set up a detective agency and stumble into a hunt for a missing treaty and a shadowy spy.", ["agatha christie", "spy", "classic"]],
  ["murder-on-the-links", "The Murder on the Links", "Agatha Christie", "Mystery", "Hercule Poirot is called to a golf-course villa in France where a millionaire is found stabbed in his study.", ["agatha christie", "poirot", "classic"]],
  ["the-innocence-of-father-brown", "The Innocence of Father Brown", "G. K. Chesterton", "Mystery", "A quiet priest solves twelve impossible crimes by understanding the criminal heart.", ["classic", "detective", "short stories"]],
  ["the-wisdom-of-father-brown", "The Wisdom of Father Brown", "G. K. Chesterton", "Mystery", "Father Brown returns to untangle twelve more puzzles of crime, faith and human weakness.", ["classic", "detective", "short stories"]],
  ["the-mystery-of-the-yellow-room", "The Mystery of the Yellow Room", "Gaston Leroux", "Mystery", "A young reporter investigates a locked-room attack in a Paris laboratory where no one could have entered or escaped.", ["locked room", "classic", "french"]],
  ["the-circular-staircase", "The Circular Staircase", "Mary Roberts Rinehart", "Mystery", "A spinster rents a country house and is drawn into a web of midnight noises, a hidden passage and a murder.", ["classic", "cozy", "gothic"]],
  ["uncle-silas", "Uncle Silas", "Sheridan Le Fanu", "Horror", "An heiress is sent to live with her charming, sinister uncle in a remote house full of locked doors.", ["gothic", "classic", "suspense"]],
  ["the-turn-of-the-screw", "The Turn of the Screw", "Henry James", "Horror", "A young governess guards two children in an isolated estate, and begins to see figures that no one else admits are there.", ["gothic", "ghost story", "classic"]],
  ["the-house-of-the-seven-gables", "The House of the Seven Gables", "Nathaniel Hawthorne", "Horror", "An old family curse haunts a decaying mansion and the cousins who must live under its roof.", ["gothic", "classic", "american"]],
  ["the-lair-of-the-white-worm", "The Lair of the White Worm", "Bram Stoker", "Horror", "An ancient serpent stirs beneath an English estate, and an Australian heir walks straight into its legend.", ["gothic", "classic", "monster"]],
  ["the-jewel-of-seven-stars", "The Jewel of Seven Stars", "Bram Stoker", "Horror", "An Egyptologist's daughter is drawn into a ritual to wake an ancient queen.", ["gothic", "classic", "egypt"]],
  ["the-mysteries-of-udolpho", "The Mysteries of Udolpho", "Ann Radcliffe", "Horror", "Orphaned Emily is imprisoned in a gloomy castle in the Apennines and must keep her courage while shadows close in.", ["gothic", "classic", "romance"]],
  ["she", "She", "H. Rider Haggard", "Adventure", "Three Englishmen travel down an African river to a lost kingdom ruled by the immortal Ayesha.", ["classic", "exploration", "lost world"]],
  ["allan-quatermain", "Allan Quatermain", "H. Rider Haggard", "Adventure", "The aging hunter returns to Africa in search of a lost civilization and a final great adventure.", ["classic", "exploration", "africa"]],
  ["kidnapped", "Kidnapped", "Robert Louis Stevenson", "Adventure", "Young David Balfour is cheated of his inheritance and sold to a ship, then flees across the Scottish Highlands with a rebel swordsman.", ["classic", "scotland", "historical"]],
  ["the-black-arrow", "The Black Arrow", "Robert Louis Stevenson", "Adventure", "In the Wars of the Roses, a young man hunts the men who killed his father and finds love on the way.", ["classic", "historical", "medieval"]],
  ["catriona", "Catriona", "Robert Louis Stevenson", "Adventure", "David Balfour returns to Edinburgh, becomes entangled in a Highland conspiracy, and tries to win the woman he loves.", ["classic", "scotland", "sequel"]],
  ["the-swiss-family-robinson", "The Swiss Family Robinson", "Johann David Wyss", "Adventure", "A shipwrecked family builds a new life on a tropical island using inventiveness and courage.", ["classic", "island", "survival"]],
  ["a-journey-to-the-centre-of-the-earth", "A Journey to the Centre of the Earth", "Jules Verne", "Adventure", "A professor and his nephew follow an old code into a volcano and down to a world beneath our feet.", ["classic", "verne", "exploration"]],
  ["michael-strogoff", "Michael Strogoff", "Jules Verne", "Adventure", "A courier must cross Siberia in secret to warn the tsar's brother of an invasion.", ["classic", "verne", "russia"]],
  ["the-coral-island", "The Coral Island", "R. M. Ballantyne", "Adventure", "Three boys are cast away on a Pacific island and must survive storms, cannibals and pirates.", ["classic", "island", "survival"]],
  ["the-master-of-ballantrae", "The Master of Ballantrae", "Robert Louis Stevenson", "Adventure", "Two Scottish brothers turn a family fortune and a lifetime into a bitter, elegant feud.", ["classic", "scotland", "historical"]],
  ["the-marvelous-land-of-oz", "The Marvelous Land of Oz", "L. Frank Baum", "Fantasy", "Tip escapes a wicked witch with a pumpkin-headed scarecrow and joins a rebellion in the Emerald City.", ["oz", "classic", "children"]],
  ["ozma-of-oz", "Ozma of Oz", "L. Frank Baum", "Fantasy", "Dorothy is shipwrecked in Ev and must rescue the royal family of Oz from a metal giant.", ["oz", "classic", "children"]],
  ["the-emerald-city-of-oz", "The Emerald City of Oz", "L. Frank Baum", "Fantasy", "Dorothy brings Aunt Em and Uncle Henry to Oz just as the Nome King plots to conquer it.", ["oz", "classic", "children"]],
  ["the-blue-fairy-book", "The Blue Fairy Book", "Andrew Lang", "Fantasy", "A treasury of fairy tales from around the world, from Cinderella and Beauty and the Beast to Aladdin.", ["fairy tales", "classic", "collection"]],
  ["the-red-fairy-book", "The Red Fairy Book", "Andrew Lang", "Fantasy", "A second rich collection of fairy tales, including the Twelve Dancing Princesses and the Golden Branch.", ["fairy tales", "classic", "collection"]],
  ["the-happy-prince-and-other-tales", "The Happy Prince and Other Tales", "Oscar Wilde", "Fantasy", "Five tender, sharp fairy stories about a golden statue, a selfish giant and the true price of kindness.", ["fairy tales", "classic", "short stories"]],
  ["the-princess-and-the-goblin", "The Princess and the Goblin", "George MacDonald", "Fantasy", "Princess Irene and the miner boy Curdie face the goblins who live under the mountain.", ["classic", "children", "fairy tales"]],
  ["phantastes", "Phantastes", "George MacDonald", "Fantasy", "A young man wanders into a dreamlike forest where every path tests his heart.", ["classic", "fairy tales", "allegory"]],
  ["the-princess-and-curdie", "The Princess and Curdie", "George MacDonald", "Fantasy", "Curdie is sent to the city with a strange gift: he can feel what people truly are.", ["classic", "children", "sequel"]],
  ["the-water-babies", "The Water-Babies", "Charles Kingsley", "Fantasy", "A chimney sweep falls into a river and begins a strange underwater education.", ["classic", "children", "fable"]],
  ["the-second-jungle-book", "The Second Jungle Book", "Rudyard Kipling", "Adventure", "Mowgli returns in more stories of the jungle, alongside Baloo, Bagheera and the cold-eyed cobras.", ["classic", "jungle", "short stories"]],
  ["just-so-stories", "Just So Stories", "Rudyard Kipling", "Fantasy", "Playful origin tales with an elephant's child, a curious cat and a whale with a taste for sailors.", ["classic", "children", "short stories"]],
  ["the-story-of-doctor-dolittle", "The Story of Doctor Dolittle", "Hugh Lofting", "Fantasy", "A country doctor learns to talk to animals and sails to Africa to help a sick monkey.", ["classic", "children", "animals"]],
  ["the-voyages-of-doctor-dolittle", "The Voyages of Doctor Dolittle", "Hugh Lofting", "Fantasy", "Tommy Stubbins joins the doctor on a voyage across the sea to find a missing naturalist.", ["classic", "children", "animals"]],
  ["the-railway-children", "The Railway Children", "E. Nesbit", "Teen Fiction", "Three children move to a country cottage beside the railway and wait for their father to come home.", ["classic", "children", "family"]],
  ["the-enchanted-castle", "The Enchanted Castle", "E. Nesbit", "Fantasy", "Three children discover a ring that grants invisibility and brings a castle and its statues to life.", ["classic", "children", "magic"]],
  ["the-phoenix-and-the-carpet", "The Phoenix and the Carpet", "E. Nesbit", "Fantasy", "Five children find a magic carpet with a phoenix in it and fly into one wild adventure after another.", ["classic", "children", "magic"]],
  ["the-story-of-the-amulet", "The Story of the Amulet", "E. Nesbit", "Fantasy", "The children travel through time with a magical amulet to find the missing half that can grant their wish.", ["classic", "children", "time travel"]],
  ["the-book-of-dragons", "The Book of Dragons", "E. Nesbit", "Fantasy", "Eight funny and surprising tales of dragons, from a dragon that guards a treasure to one who wants to be a poet.", ["classic", "children", "dragons"]],
  ["a-little-princess", "A Little Princess", "Frances Hodgson Burnett", "Teen Fiction", "Sara Crewe loses her fortune and becomes a servant at her London school, but refuses to lose her imagination or kindness.", ["classic", "children", "school"]],
  ["little-lord-fauntleroy", "Little Lord Fauntleroy", "Frances Hodgson Burnett", "Teen Fiction", "A cheerful American boy is taken to England as the heir to an earldom and wins over his stern grandfather.", ["classic", "children", "family"]],
  ["the-adventures-of-pinocchio", "The Adventures of Pinocchio", "Carlo Collodi", "Fantasy", "A wooden puppet runs away to see the world and learns what it takes to become a real boy.", ["classic", "children", "italy"]],
  ["through-the-looking-glass", "Through the Looking-Glass", "Lewis Carroll", "Fantasy", "Alice climbs through a mirror into a world of talking flowers, chess pieces and the Red Queen's race.", ["classic", "children", "alice"]],
  ["the-first-men-in-the-moon", "The First Men in the Moon", "H. G. Wells", "Science Fiction", "An inventor and a businessman travel to the Moon in a sphere and find a strange civilization beneath its surface.", ["classic", "space", "science fiction"]],
  ["the-sleeper-awakes", "The Sleeper Awakes", "H. G. Wells", "Science Fiction", "A man who sleeps for two centuries wakes in a vast underground city and finds himself the center of a revolution.", ["classic", "dystopia", "science fiction"]],
  ["the-food-of-the-gods", "The Food of the Gods", "H. G. Wells", "Science Fiction", "A growth formula makes plants, insects and chickens enormous, and the world must decide what to do with them.", ["classic", "science fiction", "experiment"]],
  ["flatland", "Flatland", "Edwin A. Abbott", "Science Fiction", "A square in a two-dimensional world receives a visit from a sphere and learns about the third dimension.", ["classic", "mathematics", "satire"]],
  ["erewhon", "Erewhon", "Samuel Butler", "Science Fiction", "A traveler discovers a hidden country where machines are feared and illness is a crime.", ["classic", "satire", "utopia"]],
  ["looking-backward", "Looking Backward", "Edward Bellamy", "Science Fiction", "A Bostonian falls asleep in 1887 and wakes in the year 2000 to a peaceful, reorganized world.", ["classic", "utopia", "time travel"]],
  ["news-from-nowhere", "News from Nowhere", "William Morris", "Science Fiction", "A socialist dreamer wakes into a future England of clean rivers, free crafts and no money.", ["classic", "utopia", "romance"]],
  ["mansfield-park", "Mansfield Park", "Jane Austen", "Romance", "Fanny Price grows up with rich cousins at Mansfield Park and must hold on to her values when charming strangers arrive.", ["jane austen", "classic", "regency"]],
  ["lady-susan", "Lady Susan", "Jane Austen", "Romance", "A witty widow schemes to find a rich husband for herself and her shy daughter, told entirely through letters.", ["jane austen", "classic", "regency"]],
  ["shirley", "Shirley", "Charlotte Bronte", "Romance", "In a Yorkshire mill town during hard times, two young women and two mill owners navigate love and change.", ["classic", "british", "historical"]],
  ["villette", "Villette", "Charlotte Bronte", "Romance", "Lucy Snowe travels to a foreign city, teaches at a girls' school and falls for an enigmatic professor.", ["classic", "british", "gothic"]],
  ["agnes-grey", "Agnes Grey", "Anne Bronte", "Romance", "A quiet governess works for two wealthy families and learns to speak up for herself.", ["classic", "british", "governess"]],
  ["middlemarch", "Middlemarch", "George Eliot", "Drama", "A rich tapestry of provincial life follows Dorothea Brooke and Dr. Lydgate as their ideals meet reality.", ["classic", "british", "historical"]],
  ["silas-marner", "Silas Marner", "George Eliot", "Drama", "A lonely weaver hoards gold, loses it, and finds his life changed by an orphaned child.", ["classic", "british", "village"]],
  ["the-mill-on-the-floss", "The Mill on the Floss", "George Eliot", "Drama", "Maggie Tulliver grows up bright and restless in a strict family, torn between love and duty.", ["classic", "british", "family"]],
  ["far-from-the-madding-crowd", "Far from the Madding Crowd", "Thomas Hardy", "Romance", "Bathsheba Everdene inherits a farm and must choose among three very different suitors.", ["classic", "british", "rural"]],
  ["tess-of-the-durbervilles", "Tess of the d'Urbervilles", "Thomas Hardy", "Drama", "A young country woman is pushed by family pride into a fate that tests her courage and her love.", ["classic", "british", "tragedy"]],
  ["the-mayor-of-casterbridge", "The Mayor of Casterbridge", "Thomas Hardy", "Drama", "A man sells his wife at a fair, rises to become mayor, and then his past returns.", ["classic", "british", "rural"]],
  ["the-return-of-the-native", "The Return of the Native", "Thomas Hardy", "Drama", "Clym Yeobright returns from Paris to the wild heath, where love and jealousy change everyone.", ["classic", "british", "rural"]],
  ["the-house-of-mirth", "The House of Mirth", "Edith Wharton", "Drama", "Lily Bart moves through New York high society and tries to keep her freedom in a world that trades in marriage.", ["classic", "american", "society"]],
  ["ethan-frome", "Ethan Frome", "Edith Wharton", "Drama", "A poor farmer in a snowbound New England town is caught between his ailing wife and her young cousin.", ["classic", "american", "tragedy"]],
  ["washington-square", "Washington Square", "Henry James", "Drama", "Catherine Sloper's father opposes her charming suitor, and the choice shapes the rest of her life.", ["classic", "american", "inheritance"]],
  ["daisy-miller", "Daisy Miller", "Henry James", "Drama", "A free-spirited American girl in Europe sets society talking and confuses the man who loves her.", ["classic", "american", "novella"]],
  ["the-portrait-of-a-lady", "The Portrait of a Lady", "Henry James", "Drama", "Isabel Archer inherits a fortune and discovers that freedom can be given away as easily as kept.", ["classic", "american", "marriage"]],
  ["vanity-fair", "Vanity Fair", "William Makepeace Thackeray", "Drama", "Becky Sharp climbs English society while sweet Amelia Sedley waits for her soldier, in a grand comic panorama.", ["classic", "british", "satire"]],
  ["barry-lyndon", "The Memoirs of Barry Lyndon, Esq.", "William Makepeace Thackeray", "Humor", "An Irish rogue tells, with great confidence and little shame, how he gambled and charmed his way into the gentry.", ["classic", "british", "satire"]],
  ["north-and-south", "North and South", "Elizabeth Gaskell", "Romance", "Margaret Hale moves to an industrial northern town and clashes with mill owner John Thornton.", ["classic", "british", "industrial"]],
  ["cranford", "Cranford", "Elizabeth Gaskell", "Drama", "A gentle, funny portrait of a small town run by spinsters with strong opinions and kind hearts.", ["classic", "british", "village"]],
  ["wives-and-daughters", "Wives and Daughters", "Elizabeth Gaskell", "Romance", "Molly Gibson gains a stepmother and a stepsister, and learns how complicated love can be.", ["classic", "british", "family"]],
  ["the-warden", "The Warden", "Anthony Trollope", "Drama", "A gentle clergyman in charge of an old charity is dragged into a public scandal by a young reformer.", ["classic", "british", "barsetshire"]],
  ["barchester-towers", "Barchester Towers", "Anthony Trollope", "Drama", "A cathedral town divides over a new bishop and the scheming chaplain's wife who runs him.", ["classic", "british", "barsetshire"]],
  ["the-eustace-diamonds", "The Eustace Diamonds", "Anthony Trollope", "Drama", "A beautiful widow refuses to give up a diamond necklace that may belong to her late husband's family.", ["classic", "british", "politics"]],
  ["moll-flanders", "Moll Flanders", "Daniel Defoe", "Adventure", "A woman born in prison tells her long, frank story of five marriages, survival and crime.", ["classic", "british", "adventure"]],
  ["the-pickwick-papers", "The Pickwick Papers", "Charles Dickens", "Humor", "Mr. Pickwick and his friends travel around England and stumble into comic misadventures.", ["classic", "british", "comedy"]],
  ["the-innocents-abroad", "The Innocents Abroad", "Mark Twain", "Humor", "Twain's sharp, funny account of an American tour through Europe and the Holy Land.", ["classic", "american", "travel"]],
  ["a-connecticut-yankee-in-king-arthurs-court", "A Connecticut Yankee in King Arthur's Court", "Mark Twain", "Fantasy", "A handyman from Connecticut wakes up in the Middle Ages and tries to modernise Camelot.", ["classic", "american", "time travel"]],
  ["life-on-the-mississippi", "Life on the Mississippi", "Mark Twain", "Humor", "Twain recalls learning to pilot steamboats on the great river and returning to it decades later.", ["classic", "american", "river"]],
  ["the-prince-and-the-pauper", "The Prince and the Pauper", "Mark Twain", "Adventure", "A prince and a pauper swap clothes in London and learn what each other's life is really like.", ["classic", "american", "historical"]],
  ["puddnhead-wilson", "Pudd'nhead Wilson", "Mark Twain", "Humor", "A small Missouri town is turned upside down by a switched baby, a murder and a lawyer's strange hobby.", ["classic", "american", "mystery"]],
  ["the-diary-of-a-nobody", "The Diary of a Nobody", "George and Weedon Grossmith", "Humor", "Charles Pooter records the comic ups and downs of life in the London suburbs in his own earnest diary.", ["classic", "british", "comedy"]],
  ["idle-thoughts-of-an-idle-fellow", "Idle Thoughts of an Idle Fellow", "Jerome K. Jerome", "Humor", "Playful essays on love, laziness, furniture and other serious matters, with a smile on every page.", ["classic", "british", "essays"]],
  ["the-sketch-book-of-geoffrey-crayon", "The Sketch Book of Geoffrey Crayon", "Washington Irving", "Humor", "Travel sketches and tales, including the Headless Horseman of Sleepy Hollow and Rip Van Winkle.", ["classic", "american", "short stories"]],
  ["hamlet", "The Tragedy of Hamlet, Prince of Denmark", "William Shakespeare", "Drama", "A prince feigns madness to avenge his father's death while doubt delays his hand.", ["shakespeare", "classic", "tragedy"]],
  ["macbeth", "The Tragedy of Macbeth", "William Shakespeare", "Drama", "A Scottish lord hears a prophecy of kingship and lets ambition and guilt drive him to murder.", ["shakespeare", "classic", "tragedy"]],
  ["romeo-and-juliet", "Romeo and Juliet", "William Shakespeare", "Romance", "Two young lovers from warring families risk everything to be together in Verona.", ["shakespeare", "classic", "tragedy"]],
  ["a-midsummer-nights-dream", "A Midsummer Night's Dream", "William Shakespeare", "Fantasy", "Lovers, actors and fairies cross paths in a moonlit wood outside Athens.", ["shakespeare", "classic", "comedy"]],
  ["the-tempest", "The Tempest", "William Shakespeare", "Fantasy", "Prospero raises a storm to bring his enemies to his island and works magic on wind, sea and men.", ["shakespeare", "classic", "comedy"]],
  ["twelfth-night", "Twelfth Night", "William Shakespeare", "Drama", "Viola washes ashore in Illyria, dresses as a boy and sets off a tangle of love and mistaken identity.", ["shakespeare", "classic", "comedy"]],
  ["othello", "Othello, the Moor of Venice", "William Shakespeare", "Drama", "A jealous ensign plants seeds of doubt in the mind of a noble general and destroys him.", ["shakespeare", "classic", "tragedy"]],
  ["king-lear", "King Lear", "William Shakespeare", "Drama", "An old king divides his kingdom among his daughters and learns what true loyalty is worth.", ["shakespeare", "classic", "tragedy"]],
  ["the-merchant-of-venice", "The Merchant of Venice", "William Shakespeare", "Drama", "A Venice merchant borrows money on a harsh bond, and a sharp-witted lawyer tests the deal.", ["shakespeare", "classic", "comedy"]],
  ["julius-caesar", "Julius Caesar", "William Shakespeare", "Drama", "Conspirators in ancient Rome plot against a popular leader, and the consequences shake the city.", ["shakespeare", "classic", "tragedy"]],
  ["much-ado-about-nothing", "Much Ado About Nothing", "William Shakespeare", "Humor", "Two sharp-tongued lovers are tricked into admitting their feelings while a villain spreads a lie.", ["shakespeare", "classic", "comedy"]],
  ["the-taming-of-the-shrew", "The Taming of the Shrew", "William Shakespeare", "Humor", "A rich lord bets he can tame the sharp-tempered eldest daughter of Padua.", ["shakespeare", "classic", "comedy"]],
  ["a-dolls-house", "A Doll's House", "Henrik Ibsen", "Drama", "Nora Helmer keeps a secret from her husband, and the cosy surface of her marriage cracks open.", ["classic", "norwegian", "play"]],
  ["the-importance-of-being-earnest", "The Importance of Being Earnest", "Oscar Wilde", "Humor", "Two friends invent relatives called Ernest, and their double lives collide in a brilliant comedy of manners.", ["classic", "british", "comedy"]],
  ["an-ideal-husband", "An Ideal Husband", "Oscar Wilde", "Drama", "A respected politician is threatened with exposure by a clever blackmailer, and his wife must face the truth.", ["classic", "british", "play"]],
  ["lady-windermeres-fan", "Lady Windermere's Fan", "Oscar Wilde", "Drama", "A young wife suspects her husband of an affair and almost makes a reckless mistake of her own.", ["classic", "british", "play"]],
  ["pygmalion", "Pygmalion", "George Bernard Shaw", "Drama", "A phonetics professor bets he can pass a Cockney flower girl off as a duchess in a few months.", ["classic", "british", "comedy"]],
  ["the-cherry-orchard", "The Cherry Orchard", "Anton Chekhov", "Drama", "A Russian family gathers to save their estate, but nobody will hear the plain solution.", ["classic", "russian", "play"]],
  ["the-seagull", "The Seagull", "Anton Chekhov", "Drama", "Actors, writers and a young dreamer spend a summer by a lake, where love and art slip through their hands.", ["classic", "russian", "play"]],
  ["uncle-vanya", "Uncle Vanya", "Anton Chekhov", "Drama", "A retired professor returns to the country estate and stirs up frustration, longing and regret.", ["classic", "russian", "play"]],
  ["three-sisters", "Three Sisters", "Anton Chekhov", "Drama", "Three sisters long for Moscow while life in their small town quietly passes them by.", ["classic", "russian", "play"]],
  ["walden", "Walden", "Henry David Thoreau", "Non-fiction", "Thoreau's two years in a cabin by a pond became a classic account of living simply, observing nature and thinking for yourself.", ["classic", "nature", "essays"]],
  ["the-souls-of-black-folk", "The Souls of Black Folk", "W. E. B. Du Bois", "Non-fiction", "Fourteen essays on race, music, education and hope that shaped American thought.", ["classic", "american", "essays"]],
  ["the-prince", "The Prince", "Niccolo Machiavelli", "Non-fiction", "A short, sharp guide to power: what princes should do, what they should avoid, and why.", ["classic", "politics", "italian"]],
  ["on-the-origin-of-species", "On the Origin of Species", "Charles Darwin", "Non-fiction", "Darwin's clear argument for evolution by natural selection, built on years of observation.", ["classic", "science", "biology"]],
  ["the-voyage-of-the-beagle", "The Voyage of the Beagle", "Charles Darwin", "Non-fiction", "Darwin's travel journal from a five-year voyage around South America and the Pacific.", ["classic", "science", "travel"]],
  ["narrative-of-frederick-douglass", "Narrative of the Life of Frederick Douglass", "Frederick Douglass", "Non-fiction", "Douglass tells how he rose from slavery through reading, courage and the will to be free.", ["classic", "american", "memoir"]],
  ["up-from-slavery", "Up from Slavery", "Booker T. Washington", "Non-fiction", "Washington describes his childhood in slavery and his lifelong work to build education for Black Americans.", ["classic", "american", "memoir"]],
  ["the-story-of-my-life", "The Story of My Life", "Helen Keller", "Non-fiction", "Keller recalls how language opened her world and how she learned to live fully without sight or hearing.", ["classic", "american", "memoir"]],
  ["the-autobiography-of-benjamin-franklin", "The Autobiography of Benjamin Franklin", "Benjamin Franklin", "Non-fiction", "Franklin's own account of a printer's apprenticeship, self-improvement and public life.", ["classic", "american", "memoir"]],
  ["common-sense", "Common Sense", "Thomas Paine", "Non-fiction", "A plain, fiery argument for American independence that helped turn public opinion.", ["classic", "politics", "american"]],
  ["essays-first-series", "Essays: First Series", "Ralph Waldo Emerson", "Non-fiction", "Emerson's influential essays on self-reliance, nature, friendship and the scholar.", ["classic", "american", "essays"]],
  ["on-liberty", "On Liberty", "John Stuart Mill", "Non-fiction", "Mill's famous defence of free speech and the right of people to live as they choose.", ["classic", "philosophy", "politics"]],
  ["a-vindication-of-the-rights-of-woman", "A Vindication of the Rights of Woman", "Mary Wollstonecraft", "Non-fiction", "An early, passionate argument for women's education and equality.", ["classic", "philosophy", "feminism"]],
  ["the-art-of-war", "The Art of War", "Sun Tzu", "Non-fiction", "An ancient Chinese classic on strategy, timing and winning without fighting.", ["classic", "philosophy", "strategy"]],
  ["the-book-of-tea", "The Book of Tea", "Kakuzo Okakura", "Non-fiction", "A short, graceful introduction to the tea ceremony and the beauty of simplicity.", ["classic", "japan", "essays"]],
  ["tao-teh-king", "The Tao Teh King", "Laozi", "Non-fiction", "Eighty-one short chapters of ancient Chinese wisdom on stillness, softness and the way.", ["classic", "philosophy", "taoism"]],
  ["the-communist-manifesto", "The Communist Manifesto", "Karl Marx and Friedrich Engels", "Non-fiction", "A compact, forceful political pamphlet on class, history and revolution.", ["classic", "politics", "philosophy"]],
  ["the-problems-of-philosophy", "The Problems of Philosophy", "Bertrand Russell", "Non-fiction", "A clear, short introduction to questions about knowledge, matter and what we can know.", ["classic", "philosophy", "science"]],
  ["thus-spoke-zarathustra", "Thus Spoke Zarathustra", "Friedrich Nietzsche", "Non-fiction", "A poetic book of parables about the overman, will and the death of old certainties.", ["classic", "philosophy", "german"]],
  ["the-republic", "The Republic", "Plato", "Non-fiction", "Socrates explores justice, the ideal state and the nature of knowledge in a great dialogue.", ["classic", "philosophy", "greek"]]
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

const slugify = (s) => norm(s).replace(/\s+/g, "");

async function addNewBooks() {
  const newPath = path.join(ROOT, "js/data-more-real.js");
  globalThis.window = {};
  if (fs.existsSync(newPath)) new Function("window", fs.readFileSync(newPath, "utf8"))(globalThis.window);
  const existing = globalThis.window.MORE_REAL_STORIES || [];
  const have = new Set(existing.map((s) => s.id));
  const jobs = NEW_BOOKS.filter((b) => !have.has(b[0]));
  console.log("Adding", jobs.length, "new books...");
  const results = await mapLimit(jobs, 4, async (b) => {
    const [slug, title, author, genre, desc, tags] = b;
    const found = await fetchBook(title, author);
    if (!found) return { slug, ok: false, why: "not found" };
    const clean = cleanGutenberg(found.raw);
    const sliced = takeWords(clean, NEW_WORDS);
    const wc = sliced.split(/\s+/).length;
    if (wc < 3000) return { slug, ok: false, why: "too short " + wc };
    fs.writeFileSync(path.join(TEXT_DIR, slug + ".txt"), sliced + "\n", "utf8");
    let cover = "";
    const buf = await getBuffer(`https://www.gutenberg.org/cache/epub/${found.id}/pg${found.id}.cover.medium.jpg`);
    if (buf && buf.length > 4000) {
      fs.writeFileSync(path.join(COVER_DIR, slug + ".jpg"), buf);
      cover = "assets/covers/" + slug + ".jpg";
    }
    return { slug, ok: true, found, wc, cover, title, author, genre, desc, tags };
  });
  const done = results.filter((r) => r && r.ok);
  for (const r of results.filter((r) => r && !r.ok)) console.log("  skip", JSON.stringify(r));
  // keep previous books, append new ones in list order
  const bySlug = {};
  existing.forEach((s) => { bySlug[s.id] = s; });
  for (const r of done) {
    const idx = NEW_BOOKS.findIndex((b) => b[0] === r.slug);
    const handle = slugify(r.author.split(/\s+/).pop());
    bySlug[r.slug] = {
      id: r.slug,
      title: r.title,
      author: { name: r.author, handle: handle },
      genre: r.genre,
      tags: (r.tags || []).concat(["public domain"]),
      desc: r.desc,
      complete: true,
      reads: 1200 + ((idx * 7919) % 82000),
      votes: 80 + ((idx * 131) % 2400),
      updated: "Classic",
      palette: PALETTES[idx % PALETTES.length],
      motif: MOTIFS[idx % MOTIFS.length],
      cover: r.cover || "",
      chapters: [{ title: "Chapter 1", body: "", comments: [] }],
      textUrl: "assets/texts/" + r.slug + ".txt",
      wordCount: r.wc
    };
  }
  const list = NEW_BOOKS.map((b) => bySlug[b[0]]).filter(Boolean);
  // include any older entries not in the list (none expected)
  existing.forEach((s) => { if (!list.find((x) => x.id === s.id)) list.push(s); });
  fs.writeFileSync(newPath, "/* Inkwell — more real public-domain books (metadata only; text loaded lazily) */\nwindow.MORE_REAL_STORIES = " + JSON.stringify(list, null, 2) + ";\n", "utf8");
  console.log("New books saved:", done.length, "total:", list.length);
}

/* ---------------- Step 3: word counts for every lazy text ---------------- */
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
    const txt = fs.readFileSync(file, "utf8");
    counts[s.id] = txt.trim().split(/\s+/).filter(Boolean).length;
  }
  fs.writeFileSync(path.join(ROOT, "js/data-counts.js"), "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(counts, null, 2) + ";\n", "utf8");
  const vals = Object.values(counts);
  console.log("Word counts:", vals.length, "books; min", Math.min(...vals), "max", Math.max(...vals), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length));
}

(async () => {
  const mode = process.argv[2] || "all";
  if (mode === "all" || mode === "expand") await expandExisting();
  if (mode === "all" || mode === "new") await addNewBooks();
  writeCounts();
  console.log("DONE");
})();
