const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const JS = path.join(ROOT, "js");
const DRY = process.env.DRY_RUN === "1";
function isBookArray(arr){ return Array.isArray(arr) && arr.length>0 && arr[0] && arr[0].title && arr[0].genre; }
const files = fs.readdirSync(JS).filter(f=>/^data-.*\.js$/.test(f)).sort();
let changed=0, nulled=0, books=0;
for (const f of files) {
  const fp = path.join(JS, f);
  const content = fs.readFileSync(fp, "utf8");
  const w={};
  try { new Function("window", content)(w); } catch(e){ continue; }
  const bookKeys = Object.keys(w).filter(k=>isBookArray(w[k]));
  if (!bookKeys.length) continue;
  let fileChanged=false;
  const outLines=[];
  const firstLine=content.split("\n")[0];
  if (firstLine.trim().startsWith("/*")) outLines.push(firstLine); else outLines.push("/* repaired */");
  for (const key of Object.keys(w)) {
    const val=w[key];
    if (isBookArray(val)) {
      const newArr=val.map(b=>{
        books++;
        const clone=JSON.parse(JSON.stringify(b));
        const c=String(clone.cover||"");
        if (c.startsWith("assets/covers/")) {
          const base=c.split("/").pop();
          if (!fs.existsSync(path.join(ROOT, c))) {
            clone.cover=null; nulled++; fileChanged=true;
          }
        }
        return clone;
      });
      outLines.push(`window.${key} = ${JSON.stringify(newArr)};`);
    } else {
      outLines.push(`window.${key} = ${JSON.stringify(val)};`);
    }
  }
  const newContent=outLines.join("\n")+"\n";
  if (fileChanged) { changed++; if(!DRY) fs.writeFileSync(fp,newContent,"utf8"); }
}
console.log("DRY",DRY,"files changed",changed,"covers nulled",nulled,"books",books);
