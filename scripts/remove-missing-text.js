const fs = require("fs");
const files = fs.readdirSync("js").filter((f) => /^data-(catalog|more-books|real).*.js$/.test(f));
let before=0, after=0;
for (const f of files) {
  const fp = "js/" + f;
  const c = fs.readFileSync(fp, "utf8");
  const re = /(window\.[A-Z0-9_]+\s*=\s*)(\[[\s\S]*?\]);/g;
  let changed=false;
  const out = c.replace(re, (match, prefix, arrStr) => {
    let arr; try { arr = JSON.parse(arrStr); } catch (e) { return match; }
    if (!Array.isArray(arr)) return match;
    before += arr.length;
    const filtered = arr.filter((s) => {
      const tu = s.textUrl || (s.chapters && s.chapters[0] && s.chapters[0].textUrl);
      if (!tu) return false;
      // worker proxy: keep only if it's a local existing file
      if (tu.startsWith("/api/")) return false;
      return fs.existsSync(tu);
    });
    after += filtered.length;
    if (filtered.length !== arr.length) changed = true;
    return prefix + JSON.stringify(filtered) + ";";
  });
  if (changed) fs.writeFileSync(fp, out);
}
// update GENRE_COUNTS
const dataPath = "js/data.js";
let data = fs.readFileSync(dataPath, "utf8");
const counts = {};
const allFiles = fs.readdirSync("js").filter((f) => /^data-(catalog|more-books|real).*.js$/.test(f));
for (const f of allFiles) {
  const c = fs.readFileSync("js/" + f, "utf8");
  const re = /window\.[A-Z0-9_]+\s*=\s*(\[[\s\S]*?\]);/g;
  let m;
  while ((m = re.exec(c))) {
    let arr; try { arr = JSON.parse(m[1]); } catch (e) { continue; }
    if (!Array.isArray(arr)) continue;
    for (const s of arr) { if (s && s.genre) counts[s.genre] = (counts[s.genre] || 0) + 1; }
  }
}
const countsLines = Object.keys(counts).sort().map((k) => '    "' + k + '": ' + counts[k]).join(",\n");
data = data.replace(/window\.GENRE_COUNTS = \{[\s\S]*?\};/, "window.GENRE_COUNTS = {\n" + countsLines + "\n};");
// update GENRES
const genres = Object.keys(counts).filter((k) => counts[k] > 0);
data = data.replace(/window\.GENRES = \[[\s\S]*?\];/, "window.GENRES = [\n  " + genres.map((g) => JSON.stringify(g)).join(",\n  ") + "\n];");
fs.writeFileSync(dataPath, data);
console.log({ before, after, removed: before - after });
console.log(JSON.stringify(counts));