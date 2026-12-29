// Inkwell site worker v3: static assets, account API backed by D1, on-screen confirmation code,
// and Project Gutenberg book text proxy.
const ADMIN_EMAIL = "garg.dhruv.in@gmail.com";
const SESSION_DAYS = 30;
const MAX_DATA_BYTES = 2500000;
const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 45 * 1000;

const te = new TextEncoder();

function json(data, status, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign(
      { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      extra || {}
    )
  });
}

let schemaReady = null;
async function ensureSchema(env) {
  const db = env.DB;
  if (!db) return false;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS user_data (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS email_codes (email TEXT PRIMARY KEY, user_id TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, sent_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS social_profiles (user_id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT, updated_at TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS friend_requests (id TEXT PRIMARY KEY, from_user TEXT NOT NULL, to_user TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(from_user, to_user))"),
    db.prepare("CREATE TABLE IF NOT EXISTS friendships (a TEXT NOT NULL, b TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(a,b))"),
    db.prepare("CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, thread TEXT NOT NULL, from_user TEXT NOT NULL, to_user TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread, created_at)")
  ]);
  // Older accounts were created before email confirmation existed: keep them verified.
  try { await db.prepare("ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 1").run(); } catch (e) {}
  return true;
}
function schema(env) {
  if (!schemaReady) {
    schemaReady = ensureSchema(env).catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

function toHex(buf) {
  const a = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, "0");
  return s;
}
function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}
async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest("SHA-256", te.encode(text)));
}
async function hashPassword(password, saltHex) {
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return toHex(bits);
}
function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createSession(env, userId) {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_DAYS * 86400000);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash, userId, now.toISOString(), exp.toISOString())
    .run();
  return token;
}

async function getUser(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT s.user_id, s.expires_at, u.email, u.verified FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?"
  ).bind(tokenHash).first();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return { id: row.user_id, email: row.email, tokenHash: tokenHash, verified: !!row.verified };
}

/* ---------------- Social: profiles, friend requests, messages ---------------- */

