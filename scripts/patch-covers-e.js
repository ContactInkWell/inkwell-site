const fs = require('fs');
globalThis.window = {};
eval(fs.readFileSync('js/data-new-e.js','utf8'));
const stories = window.NEW_STORIES_E;
for (const s of stories) {
  if (fs.existsSync('assets/covers/' + s.id + '.jpg')) {
    s.cover = 'assets/covers/' + s.id + '.jpg';
  }
}
const out = '/* Inkwell — new books batch E: more genres and more romance. Metadata real; chapter text original. */\n' +
  '(function () {\n' +
  '  function mk(id, title, author, handle, genre, tags, desc, reads, votes, palette, motif, ch1t, ch1b, ch2t, ch2b, cover) {\n' +
  '    var o = { id: id, title: title, author: { name: author, handle: handle }, genre: genre, tags: tags, desc: desc,\n' +
  '      complete: true, reads: reads, votes: votes, updated: "Trending now", palette: palette, motif: motif,\n' +
  '      chapters: [{ title: ch1t, body: ch1b }, { title: ch2t, body: ch2b }] };\n' +
  '    if (cover) o.cover = cover;\n' +
  '    return o;\n' +
  '  }\n' +
  '  var list = [];\n' +
  '  window.NEW_STORIES_E = list;\n' +
  stories.map(s => '  list.push(' + JSON.stringify(s) + ');').join('\n') + '\n' +
  '  window.NEW_STORIES_E_READY = true;\n' +
  '})();\n';
// Simpler: just rewrite as JSON array to avoid mk complexity
const out2 = '/* Inkwell — new books batch E: more genres and more romance. Metadata real; chapter text original. */\n' +
  '(function () {\n' +
  '  window.NEW_STORIES_E = ' + JSON.stringify(stories, null, 2) + ';\n' +
  '  window.NEW_STORIES_E_READY = true;\n' +
  '})();\n';
fs.writeFileSync('js/data-new-e.js', out2);
console.log('patched', stories.filter(s=>s.cover).length, 'of', stories.length);
