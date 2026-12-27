(function () {
  if (window.__notrans) window.__notrans.remove();
  const st = document.createElement('style');
  st.id = '__notrans';
  st.textContent = '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; } html body .bottom-nav > a, html body .bottom-nav > button, html body .bottom-nav .theme-nav-btn, html body .bottom-nav > a svg, html body .bottom-nav .theme-nav-btn svg, html body .bottom-nav .bottom-nav-pill, html body .btn-primary, html body .btn, html body .btn-ghost, html body .card, html body .card .cover, html body .card:hover, html body .chip, html body .see-all, html body .ls-pip, html body .genre-tile, html body .featured-cover:hover .cover, html body #notif-bell, html body #ai-chat-fab, html body .site-theme-panel, html body .theme-nav-btn, html body .fb-ideas li, html body .acct-genres .chip, html body .signup-art .signup-fan .cover { transition: none !important; animation: none !important; }';
  document.body.appendChild(st);
  window.__notrans = st;

  const stacks = {
    default: { display: '"Fraunces", Georgia, serif', ui: '"Inter", system-ui, sans-serif' },
    classic: { display: 'Georgia, serif', ui: 'system-ui, sans-serif' },
    clean: { display: '"Inter", system-ui, sans-serif', ui: '"Inter", system-ui, sans-serif' },
    mono: { display: 'ui-monospace, Consolas, monospace', ui: '"Inter", system-ui, sans-serif' }
  };

  const parseCol = (s) => {
    if (!s) return null;
    s = String(s).trim();
    if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    let m = s.match(/^rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    m = s.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/);
    if (m) return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: m[4] !== undefined ? +m[4] : 1 };
    m = s.match(/^ok(?:lab|lch)\(([\d.]+)[^/]*?(?:\/ ([\d.]+))?\)/);
    if (m) {
      const gray = 255 * Math.pow(Math.max(0, Math.min(1, +m[1])), 2.2);
      return { r: gray, g: gray, b: gray, a: m[2] !== undefined ? +m[2] : 1 };
    }
    if (s[0] === '#') {
      let h = s.slice(1);
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    return null;
  };

  const over = (t, b) => ({ r: t.a * t.r + (1 - t.a) * b.r, g: t.a * t.g + (1 - t.a) * b.g, b: t.a * t.b + (1 - t.a) * b.b, a: 1 });
  const gradCol = (s) => {
    if (!s || s === 'none') return null;
    const toks = s.match(/rgba?\([^)]*\)|color\(srgb [^)]*\)|ok(?:lab|lch)\([^)]*\)|#[0-9a-fA-F]{3,8}/g) || [];
    if (!toks.length) return null;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    toks.forEach((t) => {
      const c = parseCol(t);
      if (!c) return;
      r += c.r * c.a; g += c.g * c.a; b += c.b * c.a; a += c.a; n++;
    });
    if (!n || !a) return null;
    return { r: r / a, g: g / a, b: b / a, a: Math.min(1, (a / n) * 0.85) };
  };
  const layerOf = (cs) => {
    const bc = parseCol(cs.backgroundColor) || { r: 0, g: 0, b: 0, a: 0 };
    const gc = gradCol(cs.backgroundImage);
    if (!gc) return bc;
    if (bc.a >= 0.99) return bc;
    const A = gc.a + bc.a * (1 - gc.a);
    if (A <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    const ch = (g, c) => (g * gc.a + c * bc.a * (1 - gc.a)) / A;
    return { r: ch(gc.r, bc.r), g: ch(gc.g, bc.g), b: ch(gc.b, bc.b), a: A };
  };
  const beforeLayer = (el) => {
    const cs = getComputedStyle(el, '::before');
    if (!cs || cs.content === 'none' || cs.content === 'normal') return null;
    if (cs.position !== 'absolute' && cs.position !== 'fixed') return null;
    const op = Number(cs.opacity);
    if (op === 0) return null;
    const l = layerOf(cs);
    if (l.a <= 0) return null;
    return { r: l.r, g: l.g, b: l.b, a: l.a * (isNaN(op) ? 1 : op) };
  };

  const bgMemo = new Map();
  let canvas = { r: 255, g: 255, b: 255, a: 1 };
  const bgFor = (el) => {
    if (bgMemo.has(el)) return bgMemo.get(el);
    const cs = getComputedStyle(el);
    let lay = layerOf(cs);
    const bl = beforeLayer(el);
    if (bl) {
      const A = bl.a + lay.a * (1 - bl.a);
      if (A <= 0) lay = { r: 0, g: 0, b: 0, a: 0 };
      else {
        const ch = (t, b) => (t * bl.a + b * lay.a * (1 - bl.a)) / A;
        lay = { r: ch(bl.r, lay.r), g: ch(bl.g, lay.g), b: ch(bl.b, lay.b), a: A };
      }
    }
    const base = (el === document.body || el === document.documentElement) ? canvas : (el.parentElement ? bgFor(el.parentElement) : canvas);
    const res = over(lay, base);
    bgMemo.set(el, res);
    return res;
  };

  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const rgbStr = (c) => 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')';

  const pathOf = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    return s;
  };

  let els = [];
  const collect = () => {
    els = [];
    const seen = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || seen.has(el)) continue;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'OPTION' || el.closest('svg')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.right < 0 || r.left > (innerWidth + 50) || r.bottom < 0 || r.top > (innerHeight + 50)) continue;
      seen.add(el);
      els.push(el);
    }
    window.__mx.els = els;
    return els.length;
  };

  const apply = (theme, mode, font, size, dys) => {
    const b = document.body;
    b.dataset.siteTheme = theme;
    b.classList.toggle('site-dark', mode === 'dark');
    b.classList.toggle('site-text-large', size === 'large');
    b.classList.toggle('site-dyslexia', !!dys);
    b.classList.toggle('site-cards-glass', true);
    const st = b.style;
    const fstack = stacks[font] || stacks.default;
    st.setProperty('--font-display', fstack.display);
    st.setProperty('--font-ui', fstack.ui);
    canvas = mode === 'dark' ? { r: 18, g: 16, b: 24, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    bgMemo.clear();
  };

  const check = (opts) => {
    opts = opts || {};
    const limit = opts.limit || 40;
    bgMemo.clear();
    const bad = [];
    els.forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') return;
      const fg = parseCol(cs.color);
      if (!fg) return;
      const bg = bgFor(el);
      if (!bg || bg.a <= 0.02) return;
      const cr = ratio(fg, bg);
      if (cr < (opts.min || 4.5)) {
        bad.push({ sel: pathOf(el), txt: (el.textContent || '').trim().slice(0, 28), cr: +cr.toFixed(1), fg: rgbStr(fg), bg: rgbStr(bg), fs: cs.fontSize });
      }
    });
    bad.sort((a, b) => a.cr - b.cr);
    return { n: els.length, bad: bad.length, top: bad.slice(0, limit) };
  };

  const layout = () => {
    const winW = innerWidth;
    const docW = document.documentElement.scrollWidth;
    const offenders = [];
    document.querySelectorAll('#app *, .bottom-nav, .bottom-nav *, .site-header, .site-header *').forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      let p = el.parentElement, inScroller = false;
      while (p && p !== document.body) {
        const c = getComputedStyle(p);
        if (/(auto|scroll)/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 2) { inScroller = true; break; }
        p = p.parentElement;
      }
      if (inScroller) return;
      if (r.right > winW + 2 || r.left < -2) offenders.push(pathOf(el) + ' L' + Math.round(r.left) + ' R' + Math.round(r.right) + ' "' + (el.textContent || '').trim().slice(0, 16) + '"');
    });
    let nav = null;
    const bn = document.querySelector('.bottom-nav');
    if (bn && bn.getBoundingClientRect().width > 0) {
      const r = bn.getBoundingClientRect();
      const kids = Array.from(bn.querySelectorAll('a, button')).map((k) => k.getBoundingClientRect()).filter((k) => k.width > 0);
      const bad = kids.filter((k) => k.left < r.left - 1 || k.right > r.right + 1 || k.right > winW + 1);
      nav = { w: Math.round(r.width), l: Math.round(r.left), r: Math.round(r.right), items: kids.length, bad: bad.length, scroll: bn.scrollWidth > bn.clientWidth + 1 };
    }
    return { winW, docW, overflowX: docW > winW + 1, offenders: offenders.slice(0, 8), nav };
  };

  window.__mx = { apply, collect, check, layout, pathOf, els };
  return 'mx ready: ' + els.length;
})();
