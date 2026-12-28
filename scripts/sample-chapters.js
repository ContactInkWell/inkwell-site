const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
function isBookArray(arr){ return Array.isArray(arr) && arr.length>0 && arr[0] && arr[0].title && arr[0].genre; }
const files = fs.readdirSync(JS).filter(f=>/^data-.*\.js$/.test(f)).sort();
// collect all books
const all=[];
for (const f of files) {
  const w={};
  try { new Function("window", fs.readFileSync(path.join(JS,f),"utf8"))(w); } catch(e){ continue; }
  for (const k of Object.keys(w)) {
    const arr=w[k];
    if (!isBookArray(arr)) continue;
    for (const b of arr) all.push(b);
  }
}
// sample up to 5 per genre
const byGenre={};
for (const b of all) { (byGenre[b.genre]=byGenre[b.genre]||[]).push(b); }
let missingText=0, missingCover=0, totalSampled=0;
const report={};
for (const g of Object.keys(byGenre)) {
  const sample = byGenre[g].slice(0,5);
  let textOk=0, coverOk=0;
  for (const b of sample) {
    totalSampled++;
    const tu = (b.chapters && b.chapters[0] && b.chapters[0].textUrl) || b.textUrl;
    if (b.gid || b.olKey || (b.cover && /^https:\/\//.test(b.cover))) {
      // remote: assume ok
      textOk++;
    } else if (tu) {
      const base = String(tu).split("/").pop().split("?")[0];
      if (fs.existsSync(path.join(ROOT, "assets", "texts", base))) textOk++;
      else missingText++;
    } else {
      missingText++;
    }
    const c = String(b.cover||"");
    if (!c) { /* fallback */ coverOk++; }
    else if (c.startsWith("assets/covers/")) {
      if (fs.existsSync(path.join(ROOT, c))) coverOk++; else { missingCover++; }
    } else {
      coverOk++; // remote
    }
  }
  report[g] = { sampled: sample.length, textOk, coverOk };
}
console.log("totalSampled", totalSampled, "missingText", missingText, "missingCover", missingCover);
console.log(JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(ROOT,"tmp","chapter-sample-report.json"), JSON.stringify({totalSampled, missingText, missingCover, report}, null, 2));
