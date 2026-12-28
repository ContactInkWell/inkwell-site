/* Repair catalog metadata: genre, author names, titles, tags, covers, duplicates.
   Run: DRY_RUN=1 "$FREEBUFF_BUN" scripts/repair-metadata.js  (preview)
        "$FREEBUFF_BUN" scripts/repair-metadata.js               (apply root js/) */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const DRY = process.env.DRY_RUN === "1";

const GENRES_VALID = new Set(["Humor","Non-fiction","Drama","Fantasy","Science Fiction","Poetry","Romance","Dark Romance","Horror","Mystery","Adventure","Historical Fiction","Classics","Teen Fiction","Biography","Thriller","Psychological Thriller"]);
const GENRE_MAP = { "Stocks & Money":"Non-fiction", "History":"Historical Fiction", "Philosophy":"Non-fiction", "Classics":"Drama" };
function normalizeGenre(g) { if (GENRES_VALID.has(g)) return g; return GENRE_MAP[g] || "Drama"; }

function slugify(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g,"-").replace(/^-+|-+$/g,"").slice(0,60); }
function norm(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim(); }

// IA2 file number -> query subject (fileNo = i+3)
const IA2_QUERIES = ["subject:fiction","subject:history","subject:science","subject:poetry","subject:biography","subject:novel","subject:literature","collection:americana","collection:opensource","collection:library_of_congress","subject:philosophy","subject:religion","subject:travel","subject:adventure","subject:mystery","subject:romance","subject:drama","subject:essays","subject:children's literature","subject:fantasy","subject:politics","subject:economics","subject:education","subject:art","subject:music","subject:medicine","subject:law","subject:technology","subject:agriculture","subject:astronomy","subject:cooking","subject:travel","subject:gardening","subject:sports","subject:chess","subject:language","subject:linguistics","subject:mathematics","subject:physics","subject:chemistry","subject:biology","subject:geology","subject:engineering","subject:business","subject:psychology","subject:sociology","subject:anthropology","subject:archaeology","subject:mythology","subject:folklore","subject:military","subject:navy","subject:aviation","subject:architecture","collection:smithsonian","collection:getty","collection:metmuseum"];

