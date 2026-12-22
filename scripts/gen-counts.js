import { readdirSync, readFileSync, writeFileSync } from "fs";
const dir = "assets/texts";
const files = readdirSync(dir).filter(f => f.endsWith(".txt"));
const counts = {};
for (const f of files) {
  const id = f.replace(/\.txt$/, "");
  const text = readFileSync(dir + "/" + f, "utf8");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  counts[id] = words;
}
// sort keys
const sorted = Object.keys(counts).sort().reduce((o,k)=>{o[k]=counts[k];return o;},{});
const out = "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(sorted, null, 2).replace(/^/,"") + ";\n";
writeFileSync("js/data-counts.js", out);
console.log("generated", Object.keys(counts).length, "counts");