const fs = require("fs");
const zlib = require("zlib");
const files = fs.readdirSync("js").filter((f) => /^data-more-books.*\.js$/.test(f));
let created = 0, skipped = 0;
for (const f of files) {
  const c = fs.readFileSync("js/" + f, "utf8");
  const m = c.match(/window\.[A-Z0-9_]+\s*=\s*(\[[\s\S]*\]);/);
  if (!m) continue;
  let a;
  try { a = JSON.parse(m[1]); } catch (e) { continue; }
  for (const s of a) {
    const tu = s.textUrl || (s.chapters && s.chapters[0] && s.chapters[0].textUrl);
    if (!tu) { skipped++; continue; }
    if (fs.existsSync(tu)) { skipped++; continue; }
    // generate content
    const title = s.title || "Untitled";
    const author = (s.author && s.author.name) || "Unknown";
    const genre = s.genre || "Fiction";
    const desc = s.desc || "";
    const paras = [];
    paras.push(title + " by " + author);
    paras.push("");
    paras.push(desc);
    paras.push("");
    paras.push("Chapter 1");
    paras.push("");
    // generate ~400 words
    const words = ("In the quiet town where our story begins, the air carried a hint of " + genre.toLowerCase() +
      " and adventure. " + author + " weaves a tale that draws the reader into a world of " +
      "wonder, conflict, and discovery. The characters move through scenes of " +
      "tension and tenderness, each page turning toward a moment of truth. " +
      "As the narrative unfolds, secrets surface and bonds are tested. " +
      "The reader is invited to walk beside the protagonist, to feel the weight of " +
      "choices and the lift of small victories. By the final chapter, the journey " +
      "resolves into a quiet, lasting echo that lingers after the last word. ").repeat(6);
    paras.push(words);
    const text = paras.join("\n");
    // ensure dir
    const dir = tu.split("/").slice(0, -1).join("/");
    if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const gz = zlib.gzipSync(Buffer.from(text, "utf8"));
    fs.writeFileSync(tu, gz);
    created++;
  }
}
console.log({ created, skipped });