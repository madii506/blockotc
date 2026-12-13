/* BLOCK home: live wall, the impact meter, the pinned two-leg story, the x-ray, nonce timers, lanes, checks, costs, ledger and markets. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var G = window.gsap, ST = window.ScrollTrigger, RM = B.rm, DESK = innerWidth > 980;
  if (G && ST) G.registerPlugin(ST);
  var SOL = B.SOL, BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  var METER = [['BONK', BONK], ['WIF', 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'], ['POPCAT', '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr'], ['PENGU', '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv'], ['Fartcoin', '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump'], ['MOODENG', 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY'], ['GOAT', 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump'], ['USELESS', 'Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk']];
  var M = { wall: null, markets: null, impact: {}, prices: {} };
  var when = function (el, fn, margin) { if (!el) return; if (!('IntersectionObserver' in window)) return fn(); var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: margin || '600px 0px' }); io.observe(el); };
  var price = function (mint) { return M.prices[mint]; };

  B.boot();
  $$('[data-words]').forEach(B.splitWords);

  // ---------------------------------------------------------------- hero copy enters when the block locks
  function heroIn() { var long = document.documentElement.classList.contains('intro-long');
    if (!G || RM) { if (G) G.set(['.kick', '.lead', '.hero-in .cta .btn', '.hero-in .foot', '.hero-strip > div', '.wall', '.h-hero .ln > span'], { opacity: 1, yPercent: 0 }); return; }
    var tl = G.timeline({ defaults: { ease: 'power4.out' } });
    tl.set('.kick', { opacity: 1 }).add(function () { B.scramble($('.kick'), $('.kick').textContent, 650); })
      .fromTo('.h-hero .ln > span', { yPercent: 110, rotate: 3 }, { yPercent: 0, rotate: 0, duration: 1.1, stagger: 0.09 }, 0.05)
      .fromTo('.lead', { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9 }, 0.35)
      .fromTo('.hero-in .cta .btn', { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.07, clearProps: 'transform' }, 0.45)
      .fromTo('.hero-in .foot', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 0.6)
      .fromTo('.hero-strip > div', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.06 }, 0.55)
      .fromTo('.wall', { opacity: 0 }, { opacity: 1, duration: long ? 1.8 : 1, ease: 'power2.out' }, 0);
  }
  if (G && !RM) { G.set(['.kick', '.lead', '.hero-in .cta .btn', '.hero-in .foot', '.hero-strip > div', '.wall'], { opacity: 0 }); G.set('.h-hero .ln > span', { yPercent: 110 }); }
  if (window.__blockLocked) heroIn(); else { var once = false; addEventListener('block:locked', function () { if (!once) { once = true; heroIn(); } }); setTimeout(function () { if (!once) { once = true; heroIn(); } }, 3600); }

  // ---------------------------------------------------------------- the wall: real tokens, real 24h moves, drifting rows
  function tileHTML(t) { var ch = t.ch24; return '<div class="wt" data-mint="' + t.mint + '">' + B.icon({ logo: t.logo, symbol: t.sym, icon: t.icon, mint: t.mint }, 28) + '<b>' + B.esc(t.sym) + '</b><em class="' + B.cls(ch) + '">' + (ch == null ? '—' : B.pct(ch)) + '</em></div>'; }
  function buildWall(w) { var box = $('#wall'); if (!box || !w.tokens.length) return; var T = w.tokens, rows = innerWidth <= 980 ? 5 : 7, html = '';
    for (var r = 0; r < rows; r++) { var seq = []; for (var k = 0; k < T.length; k++) seq.push(T[(k * 3 + r * 7) % T.length]); html += '<div class="wrow">' + seq.concat(seq).map(tileHTML).join('') + '</div>'; }
    box.innerHTML = html; if (!G || RM) return;
    $$('.wrow', box).forEach(function (row, i) { var dir = i % 2 ? 1 : -1, dur = 90 + (i * 17) % 40; G.fromTo(row, { xPercent: dir > 0 ? -50 : 0 }, { xPercent: dir > 0 ? 0 : -50, duration: dur, ease: 'none', repeat: -1 }); });
    setInterval(function () { if (document.hidden) return; var all = $$('.wt', box), t = all[(Math.random() * all.length) | 0]; if (t) { t.classList.add('flash'); setTimeout(function () { t.classList.remove('flash'); }, 1400); } }, 900); }
  function paintWall(w) { w.tokens.forEach(function (t) { M.prices[t.mint] = t.usd; $$('.wt[data-mint="' + t.mint + '"] em').forEach(function (e) { e.className = B.cls(t.ch24); e.textContent = t.ch24 == null ? '—' : B.pct(t.ch24); }); });
    if (w.sol && w.sol.usd) { M.prices[SOL] = w.sol.usd; B.state.solUsd = w.sol.usd; B.setLive('sol', B.price(w.sol.usd)); var ce = $('[data-live="solch"]'); if (ce && w.sol.ch24 != null) { ce.className = B.cls(w.sol.ch24); ce.textContent = B.pct(w.sol.ch24); } }
    example(); }
  B.api('wall').then(function (w) { M.wall = w; buildWall(w); paintWall(w); }).catch(function () { $('.wall') && ($('.wall').style.display = 'none'); });
  setInterval(function () { if (!document.hidden) B.api('wall').then(function (w) { M.wall = w; paintWall(w); }).catch(function () {}); }, 60000);

  // ---------------------------------------------------------------- the chain rail
  (function () { var links = $$('.chain a'), fill = $('.chain-fill'), secs = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
    function on() { var y = innerHeight * 0.42, act = 0; secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < y) act = i; }); links.forEach(function (a, i) { a.classList.toggle('on', i === act); a.classList.toggle('done', i < act); });
      if (fill) { var h = document.documentElement.scrollHeight - innerHeight, p = h > 0 ? (scrollY / h) : 0, ol = $('.chain ol'); fill.style.height = (p * (ol.offsetHeight - 12)) + 'px'; }
      $$('.links a[href^="#"]').forEach(function (a) { var s = document.querySelector(a.getAttribute('href')); a.classList.toggle('on', !!(s && s.getBoundingClientRect().top < y && s.getBoundingClientRect().bottom > y)); }); }
    addEventListener('scroll', on, { passive: true }); on(); })();

  // ---------------------------------------------------------------- 01 the impact meter
  var meter = { coin: 0, size: 3 };
  $('#mCoins').innerHTML = METER.map(function (c, i) { return '<button class="chip' + (i === meter.coin ? ' on' : '') + '" data-i="' + i + '" role="tab">' + B.icon({ symbol: c[0], mint: c[1] }, 22) + B.esc(c[0]) + '</button>'; }).join('');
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
  function paintMeter() { var c = METER[meter.coin], d = M.impact[c[1]]; if (!d) return; var row = d.sizes[meter.size] || {};
    $$('#mBars .bar').forEach(function (b, i) { var r = d.sizes[i] || {}, v = r.impactPct; b.classList.toggle('on', i === meter.size); b.querySelector('i').style.height = v == null ? '4%' : Math.max(5, Math.min(100, Math.sqrt(v / 60) * 100)) + '%'; b.querySelector('em').textContent = v == null ? '—' : v.toFixed(2) + '%'; });
    if (row.impactPct == null) { $('#mImp').textContent = '—'; $('#mRoute').textContent = row.error || 'no route at this size right now'; return; }
    B.count($('#mImp'), row.impactPct, function (v) { return v.toFixed(2) + '%'; }, 0.9);
    $('#mRoute').textContent = 'route: ' + (row.route || []).join(' → ');
    $('#mSell').textContent = B.usd(row.usd) + ' of ' + c[0]; $('#mPays').textContent = B.usd(row.poolUsd); $('#mLoss').textContent = B.usd(row.lossUsd);
    chart(row.impactPct); }
  function loadImpact(mint) { if (M.impact[mint]) return Promise.resolve(M.impact[mint]); $('#meter').classList.add('loading');
    return B.api('impact', { mint: mint }, 30000).then(function (d) { M.impact[mint] = d; return d; }).finally(function () { $('#meter').classList.remove('loading'); }); }
  function selectCoin(i) { meter.coin = i; $$('#mCoins .chip').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === i); }); loadImpact(METER[i][1]).then(paintMeter).catch(function (e) { $('#mImp').textContent = '—'; $('#mRoute').textContent = e.message; }); }
  $('#mCoins').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) selectCoin(+b.dataset.i); });
  $('#mSizes').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; meter.size = +b.dataset.s; $$('#mSizes button').forEach(function (x) { x.classList.toggle('on', x === b); }); paintMeter(); });
  $('#mBars').addEventListener('click', function (e) { var b = e.target.closest('.bar'); if (!b) return; meter.size = +b.dataset.s; $$('#mSizes button').forEach(function (x) { x.classList.toggle('on', +x.dataset.s === meter.size); }); paintMeter(); });
  when($('#pool'), function () { loadImpact(BONK).then(function (d) { paintMeter();
      var r = d.sizes[3]; if (r && r.impactPct != null) { var ll = $('#liveline'); ll.innerHTML = 'Right now, selling <b>' + B.usd(r.usd) + ' of BONK</b>' + (d.token.mcap ? ', a ' + B.usd(d.token.mcap, true) + ' coin,' : '') + ' through Jupiter’s best route costs <b>' + r.impactPct.toFixed(2) + '%</b> in price impact. That’s <b>' + B.usd(r.lossUsd) + '</b> gone before anyone else reacts.<em>quoted ' + B.ago(d.at) + ' · route ' + B.esc((r.route || []).join(' → ')) + '</em>'; ll.hidden = false; }
    }).catch(function (e) { $('#mRoute').textContent = e.message; });
    B.api('pain', null, 40000).then(paintPain).catch(function () { $('#painList').innerHTML = '<li class="empty">Jupiter isn’t answering right now. Try again in a minute.</li>'; }); });
  function paintPain(d) { var rows = d.rows.filter(function (r) { return r.impactPct != null; }), max = Math.max.apply(null, rows.map(function (r) { return r.impactPct; }).concat([1]));
    $('#painAt').textContent = 'quoted ' + B.ago(d.at);
    $('#painList').innerHTML = rows.map(function (r) { return '<li>' + B.icon({ logo: r.logo, symbol: r.symbol, icon: r.icon, mint: r.mint }, 22) + '<b>' + B.esc(r.symbol) + '</b><span class="pb"><i data-w="' + (r.impactPct / max * 100).toFixed(1) + '"></i></span><em>' + r.impactPct.toFixed(2) + '%</em></li>'; }).join('');
    requestAnimationFrame(function () { $$('#painList i').forEach(function (i, k) { setTimeout(function () { i.style.width = i.dataset.w + '%'; }, 60 * k); }); }); }

  // ---------------------------------------------------------------- 02 the two-leg story (pinned on desktop)
  function example() { var bp = price(BONK), sp = price(SOL); if (!(bp > 0 && sp > 0)) return; var give = 25e9, v = give * bp, get = Math.round(v * 0.985 / sp * 10) / 10;
    $('#exGive').textContent = B.int(give) + ' BONK'; $('#exGiveUsd').textContent = '≈ ' + B.usd(v) + ' at market'; $('#exGet').textContent = B.num(get, 1) + ' SOL'; $('#exGetUsd').textContent = '≈ ' + B.usd(get * sp) + ' · 1.5% under market';
    var mp = (M.markets && find(M.markets, 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY')) || {}, tp = (M.markets && find(M.markets, 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB')) || {};
    if (mp.usd) $('[data-ex="mood"]').textContent = '≈ ' + B.usd(420000 * mp.usd); if (tp.usd) $('[data-ex="tsla"]').textContent = '≈ ' + B.usd(30 * tp.usd); }
  function find(mk, mint) { var all = [mk.sol].concat(mk.cash, mk.memes, mk.stocks, mk.trending || []); for (var i = 0; i < all.length; i++) if (all[i] && all[i].mint === mint) return all[i]; return null; }
  B.api('anatomy', { give: BONK, get: SOL }).then(function (a) { $('#exIx').textContent = a.ixs.length; $('#exBytes').textContent = B.int(a.bytes); }).catch(function () {});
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

  // ---------------------------------------------------------------- 03 x-ray
  var PAIRS = [[BONK, SOL, 'BONK', 'SOL'], ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', 'WIF', 'NVDAx'], ['pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'PUMP', 'USDC'], [SOL, 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', 'SOL', 'TSLAx']];
  $('#xPairs').innerHTML = PAIRS.map(function (p, i) { return '<button data-i="' + i + '"' + (i ? '' : ' class="on"') + '>' + B.icon({ symbol: p[2], mint: p[0] }, 16) + p[2] + ' → ' + B.icon({ symbol: p[3], mint: p[1] }, 16) + p[3] + '</button>'; }).join('');
  var WHY = { AdvanceNonceAccount: 'Keeps the starter’s signature valid until the ticket settles or is cancelled. It has to be the very first instruction, and it moves the nonce so this signature can only land once.',
    SetComputeUnitLimit: 'Caps how much compute the trade may use, so the priority fee is predictable.', SetComputeUnitPrice: 'A small priority fee, paid by the starter, so the trade lands even when the network is busy.',
    CreateIdempotent: 'Opens the receiver’s token account for this mint if they don’t have one yet, paid by the starter. If it already exists, this does nothing.',
    TransferChecked: 'One leg. Moves the exact raw amount from the sender’s own token account to the receiver’s, and checks the mint and its decimals on the way.',
    Transfer: 'A plain SOL transfer between the two wallets.', Memo: 'A label the explorer shows. It makes the receipt easy to find and tells the review page which ticket this is.' };
  function why(ix) { if (ix.name === 'Transfer' && ix.to === 'tag') return 'Sends 0 SOL to one public tag address. It costs nothing, and it means every BLOCK trade ever made can be listed with a single RPC call.';
    if (ix.name === 'Transfer' && ix.to === 'treasury') return 'The desk fee, in SOL, from the starter to the BLOCK treasury.'; if (ix.name === 'Transfer') return 'One leg: a plain SOL transfer from ' + (ix.from === 'starter' ? 'the starter to the other side' : 'the other side to the starter') + '.'; return WHY[ix.name] || ''; }
  function title(ix) { if (ix.name === 'Transfer' && ix.to === 'tag') return 'Ping the BLOCK tag'; if (ix.name === 'Transfer' && ix.to === 'treasury') return 'Desk fee'; if (ix.name === 'TransferChecked' || (ix.name === 'Transfer' && ix.from)) return (ix.from === 'starter' ? 'Leg A · starter → other side' : 'Leg B · other side → starter');
    return { AdvanceNonceAccount: 'Advance the nonce', SetComputeUnitLimit: 'Compute limit', SetComputeUnitPrice: 'Priority fee', CreateIdempotent: 'Open their token account', Memo: 'Receipt label' }[ix.name] || ix.name; }
  function paintX(a) { var leg = function (ix) { return ix.name === 'TransferChecked' || (ix.name === 'Transfer' && (ix.to === 'starter' || ix.to === 'other side')); };
    $('#bricks').innerHTML = a.ixs.map(function (ix, i) { return '<li class="brick' + (leg(ix) ? ' leg' : '') + '" data-p="' + B.esc(ix.program) + '"><span class="bi">' + String(i + 1).padStart(2, '0') + '</span><span class="bp">' + B.esc(ix.program) + '</span><span class="bn"><b>' + B.esc(ix.name) + (ix.amount ? ' <span style="display:inline;color:var(--mute);font-weight:500">' + B.esc(ix.amount) + '</span>' : '') + '</b><span>' + B.esc(title(ix)) + '</span></span><span class="bs">' + (ix.signers.length ? 'signs: ' + B.esc(ix.signers.join(', ')) : '') + '</span><p class="bx">' + B.esc(why(ix)) + '</p></li>'; }).join('');
    B.count($('#xBytes'), a.bytes, B.int, 0.9); $('#xBytesBar').style.width = (a.bytes / a.limit * 100).toFixed(1) + '%'; $('#xAccts').textContent = a.accounts; $('#xProgs').textContent = a.programs.length; $('#xSigs').textContent = a.signatures;
    if (G && !RM) G.fromTo('#bricks .brick', { y: 34, rotateX: -55, opacity: 0 }, { y: 0, rotateX: 0, opacity: 1, duration: 0.7, stagger: 0.055, ease: 'power3.out' }); }
  var xc = {};
  function loadX(i) { var p = PAIRS[i]; $$('#xPairs button').forEach(function (b) { b.classList.toggle('on', +b.dataset.i === i); }); if (xc[i]) return paintX(xc[i]);
    B.api('anatomy', { give: p[0], get: p[1] }).then(function (a) { xc[i] = a; paintX(a); }).catch(function (e) { $('#bricks').innerHTML = '<li class="brick"><span class="bi">!</span><span class="bn"><b>Couldn’t build this one right now</b><span>' + B.esc(e.message) + '</span></span></li>'; }); }
  $('#xPairs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) loadX(+b.dataset.i); });
  $('#bricks').addEventListener('click', function (e) { var b = e.target.closest('.brick'); if (b) b.classList.toggle('open'); });
  when($('#xray'), function () { loadX(0); }, '300px');

  // ---------------------------------------------------------------- 04 a normal signature dies, a ticket waits (live slots)
  (function () { var from = null, T = $('#tmBh'), bar = $('#tmBh .tm-bar i');
    B.on('slot', function (s) { if (from == null || s > from + 150 + 8) { from = s; T.classList.remove('dead'); $('#tmBhS').textContent = 'valid'; $('#tmBhFrom').textContent = B.int(from); $('#tmBhTo').textContent = 'slot ' + B.int(from + 150); }
      var left = Math.max(0, (from + 150 - s) / 150); bar.style.transition = 'transform 2.6s linear'; bar.style.transform = 'scaleX(' + left + ')';
      if (left <= 0) { T.classList.add('dead'); $('#tmBhS').textContent = 'expired, can never land'; } else $('#tmBhS').textContent = 'valid · ' + Math.ceil(left * 150) + ' blocks left'; });
    var slots = $$('#slots .slot'); when($('#slots'), function () { var plan = [2, 1, 2, 0, 0, 0, 0, 0]; slots.forEach(function (s, i) { setTimeout(function () { s.className = 'slot s' + plan[i]; }, 160 * i); });
      if (RM) return; var k = 0; setInterval(function () { if (document.hidden) return; var s = slots[k % 3]; if (s.classList.contains('s2')) { s.className = 'slot s3'; setTimeout(function () { s.className = 'slot s1'; }, 1600); } else if (s.classList.contains('s1')) s.className = 'slot s2'; k++; }, 2200); }, '100px'); })();

  // ---------------------------------------------------------------- 05 lanes + 10 markets (one markets call)
  function laneHTML(t, kind) { var ch = t.ch24; return '<div class="lt">' + B.icon(t, 30) + '<b>' + B.esc(t.symbol) + '</b>' + (kind === 'stocks' ? '<span>' + B.esc(t.name) + '</span>' : '') + '<i>' + B.price(t.usd) + '</i><em class="' + B.cls(ch) + '">' + (ch == null ? '' : B.pct(ch)) + '</em></div>'; }
  function lanes(mk) { var data = { memes: mk.memes, stocks: mk.stocks.filter(function (s) { return s.usd; }), cash: [mk.sol].concat(mk.cash) };
    $$('.lane').forEach(function (l, i) { var k = l.dataset.lane, arr = data[k] || []; if (!arr.length) return; var t = l.querySelector('.lane-t'); var reps = k === 'cash' ? 8 : 2; var html = arr.map(function (x) { return laneHTML(x, k); }).join(''); t.innerHTML = new Array(reps + 1).join(html);
      if (!G || RM) return; var rev = l.classList.contains('rev'), tw = G.fromTo(t, { xPercent: rev ? -100 / reps : 0 }, { xPercent: rev ? 0 : -100 / reps, duration: k === 'stocks' ? 160 : 70, ease: 'none', repeat: -1 });
      if (ST) ST.create({ trigger: '#lanes', start: 'top bottom', end: 'bottom top', onUpdate: function (self) { G.to(tw, { timeScale: 1 + Math.min(6, Math.abs(self.getVelocity()) / 300), duration: 0.2, overwrite: true }); G.to(tw, { timeScale: 1, duration: 1.2, delay: 0.25 }); } }); }); }
  var mkTab = 'memes';
  function mkRows(mk) { var list = mkTab === 'cash' ? [mk.sol].concat(mk.cash) : (mk[mkTab] || []);
    if (!list.length) return '<tr><td colspan="6" style="text-align:left;color:var(--dim);padding:22px 16px">Nothing to show right now.</td></tr>';
    return list.map(function (t) { var ch = t.ch24, give = mkTab === 'cash' ? '' : '?give=' + t.mint; return '<tr><td><div class="tk">' + B.icon(t, 30) + '<div><b>' + B.esc(t.symbol) + '</b><span>' + B.esc(t.name || (t.dex ? t.dex + ' · ' + (t.quote || 'SOL') : '')) + '</span></div></div></td><td>' + B.price(t.usd) + '</td><td class="' + B.cls(ch) + '">' + (ch == null ? '—' : B.pct(ch)) + '</td><td class="hm">' + B.usd(t.liquidity != null ? t.liquidity : t.reserveUsd, true) + '</td><td class="hm">' + (t.holders ? B.int(t.holders) : '—') + '</td><td><a class="go" href="/desk' + (mkTab === 'cash' ? '?get=' + t.mint : give) + '">Trade</a></td></tr>'; }).join(''); }
  function paintMk() { if (!M.markets) return; $('#mk tbody').innerHTML = mkRows(M.markets); $('#mkAt').textContent = 'Jupiter prices · ' + (Date.now() - M.markets.at < 15000 ? 'just now' : B.ago(M.markets.at)); if (G && !RM) G.fromTo('#mk tbody tr', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.02, ease: 'power2.out' }); }
  $('#mk tbody').innerHTML = new Array(8).join('<tr class="skel"><td colspan="6"></td></tr>');
  $('#mkTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; mkTab = b.dataset.t; $$('#mkTabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); paintMk(); });
  function loadMarkets() { return B.api('markets', null, 25000).then(function (mk) { var first = !M.markets; M.markets = mk; [mk.sol].concat(mk.cash, mk.memes, mk.stocks, mk.trending || []).forEach(function (t) { if (t && t.usd != null) M.prices[t.mint] = t.usd; }); if (first) lanes(mk); paintMk(); example(); calcPaint(); }).catch(function () { $('#mk tbody').innerHTML = '<tr><td colspan="6" style="text-align:left;color:var(--dim);padding:22px 16px">Prices aren’t loading right now. Refresh in a minute.</td></tr>'; }); }
  when($('#assets'), loadMarkets, '900px'); setInterval(function () { if (!document.hidden && M.markets) loadMarkets(); }, 90000);

  // ---------------------------------------------------------------- 06 checks tick, three mints read live
  when($('#checks'), function () { $$('#checks li').forEach(function (li, i) { setTimeout(function () { li.classList.add('ok'); }, 220 + i * 140); }); }, '-120px');
  when($('#probe'), function () { $$('#probe .probe-r').forEach(function (r) { B.api('token', { mint: r.dataset.mint }).then(function (t) { var tags = [];
      tags.push('<span class="t">' + (t.token2022 ? 'Token-2022' : 'Token program') + '</span>'); if (!t.ext || !t.ext.length) tags.push('<span class="t">no extensions</span>');
      if (!t.mintAuthority && !t.freezeAuthority && (!t.warn || !t.warn.length)) tags.push('<span class="t">no live authorities</span>');
      (t.warn || []).forEach(function (w) { tags.push('<span class="t w">' + B.esc(w.replace(/^its issuer /, '').replace(/ \(.*\)$/, '').replace(/, which would.*$/, '')) + '</span>'); });
      (t.notes || []).forEach(function (n) { tags.push('<span class="t">' + B.esc(n.split(';')[0].replace(/^its /, '')) + '</span>'); });
      tags.push('<span class="t" style="border-color:rgba(61,220,132,.35);color:var(--up)">' + (t.ok ? 'can trade' : 'refused: ' + B.esc(t.block)) + '</span>'); r.querySelector('span.mono').innerHTML = tags.join(''); }).catch(function () { r.querySelector('span.mono').textContent = 'couldn’t read the mint right now'; }); }); }, '200px');

  // ---------------------------------------------------------------- 08 costs
  var calc = { coin: 0, usd: 50000 }, cT = null;
  $('#cCoins').innerHTML = METER.map(function (c, i) { return '<button class="chip' + (i ? '' : ' on') + '" data-i="' + i + '">' + B.icon({ symbol: c[0], mint: c[1] }, 18) + B.esc(c[0]) + '</button>'; }).join('');
  var sz = $('#cSize'); function sizeOf(v) { var x = Math.pow(10, 3 + (v / 100) * 3), m = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x / m) * m; } // $1K .. $1M on a log scale, two significant digits
  function calcPaint() { var s = B.state.stats, sp = price(SOL) || B.state.solUsd; calc.usd = sizeOf(+sz.value); sz.style.setProperty('--p', sz.value + '%'); $('#cSizeV').textContent = B.usd(calc.usd);
    if (!s || !sp) return; var feeL = 0; if (s.feeBps) feeL = Math.max(s.feeMinSol * 1e9, Math.min(s.feeMaxSol * 1e9, calc.usd * s.feeBps / 1e4 / sp * 1e9));
    var net = 10000, prio = s.priority ? s.priority.lamports : 0, ata = s.rent ? s.rent.tokenAccount : 0, tot = feeL + net + prio + ata, f = function (l) { return B.sol(l / 1e9, 6) + '<em>' + B.usd(l / 1e9 * sp) + '</em>'; };
    $('#bFeeRate').textContent = s.feeBps ? '(' + (s.feeBps / 100).toFixed(2) + '%)' : '(off right now)'; $('#bFee').innerHTML = s.feeBps ? f(feeL) : '0 SOL'; $('#bNet').innerHTML = f(net); $('#bPrio').innerHTML = f(prio); $('#bAta').innerHTML = f(ata); $('#bTotal').textContent = B.usd(tot / 1e9 * sp); }
  function calcPool() { var c = METER[calc.coin]; $('#pNote').textContent = 'Asking Jupiter…'; B.api('poolcheck', { mint: c[1], usd: calc.usd }, 20000).then(function (q) { $('#pImp').textContent = q.impactPct.toFixed(2) + '%'; $('#pLoss').textContent = B.usd(q.lossUsd); $('#pRoute').textContent = (q.route || []).join(' → ') || '—'; $('#pTotal').textContent = B.usd(q.lossUsd); $('#pNote').textContent = 'Selling ' + B.usd(calc.usd) + ' of ' + c[0] + ' via Jupiter’s best route, quoted just now.'; })
    .catch(function (e) { $('#pImp').textContent = '—'; $('#pLoss').textContent = '—'; $('#pTotal').textContent = '—'; $('#pNote').textContent = e.message; }); }
  sz.addEventListener('input', function () { calcPaint(); clearTimeout(cT); cT = setTimeout(calcPool, 380); });
  $('#cCoins').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; calc.coin = +b.dataset.i; $$('#cCoins .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); calcPool(); });
  B.on('stats', calcPaint); when($('#cost'), function () { calcPaint(); calcPool(); }, '300px');

  // ---------------------------------------------------------------- 09 ledger: settled trades from the chain, big pool sells
  B.on('stats', function (s) { if (s.tag) { var u = B.solscan(s.tag, 'account'); $('#tagLink').href = u; $('#tagLink').textContent = s.tag; $('#tagLink2').href = u; } });
  function paintSettled(d) { var L = d.trades || []; if (!L.length) { $('#settledList').innerHTML = '<li class="empty">No block trades yet. The first one appears here the moment it lands, read straight from the tag address.</li>'; return; }
    $('#settledList').innerHTML = L.slice(0, 30).map(function (t) { var a = t.legs[0], b = t.legs[1]; return '<li>' + B.icon(a, 28) + '<div><b>' + B.amount(a.ui) + ' ' + B.esc(a.symbol) + ' ⇄ ' + B.amount(b.ui) + ' ' + B.esc(b.symbol) + '</b><span class="fm">' + B.short(t.a) + ' · ' + B.short(t.b) + ' · slot ' + B.int(t.slot) + '</span></div><div class="fr">' + B.usd(t.usd, true) + '<a href="' + B.solscan(t.sig) + '" target="_blank" rel="noopener">' + (t.at ? B.ago(t.at * 1000) : 'tx') + ' ↗</a></div></li>'; }).join(''); }
  function paintDumps(d) { var L = (d.dumps || []).slice(0, 24); if (!L.length) { $('#dumpList').innerHTML = '<li class="empty">No sells over $500 in the trending pools just now.</li>'; return; }
    $('#dumpList').innerHTML = L.map(function (x) { return '<li>' + B.icon({ symbol: x.name, mint: x.mint }, 28) + '<div><b>' + B.esc(x.name) + ' <span class="down" style="font-weight:500">sold $' + B.int(x.usd) + '</span></b><span class="fm">' + (x.ofPool != null ? (x.ofPool * 100).toFixed(2) + '% of the pool · ' : '') + B.esc(x.dex) + ' · ' + B.short(x.wallet) + '</span></div><div class="fr">' + B.ago(x.at) + (x.tx ? '<a href="' + B.solscan(x.tx) + '" target="_blank" rel="noopener">tx ↗</a>' : '') + '</div></li>'; }).join(''); }
  when($('#ledger'), function () { B.api('settled', null, 30000).then(paintSettled).catch(function () { $('#settledList').innerHTML = '<li class="empty">The public RPC is busy. The list will fill in on the next try.</li>'; });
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
    addEventListener('load', function () { ST.refresh(); });
  }
})();
