/* Recompute true full-book word counts (for reading time) from the complete Gutenberg text.
   Run from the project root: "$FREEBUFF_BUN" scripts/full-counts.js
   Updates js/data-counts.js so reading time is not based on the capped 80,000-word preview text. */
const fs = require("fs");
const path = require("path");
const ROOT = process.cwd();
const MAP_FILE = path.join(ROOT, "scripts", ".gutenberg-map.json");
const UA = { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol", "illustrated", "tales", "story", "stories", "book", "novel"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(1000 * (i + 1));
  }
  return null;
}
async function searchGutenberg(title, author) {
  const html = await getText("https://www.gutenberg.org/ebooks/search/?query=" + encodeURIComponent(title + " " + author));
  if (!html) return [];
  const out = [];
  for (const p of html.split('class="booklink"').slice(1, 9)) {
    const idm = p.match(/href="\/ebooks\/(\d+)"/);
    const tm = p.match(/<span class="title">([^<]*)/);
    const am = p.match(/<span class="subtitle">([^<]*)/);
    if (idm && tm) out.push({ id: idm[1], title: decode(tm[1]).trim(), author: am ? decode(am[1]).trim() : "" });
  }
  return out;
}
function pickBest(results, title, author) {
  const tw = tokens(title), aw = tokens(author);
  let best = null;
  for (const r of results) {
    const rt = new Set(tokens(r.title));
    const hit = tw.filter((w) => rt.has(w)).length;
    const titleSim = tw.length ? hit / tw.length : 0;
    const authorOk = aw.length ? aw.some((w) => w.length > 2 && norm(r.author).includes(w)) : true;
    if (titleSim < 0.75 || !authorOk) continue;
    if (!best || titleSim > best.titleSim) best = { id: r.id, title: r.title, titleSim };
  }
  return best;
}
function cleanGutenberg(raw) {
  let t = String(raw).replace(/\r\n?/g, "\n");
  const sm = t.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (sm) t = t.slice(sm.index + sm[0].length);
  const em = t.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (em > 0) t = t.slice(0, em);
  return t;
}
(async () => {
  const w = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js", "js/data-more-books.js", "js/data-counts.js"]) {
    new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(w);
  }
  const books = (w.REAL_STORIES || []).concat(w.MORE_REAL_STORIES || [], w.MORE_REAL_STORIES_2 || []);
  const counts = w.WORD_COUNTS || {};
  const map = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) : {};
  const FULL_FILE = path.join(ROOT, "scripts", ".full-counts.json");
  const full = fs.existsSync(FULL_FILE) ? JSON.parse(fs.readFileSync(FULL_FILE, "utf8")) : {};
  // Only books whose stored text may be capped (>= 78,000 words) need the full-text count.
  const jobs = books.filter((s) => counts[s.id] >= 78000 && !full[s.id]);
  console.log("Need full counts:", jobs.length);
  let i = 0, ok = 0; const failed = [];
  async function worker() {
    while (i < jobs.length) {
      const s = jobs[i++];
      const author = typeof s.author === "string" ? s.author : s.author.name;
      try {
        let gid = map[s.id] && map[s.id].gid;
        if (!gid) {
          const best = pickBest(await searchGutenberg(s.title, author), s.title, author);
          if (!best) { failed.push(s.id + " (no match)"); continue; }
          gid = best.id;
        }
        let raw = await getText(`https://www.gutenberg.org/cache/epub/${gid}/pg${gid}.txt`, 2);
        if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${gid}/${gid}-0.txt`, 1);
        if (!raw || raw.length < 5000) { failed.push(s.id + " (no text, gid " + gid + ")"); continue; }
        const clean = cleanGutenberg(raw);
        const wc = clean.trim().split(/\s+/).filter(Boolean).length;
        full[s.id] = { gid: gid, words: wc, capped: false };
        map[s.id] = Object.assign({}, map[s.id] || {}, { gid: gid });
        ok++;
      } catch (e) { failed.push(s.id + " (" + e.message + ")"); }
      await sleep(120);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  fs.writeFileSync(FULL_FILE, JSON.stringify(full, null, 1), "utf8");
  fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1), "utf8");
  // Final counts: full-book count where known and larger than the saved text count.
  const finalCounts = {};
  for (const s of books) {
    const base = counts[s.id] || 0;
    const f = full[s.id] && full[s.id].words;
    finalCounts[s.id] = f && f > base ? f : base;
  }
  fs.writeFileSync(path.join(ROOT, "js/data-counts.js"), "/* Inkwell — word counts for all books (full-book length, used for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(finalCounts, null, 2) + ";\n", "utf8");
  const vals = Object.values(finalCounts);
  console.log("Fetched:", ok, "failed:", failed.length, failed.slice(0, 12).join("; "));
  console.log("Counts:", vals.length, "min", Math.min(...vals), "max", Math.max(...vals), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length));
})();
