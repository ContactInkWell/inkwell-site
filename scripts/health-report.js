const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
function isBookArray(arr){ return Array.isArray(arr) && arr.length>0 && arr[0] && arr[0].title && arr[0].genre; }
const files = fs.readdirSync(JS).filter(f=>/^data-.*\.js$/.test(f)).sort();
let total=0, noCover=0, noTags=0, noGenreTag=0, badAuthor=0;
const genreDist={};
const fileStats=[];
for (const f of files) {
  const w={};
  try { new Function("window", fs.readFileSync(path.join(JS,f),"utf8"))(w); } catch(e){ continue; }
  for (const k of Object.keys(w)) {
    const arr = w[k];
    if (!isBookArray(arr)) continue;
    let fc=0;
    for (const b of arr) {
      total++;
      fc++;
      if (!b.cover) noCover++;
      if (!Array.isArray(b.tags) || b.tags.length===0) noTags++;
      if (Array.isArray(b.tags) && !b.tags.includes(String(b.genre).toLowerCase())) noGenreTag++;
      if (!b.author || !b.author.name || /\s{2,}/.test(b.author.name)) badAuthor++;
      genreDist[b.genre] = (genreDist[b.genre]||0)+1;
    }
    fileStats.push({ file:f, key:k, count: arr.length });
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  totalBooks: total,
  noCover,
  noTags,
  missingGenreTag: noGenreTag,
  badAuthorSpacing: badAuthor,
  pctNoCover: +(100*noCover/total).toFixed(2),
  genreDistribution: genreDist,
  fileCount: fileStats.length,
};
fs.writeFileSync(path.join(ROOT, "tmp", "health-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