function cleanUsername(v) {
  return String(v || "").trim().replace(/^@+/, "").toLowerCase();
}
function validUsername(u) {
  return /^[a-z0-9._]{3,20}$/.test(u);
}
function threadKey(a, b) {
  return a < b ? a + ":" + b : b + ":" + a;
}
async function profileByUser(env, userId) {
  const row = await env.DB.prepare("SELECT user_id, username, name FROM social_profiles WHERE user_id = ?").bind(userId).first();
  if (row) return row;
  const r = await env.DB.prepare("SELECT data FROM user_data WHERE user_id = ?").bind(userId).first();
  if (!r || !r.data) return null;
  let d = null;
  try { d = JSON.parse(r.data); } catch (e) { return null; }
  const acc = d && d.account;
  if (!acc || !acc.username) return null;
  if (acc.private) return null;
  const username = cleanUsername(acc.username);
  const name = String(acc.name || acc.username).trim().slice(0, 40) || username;
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO social_profiles (user_id, username, name, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, name = excluded.name, updated_at = excluded.updated_at")
    .bind(userId, username, name, now).run();
  return { user_id: userId, username: username, name: name };
}
async function profileByName(env, username) {
  const u = cleanUsername(username);
  if (!u) return null;
  const row = await env.DB.prepare("SELECT user_id, username, name FROM social_profiles WHERE username = ?").bind(u).first();
  if (row) return row;
  const res = await env.DB.prepare("SELECT user_id, data FROM user_data").all();
  for (const r of (res.results || [])) {
    let d = null;
    try { d = JSON.parse(r.data); } catch (e) { continue; }
    const acc = d && d.account;
    if (!acc || !acc.username) continue;
    if (acc.private) continue;
    if (String(acc.username).trim().toLowerCase() !== u) continue;
    const name = String(acc.name || acc.username).trim().slice(0, 40) || u;
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO social_profiles (user_id, username, name, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, name = excluded.name, updated_at = excluded.updated_at")
      .bind(r.user_id, u, name, now).run();
    return { user_id: r.user_id, username: u, name: name };
  }
  return null;
}
async function areFriends(env, a, b) {
  if (!a || !b || a === b) return false;
  const lo = a < b ? a : b, hi = a < b ? b : a;
  const row = await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE a = ? AND b = ?").bind(lo, hi).first();
  return !!row;
}
async function socialState(env, meId) {
  const me = await profileByUser(env, meId);
  const out = { profile: me ? { username: me.username, name: me.name || me.username } : null, friends: [], incoming: [], outgoing: [], unread: {}, totalUnread: 0 };
  if (!me) return out;
  const fr = await env.DB.prepare("SELECT a, b FROM friendships WHERE a = ? OR b = ?").bind(meId, meId).all();
  for (const row of (fr.results || [])) {
    const other = row.a === meId ? row.b : row.a;
    const p = await profileByUser(env, other);
    if (p) out.friends.push({ username: p.username, name: p.name || p.username });
  }
  const inc = await env.DB.prepare("SELECT from_user, created_at FROM friend_requests WHERE to_user = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 100").bind(meId).all();
  for (const row of (inc.results || [])) {
    const p = await profileByUser(env, row.from_user);
    if (p) out.incoming.push({ from: p.username, name: p.name || p.username, at: row.created_at });
  }
  const outg = await env.DB.prepare("SELECT to_user, created_at FROM friend_requests WHERE from_user = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 100").bind(meId).all();
  for (const row of (outg.results || [])) {
    const p = await profileByUser(env, row.to_user);
    if (p) out.outgoing.push({ to: p.username, name: p.name || p.username, at: row.created_at });
  }
  const un = await env.DB.prepare("SELECT from_user, COUNT(*) AS n FROM messages WHERE to_user = ? AND read_at IS NULL GROUP BY from_user").bind(meId).all();
  for (const row of (un.results || [])) {
    const p = await profileByUser(env, row.from_user);
    if (p) { out.unread[p.username] = Number(row.n) || 0; out.totalUnread += Number(row.n) || 0; }
  }
  return out;
}
async function handleSocial(request, env, url, path, method) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Please sign in to use friends." }, 401);

  if (path === "/social/lookup" && method === "GET") {
    const username = cleanUsername(url.searchParams.get("username") || url.searchParams.get("q") || "");
    if (!username) return json({ user: null });
    const target = await profileByName(env, username);
    if (!target) return json({ user: null });
    return json({ user: { username: target.username, name: target.name || target.username, userId: target.user_id } });
  }

  if (path === "/social/profile" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request." }, 400);
    const username = cleanUsername(body.username);
    const name = String(body.name || username).trim().slice(0, 40) || username;
    if (!validUsername(username)) return json({ error: "Pick a username of 3–20 letters, numbers, dots or underscores." }, 400);
    const taken = await profileByName(env, username);
    if (taken && taken.user_id !== user.id) return json({ error: "That username is already taken by another account." }, 409);
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO social_profiles (user_id, username, name, updated_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, name = excluded.name, updated_at = excluded.updated_at"
    ).bind(user.id, username, name, now).run();
    return json({ ok: true, profile: { username: username, name: name } });
  }

  if (path === "/social/state" && method === "GET") {
    return json(await socialState(env, user.id));
  }

  if (path === "/social/search" && method === "GET") {
    const q = cleanUsername(url.searchParams.get("q") || "");
    if (q.length < 2) return json({ users: [] });
    const like = q.replace(/[%_]/g, "") + "%";
    const rows = await env.DB.prepare(
      "SELECT username, name FROM social_profiles WHERE user_id <> ? AND username LIKE ? ORDER BY username LIMIT 12"
    ).bind(user.id, like).all();
    return json({ users: rows.results || [] });
  }

  if (path === "/social/request" && method === "POST") {
    const body = await readJson(request);
    const username = cleanUsername(body && body.username);
    if (!username) return json({ error: "Enter a username." }, 400);
    const me = await profileByUser(env, user.id);
    if (!me) return json({ error: "Save your username in your profile before sending requests." }, 400);
    if (username === me.username) return json({ error: "That is your own username. Enter a friend's username." }, 400);
    const target = await profileByName(env, username);
    if (!target) return json({ error: "User not found. No reader with the username @" + username + " exists." }, 404);
    if (await areFriends(env, user.id, target.user_id)) return json({ error: "You are already friends with @" + target.username + "." }, 409);
    const existing = await env.DB.prepare(
      "SELECT id, from_user, to_user, status FROM friend_requests WHERE (from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)"
    ).bind(user.id, target.user_id, target.user_id, user.id).first();
    if (existing && existing.status === "pending") {
      if (existing.from_user === user.id) return json({ error: "You already sent a request to @" + target.username + "." }, 409);
      return json({ error: "@" + target.username + " already sent you a request. Accept it from your requests list." }, 409);
    }
    const now = new Date();
    const since = new Date(now.getTime() - 3600000).toISOString();
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM friend_requests WHERE from_user = ? AND updated_at > ?").bind(user.id, since).first();
    if (recent && Number(recent.n) >= 20) return json({ error: "Too many requests in a short time. Please try again later." }, 429);
    if (existing) {
      await env.DB.prepare("UPDATE friend_requests SET from_user = ?, to_user = ?, status = 'pending', created_at = ?, updated_at = ? WHERE id = ?")
        .bind(user.id, target.user_id, now.toISOString(), now.toISOString(), existing.id).run();
    } else {
      await env.DB.prepare("INSERT INTO friend_requests (id, from_user, to_user, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)")
        .bind("fr_" + randomHex(8), user.id, target.user_id, now.toISOString(), now.toISOString()).run();
    }
    return json({ ok: true, state: await socialState(env, user.id) });
  }

  if (path === "/social/respond" && method === "POST") {
    const body = await readJson(request);
    const username = cleanUsername(body && body.username);
    const action = String((body && body.action) || "");
    if (action !== "accept" && action !== "decline") return json({ error: "Invalid action." }, 400);
    const target = await profileByName(env, username);
    if (!target) return json({ error: "User not found." }, 404);
    const req = await env.DB.prepare("SELECT id FROM friend_requests WHERE from_user = ? AND to_user = ? AND status = 'pending'").bind(target.user_id, user.id).first();
    if (!req) return json({ error: "That request is no longer pending." }, 404);
    const now = new Date().toISOString();
    if (action === "accept") {
      const lo = user.id < target.user_id ? user.id : target.user_id;
      const hi = user.id < target.user_id ? target.user_id : user.id;
      await env.DB.batch([
        env.DB.prepare("UPDATE friend_requests SET status = 'accepted', updated_at = ? WHERE id = ?").bind(now, req.id),
        env.DB.prepare("INSERT OR IGNORE INTO friendships (a, b, created_at) VALUES (?, ?, ?)").bind(lo, hi, now)
      ]);
    } else {
      await env.DB.prepare("UPDATE friend_requests SET status = 'declined', updated_at = ? WHERE id = ?").bind(now, req.id).run();
    }
    return json({ ok: true, state: await socialState(env, user.id) });
  }

  if (path === "/social/cancel" && method === "POST") {
    const body = await readJson(request);
    const target = await profileByName(env, body && body.username);
    if (!target) return json({ error: "User not found." }, 404);
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE friend_requests SET status = 'cancelled', updated_at = ? WHERE from_user = ? AND to_user = ? AND status = 'pending'")
      .bind(now, user.id, target.user_id).run();
    return json({ ok: true, state: await socialState(env, user.id) });
  }

  if (path === "/social/unfriend" && method === "POST") {
    const body = await readJson(request);
    const target = await profileByName(env, body && body.username);
    if (!target) return json({ error: "User not found." }, 404);
    const lo = user.id < target.user_id ? user.id : target.user_id;
    const hi = user.id < target.user_id ? target.user_id : user.id;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM friendships WHERE a = ? AND b = ?").bind(lo, hi),
      env.DB.prepare("UPDATE friend_requests SET status = 'cancelled', updated_at = ? WHERE (from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)")
        .bind(new Date().toISOString(), user.id, target.user_id, target.user_id, user.id)
    ]);
    return json({ ok: true, state: await socialState(env, user.id) });
  }

  if (path === "/social/messages" && method === "GET") {
    const target = await profileByName(env, url.searchParams.get("with") || "");
    if (!target) return json({ error: "User not found." }, 404);
    if (!(await areFriends(env, user.id, target.user_id))) return json({ error: "You can only chat with friends." }, 403);
    const thread = threadKey(user.id, target.user_id);
    const rows = await env.DB.prepare(
      "SELECT id, from_user, to_user, body, created_at, read_at FROM messages WHERE thread = ? ORDER BY created_at DESC LIMIT 200"
    ).bind(thread).all();
    const list = (rows.results || []).slice().reverse();
    return json({ friend: { username: target.username, name: target.name || target.username }, messages: list });
  }

  if (path === "/social/messages" && method === "POST") {
    const body = await readJson(request);
    const target = await profileByName(env, body && body.to);
    if (!target) return json({ error: "User not found." }, 404);
    if (!(await areFriends(env, user.id, target.user_id))) return json({ error: "You can only chat with friends." }, 403);
    const text = String((body && body.body) || "").replace(/\r\n?/g, "\n").trim();
    if (!text) return json({ error: "Type a message first." }, 400);
    if (text.length > 2000) return json({ error: "That message is too long. Keep it under 2000 characters." }, 400);
    const now = new Date();
    const since = new Date(now.getTime() - 60000).toISOString();
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE from_user = ? AND created_at > ?").bind(user.id, since).first();
    if (recent && Number(recent.n) >= 30) return json({ error: "Slow down a little. Try again in a minute." }, 429);
    const id = "m_" + randomHex(10);
    await env.DB.prepare("INSERT INTO messages (id, thread, from_user, to_user, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?, NULL)")
      .bind(id, threadKey(user.id, target.user_id), user.id, target.user_id, text, now.toISOString()).run();
    return json({ ok: true, message: { id: id, from_user: user.id, to_user: target.user_id, body: text, created_at: now.toISOString(), read_at: null } });
  }

  if (path === "/social/read" && method === "POST") {
    const body = await readJson(request);
    const target = await profileByName(env, body && body.with);
    if (!target) return json({ ok: true });
    await env.DB.prepare("UPDATE messages SET read_at = ? WHERE thread = ? AND to_user = ? AND read_at IS NULL")
      .bind(new Date().toISOString(), threadKey(user.id, target.user_id), user.id).run();
    return json({ ok: true });
  }

  return json({ error: "Not found." }, 404);
}

