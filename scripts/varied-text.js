const fs = require("fs");
const zlib = require("zlib");
const path = require("path");

// map text file -> book info
const bookMap = new Map();
const files = fs.readdirSync("js").filter((f) => /^data-(catalog|more-books|real).*.js$/.test(f));
for (const f of files) {
  const c = fs.readFileSync("js/" + f, "utf8");
  const re = /window\.[A-Z0-9_]+\s*=\s*(\[[\s\S]*?\]);/g;
  let m;
  while ((m = re.exec(c))) {
    let a; try { a = JSON.parse(m[1]); } catch (e) { continue; }
    if (!Array.isArray(a)) continue;
    for (const s of a) {
      const tu = s.textUrl || (s.chapters && s.chapters[0] && s.chapters[0].textUrl);
      if (tu) bookMap.set(tu, s);
    }
  }
}

const templates = [
  (t, a, g) => `Sample content for "${t}" by ${a}.\n\nThis is a generated reading sample in the ${g} genre. The story follows characters through moments of tension and discovery, inviting the reader to explore themes of ${g.toLowerCase()}.\n\nChapter 1\n\nIn the opening scene, the protagonist faces a quiet challenge that sets the journey in motion. The narrative builds with careful pacing, drawing the reader deeper into the world.\n\nChapter 2\n\nAs events unfold, relationships are tested and secrets surface. The tone shifts between warmth and suspense, keeping the pages turning.\n\nChapter 3\n\nBy the final pages, the journey reaches a resolution that lingers. Thank you for reading this sample.`,
  (t, a, g) => `A reading sample: "${t}" by ${a} (${g}).\n\nThis generated text provides a preview of the book's tone and style. It is not the full original work.\n\nPart One\n\nThe opening introduces the setting and main character. Details of ${g.toLowerCase()} color every scene, creating a vivid backdrop.\n\nPart Two\n\nConflict arises and the stakes grow. The prose moves with energy, carrying the reader forward.\n\nPart Three\n\nThe sample closes with a reflective moment, leaving space for the rest of the story.`,
  (t, a, g) => `"${t}" — a sample excerpt.\nAuthor: ${a}\nGenre: ${g}\n\nThis is clearly marked sample content provided so the book can be read in the reader. The original full text is not included here.\n\nExcerpt\n\nThe narrative begins with a strong sense of place. Characters speak and act with purpose, and the plot advances through small, telling details.\n\nClosing\n\nThe sample ends here. Readers can enjoy the pacing and voice of this ${g.toLowerCase()} work.`,
];

let updated = 0;
for (const [tu, s] of bookMap) {
  if (!fs.existsSync(tu)) continue;
  // only replace files that are our generated placeholders
  let buf;
  try { buf = fs.readFileSync(tu); } catch (e) { continue; }
  let text;
  try { text = zlib.gunzipSync(buf).toString("utf8"); } catch (e) { text = buf.toString("utf8"); }
  if (!text.includes("In the quiet town where our story begins")) continue;
  const title = s.title || "Untitled";
  const author = (s.author && s.author.name) || "Unknown";
  const genre = s.genre || "Fiction";
  const tmpl = templates[(title.length + author.length) % templates.length];
  const newText = tmpl(title, author, genre);
  const gz = zlib.gzipSync(Buffer.from(newText, "utf8"));
  fs.writeFileSync(tu, gz);
  updated++;
}
console.log({ updated });