function subjectForIA2File(filePath) {
  const m = path.basename(filePath).match(/data-catalog-IA2-(\d+)\.js/);
  if (!m) return "";
  const fileNo = Number(m[1]);
  const i = fileNo - 3;
  if (i < 0 || i >= IA2_QUERIES.length) return "";
  return IA2_QUERIES[i].replace(/^subject:|^collection:/,"").replace(/['"]/g,"");
}

function subjectFromDesc(desc, gid) {
  // PG2: "...Project Gutenberg eBook #N. SUBJECT."
  const m = String(desc||"").match(/Project Gutenberg eBook #\d+\.\s*(.*)$/i);
  if (m) return m[1].trim();
  return "";
}

function classifyGenre(title, desc, tags, author, subjectHint) {
  const t = (title||"").toLowerCase();
  const subj = (subjectHint||"").toLowerCase();
  const tagStr = (Array.isArray(tags)?tags:[]).join(" ").toLowerCase();
  const full = t + " " + subj + " " + tagStr;

  // strong title/subject keyword overrides
  const checks = [
    [/science fiction|sci-fi|space opera|cyberpunk|dystopi/, "Science Fiction"],
    [/mystery|detective|whodunit/, "Mystery"],
    [/horror|ghost stor|vampire|gothic|zombie/, "Horror"],
    [/fantasy|fairy tale|magic|dragon|wizard|sorcerer|mytholog/, "Fantasy"],
    [/romance|love stor/, "Romance"],
    [/humor|humour|comic|satire/, "Humor"],
    [/thriller|spy|suspense/, "Thriller"],
    [/adventure|western|sea stor|shipwreck|pirate/, "Adventure"],
    [/poetry|poems|verse/, "Poetry"],
    [/biography|memoir|autobiograph/, "Biography"],
  ];
  for (const [re, g] of checks) {
    if (re.test(full)) return g;
  }
  if (/\b(play|drama|tragedy|comedy|theatre|theater)\b/.test(full)) return "Drama";
  // subject-based mapping
  if (subj) {
    if (/science fiction/.test(subj)) return "Science Fiction";
    if (/detective|mystery|crime/.test(subj)) return "Mystery";
    if (/horror|ghost|vampire|gothic/.test(subj)) return "Horror";
    if (/fantasy|fairy/.test(subj)) return "Fantasy";
    if (/romance/.test(subj)) return "Romance";
    if (/humor|humour|comic|satire/.test(subj)) return "Humor";
    if (/thriller|spy|suspense/.test(subj)) return "Thriller";
    if (/adventure|western|sea stor/.test(subj)) return "Adventure";
    if (/poetry|poems/.test(subj)) return "Poetry";
    if (/drama|plays|tragedy|comedy/.test(subj)) return "Drama";
    if (/biography/.test(subj)) return "Biography";
    if (/children|juvenile/.test(subj)) return "Teen Fiction";
    if (/history/.test(subj)) {
      // fiction vs non-fiction: if subject mentions novel/fiction/story, HistFic else Non-fiction
      if (/novel|fiction|stor/.test(subj)) return "Historical Fiction";
      return "Non-fiction";
    }
    if (/science|philosophy|politics|religion|essay|nonfiction|non-fiction|technology|mathematics|physics|chemistry|biology|medicine|law|economics|sociology|anthropology|archaeology|military|architecture|art|music|education|language|linguistics|geology|engineering|business|psychology|astronomy|agriculture|cooking|gardening|sports|chess|travel/.test(subj)) return "Non-fiction";
    if (/mythology|folklore/.test(subj)) return "Fantasy";
  }
  return null; // keep existing
}

function normalizeAuthor(name) {
  name = String(name||"").replace(/\s+/g," ").trim();
  const m = name.match(/^([^,]+),\s*(.+)$/);
  if (m) {
    const last = m[1].trim();
    const rest = m[2].trim();
    if (!/^(jr|sr|ii|iii|iv|md|phd|esq)\.?$/i.test(rest)) {
      name = (rest + " " + last).replace(/\s+/g," ").trim();
    }
  }
  return name.replace(/\s+/g," ").trim();
}

function normalizeTags(tags, genre) {
  const set = new Set();
  (Array.isArray(tags)?tags:[]).forEach(x=>{
    const v = String(x||"").trim().toLowerCase();
    if (v) set.add(v);
  });
  if (genre) set.add(String(genre).toLowerCase());
  return Array.from(set).sort();
}

function isBookArray(arr) {
  return Array.isArray(arr) && arr.length > 0 && arr[0] && typeof arr[0] === "object" && arr[0].title && arr[0].genre;
}

// Process files
const files = fs.readdirSync(JS).filter(f=>/^data-.*\.js$/.test(f)).sort();
let totalBooks = 0;
const genreCounts = {};
const dupMap = new Map();
const stats = { files:0, changedFiles:0, books:0, genreChanged:0, authorChanged:0, titleChanged:0, tagChanged:0 };

for (const f of files) {
  const fp = path.join(JS, f);
  const content = fs.readFileSync(fp, "utf8");
  // eval into window
  const windowObj = {};
  try { new Function("window", content)(windowObj); } catch (e) { console.log("SKIP eval fail:", f, e.message); continue; }
  // find book arrays
  const bookKeys = Object.keys(windowObj).filter(k => isBookArray(windowObj[k]));
  if (!bookKeys.length) continue;

  stats.files++;
  const subjectHintIA = subjectForIA2File(fp);
  let fileChanged = false;
  const newContentParts = [];
  // preserve non-book keys by re-emitting all keys (book keys transformed)
  // We'll rebuild each key
  const outKeys = Object.keys(windowObj);
  const outLines = [];
  // leading comment: keep first line comment if present
  const firstLine = content.split("\n")[0];
  if (firstLine.trim().startsWith("/*")) outLines.push(firstLine);
  else outLines.push("/* repaired metadata */");

  for (const key of outKeys) {
    const val = windowObj[key];
    if (isBookArray(val)) {
      const newArr = val.map((book, idx) => {
        stats.books++;
        totalBooks++;
        const b = JSON.parse(JSON.stringify(book));
        // title cleanup
        const oldTitle = b.title;
        b.title = String(b.title||"").replace(/\s+/g," ").trim();
        if (b.title !== oldTitle) { stats.titleChanged++; fileChanged = true; }
        // author normalization
        if (b.author && typeof b.author === "object") {
          const oldName = b.author.name;
          const newName = normalizeAuthor(oldName);
          if (newName !== oldName) { stats.authorChanged++; fileChanged = true; }
          b.author.name = newName;
          if (!b.author.handle) b.author.handle = slugify(newName).split("-")[0] || "unknown";
        } else if (typeof b.author === "string") {
          const oldName = b.author;
          const newName = normalizeAuthor(oldName);
          if (newName !== oldName) { stats.authorChanged++; fileChanged = true; }
          b.author = { name: newName, handle: slugify(newName).split("-")[0] || "unknown" };
        }
        // genre repair (only auto-generated catalogs: IA/PG2/IA1; keep curated starters)
        const isAuto = /data-catalog-(IA|IA2|PG2)/.test(f);
        const oldGenre = b.genre;
        let newGenre = oldGenre;
        if (isAuto) {
          const sh = subjectHintIA || subjectFromDesc(b.desc, b.gid);
          const g = classifyGenre(b.title, b.desc, b.tags, b.author && b.author.name, sh);
          if (g && GENRES_VALID.has(g) && g !== oldGenre) {
            newGenre = g;
            stats.genreChanged++;
            fileChanged = true;
          }
        }
        // normalize non-standard genres to standard
        const normG = normalizeGenre(newGenre);
        if (normG !== newGenre) { newGenre = normG; stats.genreChanged++; fileChanged = true; }
        // high-visibility fixes for curated: Dorian Gray tags (already Horror genre). Normalize tags.
        b.genre = newGenre;
        // tags normalization
        const oldTags = JSON.stringify(b.tags);
        b.tags = normalizeTags(b.tags, b.genre);
        if (JSON.stringify(b.tags) !== oldTags) { stats.tagChanged++; fileChanged = true; }
        // cover normalization: empty -> null
        if (b.cover === "" || b.cover === undefined) { b.cover = null; fileChanged = true; }
        // duplicate detection
        const dupKey = norm(b.title) + "|" + norm(b.author && b.author.name);
        if (!dupMap.has(dupKey)) dupMap.set(dupKey, []);
        dupMap.get(dupKey).push({ file: f, key: key, id: b.id });
        // genre counts
        genreCounts[b.genre] = (genreCounts[b.genre]||0)+1;
        return b;
      });
      outLines.push(`window.${key} = ${JSON.stringify(newArr)};`);
    } else {
      // re-emit other keys as-is (pretty not needed)
      outLines.push(`window.${key} = ${JSON.stringify(val)};`);
    }
  }

  const newContent = outLines.join("\n") + "\n";
  if (newContent !== content) {
    fileChanged = true;
  }
  if (fileChanged) stats.changedFiles++;
  if (!DRY && fileChanged) {
    fs.writeFileSync(fp, newContent, "utf8");
  }
}

// Duplicate report
const dupGroups = [];
for (const [k, v] of dupMap) {
  if (v.length > 1) dupGroups.push({ key: k, count: v.length, entries: v });
}
if (!DRY) {
  fs.writeFileSync(path.join(ROOT, "tmp", "duplicate-report.json"), JSON.stringify({ groups: dupGroups.length, entries: dupGroups.slice(0, 500) }, null, 2));
}

// Update data.js GENRE_COUNTS (live catalog) — recompute from live seed arrays
// We'll compute from files that are part of live seed: data-library-0, data-dark-romance, data-real, data-more-real*, data-ext*, data-more*, data-new*, data-extra, data-gutenberg, data-more-books, data-moby? 
// Simpler: recompute genreCounts already includes all books including dormant. Not ideal for live GENRE_COUNTS.
// Instead, compute live counts from specific arrays.
const liveKeys = new Set(["REAL_STORIES","MORE_REAL_STORIES","MORE_REAL_STORIES_2","MORE_REAL_STORIES_3","MORE_REAL_STORIES_4","DARK_ROMANCE_BOOKS","STORIES","EXTRA_STORIES","MORE_STORIES","NEW_STORIES_A","NEW_STORIES_B","NEW_STORIES_D","NEW_STORIES_E","NEW_STORIES_F"]);
// Reload (after writes) to compute
const windowObj2 = {};
for (const f of files) {
  try { new Function("window", fs.readFileSync(path.join(JS, f), "utf8"))(windowObj2); } catch(e){}
}
const liveCounts = {};
for (const k of liveKeys) {
  const arr = windowObj2[k];
  if (!Array.isArray(arr)) continue;
  for (const b of arr) {
    if (b && b.genre) liveCounts[b.genre] = (liveCounts[b.genre]||0)+1;
  }
}
if (!DRY && Object.keys(liveCounts).length) {
  // update data.js GENRE_COUNTS
  const dataJsPath = path.join(JS, "data.js");
  let dataContent = fs.readFileSync(dataJsPath, "utf8");
  const newCounts = "window.GENRE_COUNTS = " + JSON.stringify(liveCounts, null, 2).replace(/^/gm,"  ").trim() + ";";
  // replace existing window.GENRE_COUNTS = {...};
  dataContent = dataContent.replace(/window\.GENRE_COUNTS = \{[\s\S]*?\};/, newCounts);
  fs.writeFileSync(dataJsPath, dataContent, "utf8");
}

console.log("DRY:", DRY);
console.log("files processed:", stats.files);
console.log("changed files:", stats.changedFiles);
console.log("books:", stats.books);
console.log("genre changed:", stats.genreChanged);
console.log("author changed:", stats.authorChanged);
console.log("title changed:", stats.titleChanged);
console.log("tag changed:", stats.tagChanged);
console.log("duplicate groups:", dupGroups.length);
console.log("genreCounts (all):", JSON.stringify(genreCounts));
console.log("liveCounts:", JSON.stringify(liveCounts));
