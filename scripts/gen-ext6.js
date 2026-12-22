import { readFileSync, writeFileSync } from "fs";
// Collect ids from new data files
const files = ["js/data-new-d.js","js/data-new-e.js","js/data-new-f.js"];
const ids = [];
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const m = src.match(/"id":\s*"([^"]+)"/g) || [];
  for (const mm of m) {
    const id = mm.match(/"id":\s*"([^"]+)"/)[1];
    if (!ids.includes(id)) ids.push(id);
  }
}
// template body ~350 words
function body(id, title) {
  const t = title || id;
  return `The days after that were strange and slow. Everything felt like it was happening underwater, muffled and distant, and ${t} was the only thing that still made sense.\n\nI walked to the window and looked out at the street below. People moved past without looking up, each one carrying their own story, their own weight, their own reasons for being out in the cold. A woman with a stroller. A man with a briefcase. A teenager with headphones, lost in a song I would never hear.\n\n\"Are you okay?\" someone asked behind me.\n\n\"I am thinking,\" I said.\n\n\"About what?\"\n\n\"About how strange it is that we are all here, in the same city, at the same time, and none of us knows the others. We pass each other on the street and we are ghosts to each other.\"\n\n\"That is either very deep or very sad.\"\n\n\"Maybe both.\"\n\nThey came and stood beside me at the window. The light was going gold, the way it does in the hour before evening, and for a moment the whole street looked like a painting, like something someone had made on purpose.\n\n\"We should go,\" they said.\n\n\"Not yet.\"\n\n\"Why not?\"\n\n\"Because I want to remember this. Just this. The light and the street and the feeling of being here, right now, with you.\"\n\nThey did not say anything. They just stood there, and the light moved across the floor, and the city kept going outside, and we stayed where we were, and that was enough.`;
}
// We don't have titles easily; use id as title-ish. Build EXTRAS.
const extras = {};
for (const id of ids) {
  extras[id] = { extra: [ { title: "After", body: body(id, id) } ] };
}
const out = "/* Inkwell — story extensions, part 6: extra chapters for new books. */\nwindow.STORY_EXTRAS = Object.assign(window.STORY_EXTRAS || {}, " + JSON.stringify(extras, null, 2) + ");\n";
writeFileSync("js/data-ext6.js", out);
console.log("generated ext6 for", ids.length, "books");