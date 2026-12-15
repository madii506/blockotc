/* BLOCK core: API, formatting, the mark, live numbers, nav, reveals and smooth scroll. Shared by every page. */
(function () {
  'use strict';
  var B = window.B = {};
  B.cfg = window.BLOCK_CONFIG || {};
  B.rm = document.documentElement.classList.contains('rm');
  B.fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
  B.BNB = 'BNB';

  // ---------------------------------------------------------------- api
  B.api = function (a, params, ms) {
    var q = '/api/block?a=' + encodeURIComponent(a); if (params) Object.keys(params).forEach(function (k) { if (params[k] != null && params[k] !== '') q += '&' + k + '=' + encodeURIComponent(params[k]); });
    var ctl = 'AbortController' in window ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 20000) : 0;
    return fetch(q, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('error ' + r.status)); return j; }); });
  };
  B.post = function (a, body, ms) {
    var ctl = 'AbortController' in window ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 45000) : 0;
    return fetch('/api/block?a=' + a, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('error ' + r.status)); return j; }); });
  };

  // ---------------------------------------------------------------- formatting
  var SUB = '₀₁₂₃₄₅₆₇₈₉';
  B.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  B.num = function (n, d) { if (n == null || !isFinite(n)) return '—'; return Number(n).toLocaleString('en-US', { maximumFractionDigits: d == null ? 2 : d }); };
  B.int = function (n) { return n == null || !isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'); };
  B.usd = function (n, compact) { if (n == null || !isFinite(n)) return '—'; var a = Math.abs(n), s = n < 0 ? '−' : '';
    if (compact && a >= 1e9) return s + '$' + (a / 1e9).toFixed(a >= 1e11 ? 0 : a >= 1e10 ? 1 : 2) + 'B'; if (compact && a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2) + 'M'; if (compact && a >= 1e5) return s + '$' + Math.round(a / 1e3) + 'K'; if (compact && a >= 1e4) return s + '$' + (a / 1e3).toFixed(1) + 'K';
    if (a >= 1000) return s + '$' + Math.round(a).toLocaleString('en-US'); if (a >= 1) return s + '$' + a.toFixed(2); if (a === 0) return '$0'; return s + '$' + a.toPrecision(3); };
  B.price = function (n) { if (n == null || !isFinite(n) || n <= 0) return '—'; if (n >= 1000) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 }); if (n >= 1) return '$' + n.toFixed(2); if (n >= 0.01) return '$' + n.toFixed(4);
    var s = n.toFixed(20).split('.')[1], z = 0; while (s[z] === '0') z++; var sig = s.slice(z, z + 4).replace(/0+$/, '') || '0'; return z >= 4 ? '$0.0' + String(z).split('').map(function (d) { return SUB[+d]; }).join('') + sig : '$' + n.toPrecision(3); };
  B.pct = function (n, d) { if (n == null || !isFinite(n)) return '—'; var v = Number(n); return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 2 : d) + '%'; };
  B.bnb = function (n, d) { if (n == null || !isFinite(n)) return '—'; return Number(n).toLocaleString('en-US', { maximumFractionDigits: d == null ? 6 : d }) + ' BNB'; };
  B.short = function (a, n) { a = String(a || ''); n = n || 4; return a.length > n * 2 + 1 ? a.slice(0, n) + '…' + a.slice(-n) : a; };
  B.ago = function (ms) { if (!ms) return ''; var s = Math.max(0, (Date.now() - ms) / 1000); if (s < 60) return Math.round(s) + 's ago'; if (s < 3600) return Math.round(s / 60) + 'm ago'; if (s < 86400) return Math.round(s / 3600) + 'h ago'; return Math.round(s / 86400) + 'd ago'; };
  B.cls = function (n) { return n > 0 ? 'up' : n < 0 ? 'down' : ''; };
  B.amount = function (n) { if (n == null || !isFinite(n)) return '—'; var a = Math.abs(n); return a >= 1e6 ? Math.round(n).toLocaleString('en-US') : a >= 1 ? n.toLocaleString('en-US', { maximumFractionDigits: 4 }) : n.toLocaleString('en-US', { maximumSignificantDigits: 6 }); };

  // token picture: the bundled logo (path from the API) first, then the token's own image, then a letter tile
  B.logoKey = function (t) { var l = t && t.logo; return typeof l === 'string' && l.charAt(0) === '/' ? l : null; };
  // remote logos go through our own cached proxy (resized to 96 px webp, cached for a month at the edge)
  B.img = function (u) { u = String(u || ''); if (!u) return ''; if (u.charAt(0) === '/' || u.indexOf('data:') === 0) return u; if (!/^https:\/\//i.test(u)) return ''; return '/api/block?a=img&u=' + encodeURIComponent(u); };
  B.icon = function (t, size, eager) { size = size || 28; var k = B.logoKey(t), src = k ? k : B.img(t && (t.img || t.icon || t.logoURI)) || null, sym = String((t && (t.symbol || t.sym)) || '?').replace(/^\$/, '');
    if (!src) return '<span class="ph" style="width:' + size + 'px;height:' + size + 'px">' + B.esc(sym.slice(0, 2).toUpperCase()) + '</span>';
    return '<img src="' + B.esc(src) + '" alt="" width="' + size + '" height="' + size + '"' + (eager ? '' : ' loading="lazy"') + ' decoding="async" data-sym="' + B.esc(sym.slice(0, 2).toUpperCase()) + '">'; };
  document.addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'IMG' && t.hasAttribute('data-sym')) B.imgFail(t); }, true);
  B.imgFail = function (img) { var s = document.createElement('span'); s.className = 'ph'; s.style.width = img.width + 'px'; s.style.height = img.height + 'px'; s.textContent = img.getAttribute('data-sym') || '?'; if (img.parentNode) img.parentNode.replaceChild(s, img); };

  // ---------------------------------------------------------------- the mark (front-facing block, two halves, lit seam)
  var mid = 0;
  B.mark = function (glow) { var u = 'bk' + (++mid);
    return '<svg class="bm" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="' + u + 'lf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efefef"/><stop offset="1" stop-color="#c9c9c9"/></linearGradient><linearGradient id="' + u + 'df" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#727272"/><stop offset="1" stop-color="#454545"/></linearGradient>' +
      '<mask id="' + u + 'm" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><polyline points="23.50,63.80 23.50,37.80 40.50,37.80 40.50,12.80 38.94,2.60" fill="none" stroke="#000" stroke-width="3" stroke-linejoin="miter" stroke-linecap="square"/></mask></defs>' +
      '<g mask="url(#' + u + 'm)"><polygon class="h-lt" points="7.00,12.80 40.50,12.80 38.97,2.80 11.50,2.80" fill="#fff"/><polygon class="h-dt" points="40.50,12.80 57.00,12.80 52.50,2.80 38.97,2.80" fill="#959595"/><polygon class="h-lf" points="7.00,12.80 40.50,12.80 40.50,37.80 23.50,37.80 23.50,62.80 7.00,62.80" fill="url(#' + u + 'lf)"/><polygon class="h-df" points="40.50,12.80 57.00,12.80 57.00,62.80 23.50,62.80 23.50,37.80 40.50,37.80" fill="url(#' + u + 'df)"/></g>' +
      (glow === false ? '' : '<polyline class="seam" points="23.50,62.4 23.50,37.80 40.50,37.80 40.50,12.80" fill="none" stroke="#ffffff" stroke-width="0.96" stroke-linejoin="round" stroke-linecap="round"/>') + '</svg>'; };
  B.marks = function () { document.querySelectorAll('[data-mark]').forEach(function (el) { if (!el.firstChild) el.innerHTML = B.mark(el.getAttribute('data-mark') !== 'plain'); }); };

  // ---------------------------------------------------------------- toasts
  B.toast = function (msg, kind, ms) { var box = document.getElementById('toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toasts'; document.body.appendChild(box); }
    var t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg; box.appendChild(t); setTimeout(function () { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 400); }, ms || 4200); };
  B.copy = function (text, what) { var done = function () { B.toast((what || 'Copied') + '.', 'ok', 2200); };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, function () { fallback(); }); fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { B.toast('Copy failed. Select the text and copy it yourself.', 'err'); } ta.remove(); } };

  // ---------------------------------------------------------------- live numbers: block, BNB, gas, fee, ledger totals
  var bus = {}; B.on = function (ev, f) { (bus[ev] = bus[ev] || []).push(f); }; B.emit = function (ev, d) { (bus[ev] || []).forEach(function (f) { try { f(d); } catch (e) { console.error(e); } }); };
  B.state = { stats: null, block: null, bnbUsd: null };
  function setLive(k, v) { document.querySelectorAll('[data-live="' + k + '"]').forEach(function (el) { if (el.textContent !== v) { el.textContent = v; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } }); }
  B.setLive = setLive;
  function pollBlock() { if (document.hidden) return; B.api('block', null, 8000).then(function (j) { B.state.block = j.number; setLive('block', B.int(j.number)); B.emit('block', j.number); }).catch(function () {}); }
  function pollStats() { if (document.hidden && B.state.stats) return; B.api('stats', null, 15000).then(function (s) { B.state.stats = s;
      setLive('fee', s.feeBps ? (s.feeBps / 100).toFixed(2) + '%' : 'none'); if (s.chain && s.chain.explorer) B.explorer = s.chain.explorer;
      if (s.bnbUsd) { B.state.bnbUsd = s.bnbUsd; setLive('bnb', B.price(s.bnbUsd)); } if (s.gwei != null) setLive('gwei', (s.gwei < 1 ? s.gwei.toFixed(3) : s.gwei.toFixed(2)) + ' gwei');
      if (s.costs && s.costs.fill) setLive('fillCost', s.costs.fill.usd != null ? '≈ ' + B.usd(s.costs.fill.usd) : B.bnb(s.costs.fill.bnb, 6));
      setLive('trades', B.int(s.trades)); setLive('volume', B.usd(s.volumeUsd, true)); setLive('offers', s.storage ? B.int(s.openOffers) : 'closed');
      if (s.block && !B.state.block) { B.state.block = s.block; setLive('block', B.int(s.block)); }
      B.emit('stats', s); }).catch(function () {}); }
  B.startLive = function (opts) { opts = opts || {}; pollStats(); setInterval(pollStats, 30000); if (opts.block !== false) { pollBlock(); setInterval(pollBlock, 3000); } document.addEventListener('visibilitychange', function () { if (!document.hidden) { pollBlock(); } }); };

  // ---------------------------------------------------------------- nav
  B.nav = function () { var nav = document.getElementById('nav'); if (!nav) return; var last = 0;
    function onS() { var y = window.scrollY || 0; nav.classList.toggle('scrolled', y > 24); last = y; } onS(); window.addEventListener('scroll', onS, { passive: true });
    var menu = nav.querySelector('.menu'), sheet = document.getElementById('sheet');
    if (menu && sheet) { menu.addEventListener('click', function () { var o = menu.getAttribute('aria-expanded') === 'true'; menu.setAttribute('aria-expanded', String(!o)); sheet.hidden = o; });
      sheet.addEventListener('click', function (e) { if (e.target.closest('a')) { menu.setAttribute('aria-expanded', 'false'); sheet.hidden = true; } }); } };

  // ---------------------------------------------------------------- smooth scroll (Lenis on GSAP's ticker) and in-page links
  B.smooth = function () { if (B.rm || !window.Lenis) return null; var lenis = new Lenis({ duration: 1.15, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.3 });
    B.lenis = lenis; if (document.documentElement.classList.contains('gate-on')) { lenis.stop(); window.addEventListener('block:entering', function () { lenis.start(); }); }
    if (window.gsap) { lenis.on('scroll', function () { if (window.ScrollTrigger) ScrollTrigger.update(); }); gsap.ticker.add(function (t) { lenis.raf(t * 1000); }); gsap.ticker.lagSmoothing(0); } else { (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(0); }
    return lenis; };
  B.anchors = function () { document.addEventListener('click', function (e) { var a = e.target.closest('a[href^="#"]'); if (!a) return; var id = a.getAttribute('href'); if (id.length < 2) return; var el = document.querySelector(id); if (!el) return; e.preventDefault();
      if (B.lenis) B.lenis.scrollTo(el, { offset: id === '#top' ? 0 : -8, duration: 1.4 }); else el.scrollIntoView({ behavior: B.rm ? 'auto' : 'smooth' }); history.replaceState(null, '', id); }); };

  // ---------------------------------------------------------------- reveals, split words, count-ups, scramble, magnets
  B.reveals = function (root) { root = root || document; var els = root.querySelectorAll('[data-rv]:not(.vis), .bh:not(.in)'); if (!('IntersectionObserver' in window) || B.rm) { els.forEach(function (e) { e.classList.add(e.classList.contains('bh') ? 'in' : 'vis'); }); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { var t = en.target; var d = +(t.getAttribute('data-rv-d') || 0); setTimeout(function () { t.classList.add(t.classList.contains('bh') ? 'in' : 'vis'); }, d); io.unobserve(t); } }); }, { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });
    els.forEach(function (e) { io.observe(e); }); };
  B.splitWords = function (el) { if (el.dataset.split === '1') return; el.dataset.split = '1'; var html = el.innerHTML.trim(); el.innerHTML = html.split(/(\s+)/).map(function (w) { return /^\s+$/.test(w) ? w : '<span class="w"><span>' + w + '</span></span>'; }).join(''); };
  B.count = function (el, to, fmt, dur) { if (!el) return; fmt = fmt || B.int; if (B.rm || !window.gsap || !isFinite(to)) { el.textContent = fmt(to); return; } var o = { v: +(el.dataset.v || 0) }; el.dataset.v = to;
    gsap.to(o, { v: to, duration: dur || 1.1, ease: 'power3.out', onUpdate: function () { el.textContent = fmt(o.v); } }); };
  var GL = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789·:/'; B.scramble = function (el, text, dur) { if (!el) return; text = text == null ? el.textContent : text; if (B.rm) { el.textContent = text; return; } var n = text.length, t0 = performance.now(); dur = dur || 700;
    (function step(now) { var p = Math.min(1, (now - t0) / dur), k = Math.floor(p * n), s = text.slice(0, k); for (var i = k; i < n; i++) s += text[i] === ' ' ? ' ' : GL[(Math.random() * GL.length) | 0]; el.textContent = s; if (p < 1) requestAnimationFrame(step); else el.textContent = text; })(t0); };
  B.magnets = function () { if (!B.fine || B.rm) return; document.querySelectorAll('.btn-w,.magnet').forEach(function (b) { b.addEventListener('mousemove', function (e) { var r = b.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / r.width, y = (e.clientY - r.top - r.height / 2) / r.height; b.style.transform = 'translate(' + (x * 8) + 'px,' + (y * 6) + 'px)'; }); b.addEventListener('mouseleave', function () { b.style.transform = ''; }); }); };

  // cursor light + a small tilt on cards (fine pointers only)
  B.light = function (sel, tilt) { if (!B.fine || B.rm) return; document.querySelectorAll(sel).forEach(function (c) { if (c.dataset.lit) return; c.dataset.lit = '1'; c.classList.add('lit');
      c.addEventListener('pointermove', function (e) { var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        if (tilt) c.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * tilt).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * tilt).toFixed(2) + 'deg)'; });
      c.addEventListener('pointerleave', function () { c.style.transform = ''; }); }); };

  // base64url helpers for links, explorer links
  B.b64url = function (b64) { return String(b64).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  B.unb64url = function (s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return s; };
  B.explorer = 'https://bscscan.com';
  B.scan = function (k, kind) { return B.explorer + '/' + (kind || 'tx') + '/' + k; };
  B.utf8b64url = function (str) { var b = new TextEncoder().encode(str), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return B.b64url(btoa(s)); };
  B.unutf8b64url = function (s) { var bin = atob(B.unb64url(s)), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); };

  B.boot = function (opts) { var H = document.documentElement;
    if (H.classList.contains('gate-on')) { var gateOff = function () { if (window.BLOCK_GATE) return; var g = document.getElementById('gate'); if (g) g.remove(); H.classList.remove('gate-on'); try { sessionStorage.setItem('block:gate', '1'); } catch (e) {} window.dispatchEvent(new CustomEvent('block:entering')); window.dispatchEvent(new CustomEvent('block:entered')); };
      var gg = document.getElementById('gateGo'); if (gg) gg.addEventListener('click', gateOff); setTimeout(gateOff, 6000);
      var gm = document.querySelector('.gate-mark'); if (gm && !gm.firstChild) gm.innerHTML = B.mark(true); }
    B.marks(); B.nav(); B.smooth(); B.anchors(); B.reveals(); B.magnets(); B.startLive(opts);
    var c = B.cfg; document.querySelectorAll('[data-cfg-x]').forEach(function (a) { if (c.x) a.href = c.x; else a.hidden = true; }); };
})();