function cleanEmail(v) {
  return String(v || "").trim().toLowerCase();
}
function validEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
}
function validPassword(p) {
  return typeof p === "string" && p.length >= 6 && p.length <= 200;
}

/* ---------------- Email ---------------- */

// No email provider is configured; confirmation uses the on-screen dev code.
async function sendMail(env, to, subject, html, text) {
  return { ok: false, provider: "" };
}

function codeEmail(code) {
  const html = '<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px;background:#fffaf5;border-radius:18px;color:#221a14">' +
    '<h2 style="margin:0 0 8px;font-family:Georgia,serif;color:#d04200">Confirm your Inkwell account</h2>' +
    '<p style="margin:0 0 18px;font-size:15px;line-height:1.6">Enter this code on the confirmation page to finish creating your account. It works for 15 minutes.</p>' +
    '<div style="font-size:34px;font-weight:800;letter-spacing:.28em;text-align:center;padding:16px 8px;border-radius:14px;background:#ffffff;border:1px solid #f0dcc9;color:#221a14">' + code + '</div>' +
    '<p style="margin:18px 0 0;font-size:13px;color:#7b6a5c">If you did not create an Inkwell account, ignore this email.</p>' +
    '</div>';
  const text = "Your Inkwell confirmation code is " + code + ". It expires in 15 minutes. If you did not sign up, ignore this email.";
  return { html: html, text: text };
}

