/* Expand Inkwell book texts to the full public-domain Project Gutenberg text.
   Run from the project root: "$FREEBUFF_BUN" scripts/expand-texts.js
   It only rewrites a text when the stored file is shorter than the real book. */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const MAP_FILE = path.join(ROOT, "scripts", ".gutenberg-map.json");
const UA = { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol", "illustrated", "its", "his", "her"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(900 * (i + 1));
  }
  return null;
}

async function searchGutenberg(title, author) {
  const url = "https://www.gutenberg.org/ebooks/search/?query=" + encodeURIComponent(title + " " + author);
  const html = await getText(url, 2);
  if (!html) return [];
  const out = [];
  const parts = html.split('class="booklink"').slice(1);
  for (const p of parts.slice(0, 8)) {
    const idm = p.match(/href="\/ebooks\/(\d+)"/);
    const tm = p.match(/<span class="title">([^<]*)/);
    const am = p.match(/<span class="subtitle">([^<]*)/);
    if (idm && tm) out.push({ id: idm[1], title: decode(tm[1]).trim(), author: am ? decode(am[1]).trim() : "" });
  }
  return out;
}

function scoreCandidate(r, title, author) {
  const tw = tokens(title);
  const aw = tokens(author);
  const rt = new Set(tokens(r.title));
  const ra = norm(r.author);
  const hit = tw.filter((w) => rt.has(w)).length;
  const titleSim = tw.length ? hit / tw.length : 0;
  const authorOk = aw.length ? aw.some((w) => w.length > 2 && ra.includes(w)) : true;
  return { titleSim, authorOk };
}

function cleanGutenberg(raw) {
  let t = String(raw).replace(/\r\n?/g, "\n");
  const sm = t.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (sm) t = t.slice(sm.index + sm[0].length);
  const em = t.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (em > 0) t = t.slice(0, em);
  t = t.replace(/\[Illustration:[^\]]*\]/gi, " ");
  t = t.replace(/\[Sidenote:[^\]]*\]/gi, " ");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return t;
}

function fullText(text) {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  return paras.join("\n\n");
}

async function fetchRaw(id) {
  let raw = await getText(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${id}/${id}-0.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${id}/${id}.txt`, 1);
  if (!raw || raw.length < 5000) return null;
  return raw;
}

async function tryGid(id, title, author, strict) {
  const raw = await fetchRaw(id);
  if (!raw) return { ok: false, why: "no raw " + id };
  const clean = cleanGutenberg(raw);
  const text = fullText(clean);
  const wc = text.split(/\s+/).filter(Boolean).length;
  if (wc < 3000) return { ok: false, why: "too short " + id + " (" + wc + ")" };
  const head = norm(text.slice(0, 6000));
  const tw = tokens(title);
  const hit = tw.filter((w) => head.includes(w)).length;
  const ratio = tw.length ? hit / tw.length : 1;
  if (strict && tw.length && ratio < 0.5) return { ok: false, why: "title check " + id + " (" + ratio.toFixed(2) + ")" };
  return { ok: true, id: id, text: text, wc: wc };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0, done = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx] && items[idx].id, e.message); out[idx] = null; }
      done++;
      if (done % 20 === 0) console.log("progress", done, "/", items.length);
      await sleep(120);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

(async () => {
  globalThis.window = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js", "js/data-more-books.js"]) {
    new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(globalThis.window);
  }
  const books = []
    .concat(globalThis.window.REAL_STORIES || [], globalThis.window.MORE_REAL_STORIES || [], globalThis.window.MORE_REAL_STORIES_2 || []);
  const countsSrc = fs.readFileSync(path.join(ROOT, "js/data-counts.js"), "utf8");
  const fullCounts = JSON.parse(countsSrc.slice(countsSrc.indexOf("{"), countsSrc.lastIndexOf("}") + 1));
  const map = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) : {};

  const jobs = [];
  for (const s of books) {
    if (!s.textUrl) continue;
    const file = path.basename(s.textUrl);
    const fp = path.join(TEXT_DIR, file);
    const old = fs.existsSync(fp) ? fs.readFileSync(fp, "utf8").trim() : "";
    const oldWords = old ? old.split(/\s+/).filter(Boolean).length : 0;
    const trueWords = fullCounts[s.id] || oldWords;
    if (oldWords >= trueWords * 0.96 && oldWords > 1000) continue; // already the full text (or close)
    jobs.push({
      id: s.id, file: file, title: s.title,
      author: typeof s.author === "string" ? s.author : s.author.name,
      oldWords: oldWords, trueWords: trueWords
    });
  }
  console.log("Books to expand:", jobs.length, "of", books.length);
  const only = process.argv.slice(2);
  const run = only.length ? jobs.filter((j) => only.includes(j.id)) : jobs;

  const results = await mapLimit(run, 5, async (job) => {
    const known = map[job.id] && map[job.id].gid;
    let found = null;
    if (known) {
      found = await tryGid(known, job.title, job.author, true);
      if (!found.ok) found = null;
    }
    if (!found) {
      const res = await searchGutenberg(job.title, job.author);
      const ordered = res
        .map((r) => ({ r: r, s: scoreCandidate(r, job.title, job.author) }))
        .filter((x) => x.s.titleSim >= 0.6 && (x.s.authorOk || !tokens(job.author).length))
        .sort((a, b) => (b.s.titleSim + (b.s.authorOk ? 0.4 : 0)) - (a.s.titleSim + (a.s.authorOk ? 0.4 : 0)))
        .slice(0, 3);
      for (const x of ordered) {
        const t = await tryGid(x.r.id, job.title, job.author, true);
        if (t.ok) { found = t; break; }
      }
    }
    if (!found) return { id: job.id, ok: false, why: "not found", oldWords: job.oldWords, trueWords: job.trueWords };
    if (found.wc < job.oldWords * 1.02) {
      // keep the old file, but record the right gid when we are sure
      if (!known) map[job.id] = { gid: found.id, title: job.title, author: job.author, words: job.oldWords };
      return { id: job.id, ok: false, why: "not longer (" + found.wc + " vs " + job.oldWords + ")", oldWords: job.oldWords, trueWords: job.trueWords };
    }
    fs.writeFileSync(path.join(TEXT_DIR, job.file), found.text + "\n", "utf8");
    map[job.id] = { gid: found.id, title: job.title, author: job.author, words: found.wc };
    return { id: job.id, ok: true, oldWords: job.oldWords, newWords: found.wc, gid: found.id, title: job.title };
  });

  fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1), "utf8");
  const ok = results.filter((r) => r && r.ok);
  const bad = results.filter((r) => r && !r.ok);
  console.log("Expanded:", ok.length, "of", run.length, "failed:", bad.length);
  bad.forEach((r) => console.log("  skip", r.id, "-", r.why));

  // Recompute real word counts from the files now on disk.
  const allCounts = {};
  for (const s of books) {
    if (!s.textUrl) continue;
    const fp = path.join(ROOT, s.textUrl);
    if (!fs.existsSync(fp)) continue;
    allCounts[s.id] = fs.readFileSync(fp, "utf8").trim().split(/\s+/).filter(Boolean).length;
  }
  fs.writeFileSync(path.join(ROOT, "js/data-counts.js"), "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(allCounts, null, 2) + ";\n", "utf8");
  const vals = Object.values(allCounts);
  console.log("Word counts:", vals.length, "books; min", Math.min(...vals), "max", Math.max(...vals), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), "total words", vals.reduce((a, b) => a + b, 0));
})();
