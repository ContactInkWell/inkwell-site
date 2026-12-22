const fs = require('fs');
const base = 'C:/Users/Dhruv HUB/AppData/Local/Temp';
globalThis.window = {};
const code = fs.readFileSync('js/data-real.js', 'utf8');
eval(code);
const stories = window.REAL_STORIES;
const ex = JSON.parse(fs.readFileSync(base + '/excerpts.json', 'utf8'));
for (const s of stories) {
  if (ex[s.id]) {
    if (!s.chapters || !s.chapters.length) s.chapters = [{ title: 'Chapter 1', body: '', comments: [] }];
    s.chapters[0].body = ex[s.id];
    s.chapters[0].comments = s.chapters[0].comments || [];
  }
}
const meta = {
  'dorian-gray': { title: 'The Picture of Dorian Gray', author: { name: 'Oscar Wilde', handle: 'oscarwilde' }, genre: 'Horror', tags: ['classic','gothic','victorian','public domain'], desc: 'A beautiful young man wishes his portrait would age in his place, then descends into hedonistic corruption while the painting silently records every sin.', palette: ['#1a0a2a','#2a1a4a','#c9a227','#f6f1e4'] },
  'sense-sensibility': { title: 'Sense and Sensibility', author: { name: 'Jane Austen', handle: 'janeausten' }, genre: 'Romance', tags: ['classic','romance','austen','public domain'], desc: 'The Dashwood sisters navigate love, heartbreak and sudden poverty in Regency England.', palette: ['#2a1a2a','#4a2a4a','#f4a8c9','#f6f1e4'] },
  'emma': { title: 'Emma', author: { name: 'Jane Austen', handle: 'janeausten' }, genre: 'Romance', tags: ['classic','romance','austen','public domain'], desc: 'A witty young woman plays matchmaker in her village and must reckon with the harm her meddling causes.', palette: ['#2a2a1a','#4a4a2a','#f4c95d','#f6f1e4'] },
  'persuasion': { title: 'Persuasion', author: { name: 'Jane Austen', handle: 'janeausten' }, genre: 'Romance', tags: ['classic','romance','austen','public domain'], desc: 'Anne Elliot, persuaded years earlier to reject the man she loved, meets Captain Wentworth again.', palette: ['#1a2a2a','#2a4a4a','#8fd3ff','#eef2ff'] },
  'northanger-abbey': { title: 'Northanger Abbey', author: { name: 'Jane Austen', handle: 'janeausten' }, genre: 'Romance', tags: ['classic','gothic','austen','public domain'], desc: 'A naive girl visits a mysterious estate and lets her Gothic imagination run wild.', palette: ['#2a1a2a','#4a2a4a','#c9a227','#f6f1e4'] },
  'little-women': { title: 'Little Women', author: { name: 'Louisa May Alcott', handle: 'lmalcott' }, genre: 'Teen Fiction', tags: ['classic','family','public domain'], desc: 'The four March sisters grow from girlhood into womanhood amid genteel poverty.', palette: ['#2a1a1a','#4a2a2a','#f4a8a8','#f6f1e4'] },
  'call-wild': { title: 'The Call of the Wild', author: { name: 'Jack London', handle: 'jacklondon' }, genre: 'Adventure', tags: ['classic','adventure','dogs','public domain'], desc: 'Kidnapped and sold as a sled dog, Buck endures brutality in the Yukon.', palette: ['#1a2a1a','#2a4a2a','#c9a227','#f6f1e4'] },
  'white-fang': { title: 'White Fang', author: { name: 'Jack London', handle: 'jacklondon' }, genre: 'Adventure', tags: ['classic','adventure','wolves','public domain'], desc: 'A wolfdog is hardened by cruelty, then redeemed by a kind master.', palette: ['#1a1a2a','#2a2a4a','#8a8ac9','#f6f1e4'] },
  'gulliver': { title: "Gulliver's Travels", author: { name: 'Jonathan Swift', handle: 'jonathanswift' }, genre: 'Fantasy', tags: ['classic','satire','fantasy','public domain'], desc: "Ship's surgeon Lemuel Gulliver's voyages become a satire on human folly.", palette: ['#2a2a1a','#4a4a2a','#f4c95d','#f6f1e4'] },
  'robinson-crusoe': { title: 'Robinson Crusoe', author: { name: 'Daniel Defoe', handle: 'danieldefoe' }, genre: 'Adventure', tags: ['classic','adventure','survival','public domain'], desc: 'Shipwrecked alone, Crusoe survives for decades by ingenuity.', palette: ['#2a1a0a','#4a2a0a','#c9a227','#f6f1e4'] },
  'three-musketeers': { title: 'The Three Musketeers', author: { name: 'Alexandre Dumas', handle: 'alexandredumas' }, genre: 'Adventure', tags: ['classic','adventure','france','public domain'], desc: 'Young dArtagnan joins the musketeers and battles Cardinal Richelieu.', palette: ['#2a1a1a','#4a2a2a','#c93a3a','#f6f1e4'] },
  'iron-mask': { title: 'The Man in the Iron Mask', author: { name: 'Alexandre Dumas', handle: 'alexandredumas' }, genre: 'Adventure', tags: ['classic','adventure','france','public domain'], desc: 'The aging musketeers reunite around a prisoner identical to Louis XIV.', palette: ['#1a1a2a','#2a2a4a','#8a8ac9','#f6f1e4'] },
  'don-quixote': { title: 'Don Quixote', author: { name: 'Miguel de Cervantes', handle: 'migueldecervantes' }, genre: 'Adventure', tags: ['classic','satire','spain','public domain'], desc: 'An elderly gentleman reinvents himself as a knight-errant.', palette: ['#2a1a0a','#4a2a0a','#f4c95d','#f6f1e4'] },
  'iliad': { title: 'The Iliad', author: { name: 'Homer (trans. Samuel Butler)', handle: 'homer' }, genre: 'Drama', tags: ['classic','epic','mythology','public domain'], desc: "Homer's epic of the final weeks of the Trojan War.", palette: ['#2a1a0a','#4a2a0a','#c9a227','#f6f1e4'] },
  'war-peace': { title: 'War and Peace', author: { name: 'Leo Tolstoy', handle: 'leotolstoy' }, genre: 'Drama', tags: ['classic','russia','war','public domain'], desc: 'Aristocratic families live through Napoleon\'s invasion of Russia.', palette: ['#1a1a2a','#2a2a4a','#8a8ac9','#f6f1e4'] },
  'karamazov': { title: 'The Brothers Karamazov', author: { name: 'Fyodor Dostoevsky', handle: 'fyodordostoevsky' }, genre: 'Drama', tags: ['classic','russia','philosophy','public domain'], desc: 'A murdered father and three sons weigh faith and free will.', palette: ['#1a0a1a','#2a1a3a','#c93a3a','#f6f1e4'] },
  'metamorphosis': { title: 'The Metamorphosis', author: { name: 'Franz Kafka', handle: 'franzkafka' }, genre: 'Fantasy', tags: ['classic','surreal','kafka','public domain'], desc: 'A salesman wakes transformed into a giant insect.', palette: ['#1a1a1a','#2a2a2a','#8a8a6a','#f6f1e4'] },
  'trial': { title: 'The Trial', author: { name: 'Franz Kafka', handle: 'franzkafka' }, genre: 'Thriller', tags: ['classic','surreal','kafka','public domain'], desc: 'A bank clerk is arrested for an unnamed crime.', palette: ['#1a0a0a','#2a1a1a','#8a8a8a','#f6f1e4'] },
  'idiot': { title: 'The Idiot', author: { name: 'Fyodor Dostoevsky', handle: 'fyodordostoevsky' }, genre: 'Drama', tags: ['classic','russia','romance','public domain'], desc: 'Prince Myshkin\'s innocence destroys rather than saves.', palette: ['#2a1a2e','#4a2a5a','#c9a227','#f6f1e4'] },
  'notes-underground': { title: 'Notes from Underground', author: { name: 'Fyodor Dostoevsky', handle: 'fyodordostoevsky' }, genre: 'Drama', tags: ['classic','russia','philosophy','public domain'], desc: 'A bitter civil servant rants against rationalism.', palette: ['#1a0a1a','#2a1a3a','#8a8a6a','#f6f1e4'] },
};
const newIds = Object.keys(meta);
for (const id of newIds) {
  const m = meta[id];
  const body = ex[id] || '';
  stories.push({
    id: id, cover: 'assets/covers/' + id + '.jpg', title: m.title, author: m.author, genre: m.genre, tags: m.tags, desc: m.desc,
    complete: true, reads: 70000 + Math.floor(Math.random() * 60000), votes: 4000 + Math.floor(Math.random() * 4000), updated: 'Classic',
    palette: m.palette, motif: 'lines',
    chapters: [{ title: 'Chapter 1', body: body, comments: [] }]
  });
}
const out = '/* Inkwell - real public-domain books */\nwindow.REAL_STORIES = ' + JSON.stringify(stories, null, 2) + ';\n';
fs.writeFileSync('js/data-real.js', out);
console.log('total', stories.length);