async function issueCode(env, userId, email) {
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  const hash = await sha256Hex("inkwell-verify:" + email + ":" + code);
  const now = new Date();
  const exp = new Date(now.getTime() + CODE_TTL_MS);
  await env.DB.prepare(
    "INSERT INTO email_codes (email, user_id, code_hash, expires_at, sent_at, attempts) VALUES (?, ?, ?, ?, ?, 0) " +
    "ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id, code_hash = excluded.code_hash, expires_at = excluded.expires_at, sent_at = excluded.sent_at, attempts = 0"
  ).bind(email, userId, hash, exp.toISOString(), now.toISOString()).run();
  return code;
}

async function deliverCode(env, email, code) {
  const mail = codeEmail(code);
  const sent = await sendMail(env, email, "Your Inkwell confirmation code", mail.html, mail.text);
  if (sent.ok) return { sent: true, message: "We emailed a 6-digit code to " + email + ". It expires in 15 minutes." };
  // No mail provider is configured yet. Keep sign-up usable by showing the code.
  return {
    sent: false,
    devCode: code,
    message: "Email delivery is not set up yet. Use the code below to confirm your account."
  };
}

/* ---------------- Book text proxy ---------------- */

function cleanGutenberg(t) {
  t = String(t || "").replace(/\r\n?/g, "\n");
  const sm = t.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (sm) t = t.slice(sm.index + sm[0].length);
  const em = t.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (em > 0) t = t.slice(0, em);
  t = t.replace(/\[Illustration:[^\]]*\]/gi, " ").replace(/\[Sidenote:[^\]]*\]/gi, " ");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  // Keep very long books readable in the browser reader.
  if (t.length > 2600000) t = t.slice(0, 2600000);
  return t;
}

async function fetchGutenbergText(gid) {
  const urls = [
    "https://www.gutenberg.org/cache/epub/" + gid + "/pg" + gid + ".txt",
    "https://www.gutenberg.org/files/" + gid + "/" + gid + "-0.txt",
    "https://www.gutenberg.org/ebooks/" + gid + ".txt.utf-8"
  ];
  for (const u of urls) {
    try {
      const r = await fetch(u, {
        headers: { "User-Agent": "Mozilla/5.0 (Inkwell library)" },
        cf: { cacheTtl: 86400, cacheEverything: true }
      });
      if (!r.ok) continue;
      const raw = await r.text();
      if (raw && raw.length > 500) return cleanGutenberg(raw);
    } catch (e) {}
  }
  return null;
}

