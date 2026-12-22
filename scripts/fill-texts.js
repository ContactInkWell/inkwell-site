/* Re-fetch full Project Gutenberg texts for all lazy-loaded Inkwell books.
   Run from the project root: "$FREEBUFF_BUN" scripts/fill-texts.js
   Safe to re-run: it keeps a map of Gutenberg IDs and only rewrites a text when the new one is longer. */
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const TEXT_DIR = path.join(ROOT, "assets", "texts");
const MAP_FILE = path.join(ROOT, "scripts", ".gutenberg-map.json");
const MAX_WORDS = 80000;
const UA = { "User-Agent": "Mozilla/5.0 (Inkwell library tool)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "at", "to", "from", "by", "with", "for", "complete", "works", "volume", "vol", "illustrated"]);
const tokens = (s) => norm(s).split(" ").filter((w) => w && !STOP.has(w));

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(45000) });
      if (res.ok) return await res.text();
      if (res.status === 404) return null;
    } catch (e) { /* retry */ }
    await sleep(800 * (i + 1));
  }
  return null;
}

async function searchGutenberg(title, author) {
  const url = "https://www.gutenberg.org/ebooks/search/?query=" + encodeURIComponent(title + " " + author);
  const html = await getText(url);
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

function pickBest(results, title, author) {
  const tw = tokens(title);
  const aw = tokens(author);
  let best = null;
  for (const r of results) {
    const rt = new Set(tokens(r.title));
    const ra = norm(r.author);
    let hit = 0;
    tw.forEach((w) => { if (rt.has(w)) hit++; });
    const titleSim = tw.length ? hit / tw.length : 0;
    const authorOk = aw.length ? aw.some((w) => w.length > 2 && ra.includes(w)) : true;
    if (!authorOk) continue;
    if (titleSim < 0.6) continue;
    const score = titleSim + (authorOk ? 0.5 : 0);
    if (!best || score > best.score) best = { id: r.id, score, title: r.title, author: r.author, titleSim };
  }
  return best;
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

function takeWords(text, maxWords) {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  let count = 0;
  for (const p of paras) {
    const w = p.split(" ").length;
    if (count + w > maxWords) break;
    out.push(p);
    count += w;
    if (count >= maxWords) break;
  }
  return out.join("\n\n");
}

async function fetchBook(title, author, knownId) {
  let id = knownId;
  let matched = null;
  if (!id) {
    const results = await searchGutenberg(title, author);
    const best = pickBest(results, title, author);
    if (!best) return null;
    id = best.id;
    matched = best;
  }
  let raw = await getText(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, 1);
  if (!raw || raw.length < 5000) raw = await getText(`https://www.gutenberg.org/files/${id}/${id}-0.txt`, 1);
  if (!raw || raw.length < 5000) return null;
  return { id, raw, matched };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = await fn(items[idx], idx); }
      catch (e) { console.error("ERR", items[idx] && items[idx].id, e.message); out[idx] = null; }
      await sleep(150);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

(async () => {
  globalThis.window = {};
  for (const f of ["js/data-real.js", "js/data-more-real.js"]) {
    new Function("window", fs.readFileSync(path.join(ROOT, f), "utf8"))(globalThis.window);
  }
  const books = (globalThis.window.REAL_STORIES || []).concat(globalThis.window.MORE_REAL_STORIES || []);
  const map = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) : {};
  const only = process.argv.slice(2);
  const jobs = books.filter((s) => s.textUrl && (!only.length || only.includes(s.id))).map((s) => ({
    id: s.id,
    file: path.basename(s.textUrl),
    title: s.title,
    author: typeof s.author === "string" ? s.author : s.author.name
  }));
  console.log("Books:", jobs.length);
  let done = 0, grew = 0, failed = [];
  const results = await mapLimit(jobs, 4, async (job) => {
    const filePath = path.join(TEXT_DIR, job.file);
    const old = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8").trim() : "";
    const oldWords = old ? old.split(/\s+/).length : 0;
    const found = await fetchBook(job.title, job.author, map[job.id] && map[job.id].gid);
    if (!found) return { id: job.id, ok: false, why: "not found", oldWords };
    const clean = cleanGutenberg(found.raw);
    const head = norm(clean.slice(0, 4000));
    const tw = tokens(job.title);
    const titleHit = tw.filter((w) => head.includes(w)).length;
    if (tw.length && titleHit < Math.ceil(tw.length * 0.5)) return { id: job.id, ok: false, why: "title check failed (" + found.id + ")", oldWords };
    const full = takeWords(clean, MAX_WORDS);
    const newWords = full.split(/\s+/).length;
    if (newWords <= oldWords * 1.08) return { id: job.id, ok: false, why: "not longer (" + newWords + " <= " + oldWords + ")", oldWords };
    fs.writeFileSync(filePath, full + "\n", "utf8");
    map[job.id] = { gid: found.id, title: found.title || job.title, author: found.author || job.author, words: newWords };
    return { id: job.id, ok: true, oldWords, newWords, gid: found.id };
  });
  for (const r of results.filter(Boolean)) {
    done++;
    if (r.ok) grew++;
    else failed.push(r);
  }
  fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1), "utf8");
  console.log("Done:", done, "grew:", grew, "failed:", failed.length);
  failed.forEach((r) => console.log("  skip", r.id, "-", r.why));
  // Refresh word counts for every lazy text
  const counts = {};
  for (const s of books) {
    if (!s.textUrl) continue;
    const file = path.join(ROOT, s.textUrl);
    if (!fs.existsSync(file)) continue;
    counts[s.id] = fs.readFileSync(file, "utf8").trim().split(/\s+/).filter(Boolean).length;
  }
  fs.writeFileSync(path.join(ROOT, "js/data-counts.js"), "/* Inkwell — word counts for lazy-loaded book texts (for reading time) */\nwindow.WORD_COUNTS = " + JSON.stringify(counts, null, 2) + ";\n", "utf8");
  const vals = Object.values(counts);
  console.log("Word counts:", vals.length, "books; min", Math.min(...vals), "max", Math.max(...vals), "avg", Math.round(vals.reduce((a, b) => a + b, 0) / vals.length));
})();
