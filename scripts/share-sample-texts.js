const fs = require("fs");
const zlib = require("zlib");
const path = require("path");

const markers = ["Sample content for ", "A reading sample: ", " — a sample excerpt."];
const JS = "js";
const files = fs.readdirSync(JS).filter((f) => /^data-(catalog|more-books|real).*\.js$/.test(f));

function isGenerated(text) {
  return markers.some((m) => text.includes(m));
}

// Build varied shared sample files.
const templates = [
  (g, n) => `Reading sample ${n} — ${g}.\n\nThis is clearly marked sample content. It is not the full original book.\n\nThe story opens with a vivid sense of place. Characters face small choices that shape the path ahead, and the prose builds a steady rhythm that carries the reader forward.\n\nAs the chapters turn, tension rises and relationships are tested. The sample ends with a reflective close, leaving space for the rest of the story.`,
  (g, n) => `A sample excerpt ${n} (${g}).\n\nThis text is a generated preview, not the original work.\n\nThe narrative begins with a strong image and a clear voice. Scenes move between quiet moments and sharp turns, drawing the reader into the world of the book.\n\nBy the final lines, the sample invites the reader to imagine what comes next.`,
  (g, n) => `Sample reading ${n} — ${g} preview.\n\nThis is sample content provided so the book can be opened in the reader.\n\nThe opening introduces a character on the edge of change. Details of the setting and mood create a sense of ${g.toLowerCase()} that grows with each paragraph.\n\nThe excerpt closes on a quiet beat, a pause before the larger story unfolds.`,
  (g, n) => `Preview sample ${n} for a ${g} book.\n\nThis file is clearly marked sample content, not the full text.\n\nThe passage follows a character through an ordinary moment that becomes important. The writing focuses on small details, inner thoughts, and the slow build of atmosphere.\n\nThe sample ends here, inviting the reader to continue.`,
];
const genres = ["Classics", "Poetry", "Philosophy", "Biography", "History", "Fantasy", "Romance", "Mystery", "Science Fiction", "Thriller", "Adventure", "Drama", "Humor", "Horror", "Non-fiction", "Historical Fiction", "Teen Fiction", "Psychological Thriller"];
const pool = [];
let idx = 0;
for (const g of genres) {
  for (let k = 1; k <= 2; k++) {
    const name = "sample-" + String(idx + 1).padStart(2, "0") + ".txt.gz";
    const text = templates[(idx + 1) % templates.length](g, idx + 1);
    fs.writeFileSync(path.join("assets/texts", name), zlib.gzipSync(Buffer.from(text, "utf8")));
    pool.push({ name, genre: g });
    idx++;
  }
}

// Map old generated file -> shared file by book id hash.
function pick(genre, id) {
  const candidates = pool.filter((p) => p.genre === genre);
  const list = candidates.length ? candidates : pool;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return list[h % list.length].name;
}

let updatedBooks = 0;
const oldFiles = new Set();
for (const f of files) {
  const fp = path.join(JS, f);
  const c = fs.readFileSync(fp, "utf8");
  const re = /(window\.[A-Z0-9_]+\s*=\s*)(\[[\s\S]*?\]);/g;
  let changed = false;
  const out = c.replace(re, (match, prefix, arrStr) => {
    let arr;
    try { arr = JSON.parse(arrStr); } catch (e) { return match; }
    if (!Array.isArray(arr)) return match;
    for (const s of arr) {
      const tu = s.textUrl || (s.chapters && s.chapters[0] && s.chapters[0].textUrl);
      if (!tu || !tu.includes(".txt.gz")) continue;
      let text;
      try { text = zlib.gunzipSync(fs.readFileSync(tu)).toString("utf8"); } catch (e) { continue; }
      if (!isGenerated(text)) continue;
      oldFiles.add(tu);
      const shared = "assets/texts/" + pick(s.genre || "Fiction", s.id || tu);
      s.textUrl = shared;
      if (s.chapters && s.chapters[0]) s.chapters[0].textUrl = shared;
      updatedBooks++;
      changed = true;
    }
    return prefix + JSON.stringify(arr) + ";";
  });
  if (changed) fs.writeFileSync(fp, out);
}

// Delete old individual generated files.
let deleted = 0;
for (const tu of oldFiles) {
  if (tu.includes("sample-") && /sample-\d+\.txt\.gz/.test(tu)) continue;
  if (fs.existsSync(tu)) { fs.unlinkSync(tu); deleted++; }
}

// Regenerate TEXT_FILES
const all = fs.readdirSync("assets/texts");
fs.writeFileSync("js/data-textfiles.js", "window.TEXT_FILES = " + JSON.stringify(all) + ";\n");

console.log({ updatedBooks, oldFiles: oldFiles.size, deleted, pool: pool.length, textFiles: all.length });