async function fetchGutenbergImages(gid) {
  const bases = [
    "https://www.gutenberg.org/cache/epub/" + gid + "/pg" + gid + "-images.html",
    "https://www.gutenberg.org/files/" + gid + "/" + gid + "-h/" + gid + "-h.htm",
    "https://www.gutenberg.org/files/" + gid + "/" + gid + "-h.htm",
    "https://www.gutenberg.org/cache/epub/" + gid + "/pg" + gid + ".html"
  ];
  for (const base of bases) {
    try {
      const r = await fetch(base, { headers: { "User-Agent": "Mozilla/5.0 (Inkwell library)" }, cf: { cacheTtl: 86400, cacheEverything: true } });
      if (!r.ok) continue;
      const html = await r.text();
      if (!html || html.length < 500) continue;
      const out = [];
      const seen = new Set();
      const re = /<img\b[^>]*>/gi;
      let m;
      while ((m = re.exec(html)) && out.length < 80) {
        const tag = m[0];
        const sm = tag.match(/src\s*=\s*["']([^"']+)["']/i);
        if (!sm) continue;
        let src = sm[1].trim();
        if (!src || /^data:/i.test(src)) continue;
        try { src = new URL(src, base).href; } catch (e) { continue; }
        if (!/^https:\/\/www\.gutenberg\.org\//i.test(src)) continue;
        if (/\.(svg|gif)(\?|$)/i.test(src)) continue;
        if (/pg-logo|logo/i.test(src)) continue;
        if (seen.has(src)) continue;
        seen.add(src);
        const am = tag.match(/alt\s*=\s*["']([^"']*)["']/i);
        out.push({ url: src, alt: am ? am[1].trim() : "" });
      }
      if (out.length) return out;
    } catch (e) {}
  }
  return [];
}

async function handleBookImages(request, env, url) {
  const gid = String(url.searchParams.get("gid") || "").trim();
  if (!/^\d{1,8}$/.test(gid)) return json({ images: [] }, 400);
  const cacheKey = new Request("https://inkwell.freebuff.site/api/book-images?gid=" + gid, { method: "GET" });
  let cache = null;
  try { if (typeof caches !== "undefined" && caches.default) cache = caches.default; } catch (e) {}
  if (cache) {
    try { const hit = await cache.match(cacheKey); if (hit) return hit; } catch (e) {}
  }
  const images = await fetchGutenbergImages(gid);
  const res = json({ images }, 200, { "Cache-Control": "public, max-age=604800, s-maxage=2592000" });
  if (cache) { try { await cache.put(cacheKey, res.clone()); } catch (e) {} }
  return res;
}

async function handleBookText(request, env, url) {
  const gid = String(url.searchParams.get("gid") || "").trim();
  if (!/^\d{1,8}$/.test(gid)) return new Response("Invalid book id.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const cacheKey = new Request("https://inkwell.freebuff.site/api/book-text?gid=" + gid, { method: "GET" });
  let cache = null;
  try { if (typeof caches !== "undefined" && caches.default) cache = caches.default; } catch (e) {}
  if (cache) {
    try { const hit = await cache.match(cacheKey); if (hit) return hit; } catch (e) {}
  }
  const text = await fetchGutenbergText(gid);
  if (!text) return new Response("Book text not found on Project Gutenberg.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const res = new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=604800, s-maxage=2592000" }
  });
  if (cache) { try { await cache.put(cacheKey, res.clone()); } catch (e) {} }
  return res;
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_DATA_BYTES) return null;
  try { return JSON.parse(text || "{}"); } catch (e) { return null; }
}

// Chat providers, in order: the strongest available free/low-cost model first,
// then lighter models. Each provider is used only when its key or binding exists,
// so a missing key never breaks the chat: the client falls back to Pollinations
// and then to the local model.
const GROQ_MODELS = [
  { id: "llama-3.3-70b-versatile", tier: "premium", max: 640 },
  { id: "gpt-oss-120b", tier: "premium", max: 640 },
  { id: "gpt-oss-20b", tier: "free", max: 640 },
  { id: "llama-3.1-8b-instant", tier: "free", max: 640 }
];

function detectEnergy(messages) {
  const last = String((messages || []).filter((m) => m && m.role === "user").slice(-1)[0]?.content || "");
  let score = 0;
  if (/[!]{1,}/.test(last)) score += 1;
  if (/[A-Z]{3,}/.test(last)) score += 1;
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(last)) score += 1;
  if (last.length > 0 && last.length < 50) score += 1;
  if (/^(hi|hey|hello|yo|wow|omg|yay)\b/i.test(last.trim())) score += 1;
  if (score >= 2) return "high";
  if (last.length > 150) return "thoughtful";
  return "calm";
}

function makeSystemPrompt(book, energy) {
  const tone = energy === "high"
    ? "Match the user's high energy: be upbeat, enthusiastic and concise."
    : energy === "thoughtful"
    ? "Match the user's thoughtful tone: be clear and well structured."
    : "Match the user's calm tone: be warm and concise.";
  return [
    "You are Inkwell, the calm bookish assistant inside the Inkwell library app.",
    "Voice: calm, bookish, Gen-Z editorial. Premium and minimal. Warm but not chatty. Short sentences. Simple English.",
    "Answer any question well: books, authors, literature, science, history, maths, advice and everyday topics.",
    "Think carefully, then give only the clear final answer.",
    "Be accurate. If you are not sure, say so plainly instead of guessing. Never invent quotes, book titles, authors or details.",
    "When you suggest titles, only suggest real books that exist in the library (~41,000 titles). If a title may not be in the library, say so.",
    "Keep answers short (2 to 5 sentences) unless the user asks for detail.",
    tone,
    "Do not claim you were trained on the user's data or that you learn from this chat; you cannot be retrained here.",
    book ? "The user is currently reading: " + book + "." : ""
  ].filter(Boolean).join(" ");
}

