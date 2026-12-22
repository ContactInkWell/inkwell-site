const fs = require('fs');
const https = require('https');
globalThis.window = {};
const code = fs.readFileSync('js/data-real.js', 'utf8');
eval(code);
const stories = window.REAL_STORIES;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
function download(url, dest, redirects) {
  redirects = redirects || 0;
  return new Promise((resolve, reject) => {
    const f = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        f.close();
        if (redirects > 5) { reject(new Error('too many redirects')); return; }
        const loc = res.headers.location.startsWith('http') ? res.headers.location : 'https://covers.openlibrary.org' + res.headers.location;
        download(loc, dest, redirects + 1).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) { f.close(); reject(new Error('status ' + res.statusCode)); return; }
      res.pipe(f);
      f.on('finish', () => { f.close(); resolve(); });
    }).on('error', (e) => { f.close(); reject(e); });
  });
}

(async () => {
  for (const s of stories) {
    const q = encodeURIComponent(s.title + ' ' + (s.author && s.author.name));
    const url = 'https://openlibrary.org/search.json?q=' + q + '&fields=cover_i&limit=1';
    try {
      const j = await fetchJson(url);
      const ci = j.docs && j.docs[0] && j.docs[0].cover_i;
      if (ci) {
        const coverUrl = 'https://covers.openlibrary.org/b/id/' + ci + '-L.jpg';
        const dest = 'assets/covers/' + s.id + '.jpg';
        await download(coverUrl, dest);
        console.log('OK', s.id, ci);
      } else {
        console.log('NOCOVER', s.id);
      }
    } catch (e) {
      console.log('ERR', s.id, e.message);
    }
  }
  console.log('done');
})();
