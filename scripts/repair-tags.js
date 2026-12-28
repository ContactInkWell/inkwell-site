const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const DRY = process.env.DRY_RUN === "1";

const GENRES = ["Humor","Non-fiction","Drama","Fantasy","Science Fiction","Poetry","Romance","Dark Romance","Horror","Mystery","Adventure","Historical Fiction","Classics","Teen Fiction","Biography","Thriller","Psychological Thriller"];
const GENRE_TAG_SET = new Set(GENRES.map(g=>g.toLowerCase()));

function isBookArray(arr){ return Array.isArray(arr) && arr.length>0 && arr[0] && arr[0].title && arr[0].genre; }

const files = fs.readdirSync(JS).filter(f=>/^data-.*\.js$/.test(f)).sort();
let books=0, changed=0, tagsRemoved=0;
for (const f of files) {
  const fp = path.join(JS, f);
  const content = fs.readFileSync(fp, "utf8");
  const w = {};
  try { new Function("window", content)(w); } catch(e){ continue; }
  const bookKeys = Object.keys(w).filter(k=>isBookArray(w[k]));
  if (!bookKeys.length) continue;
  let fileChanged = false;
  const outLines = [];
  const firstLine = content.split("\n")[0];
  if (firstLine.trim().startsWith("/*")) outLines.push(firstLine); else outLines.push("/* repaired */");
  for (const key of Object.keys(w)) {
    const val = w[key];
    if (isBookArray(val)) {
      const newArr = val.map(b=>{
        books++;
        const clone = JSON.parse(JSON.stringify(b));
        const g = String(clone.genre||"").toLowerCase();
        const oldTags = clone.tags;
        if (Array.isArray(clone.tags)) {
          const filtered = clone.tags.filter(t=>{
            const tl = String(t).toLowerCase().trim();
            if (GENRE_TAG_SET.has(tl) && tl !== g) { tagsRemoved++; return false; }
            return true;
          });
          if (filtered.length !== clone.tags.length) { clone.tags = filtered; fileChanged = true; }
        }
        return clone;
      });
      outLines.push(`window.${key} = ${JSON.stringify(newArr)};`);
    } else {
      outLines.push(`window.${key} = ${JSON.stringify(val)};`);
    }
  }
  const newContent = outLines.join("\n")+"\n";
  if (fileChanged) { changed++; }
  if (!DRY && fileChanged) fs.writeFileSync(fp, newContent, "utf8");
}
console.log("DRY", DRY, "files changed", changed, "tagsRemoved", tagsRemoved, "books", books);