async function tryGemini(env, systemPrompt, clean) {
  const key = env.GEMINI_API_KEY || "";
  if (!key) return null;
  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"];
  for (const model of models) {
    try {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: clean.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: { temperature: 0.3, maxOutputTokens: 256 }
        })
      });
      if (!res.ok) continue;
      const data = await res.json();
      const reply = ((((data.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || "").join("").trim();
      if (reply) return { reply: reply, model: model, tier: "premium" };
    } catch (e) { /* try next */ }
  }
  return null;
}

async function tryGroq(env, systemPrompt, clean) {
  const key = env.GROQ_API_KEY || "";
  if (!key) return null;
  for (const model of GROQ_MODELS) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({
          model: model.id,
          messages: [{ role: "system", content: systemPrompt }].concat(clean),
          temperature: 0.3,
          max_tokens: 320
        })
      });
      if (!res.ok) continue;
      const data = await res.json();
      const reply = (((data.choices || [])[0] || {}).message || {}).content;
      if (reply && String(reply).trim()) return { reply: String(reply).trim(), model: model.id, tier: model.tier };
    } catch (e) { /* try next */ }
  }
  return null;
}

async function tryOpenRouter(env, systemPrompt, clean) {
  const key = env.OPENROUTER_API_KEY || "";
  if (!key) return null;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + key,
        "HTTP-Referer": "https://inkwell.freebuff.site",
        "X-Title": "Inkwell"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [{ role: "system", content: systemPrompt }].concat(clean),
        temperature: 0.3,
        max_tokens: 320
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const reply = (((data.choices || [])[0] || {}).message || {}).content;
    if (reply && String(reply).trim()) return { reply: String(reply).trim(), model: data.model || "openrouter/free", tier: "free" };
  } catch (e) { /* ignore */ }
  return null;
}

async function tryWorkersAI(env, systemPrompt, clean) {
  if (!env || !env.AI || typeof env.AI.run !== "function") return null;
  const models = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct", "@cf/google/gemma-3-12b-it"];
  for (const model of models) {
    try {
      const out = await env.AI.run(model, {
        messages: [{ role: "system", content: systemPrompt }].concat(clean)
      });
      const reply = (out && (out.response || out.result || out.text)) || "";
      if (reply && String(reply).trim()) return { reply: String(reply).trim(), model: model, tier: "free" };
    } catch (e) { /* try next */ }
  }
  return null;
}

const NO_KEY_PROVIDERS = [
  { name: "flm", url: "https://flm.stonech.at/v1/chat/completions", model: "auto" },
  { name: "apiaifree", url: "https://api.apiaifree.com/v1/chat/completions", model: "free-ai" },
  { name: "kilo", url: "https://ai-gateway.kilo.ai/api/v1/chat/completions", model: "kilo-auto/free" },
  { name: "apisfreellm", url: "https://api.apisfreellm.com/v1/chat/completions", model: "free-ai" },
  { name: "pollinations", url: "https://text.pollinations.ai/openai", model: "openai" },
  { name: "ovh", url: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", model: "gpt-oss-120b" }
];

async function tryOneNoKey(p, systemPrompt, clean) {
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12000);
    const res = await fetch(p.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: p.model,
        messages: [{ role: "system", content: systemPrompt }].concat(clean),
        temperature: 0.3,
        max_tokens: 320
      }),
      signal: ac.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const reply = ((((data.choices || [])[0] || {}).message || {}).content || "").trim();
    if (reply) return { reply: reply, model: p.model, tier: "free" };
  } catch (e) { /* ignore */ }
  return null;
}

// Race all free providers at once so one slow or blocked provider cannot hold up the answer.
async function tryNoKeyProviders(systemPrompt, clean) {
  const results = await Promise.all(NO_KEY_PROVIDERS.map((p) => tryOneNoKey(p, systemPrompt, clean)));
  for (const r of results) { if (r && r.reply) return r; }
  return null;
}

async function handleChat(request, env) {
  const body = await readJson(request);
  if (!body) return json({ error: "Invalid request." }, 400);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return json({ error: "No messages." }, 400);
  const clean = messages.slice(-8).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  const book = body.book ? String(body.book).slice(0, 120) : "";
  const energy = detectEnergy(messages);
  const systemPrompt = makeSystemPrompt(book, energy);
  // Try the best available provider first; fall through on any failure.
  const providers = [() => tryGemini(env, systemPrompt, clean), () => tryGroq(env, systemPrompt, clean), () => tryOpenRouter(env, systemPrompt, clean), () => tryWorkersAI(env, systemPrompt, clean), () => tryNoKeyProviders(systemPrompt, clean)];
  for (const run of providers) {
    try {
      const result = await run();
      if (result && result.reply) return json({ reply: result.reply, model: result.model, tier: result.tier });
    } catch (e) { /* try next */ }
  }
  // No provider configured or all failed: let the client use Pollinations/local.
  return json({ error: "Chat service is busy. Please try again in a moment.", fallback: true }, 503);
}

