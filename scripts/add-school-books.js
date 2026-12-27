/* Add more school textbooks per class (6 to 12) from Internet Archive. */
const fs = require("fs"); const path = require("path"); const ROOT = process.cwd(); const JS = path.join(ROOT, "js");
const logFile = path.join(ROOT, "tmp", "add-school.log");
const log = (m) => { const l = new Date().toISOString() + " " + m; fs.appendFileSync(logFile, l + "\n"); console.log(l); };
const PALETTES = [["#1d1a2b","#4a3566","#e8c468","#f6f1e4"],["#10222c","#1f5162","#f0b35e","#f3efe4"],["#2a1417","#6d2531","#ffd6a5","#fff3e6"],["#12211a","#2b6248","#cfe28f","#f4f8ec"],["#1a1a1f","#40414f","#d7c6a3","#f5f1e8"],["#14203a","#2f4f8f","#9ad0ff","#eef3ff"],["#2b2113","#7a5a2b","#f4d9a0","#f8f2e2"],["#0f2420","#21615a","#ffd28a","#effaf6"],["#291419","#7a2b3a","#e8b06a","#fff1e4"]];
const MOTIFS = ["contour","hill","lines","stars","arches","steam","curtain","sun","static"];
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const slugify = (s) => norm(s).replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 55).replace(/-+$/g, "");
const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
function existing() { globalThis.window = {}; for (const f of fs.readdirSync(JS).filter((f) => /^data-.*\.js$/.test(f) && !/^data-(counts|chapters)\.js$/.test(f))) { try { new Function("window", fs.readFileSync(path.join(JS, f), "utf8"))(globalThis.window); } catch (e) {} } const ids = new Set(), titles = new Set(); for (const k of Object.keys(globalThis.window)) { const arr = globalThis.window[k]; if (!Array.isArray(arr)) continue; for (const s of arr) { if (!s || !s.id || !s.title) continue; ids.add(String(s.id).toLowerCase()); titles.add(norm(s.title) + "|" + norm(s.author && s.author.name ? s.author.name : s.author)); } } return { ids, titles }; }
const SUBJECTS = ["mathematics", "science", "social science", "english", "hindi", "physics", "chemistry", "biology"];
const tasks = [];
for (let c = 6; c <= 12; c++) for (const sub of SUBJECTS) tasks.push({ c, sub, q: "class " + c + " " + sub + " textbook" });
async function fetchQ(q) {
  const url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent("mediatype:texts AND (" + q + ")") + "&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=subject&fl[]=year&sort[]=downloads+desc&rows=300&page=1&output=json";
  for (let i = 0; i < 2; i++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(50000) }); if (!r.ok) throw new Error("HTTP " + r.status); const j = await r.json(); return (j.response && j.response.docs) || []; } catch (e) { await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } }
  return null;
}
(async () => {
  log("start"); const seen = existing(); const items = []; let cur = 0;
  async function worker() { while (cur < tasks.length) { const t = tasks[cur++]; const docs = await fetchQ(t.q); let added = 0; for (const d of docs || []) { const title = String(d.title || "").replace(/\s+/g, " ").trim(); const ident = String(d.identifier || ""); if (!title || !ident) continue; const creatorRaw = Array.isArray(d.creator) ? d.creator[0] : (d.creator || "Unknown"); const creator = String(creatorRaw).replace(/\s+/g, " ").trim().slice(0, 70) || "Unknown"; const key = norm(title) + "|" + norm(creator); if (seen.titles.has(key)) continue; const slug = slugify(title) || slugify(ident); let id = slug, n = 2; if (seen.ids.has(id)) continue; while (seen.ids.has(id)) id = slug + "-" + (n++); seen.ids.add(id); seen.titles.add(key); const h = hash(id); const subj = Array.isArray(d.subject) ? d.subject.join("; ") : String(d.subject || ""); const tags = ["archive.org", "education", "class " + t.c, t.sub]; if (/ncert/i.test(title + " " + subj)) tags.push("ncert"); if (/cbse/i.test(title + " " + subj)) tags.push("cbse"); items.push({ id, gid: null, olKey: "", title: title.slice(0, 160), author: { name: creator, handle: slugify(creator).split("-")[0] || "unknown" }, genre: "Education", tags, desc: "Study book for Class " + t.c + " " + t.sub + ": " + title + " by " + creator + ".", complete: false, reads: 0, votes: 0, updated: "Classic", palette: PALETTES[h % PALETTES.length], motif: MOTIFS[(h >> 3) % MOTIFS.length], cover: "https://archive.org/services/img/" + encodeURIComponent(ident), chapters: [{ title: "Chapter 1", body: "", comments: [] }], textUrl: "" }); added++; } log("class " + t.c + " " + t.sub + ": docs=" + (docs ? docs.length : 0) + " added=" + added); } }
  await Promise.all(Array.from({ length: 5 }, worker));
  const chunk = 400; let n = 100, saved = 0;
  for (let i = 0; i < items.length; i += chunk) { const part = items.slice(i, i + chunk); fs.writeFileSync(path.join(JS, "data-catalog-EDU-" + n + ".js"), "/* School books for classes 6-12 from Internet Archive. */\nwindow.CATALOG_BOOKS_EDU_" + n + " = " + JSON.stringify(part) + ";\n", "utf8"); n++; saved += part.length; }
  log("DONE added=" + saved + " files EDU-100..EDU-" + (n - 1));
})();
