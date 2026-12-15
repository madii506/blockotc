/* BLOCK home (BNB Chain): live wall, the impact meter, the pinned two-leg story, the order x-ray, ticket timers, the token universe, checks, costs, ledger and markets. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var G = window.gsap, ST = window.ScrollTrigger, RM = B.rm, DESK = innerWidth > 980;
  if (G && ST) G.registerPlugin(ST);
  var lc = function (x) { return String(x || '').toLowerCase(); };
  // the meter's coins, by symbol; their addresses come from the desk's own token list
  var METER = [['哈基米'], ['TST'], ['币安人生'], ['4'], ['龙虾'], ['TUT'], ['SIREN'], ['PALU']];
  var M = { wall: null, markets: null, impact: {}, prices: {}, uni: null };
  var when = function (el, fn, margin) { if (!el) return; if (!('IntersectionObserver' in window)) return fn(); var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: margin || '600px 0px' }); io.observe(el); };
  var price = function (a) { return M.prices[lc(a)]; };
  function sym(x) { var L = (M.uni && M.uni.tokens) || []; for (var i = 0; i < L.length; i++) if (L[i].sym === x) return L[i]; return null; }
  var uniP = B.api('universe', null, 25000).then(function (u) { M.uni = u; (u.tokens || []).forEach(function (t) { if (t.usd != null) M.prices[lc(t.addr)] = t.usd; }); if (u.chain && u.chain.explorer) B.explorer = u.chain.explorer;
    METER.forEach(function (m) { var t = sym(m[0]); m[1] = t ? t.addr : null; m[2] = t; }); return u; }).catch(function () { return null; });

  B.boot();
  $$('[data-words]').forEach(B.splitWords);

  // ---------------------------------------------------------------- hero copy enters as the intro opens (or when the block locks)
  var GATED = document.documentElement.classList.contains('gate-on'), HERO = ['.kick', '.lead', '.hero-in .cta .btn', '.hero-strip > div', '.wall'];
  function heroIn() {
    if (!G || RM) { if (G) G.set(HERO.concat('.h-hero .ln > span'), { opacity: 1, yPercent: 0 }); return; }
    var tl = G.timeline({ defaults: { ease: 'power4.out' } });
    tl.set('.kick', { opacity: 1 }).add(function () { B.scramble($('.kick'), $('.kick').textContent, 650); })
      .fromTo('.h-hero .ln > span', { yPercent: 110, rotate: 3 }, { yPercent: 0, rotate: 0, duration: 1.1, stagger: 0.09 }, 0.05)
      .fromTo('.lead', { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9 }, 0.35)
      .fromTo('.hero-in .cta .btn', { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.07, clearProps: 'transform' }, 0.45)
      .fromTo('.hero-strip > div', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.06 }, 0.55)
      .fromTo('.wall', { opacity: 0 }, { opacity: 1, duration: 1.4, ease: 'power2.out' }, 0.1);
  }
  if (G && !RM) { G.set(HERO, { opacity: 0 }); G.set('.h-hero .ln > span', { yPercent: 110 }); }
  var heroed = false, heroGo = function () { if (!heroed) { heroed = true; heroIn(); } };
  if (GATED) addEventListener('block:entering', function () { setTimeout(heroGo, 380); });
  else if (window.__blockLocked) heroGo(); else { addEventListener('block:locked', heroGo); setTimeout(heroGo, 3600); }
  addEventListener('block:entered', function () { if (ST) ST.refresh(); });

  // ---------------------------------------------------------------- the wall: real BNB Chain tokens, real 24h moves, drifting rows
  function tileHTML(t) { var ch = t.ch24; return '<div class="wt" data-a="' + lc(t.addr) + '">' + B.icon(t, 28) + '<b>' + B.esc(t.sym) + '</b><em class="' + B.cls(ch) + '">' + (ch == null ? '—' : B.pct(ch)) + '</em></div>'; }
  function buildWall(w) { var box = $('#wall'); if (!box || !w.tokens.length) return; var T = w.tokens, rows = innerWidth <= 980 ? 5 : 7, html = '';
    for (var r = 0; r < rows; r++) { var seq = []; for (var k = 0; k < T.length; k++) seq.push(T[(k * 3 + r * 7) % T.length]); html += '<div class="wrow">' + seq.concat(seq).map(tileHTML).join('') + '</div>'; }
    box.innerHTML = html; if (!G || RM) return;
    $$('.wrow', box).forEach(function (row, i) { var dir = i % 2 ? 1 : -1, dur = 90 + (i * 17) % 40; G.fromTo(row, { xPercent: dir > 0 ? -50 : 0 }, { xPercent: dir > 0 ? 0 : -50, duration: dur, ease: 'none', repeat: -1 }); });
    setInterval(function () { if (document.hidden) return; var all = $$('.wt', box), t = all[(Math.random() * all.length) | 0]; if (t) { t.classList.add('flash'); setTimeout(function () { t.classList.remove('flash'); }, 1400); } }, 900); }
  function paintWall(w) { w.tokens.forEach(function (t) { if (t.usd != null) M.prices[lc(t.addr)] = t.usd; $$('.wt[data-a="' + lc(t.addr) + '"] em').forEach(function (e) { e.className = B.cls(t.ch24); e.textContent = t.ch24 == null ? '—' : B.pct(t.ch24); }); });
    if (w.bnb && w.bnb.usd) { M.prices.bnb = w.bnb.usd; B.state.bnbUsd = w.bnb.usd; B.setLive('bnb', B.price(w.bnb.usd)); var ce = $('[data-live="bnbch"]'); if (ce && w.bnb.ch24 != null) { ce.className = B.cls(w.bnb.ch24); ce.textContent = B.pct(w.bnb.ch24); } }
    example(); }
  B.api('wall').then(function (w) { M.wall = w; buildWall(w); paintWall(w); }).catch(function () { $('.wall') && ($('.wall').style.display = 'none'); });
  setInterval(function () { if (!document.hidden) B.api('wall').then(function (w) { M.wall = w; paintWall(w); }).catch(function () {}); }, 60000);

  // ---------------------------------------------------------------- the chain rail
  (function () { var links = $$('.chain a'), fill = $('.chain-fill'), secs = links.map(function (a) { return document.querySelector(a.getAttribute('href')); }), rail = $('.chain'), wide = [$('#uniRows')].filter(Boolean);
    function on() { var y = innerHeight * 0.42, act = 0;
      if (rail && rail.getClientRects().length) { var rr = rail.getBoundingClientRect(); rail.classList.toggle('over', wide.some(function (w) { var r = w.getBoundingClientRect(); return r.top < rr.bottom && r.bottom > rr.top; })); } secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < y) act = i; }); links.forEach(function (a, i) { a.classList.toggle('on', i === act); a.classList.toggle('done', i < act); });
      if (fill) { var h = document.documentElement.scrollHeight - innerHeight, p = h > 0 ? (scrollY / h) : 0, ol = $('.chain ol'); fill.style.height = (p * (ol.offsetHeight - 12)) + 'px'; }
      $$('.links a[href^="#"]').forEach(function (a) { var s = document.querySelector(a.getAttribute('href')); a.classList.toggle('on', !!(s && s.getBoundingClientRect().top < y && s.getBoundingClientRect().bottom > y)); }); }
    addEventListener('scroll', on, { passive: true }); on(); })();

  // ---------------------------------------------------------------- 01 the impact meter (KyberSwap best route, live)
  var meter = { coin: 0, size: 3 };
  function meterChips() { $('#mCoins').innerHTML = METER.map(function (c, i) { return '<button class="chip' + (i === meter.coin ? ' on' : '') + '" data-i="' + i + '" role="tab"' + (c[2] || !M.uni ? '' : ' disabled') + '>' + B.icon(c[2] || { sym: c[0] }, 22) + B.esc(c[0]) + '</button>'; }).join(''); }
  meterChips(); uniP.then(meterChips);
  $$('#mSizes button').forEach(function (b) { b.classList.toggle('on', +b.dataset.s === meter.size); });
  $('#mBars').innerHTML = ['$1K', '$10K', '$50K', '$250K'].map(function (l, i) { return '<div class="bar" data-s="' + i + '"><span><b>' + l + '</b><em class="mono"></em></span><i></i></div>'; }).join('');
  function chart(imp) { var svg = $('#mChart'); if (!svg) return; var w = 320, h = 180, base = 46, drop = Math.min(96, 8 + Math.sqrt(Math.max(0, imp)) * 12.5), x0 = 206, bw = 20, pts = [];
    for (var i = 0; i <= 19; i++) { var x = i * 10, y = base + Math.sin(i * 1.7) * 3 + Math.cos(i * 0.9) * 2; pts.push(x + ',' + y.toFixed(1)); }
    svg.innerHTML = '<defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5c5c" stop-opacity=".22"/><stop offset="1" stop-color="#ff5c5c" stop-opacity="0"/></linearGradient></defs>' +
      [40, 80, 120, 160].map(function (y) { return '<line x1="0" x2="' + w + '" y1="' + y + '" y2="' + y + '" stroke="#16161a" stroke-width="1"/>'; }).join('') +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#8a8a8f" stroke-width="1.4"/>' +
      '<line x1="' + (x0 + bw / 2) + '" x2="' + (x0 + bw / 2) + '" y1="' + (base - 6) + '" y2="' + (base + drop + 10) + '" stroke="#ff5c5c" stroke-width="1.4"/>' +
      '<rect class="cnd" x="' + x0 + '" y="' + base + '" width="' + bw + '" height="' + drop + '" fill="#ff5c5c" rx="1.5"/>' +
      '<rect x="' + (x0 - 14) + '" y="' + (base + drop) + '" width="' + (w - x0 + 14) + '" height="' + (h - base - drop) + '" fill="url(#cg)"/>' +
      '<line x1="190" x2="' + w + '" y1="' + base + '" y2="' + base + '" stroke="#fff" stroke-width="1.6" stroke-dasharray="4 4"/>' +
      '<text x="' + (w - 8) + '" y="' + (base - 9) + '" fill="#fff" font-family="GeistMono" font-size="10" text-anchor="end">your price</text>' +
      '<text x="' + (x0 - 6) + '" y="' + (base + drop + 4) + '" fill="#ff5c5c" font-family="GeistMono" font-size="10" text-anchor="end">' + B.pct(-imp) + '</text>';
    if (G && !RM) { var c = svg.querySelector('.cnd'); G.fromTo(c, { attr: { height: 0 } }, { attr: { height: drop }, duration: 0.9, ease: 'power3.out' }); } }
  function paintMeter() { var c = METER[meter.coin], d = c[1] && M.impact[lc(c[1])]; if (!d) return; var row = d.sizes[meter.size] || {};
    $$('#mBars .bar').forEach(function (b, i) { var r = d.sizes[i] || {}, v = r.impactPct; b.classList.toggle('on', i === meter.size); b.querySelector('i').style.height = v == null ? '4%' : Math.max(5, Math.min(100, Math.sqrt(Math.max(0, v) / 60) * 100)) + '%'; b.querySelector('em').textContent = v == null ? '—' : v.toFixed(2) + '%'; });
    if (row.impactPct == null) { $('#mImp').textContent = '—'; $('#mRoute').textContent = row.error || 'no route at this size right now'; return; }
    B.count($('#mImp'), row.impactPct, function (v) { return v.toFixed(2) + '%'; }, 0.9);
    $('#mRoute').textContent = 'KyberSwap route: ' + ((row.route || []).join(', ') || '—');
    $('#mSell').textContent = B.usd(row.usd) + ' of ' + c[0]; $('#mPays').textContent = B.usd(row.poolUsd) + (row.outBnb != null ? ' · ' + B.bnb(row.outBnb, 2) : ''); $('#mLoss').textContent = B.usd(row.lossUsd);
    chart(row.impactPct); }
  function loadImpact(a) { var k = lc(a); if (M.impact[k]) return Promise.resolve(M.impact[k]); $('#meter').classList.add('loading');
    return B.api('impact', { addr: a }, 40000).then(function (d) { M.impact[k] = d; return d; }).finally(function () { $('#meter').classList.remove('loading'); }); }
  function selectCoin(i) { if (!METER[i][1]) return; meter.coin = i; $$('#mCoins .chip').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === i); }); loadImpact(METER[i][1]).then(paintMeter).catch(function (e) { $('#mImp').textContent = '—'; $('#mRoute').textContent = e.message; }); }
  $('#mCoins').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) selectCoin(+b.dataset.i); });
  $('#mSizes').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; meter.size = +b.dataset.s; $$('#mSizes button').forEach(function (x) { x.classList.toggle('on', x === b); }); paintMeter(); });
  $('#mBars').addEventListener('click', function (e) { var b = e.target.closest('.bar'); if (!b) return; meter.size = +b.dataset.s; $$('#mSizes button').forEach(function (x) { x.classList.toggle('on', +x.dataset.s === meter.size); }); paintMeter(); });
  when($('#pool'), function () { uniP.then(function () { var c = METER[0]; if (!c[1]) throw new Error('prices aren’t loading right now'); return loadImpact(c[1]); }).then(function (d) { paintMeter();
      var r = d.sizes[3]; if (r && r.impactPct != null) { var ll = $('#liveline'); ll.innerHTML = 'Right now, selling <b>' + B.usd(r.usd) + ' of ' + B.esc(METER[0][0]) + '</b>' + (d.token.mcap ? ', a ' + B.usd(d.token.mcap, true) + ' coin,' : '') + ' through KyberSwap’s best route costs <b>' + r.impactPct.toFixed(2) + '%</b>. That’s <b>' + B.usd(r.lossUsd) + '</b> gone before anyone else reacts.<em>quoted ' + B.ago(d.at) + ' · route ' + B.esc((r.route || []).join(', ')) + '</em>'; ll.hidden = false; }
    }).catch(function (e) { $('#mRoute').textContent = e.message; });
    B.api('pain', null, 60000).then(paintPain).catch(function () { $('#painList').innerHTML = '<li class="empty">KyberSwap isn’t answering right now. Try again in a minute.</li>'; }); });
  function paintPain(d) { var rows = d.rows.filter(function (r) { return r.impactPct != null; }).map(function (r) { return { r: r, v: Math.abs(r.impactPct) }; }).sort(function (a, b) { return b.v - a.v; }), max = Math.max.apply(null, rows.map(function (x) { return x.v; }).concat([1]));
    $('#painAt').textContent = 'quoted ' + B.ago(d.at);
    if (!rows.length) { $('#painList').innerHTML = '<li class="empty">No quotes came back just now.</li>'; return; }
    $('#painList').innerHTML = rows.map(function (x) { return '<li>' + B.icon(x.r, 22) + '<b>' + B.esc(x.r.sym) + '</b><span class="pb"><i data-w="' + (x.v / max * 100).toFixed(1) + '"></i></span><em>' + x.v.toFixed(2) + '%</em></li>'; }).join('');
    requestAnimationFrame(function () { $$('#painList i').forEach(function (i, k) { setTimeout(function () { i.style.width = i.dataset.w + '%'; }, 60 * k); }); }); }

  // ---------------------------------------------------------------- 02 the two-leg story (pinned on desktop)
  function example() { var hj = sym('哈基米'), bp = hj && price(hj.addr), np = price('bnb'); if (!(bp > 0 && np > 0)) return; var give = 9e6, v = give * bp, get = Math.round(v * 0.985 / np * 100) / 100;
    $('#exGive').textContent = B.int(give) + ' 哈基米'; $('#exGiveUsd').textContent = '≈ ' + B.usd(v) + ' at market'; $('#exGet').textContent = B.num(get, 2) + ' BNB'; $('#exGetUsd').textContent = '≈ ' + B.usd(get * np) + ' · 1.5% under market';
    var ts = sym('TST'), tl = sym('TSLAB'); if (ts && price(ts.addr)) $('[data-ex="mood"]').textContent = '≈ ' + B.usd(1e6 * price(ts.addr)); if (tl && price(tl.addr)) $('[data-ex="tsla"]').textContent = '≈ ' + B.usd(30 * price(tl.addr)); }
  uniP.then(function () { example(); var hj = sym('哈基米'); return B.api('anatomy', { give: hj ? hj.addr : '', get: 'BNB' }); }).then(function (a) { if (a && a.call) $('#exBytes').textContent = B.int(a.call.bytes); }).catch(function () {});
  (function story() { var steps = $$('#steps li'), A = $('#legA'), Bb = $('#legB'), frame = $('#txFrame'), sl = $('#seamline i'), link = $('#linkChip'), done = $('#settledTag'), flat = $('#flatChart');
    function setStep(i) { steps.forEach(function (s, k) { s.classList.toggle('on', k === i); s.classList.toggle('done', k < i); }); }
    if (!G || RM) { setStep(4); $('#sigA').textContent = 'signed'; $('#sigA').classList.add('ok'); $('#sigB').textContent = 'signed'; $('#sigB').classList.add('ok'); G && G.set([frame, done, flat], { opacity: 1 }); return; }
    var SP = DESK ? 1 : 0.5; G.set(A, { xPercent: -38 * SP, rotate: -4, opacity: 0.35 }); G.set(Bb, { xPercent: 38 * SP, rotate: 4, opacity: 0.35 });
    var tl = G.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
    tl.addLabel('s0', 0).to(A, { opacity: 1, xPercent: -26 * SP, rotate: -3, duration: 0.6 }, 0).to(Bb, { opacity: 1, xPercent: 26 * SP, rotate: 3, duration: 0.6 }, 0)
      .addLabel('s1', 1).to(frame, { opacity: 1, scale: 1, duration: 0.6 }, 1).to(A, { xPercent: -14 * SP, rotate: -1.5, duration: 0.6 }, 1).to(Bb, { xPercent: 14 * SP, rotate: 1.5, duration: 0.6 }, 1)
      .addLabel('s2', 2).add(function () { var s = $('#sigA'); var on = tl.time() >= 2; s.textContent = on ? 'signed · you' : 'unsigned'; s.classList.toggle('ok', on); }, 2.05).to(A, { xPercent: -8 * SP, rotate: 0, duration: 0.6 }, 2)
      .addLabel('s3', 3).to(link, { opacity: 1, y: -6, duration: 0.5 }, 3).to(link, { opacity: 0, y: -26, duration: 0.4 }, 3.65)
      .addLabel('s4', 4).add(function () { var s = $('#sigB'); var on = tl.time() >= 4; s.textContent = on ? 'signed · them' : 'unsigned'; s.classList.toggle('ok', on); }, 4.05)
      .to(A, { xPercent: 0, rotate: 0, duration: 0.35, ease: 'power4.in' }, 4.05).to(Bb, { xPercent: 0, rotate: 0, duration: 0.35, ease: 'power4.in' }, 4.05)
      .fromTo(sl, { opacity: 0, scaleY: 0.2 }, { opacity: 1, scaleY: 1, duration: 0.25, ease: 'power2.out' }, 4.4).to(sl, { opacity: 0.85, duration: 0.6 }, 4.65)
      .to(done, { opacity: 1, y: 0, duration: 0.45 }, 4.5).to(flat, { opacity: 1, duration: 0.5 }, 4.55).to({}, { duration: 0.4 });
    if (DESK && ST) { ST.create({ trigger: '#pinStage', start: 'top top', end: '+=' + Math.round(innerHeight * 3.2), pin: true, scrub: 0.6, anticipatePin: 1,
        onToggle: function (self) { $('.pin-prog').classList.toggle('act', self.isActive); }, onUpdate: function (self) { var t = self.progress * tl.duration(); tl.time(t); setStep(Math.min(4, Math.floor(t + 0.02))); $('#pinProg').style.transform = 'scaleX(' + self.progress + ')'; } }); setStep(0); tl.time(0.0001); }
    else { setStep(0); var k = 0, playing = false; when($('#stage'), function () { (function loop() { setStep(k); tl.tweenTo('s' + k, { duration: 1.1 }); k = (k + 1) % 5; setTimeout(loop, k === 0 ? 3600 : 2300); })(); }, '0px'); } })();

  // ---------------------------------------------------------------- 03 x-ray: a real, unsigned ticket, field by field
  var PAIRS = [['哈基米', 'BNB'], ['NVDAB', 'USDT'], ['TST', 'USDT'], ['BNB', 'TSLAB']];
  function addrOf(x) { if (x === 'BNB') return 'BNB'; var t = sym(x); return t ? t.addr : null; }
  function pairBtns() { $('#xPairs').innerHTML = PAIRS.map(function (p, i) { return '<button data-i="' + i + '"' + (i ? '' : ' class="on"') + '>' + B.icon(sym(p[0]) || { sym: p[0] }, 16) + p[0] + ' → ' + B.icon(sym(p[1]) || { sym: p[1] }, 16) + p[1] + '</button>'; }).join(''); }
  pairBtns(); uniP.then(pairBtns);
  function fields(a) { var o = a.order, tr = a.traits, g = a.give, w = a.get, sh = function (x) { return B.short(x, 6); }, wb = function (t) { return t.sym === 'BNB' ? ' (as WBNB)' : ''; };
    return [['Order', 'salt', sh(o.salt), 'Random, and it starts with BLOCK’s tag 0x424c4f434b, which is “BLOCK” in hex. The desk and the ledger only accept orders that carry it.'],
      ['Order', 'maker', sh(o.maker), 'The wallet that signs. The router checks the signature against this address and moves the maker’s leg out of it.'],
      ['Order', 'receiver', 'the maker', 'Zero, which means the maker’s own wallet receives the other leg. BLOCK refuses any other receiver.'],
      ['Order', 'makerAsset', g.sym + wb(g), g.sym === 'BNB' ? 'What the maker hands over. BNB travels as WBNB inside the router, and the taker can receive it as plain BNB.' : 'What the maker hands over: the token contract ' + sh(o.makerAsset) + '.'],
      ['Order', 'takerAsset', w.sym + wb(w), w.sym === 'BNB' ? 'What the taker hands over. The taker can pay in plain BNB, and the maker receives plain BNB.' : 'What the taker hands over: the token contract ' + sh(o.takerAsset) + '.'],
      ['Order', 'makingAmount', B.amount(g.amount) + ' ' + g.sym, 'The maker’s leg, counted in the token’s smallest units. About $100,000 at market in this example.'],
      ['Order', 'takingAmount', B.amount(w.amount) + ' ' + w.sym, 'The taker’s leg: 1.5% under market here, the price both sides agreed.'],
      ['Order', 'makerTraits', 'who · when · once', 'The rules in one number: the only wallet that may settle (…' + tr.allowedSender.slice(-8) + '), the expiry (' + new Date(tr.expiry * 1000).toUTCString().slice(5, 22) + ' UTC), a random one-time nonce, “settle whole, once”' + (tr.unwrapToBnb ? ' and “pay me in BNB”' : '') + '.'],
      ['Signature', 'EIP-712', 'the maker signs, free', 'One signature over all eight fields, the router’s address and BNB Chain’s id. Changing any of them breaks it.'],
      ['Router', 'fillOrder', a.call.selector + ' · ' + B.int(a.call.bytes) + ' bytes', 'The taker’s one transaction. The router checks the signature, the expiry, the allowed wallet and the one-time bit, then moves both legs, or reverts and moves nothing.']]; }
  function paintX(a) { var F = fields(a);
    $('#bricks').innerHTML = F.map(function (f, i) { var leg = /Amount$/.test(f[1]); return '<li class="brick' + (leg ? ' leg' : '') + '" data-p="' + B.esc(f[0]) + '"><span class="bi">' + String(i + 1).padStart(2, '0') + '</span><span class="bp">' + B.esc(f[0]) + '</span><span class="bn"><b>' + B.esc(f[1]) + '</b><span>' + B.esc(f[2]) + '</span></span><span class="bs"></span><p class="bx">' + B.esc(f[3]) + '</p></li>'; }).join('');
    B.count($('#xBytes'), a.call.bytes, B.int, 0.9); $('#xBytesBar').style.width = Math.min(100, a.call.bytes / 6).toFixed(1) + '%'; $('#xAccts').textContent = '3'; $('#xProgs').textContent = '8'; $('#xSigs').textContent = '2';
    if (G && !RM) G.fromTo('#bricks .brick', { y: 34, rotateX: -55, opacity: 0 }, { y: 0, rotateX: 0, opacity: 1, duration: 0.7, stagger: 0.055, ease: 'power3.out' }); }
  var xc = {};
  function loadX(i) { var p = PAIRS[i]; $$('#xPairs button').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === i); }); if (xc[i]) return paintX(xc[i]);
    uniP.then(function () { var g = addrOf(p[0]), t = addrOf(p[1]); if (!g || !t) throw new Error('prices aren’t loading right now'); return B.api('anatomy', { give: g, get: t }); }).then(function (a) { xc[i] = a; paintX(a); })
      .catch(function (e) { $('#bricks').innerHTML = '<li class="brick"><span class="bi">!</span><span class="bn"><b>Couldn’t build this one right now</b><span>' + B.esc(e.message) + '</span></span></li>'; }); }
  $('#xPairs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) loadX(+b.dataset.i); });
  $('#bricks').addEventListener('click', function (e) { var b = e.target.closest('.brick'); if (b) b.classList.toggle('open'); });
  when($('#xray'), function () { loadX(0); }, '300px');

  // ---------------------------------------------------------------- 04 the pool reprices every block, a ticket holds its price (live blocks)
  (function () { var from = null, bar = $('#tmBh .tm-bar i');
    B.on('block', function (n) { if (from == null) from = n; $('#tmBhFrom').textContent = B.int(from); $('#tmBhTo').textContent = 'block ' + B.int(n); $('#tmBhS').textContent = n > from ? '+' + B.int(n - from) + ' blocks since you looked' : 'moves every block';
      bar.style.transition = 'none'; bar.style.transform = 'scaleX(1)'; void bar.offsetWidth; bar.style.transition = 'transform 2.8s linear'; bar.style.transform = 'scaleX(0)'; });
    var slots = $$('#slots .slot'); when($('#slots'), function () { var plan = [2, 1, 2, 0, 0, 0, 0, 0]; slots.forEach(function (s, i) { setTimeout(function () { s.className = 'slot s' + plan[i]; }, 160 * i); });
      if (RM) return; var k = 0; setInterval(function () { if (document.hidden) return; var s = slots[k % 3]; if (s.classList.contains('s2')) { s.className = 'slot s3'; setTimeout(function () { s.className = 'slot s1'; }, 1600); } else if (s.classList.contains('s1')) s.className = 'slot s2'; k++; }, 2200); }, '100px'); })();

  // ---------------------------------------------------------------- 05 the universe: rows of real tokens, real logos, live prices
  function utHTML(t) { var ch = t.ch24; return '<a class="ut" data-a="' + lc(t.addr) + '" href="/desk?give=' + encodeURIComponent(t.addr) + '" title="' + B.esc(t.name || t.sym) + '">' + B.icon(t, 36) + '<div><b>' + B.esc(t.sym) + '</b><em>' + B.price(t.usd) + '</em></div><i class="' + B.cls(ch) + '">' + (ch == null ? '' : B.pct(ch, Math.abs(ch) >= 100 ? 0 : 1)) + '</i></a>'; }
  function uniBuild(u) { var box = $('#uniRows'); if (!box) return;
    var seen = {}, keep = function (x) { if (!x || !(x.usd > 0) || seen[lc(x.addr)]) return false; seen[lc(x.addr)] = 1; return true; }, T = u.tokens || [];
    var memes = T.filter(function (t) { return (t.kind === 'coin' || t.kind === 'major') && keep(t); }), st = T.filter(function (t) { return (t.kind === 'stock' || t.kind === 'etf') && keep(t); }), tg = ((M.markets && M.markets.trending) || []).filter(keep);
    var half = function (a, k) { var m = Math.ceil(a.length / 2); return k ? a.slice(m) : a.slice(0, m); };
    var rows = [memes, half(st, 0), tg, half(st, 1)].filter(function (r) { return r.length; });
    if (!rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = rows.map(function (r, i) { var one = r.map(utHTML).join(''), reps = Math.max(2, Math.ceil(innerWidth * 2 / Math.max(1, r.length * 180))); return '<div class="uni-row" data-i="' + i + '"><div class="uni-t" data-reps="' + reps + '">' + new Array(reps + 1).join(one) + '</div></div>'; }).join('');
    var counts = { memes: T.filter(function (t) { return t.kind === 'coin'; }).length, stocks: T.filter(function (t) { return t.kind === 'stock' || t.kind === 'etf'; }).length, trending: tg.length };
    when($('#uniN'), function () { $$('#uniN [data-n]').forEach(function (el) { B.count(el, counts[el.dataset.n] || 0, B.int, 1.4); }); }, '0px');
    if (!G || RM) return;
    var tws = $$('.uni-row', box).map(function (row, i) { var t = row.firstChild, reps = +t.dataset.reps, dir = i % 2 ? 1 : -1, w = t.scrollWidth / reps, dur = Math.max(30, w / (26 + (i % 3) * 8));
      var tw = G.fromTo(t, { xPercent: dir > 0 ? -100 / reps : 0 }, { xPercent: dir > 0 ? 0 : -100 / reps, duration: dur, ease: 'none', repeat: -1 });
      row.addEventListener('mouseenter', function () { row.dataset.hold = '1'; G.to(tw, { timeScale: 0, duration: 0.45, overwrite: true }); });
      row.addEventListener('mouseleave', function () { row.dataset.hold = ''; G.to(tw, { timeScale: 1, duration: 0.6, overwrite: true }); }); tw.row = row; return tw; });
    G.fromTo($$('.uni-row', box), { opacity: 0, x: function (i) { return i % 2 ? -60 : 60; } }, { opacity: 1, x: 0, duration: 1.2, stagger: 0.08, ease: 'power3.out', scrollTrigger: { trigger: box, start: 'top 92%', once: true } });
    if (ST) ST.create({ trigger: box, start: 'top bottom', end: 'bottom top', onToggle: function (self) { tws.forEach(function (tw) { tw.paused(!self.isActive); }); },
      onUpdate: function (self) { var v = Math.min(5, Math.abs(self.getVelocity()) / 320); if (v < 0.2) return; tws.forEach(function (tw) { if (tw.row.dataset.hold) return; G.to(tw, { timeScale: 1 + v, duration: 0.2, overwrite: true }); G.to(tw, { timeScale: 1, duration: 1.4, delay: 0.25 }); }); } }); }
  function uniPaint(u) { (u.tokens || []).forEach(function (t) { if (t.usd != null) M.prices[lc(t.addr)] = t.usd;
      $$('.ut[data-a="' + lc(t.addr) + '"]').forEach(function (a) { a.querySelector('em').textContent = B.price(t.usd); var i = a.querySelector('i'); i.className = B.cls(t.ch24); i.textContent = t.ch24 == null ? '' : B.pct(t.ch24, Math.abs(t.ch24) >= 100 ? 0 : 1); }); }); }
  var uniBuilt = false;
  function loadUni(fresh) { var pu = fresh ? B.api('universe', null, 25000).then(function (u) { M.uni = u; return u; }) : uniP; var pm = M.markets ? Promise.resolve(M.markets) : B.api('markets', null, 25000).then(function (mk) { M.markets = mk; return mk; }).catch(function () { return null; });
    return Promise.all([pu, pm]).then(function (x) { var u = x[0]; if (!u) throw new Error('no list'); (u.tokens || []).forEach(function (t) { if (t.usd != null) M.prices[lc(t.addr)] = t.usd; }); if (!uniBuilt) { uniBuilt = true; uniBuild(u); } else uniPaint(u); if (mkTab === 'traded' || mkQ) paintMk(); return u; })
      .catch(function () { var box = $('#uniRows'); if (box && !uniBuilt) box.innerHTML = '<p class="note" style="text-align:center;margin:0 auto">Prices aren’t answering right now. They’ll fill in on the next try.</p>'; }); }
  var uniOnce = function () { if (!uniOnce.d) { uniOnce.d = 1; loadUni(false); } }; when($('#assets'), uniOnce, '900px'); when($('#markets'), uniOnce, '900px'); setInterval(function () { if (!document.hidden && uniBuilt) loadUni(true); }, 120000);

  // ---------------------------------------------------------------- 10 markets: all, memecoins, stocks, trending, cash, plus search
  var mkTab = 'traded', mkAll = false, mkQ = '', mkHit = null, SHOW = 25;
  function uniT(f) { return ((M.uni && M.uni.tokens) || []).filter(f); }
  function mkList() { var mk = M.markets || {};
    if (mkQ) return mkSearch(mkQ);
    if (!M.uni && mkTab !== 'trending') return null;
    if (mkTab === 'traded') return uniT(function (t) { return t.usd != null; }).sort(function (a, b) { return (b.vol24 || 0) - (a.vol24 || 0); });
    if (mkTab === 'memes') return uniT(function (t) { return t.kind === 'coin'; });
    if (mkTab === 'stocks') return uniT(function (t) { return t.kind === 'stock' || t.kind === 'etf'; });
    if (mkTab === 'cash') return uniT(function (t) { return t.kind === 'cash' || lc(t.addr) === 'bnb'; });
    if (mkTab === 'trending') return M.markets ? (mk.trending || []) : null; return []; }
  function mkPool() { var pool = [], seen = {}; [uniT(function () { return true; }), (M.markets && M.markets.trending) || [], mkHit ? [mkHit] : []].forEach(function (a) { a.forEach(function (t) { if (t && t.addr && !seen[lc(t.addr)]) { seen[lc(t.addr)] = 1; pool.push(t); } }); }); return pool; }
  function mkSearch(q) { var l = q.toLowerCase(); return mkPool().filter(function (t) { return lc(t.addr) === l || String(t.sym || '').toLowerCase().indexOf(l) >= 0 || String(t.name || '').toLowerCase().indexOf(l) >= 0 || String(t.ticker || '').toLowerCase() === l; }); }
  function mkRow(t, i) { var ch = t.ch24, cash = t.kind === 'cash' || lc(t.addr) === 'bnb';
    return '<tr><td class="num">' + (i + 1) + '</td><td><div class="tk">' + B.icon(t, 30) + '<div><b>' + B.esc(t.sym) + '</b><span>' + B.esc(t.name || (t.dex ? t.dex + ' · ' + (t.quote || 'WBNB') : '')) + '</span></div></div></td><td>' + B.price(t.usd) + '</td><td class="' + B.cls(ch) + '">' + (ch == null ? '—' : B.pct(ch)) + '</td><td class="hm">' + (t.vol24 ? B.usd(t.vol24, true) : '—') + '</td><td class="hm">' + (t.liq ? B.usd(t.liq, true) : '—') + '</td><td class="hm">' + (t.mcap ? B.usd(t.mcap, true) : '—') + '</td><td><a class="go" href="/desk' + (cash ? '?get=' : '?give=') + encodeURIComponent(t.addr) + '">Trade</a></td></tr>'; }
  var EMPTY = function (msg) { return '<tr><td colspan="8" style="text-align:left;color:var(--dim);padding:22px 16px">' + msg + '</td></tr>'; };
  var ADDR = /^0x[0-9a-fA-F]{40}$/;
  function paintMk(animate) { var list = mkList(), body = $('#mk tbody'), more = $('#mkMore');
    if (list === null) { body.innerHTML = new Array(8).join('<tr class="skel"><td colspan="8"></td></tr>'); more.hidden = true; return; }
    if (!list.length) { body.innerHTML = EMPTY(mkQ ? (ADDR.test(mkQ) ? 'Looking up that token…' : 'No token matches “' + B.esc(mkQ) + '” in these lists. Paste its address to look it up.') : 'Nothing to show right now.'); more.hidden = true; if (mkQ && ADDR.test(mkQ)) mkLookup(mkQ); return; }
    var n = mkAll || mkQ ? list.length : Math.min(SHOW, list.length); body.innerHTML = list.slice(0, n).map(mkRow).join('');
    more.hidden = n >= list.length; more.textContent = 'Show all ' + list.length;
    var src = mkTab === 'trending' ? M.markets : M.uni; if (src) $('#mkAt').textContent = (mkTab === 'trending' ? 'GeckoTerminal' : 'CoinGecko prices') + ' · ' + (Date.now() - src.at < 20000 ? 'just now' : B.ago(src.at));
    if (animate && G && !RM) G.fromTo($$('#mk tbody tr').slice(0, 14), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.025, ease: 'power2.out' }); }
  function mkLookup(a) { B.api('token', { addr: a }, 15000).then(function (t) { if (mkQ !== a) return; mkHit = t; paintMk(true); }).catch(function (e) { if (mkQ !== a) return; $('#mk tbody').innerHTML = EMPTY(B.esc(e.message || 'That isn’t a token on BNB Chain.')); }); }
  $('#mk tbody').innerHTML = new Array(8).join('<tr class="skel"><td colspan="8"></td></tr>');
  $('#mkTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; mkTab = b.dataset.t; mkAll = false; $$('#mkTabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); if (mkQ) { mkQ = ''; $('#mkQ').value = ''; } paintMk(true); });
  $('#mkMore').addEventListener('click', function () { mkAll = true; paintMk(); });
  $('#mk tbody').addEventListener('click', function (e) { if (e.target.closest('a')) return; var tr = e.target.closest('tr'), a = tr && tr.querySelector('a.go'); if (a) location.href = a.href; });
  var qT = null; $('#mkQ').addEventListener('input', function (e) { clearTimeout(qT); var v = e.target.value.trim(); qT = setTimeout(function () { mkQ = v; paintMk(true); }, 160); });
  function loadMarkets() { return B.api('markets', null, 25000).then(function (mk) { M.markets = mk; [mk.bnb].concat(mk.cash, mk.majors, mk.memes, mk.stocks, mk.trending || []).forEach(function (t) { if (t && t.usd != null) M.prices[lc(t.addr)] = t.usd; }); paintMk(); example(); calcPaint(); })
    .catch(function () { if (!M.uni) $('#mk tbody').innerHTML = EMPTY('Prices aren’t loading right now. Refresh in a minute.'); }); }
  var mkOnce = function () { if (!mkOnce.d) { mkOnce.d = 1; loadMarkets(); uniP.then(function () { paintMk(); }); } }; when($('#assets'), mkOnce, '900px'); when($('#markets'), mkOnce, '900px'); when($('#cost'), mkOnce, '900px'); setInterval(function () { if (!document.hidden && M.markets) loadMarkets(); }, 90000);

  // ---------------------------------------------------------------- 06 checks tick, three tokens read live
  when($('#checks'), function () { $$('#checks li').forEach(function (li, i) { setTimeout(function () { li.classList.add('ok'); }, 220 + i * 140); }); }, '-120px');
  when($('#probe'), function () { uniP.then(function () { $$('#probe .probe-r').forEach(function (r) { var t0 = sym(r.dataset.sym), out = r.querySelector('span.mono'); if (!t0) { out.textContent = 'couldn’t read it right now'; return; }
      B.api('token', { addr: t0.addr }).then(function (t) { var stock = t.kind === 'stock' || t.kind === 'etf', thin = t.liq != null && t.liq < 20000, tags = [];
        tags.push('<span class="t">BEP-20 · ' + t.dec + ' decimals</span>'); tags.push('<span class="t' + (stock ? ' w' : '') + '">' + (stock ? 'bStock · issuer can pause' : t.kind === 'coin' ? 'memecoin' : 'major') + '</span>');
        if (t.usd != null) tags.push('<span class="t">' + B.price(t.usd) + '</span>'); if (t.liq) tags.push('<span class="t' + (thin ? ' w' : '') + '">pools ' + B.usd(t.liq, true) + (thin ? ', thin' : '') + '</span>');
        tags.push('<span class="t" style="border-color:rgba(61,220,132,.35);color:var(--up)">on the desk’s list</span>'); out.innerHTML = tags.join(''); }).catch(function () { out.textContent = 'couldn’t read it right now'; }); }); }); }, '200px');

  // ---------------------------------------------------------------- 08 costs: gas on BNB Chain vs a live pool quote
  var calc = { coin: 0, usd: 50000 }, cT = null;
  function costChips() { $('#cCoins').innerHTML = METER.map(function (c, i) { return '<button class="chip' + (i === calc.coin ? ' on' : '') + '" data-i="' + i + '"' + (c[2] || !M.uni ? '' : ' disabled') + '>' + B.icon(c[2] || { sym: c[0] }, 18) + B.esc(c[0]) + '</button>'; }).join(''); }
  costChips(); uniP.then(costChips);
  var sz = $('#cSize'); function sizeOf(v) { var x = Math.pow(10, 3 + (v / 100) * 3), m = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x / m) * m; } // $1K .. $1M on a log scale, two significant digits
  function calcPaint() { var s = B.state.stats; calc.usd = sizeOf(+sz.value); sz.style.setProperty('--p', sz.value + '%'); $('#cSizeV').textContent = B.usd(calc.usd);
    if (!s || !s.costs) return; var c = s.costs, f = function (bnb, usd) { return B.bnb(bnb, 7) + '<em>' + (usd != null ? B.usd(usd) : '—') + '</em>'; };
    $('#bFeeRate').textContent = ''; $('#bFee').innerHTML = 'none'; $('#bNet').innerHTML = 'free'; $('#bPrio').innerHTML = f(c.approve.bnb * 2, c.approve.usd != null ? c.approve.usd * 2 : null); $('#bAta').innerHTML = f(c.fill.bnb, c.fill.usd);
    var tot = c.fill.usd != null && c.approve.usd != null ? c.fill.usd + 2 * c.approve.usd : null; $('#bTotal').textContent = tot != null ? B.usd(tot) : B.bnb(c.fill.bnb + 2 * c.approve.bnb, 7); }
  function calcPool() { var c = METER[calc.coin]; if (!c[1]) return; $('#pNote').textContent = 'Asking KyberSwap…'; B.api('poolcheck', { addr: c[1], usd: calc.usd }, 25000).then(function (q) { $('#pImp').textContent = q.impactPct != null ? q.impactPct.toFixed(2) + '%' : '—'; $('#pLoss').textContent = B.usd(q.lossUsd); $('#pRoute').textContent = (q.dexes || []).join(', ') || '—'; $('#pTotal').textContent = B.usd(q.lossUsd); $('#pNote').textContent = 'Selling ' + B.usd(calc.usd) + ' of ' + c[0] + ' via KyberSwap’s best route, quoted just now.'; })
    .catch(function (e) { $('#pImp').textContent = '—'; $('#pLoss').textContent = '—'; $('#pTotal').textContent = '—'; $('#pNote').textContent = e.message; }); }
  sz.addEventListener('input', function () { calcPaint(); clearTimeout(cT); cT = setTimeout(calcPool, 380); });
  $('#cCoins').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b || b.disabled) return; calc.coin = +b.dataset.i; $$('#cCoins .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); calcPool(); });
  B.on('stats', calcPaint); when($('#cost'), function () { calcPaint(); uniP.then(calcPool); }, '300px');

  // ---------------------------------------------------------------- 09 ledger: fills checked from their receipts, big pool sells
  B.on('stats', function (s) { if (s.router) { var u = B.scan(s.router, 'address'); $('#tagLink').href = u; $('#tagLink').textContent = B.short(s.router, 6); $('#tagLink2').href = u; } });
  function paintSettled(d) { var L = d.trades || []; if (!L.length) { $('#settledList').innerHTML = '<li class="empty">' + (d.storage === false ? 'The ledger switches on with the desk’s storage. Every fill is still on BscScan under the router.' : 'No block trades yet. The first one appears here as soon as its receipt is checked.') + '</li>'; return; }
    $('#settledList').innerHTML = L.slice(0, 30).map(function (t) { return '<li>' + B.icon(t.give, 28) + '<div><b>' + B.amount(t.give.amount) + ' ' + B.esc(t.give.sym) + ' ⇄ ' + B.amount(t.get.amount) + ' ' + B.esc(t.get.sym) + '</b><span class="fm">' + B.short(t.maker) + ' · ' + B.short(t.taker) + ' · block ' + B.int(t.block) + '</span></div><div class="fr">' + B.usd(t.usd, true) + '<a href="' + B.scan(t.tx) + '" target="_blank" rel="noopener">' + (t.at ? B.ago(t.at) : 'tx') + ' ↗</a></div></li>'; }).join(''); }
  function paintDumps(d) { var L = (d.dumps || []).slice(0, 24); if (!L.length) { $('#dumpList').innerHTML = '<li class="empty">No sells over $1,000 in the trending pools just now.</li>'; return; }
    $('#dumpList').innerHTML = L.map(function (x) { var t = M.prices && sym(x.sym); return '<li>' + B.icon(t || { sym: x.sym }, 28) + '<div><b>' + B.esc(x.sym) + ' <span class="down" style="font-weight:500">sold $' + B.int(x.usd) + '</span></b><span class="fm">' + (x.ofPool != null ? (x.ofPool * 100).toFixed(2) + '% of the pool · ' : '') + B.esc(x.dex) + ' · ' + B.short(x.wallet) + '</span></div><div class="fr">' + B.ago(x.at) + (x.tx ? '<a href="' + B.scan(x.tx) + '" target="_blank" rel="noopener">tx ↗</a>' : '') + '</div></li>'; }).join(''); }
  when($('#ledger'), function () { B.api('settled', null, 30000).then(paintSettled).catch(function () { $('#settledList').innerHTML = '<li class="empty">BNB Chain is busy. The list will fill in on the next try.</li>'; });
    B.api('dumps', null, 40000).then(paintDumps).catch(function () { $('#dumpList').innerHTML = '<li class="empty">GeckoTerminal isn’t answering right now.</li>'; });
    setInterval(function () { if (!document.hidden) B.api('settled').then(paintSettled).catch(function () {}); }, 30000); }, '400px');

  // ---------------------------------------------------------------- 11 coin
  (function () { var c = B.cfg; if (c.ca) { $('#caText').textContent = c.ca; $('#caCopy').hidden = false; $('#caCopy').onclick = function () { B.copy(c.ca, 'Address copied'); }; }
    if (c.x) $('#xLink').href = c.x; else $('#xLink').hidden = true; if (c.buy) { $('#buyLink').href = c.buy; $('#buyLink').hidden = false; } if (c.chart) { $('#chartLink').href = c.chart; $('#chartLink').hidden = false; } })();

  // ---------------------------------------------------------------- motion: section parallax, compare sweep, close
  if (G && ST && !RM) {
    $$('.h2 .w > span').length && $$('.blk .h2[data-words]').forEach(function (h) { ST.create({ trigger: h, start: 'top 86%', once: true, onEnter: function () { G.fromTo(h.querySelectorAll('.w > span'), { yPercent: 105 }, { yPercent: 0, duration: 0.9, stagger: 0.04, ease: 'power4.out' }); } }); G.set(h.querySelectorAll('.w > span'), { yPercent: 105 }); });
    $$('.meter,.pain,.math,.timers,.rules,.calc,.bill,.feed,.mk-wrap,.coin,.cmp-wrap,.xr,.swapcard,.three .card,.tiles,.faq details').forEach(function (el) { G.fromTo(el, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }); });
    G.fromTo('#cmp tbody tr', { opacity: 0, x: -14 }, { opacity: 1, x: 0, duration: 0.6, stagger: 0.07, ease: 'power3.out', scrollTrigger: { trigger: '#cmp', start: 'top 80%', once: true } });
    G.fromTo('.close-mark', { scale: 0.6, rotate: -14, opacity: 0 }, { scale: 1, rotate: 0, opacity: 1, duration: 1.2, ease: 'elastic.out(1,.6)', scrollTrigger: { trigger: '.close', start: 'top 70%', once: true } });
    G.fromTo('.h-close > span', { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, stagger: 0.12, ease: 'power4.out', scrollTrigger: { trigger: '.close', start: 'top 70%', once: true } });
    G.to('.hero-in', { yPercent: -18, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
    $$('.blk .p, .blk .liveline, .blk .note, .facts li, .steps li h3').forEach(function (el) { G.fromTo(el, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true } }); });
    G.fromTo('.uni-n > div', { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.08, ease: 'power3.out', scrollTrigger: { trigger: '#uniN', start: 'top 90%', once: true } });
    G.fromTo('.tiles .tile', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.07, ease: 'power3.out', scrollTrigger: { trigger: '.tiles', start: 'top 90%', once: true } });
    addEventListener('load', function () { ST.refresh(); });
  }
  B.light('.three .card', 5);
  B.light('.tile, .swapcard, .meter, .pain, .math, .timer, .rule-g, .probe, .bill-col, .feed, .xr-stat, .calc, .coin, .uni-n > div', 0);
})();