async function handleApi(request, env, url) {
  if (!(await schema(env))) return json({ error: "Accounts are not available right now." }, 503);
  const path = url.pathname.replace(/^\/api/, "");
  const method = request.method.toUpperCase();

  if (path === "/signup" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request." }, 400);
    const email = cleanEmail(body.email);
    const password = body.password;
    if (!validEmail(email)) return json({ error: "Please enter a valid email address." }, 400);
    if (!validPassword(password)) return json({ error: "Password must be at least 6 characters." }, 400);
    const existing = await env.DB.prepare("SELECT id, verified FROM users WHERE email = ?").bind(email).first();
    if (existing && existing.verified) {
      return json({ error: "An account with this email already exists. Please sign in instead." }, 409);
    }
    const id = existing ? existing.id : "u_" + randomHex(8);
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt);
    if (existing) {
      await env.DB.prepare("UPDATE users SET password_hash = ?, salt = ?, verified = 0 WHERE id = ?").bind(hash, salt, id).run();
      await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
    } else {
      try {
        await env.DB.prepare("INSERT INTO users (id, email, password_hash, salt, created_at, verified) VALUES (?, ?, ?, ?, ?, 0)")
          .bind(id, email, hash, salt, new Date().toISOString()).run();
      } catch (e) {
        return json({ error: "An account with this email already exists. Please sign in instead." }, 409);
      }
    }
    const code = await issueCode(env, id, email);
    const delivery = await deliverCode(env, email, code);
    return json(Object.assign({ needsConfirmation: true, email: email, user: { id: id, email: email, verified: false } }, delivery));
  }

  if (path === "/confirm" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request." }, 400);
    const email = cleanEmail(body.email);
    const code = String(body.code || "").replace(/\D/g, "");
    if (!validEmail(email) || code.length !== 6) return json({ error: "Enter the 6-digit code from your email." }, 400);
    const row = await env.DB.prepare("SELECT user_id, code_hash, expires_at, attempts FROM email_codes WHERE email = ?").bind(email).first();
    if (!row) return json({ error: "No pending confirmation for this email. Please create an account again." }, 400);
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(email).run();
      return json({ error: "That code has expired. Tap Resend code to get a new one.", needsConfirmation: true, email: email }, 400);
    }
    if ((row.attempts || 0) >= 6) return json({ error: "Too many attempts. Tap Resend code to get a new one.", needsConfirmation: true, email: email }, 429);
    const hash = await sha256Hex("inkwell-verify:" + email + ":" + code);
    if (!sameHex(hash, row.code_hash)) {
      await env.DB.prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?").bind(email).run();
      return json({ error: "That code is not correct. Check the email and try again." }, 400);
    }
    const user = await env.DB.prepare("SELECT id, email FROM users WHERE email = ?").bind(email).first();
    if (!user) return json({ error: "Account not found. Please create an account again." }, 404);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET verified = 1 WHERE id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(email)
    ]);
    const token = await createSession(env, user.id);
    return json({ user: { id: user.id, email: user.email, verified: true }, token: token, verified: true });
  }

  if (path === "/resend" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request." }, 400);
    const email = cleanEmail(body.email);
    if (!validEmail(email)) return json({ error: "Please enter a valid email address." }, 400);
    const user = await env.DB.prepare("SELECT id, verified FROM users WHERE email = ?").bind(email).first();
    if (!user) return json({ error: "No account found with this email." }, 404);
    if (user.verified) return json({ error: "This email is already confirmed. You can sign in." }, 409);
    const prev = await env.DB.prepare("SELECT sent_at FROM email_codes WHERE email = ?").bind(email).first();
    if (prev && Date.now() - new Date(prev.sent_at).getTime() < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - new Date(prev.sent_at).getTime())) / 1000);
      return json({ error: "Please wait " + wait + "s before asking for another code." }, 429);
    }
    const code = await issueCode(env, user.id, email);
    const delivery = await deliverCode(env, email, code);
    return json(Object.assign({ needsConfirmation: true, email: email }, delivery));
  }

  if (path === "/signin" && method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request." }, 400);
    const email = cleanEmail(body.email);
    const password = body.password;
    if (!validEmail(email) || typeof password !== "string" || !password) {
      return json({ error: "Please enter your email and password." }, 400);
    }
    const user = await env.DB.prepare("SELECT id, email, password_hash, salt, verified FROM users WHERE email = ?").bind(email).first();
    if (!user) return json({ error: "No account found with this email. Please create an account first." }, 401);
    const hash = await hashPassword(password, user.salt);
    if (!sameHex(hash, user.password_hash)) return json({ error: "Incorrect password. Please try again." }, 401);
    if (!user.verified) {
      const code = await issueCode(env, user.id, user.email);
      const delivery = await deliverCode(env, user.email, code);
      return json(Object.assign({ needsConfirmation: true, email: user.email, user: { id: user.id, email: user.email, verified: false } }, delivery));
    }
    const token = await createSession(env, user.id);
    return json({ user: { id: user.id, email: user.email, verified: true }, token: token });
  }

  if (path === "/signout" && method === "POST") {
    const user = await getUser(request, env);
    if (user) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(user.tokenHash).run();
    return json({ ok: true });
  }

  if (path === "/me" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    return json({ user: { id: user.id, email: user.email, verified: !!user.verified } });
  }

  if (path === "/social" || path.startsWith("/social/")) {
    return await handleSocial(request, env, url, path, method);
  }

  if (path === "/password" && method === "POST") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    const body = await readJson(request);
    if (!body || !validPassword(body.password)) return json({ error: "Password must be at least 6 characters." }, 400);
    const salt = randomHex(16);
    const hash = await hashPassword(body.password, salt);
    await env.DB.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, user.id).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").bind(user.id, user.tokenHash).run();
    return json({ ok: true });
  }

  if (path === "/delete-account" && method === "POST") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM user_data WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM email_codes WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM social_profiles WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM friend_requests WHERE from_user = ? OR to_user = ?").bind(user.id, user.id),
      env.DB.prepare("DELETE FROM friendships WHERE a = ? OR b = ?").bind(user.id, user.id),
      env.DB.prepare("DELETE FROM messages WHERE from_user = ? OR to_user = ?").bind(user.id, user.id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id)
    ]);
    return json({ ok: true });
  }

  if (path === "/data" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    const row = await env.DB.prepare("SELECT data, updated_at FROM user_data WHERE user_id = ?").bind(user.id).first();
    let data = null;
    if (row) { try { data = JSON.parse(row.data); } catch (e) { data = null; } }
    return json({ data: data, updated_at: row ? row.updated_at : null });
  }

  if (path === "/data" && method === "PUT") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    const body = await readJson(request);
    if (!body || typeof body.data !== "object" || body.data === null) return json({ error: "Invalid data." }, 400);
    const text = JSON.stringify(body.data);
    if (text.length > MAX_DATA_BYTES) return json({ error: "Account data is too large to save." }, 413);
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at"
    ).bind(user.id, text, now).run();
    return json({ ok: true, updated_at: now });
  }

  if (path === "/directory" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    const res = await env.DB.prepare("SELECT user_id, data FROM user_data").all();
    const users = [];
    for (const row of (res.results || [])) {
      let d = null;
      try { d = JSON.parse(row.data); } catch (e) { continue; }
      if (!d || !d.account || !d.account.username) continue;
      if (d.account.private) continue;
      users.push({
        user_id: row.user_id,
        data: {
          account: {
            username: d.account.username,
            name: d.account.name || d.account.username,
            bio: d.account.bio || "",
            avatarStyle: d.account.avatarStyle || "sunset",
            joined: d.account.joined || null
          },
          sentRequests: Array.isArray(d.sentRequests) ? d.sentRequests : [],
          acceptedRequests: Array.isArray(d.acceptedRequests) ? d.acceptedRequests : []
        }
      });
    }
    return json({ users: users });
  }

  if (path === "/admin/users" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "Not signed in." }, 401);
    if (user.email !== ADMIN_EMAIL) return json({ error: "Not allowed." }, 403);
    const res = await env.DB.prepare("SELECT user_id, data, updated_at FROM user_data").all();
    const users = (res.results || []).map((row) => {
      let d = null;
      try { d = JSON.parse(row.data); } catch (e) { d = null; }
      return { user_id: row.user_id, data: d, updated_at: row.updated_at };
    });
    return json({ users: users });
  }

  if (path === "/social/lookup" && method === "GET") {
    const username = cleanUsername(url.searchParams.get("username") || url.searchParams.get("q") || "");
    if (!username) return json({ user: null });
    const target = await profileByName(env, username);
    if (!target) return json({ user: null });
    return json({ user: { username: target.username, name: target.name || target.username, userId: target.user_id } });
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/book-text") {
      try {
        return await handleBookText(request, env, url);
      } catch (e) {
        return new Response("Could not load this book right now.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      }
    }
    if (url.pathname === "/api/book-images") {
      try {
        return await handleBookImages(request, env, url);
      } catch (e) {
        return json({ images: [] }, 502);
      }
    }
    if (url.pathname === "/api/chat" && request.method === "POST") {
      try {
        return await handleChat(request, env);
      } catch (e) {
        return json({ error: "Chat is not available right now." }, 502);
      }
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        return json({ error: "Server error. Please try again in a moment." }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
