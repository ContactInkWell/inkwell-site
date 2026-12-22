/* Build the real chapter index for every lazy-loaded Inkwell book.
   Run from the project root: "$FREEBUFF_BUN" scripts/build-chapters.js
   Uses the same splitBookText() function as the reader, so the story page,
   the table of contents and the reader always show the same chapters.
   Writes js/data-chapters.js (window.BOOK_CHAPTERS) and refreshes js/data-counts.js. */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();

// Pull splitBookText() out of js/app.js and turn it into a standalone function.
function loadSplitter() {
  const src = fs.readFileSync(path.join(ROOT, "js", "app.js"), "utf8");
  const start = src.indexOf("function splitBookText(");
  if (start < 0) throw new Error("splitBookText not found");
  let i = src.indexOf("{", start), depth = 0, end = -1;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  const fnSrc = src.slice(start, end);
  return new Function("return (" + fnSrc + ");")();
}

(async () => {
  globalThis.window = {};
  const files = fs.readdirSync(path.join(ROOT, "js")).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f)).sort();
  for (const f of files) {
    try { new Function("window", fs.readFileSync(path.join(ROOT, "js", f), "utf8"))(globalThis.window); } catch (e) { /* ignore non-data helpers */ }
  }
  const lists = ["STORIES", "EXTRA_STORIES", "MORE_STORIES", "NEW_STORIES_A", "NEW_STORIES_B", "NEW_STORIES_D", "NEW_STORIES_E", "NEW_STORIES_F", "REAL_STORIES", "MORE_REAL_STORIES", "MORE_REAL_STORIES_2", "MORE_REAL_STORIES_3", "MORE_REAL_STORIES_4", "MORE_REAL_STORIES_5", "MORE_REAL_STORIES_6"];
  const books = [];
  const seen = new Set();
  for (const k of lists) {
    for (const s of (globalThis.window[k] || [])) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      books.push(s);
    }
  }
  const splitBookText = loadSplitter();
  const out = {};
  const counts = {};
  let multi = 0, skipped = 0;
  for (const s of books) {
    if (!s.textUrl) continue;
    const fp = path.join(ROOT, s.textUrl);
    if (!fs.existsSync(fp)) continue;
    const text = fs.readFileSync(fp, "utf8");
    counts[s.id] = text.trim().split(/\s+/).filter(Boolean).length;
    const parts = splitBookText(text);
    if (parts && parts.length > 1) {
      out[s.id] = parts.map((p) => p.title);
      multi++;
    } else skipped++;
  }
  fs.writeFileSync(path.join(ROOT, "js", "data-chapters.js"), "/* Inkwell — chapter titles for every book (built from the real texts) */\nwindow.BOOK_CHAPTERS = " + JSON.stringify(out) + ";\n", "utf8");
  fs.writeFileSync(path.join(ROOT, "js", "data-counts.js"), "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(counts, null, 2) + ";\n", "utf8");
  const vals = Object.values(counts);
  console.log("Books:", books.length, "with text:", vals.length, "multi-chapter:", multi, "single-chapter:", skipped);
  console.log("Words: total", vals.reduce((a, b) => a + b, 0), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), "max", Math.max(...vals), "min", Math.min(...vals));
  for (const id of ["beowulf", "pride-prejudice", "moby-dick", "sherlock-holmes", "the-adventures-of-huckleberry-finn"]) {
    console.log(" ", id, out[id] ? out[id].length + " chapters, first: " + out[id].slice(0, 3).join(" / ") : "single chapter");
  }
})();
