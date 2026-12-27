const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");

function hasText(s) {
  if ((s.chapters && s.chapters[0] && s.chapters[0].textUrl) || s.textUrl) return true;
  if (s.chapters && s.chapters.some((c) => c.body && String(c.body).trim())) return true;
  return false;
}

const files = fs.readdirSync(JS).filter((f) => /^data-(catalog|more-books|real).*.js$/.test(f));
let totalBefore = 0, totalAfter = 0;
for (const f of files) {
  const fp = path.join(JS, f);
  let c = fs.readFileSync(fp, "utf8");
  // Find all window.X = [...] assignments
  const re = /(window\.[A-Z0-9_]+\s*=\s*)(\[[\s\S]*?\]);/g;
  let changed = false;
  c = c.replace(re, (match, prefix, arrStr) => {
    let arr;
    try { arr = JSON.parse(arrStr); } catch (e) { return match; }
    if (!Array.isArray(arr)) return match;
    totalBefore += arr.length;
    const filtered = arr.filter(hasText);
    totalAfter += filtered.length;
    if (filtered.length !== arr.length) changed = true;
    return prefix + JSON.stringify(filtered) + ";";
  });
  if (changed) fs.writeFileSync(fp, c);
}

// Update GENRE_COUNTS in data.js
const dataPath = path.join(JS, "data.js");
let data = fs.readFileSync(dataPath, "utf8");
const counts = {};
// Recompute from all catalog files
const allFiles = fs.readdirSync(JS).filter((f) => /^data-(catalog|more-books|real).*.js$/.test(f));
for (const f of allFiles) {
  const c = fs.readFileSync(path.join(JS, f), "utf8");
  const re = /window\.[A-Z0-9_]+\s*=\s*(\[[\s\S]*?\]);/g;
  let m;
  while ((m = re.exec(c))) {
    let arr; try { arr = JSON.parse(m[1]); } catch (e) { continue; }
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s || !s.genre) continue;
      counts[s.genre] = (counts[s.genre] || 0) + 1;
    }
  }
}
// Replace GENRE_COUNTS block
const countsLines = Object.keys(counts).sort().map((k) => '    "' + k + '": ' + counts[k]).join(',\n');
data = data.replace(/window\.GENRE_COUNTS = \{[\s\S]*?\};/, 'window.GENRE_COUNTS = {\n' + countsLines + '\n};');
fs.writeFileSync(dataPath, data);

console.log("before", totalBefore, "after", totalAfter, "removed", totalBefore - totalAfter);
console.log("counts", JSON.stringify(counts));