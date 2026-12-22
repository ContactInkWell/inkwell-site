const fs = require('fs');
globalThis.window = {};
eval(fs.readFileSync('js/data-new-d.js','utf8'));
const stories = window.NEW_STORIES_D;
for (const s of stories) {
  if (fs.existsSync('assets/covers/' + s.id + '.jpg')) {
    s.cover = 'assets/covers/' + s.id + '.jpg';
  }
}
const out = '/* Inkwell — new books batch D: popular romance and more. Metadata uses real titles and authors; chapter text is original sample writing for this demo. */\n' +
  '(function () {\n' +
  '  window.NEW_STORIES_D = ' + JSON.stringify(stories, null, 2) + ';\n' +
  '  window.NEW_STORIES_D_READY = true;\n' +
  '})();\n';
fs.writeFileSync('js/data-new-d.js', out);
console.log('patched', stories.filter(s=>s.cover).length, 'of', stories.length);
