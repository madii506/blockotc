/* BLOCK desk: build a ticket, sign your half, send the link; review a link, sign theirs, settle. Plus tickets, board, tools, slots. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var SOL = B.SOL, USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  var S = { view: 'new', give: null, get: null, tools: { t: null, h: null }, wv: null, cat: [], catMap: {}, review: null, rvInput: null };
  B.boot({});
  var esc = B.esc;

  // ---------------------------------------------------------------- token catalog (markets) + lookups
  function norm(t) { return t && { mint: t.mint, symbol: t.symbol || t.sym, name: t.name || '', icon: t.icon || null, logo: t.logo || null, usd: t.usd != null ? t.usd : (t.price != null ? t.price : null), ch24: t.ch24, kind: t.kind || null }; }
  function addCat(list, kind) { (list || []).forEach(function (t) { if (!t || !t.mint) return; var n = norm(t); n.kind = n.kind || kind; if (!S.catMap[n.mint]) { S.catMap[n.mint] = n; S.cat.push(n); } else if (n.usd != null) S.catMap[n.mint].usd = n.usd; }); }
  var catP = B.api('markets', null, 25000).then(function (mk) { S.markets = mk; addCat([mk.sol], 'cash'); addCat(mk.cash, 'cash'); addCat(mk.memes, 'coin'); addCat(mk.stocks.filter(function (s) { return s.usd; }), 'stock'); addCat(mk.trending, 'trending'); B.setLive('sol', B.price(mk.sol.usd)); return S.cat; }).catch(function () { return S.cat; });
  function lookup(mint) { if (S.catMap[mint]) return Promise.resolve(S.catMap[mint]); return B.api('token', { mint: mint }).then(function (t) { var n = norm(t); n.kind = t.kind; S.catMap[mint] = n; S.cat.push(n); return n; }); }
  function priceOf(mint) { var t = S.catMap[mint]; return t && t.usd > 0 ? t.usd : null; }
  function held(mint) { if (!S.wv) return null; if (mint === SOL) return S.wv.sol; var t = S.wv.tokens.find(function (x) { return x.mint === mint; }); return t ? t.amount : 0; }
  function tokBtn(el, t) { if (!t) { el.innerHTML = 'Pick a token'; el.classList.add('empty'); return; } el.classList.remove('empty'); el.innerHTML = B.icon(t, 26) + '<span>' + esc(t.symbol) + '</span>'; }

  // ---------------------------------------------------------------- modal + token picker + flow steps
  var md = $('#modal'), mdBody = $('#mdBody');
  function openModal(title, html) { $('#mdTitle').textContent = title; mdBody.innerHTML = html; md.hidden = false; return mdBody; }
  function closeModal() { md.hidden = true; mdBody.innerHTML = ''; if (S.flowReject) { var r = S.flowReject; S.flowReject = null; r(new Error('closed')); } }
  md.addEventListener('click', function (e) { if (e.target === md || e.target.closest('.md-x')) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !md.hidden) closeModal(); });
  function pick(title, opts) { opts = opts || {};
    return new Promise(function (resolve) { catP.then(function () {
      var body = openModal(title, '<input class="md-search" placeholder="Search a name, ticker, or paste a mint address" autocomplete="off" spellcheck="false"><div class="tl"></div>');
      var inp = $('.md-search', body), box = $('.tl', body);
      function row(t, extra) { return '<button class="tl-row" data-m="' + esc(t.mint) + '">' + B.icon(t, 30) + '<div><b>' + esc(t.symbol) + '</b><span>' + esc(t.name || t.kind || '') + '</span></div><em>' + (extra || (t.usd ? B.price(t.usd) : '')) + '</em></button>'; }
      function paint() { var q = inp.value.trim(), ql = q.toLowerCase(), html = '';
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q) && !S.catMap[q]) html += '<div class="tl-sec">Mint address</div><button class="tl-row" data-m="' + esc(q) + '" data-look="1"><span class="ph" style="width:30px;height:30px">?</span><div><b>Use this mint</b><span>' + esc(B.short(q, 6)) + '</span></div><em>look up</em></button>';
        var match = function (t) { return !ql || t.symbol.toLowerCase().indexOf(ql) >= 0 || (t.name || '').toLowerCase().indexOf(ql) >= 0 || t.mint === q; };
        if (S.wv && opts.holdings !== false) { var hs = [{ mint: SOL, symbol: 'SOL', name: 'Solana', amount: S.wv.sol, usd: S.wv.solValue }].concat(S.wv.tokens).filter(function (t) { return t.amount > 0 && match(t); });
          if (hs.length) html += '<div class="tl-sec">In your wallet</div>' + hs.slice(0, 40).map(function (t) { return row(t, B.amount(t.amount) + (t.usd != null ? '<br><span style="color:var(--dim)">' + B.usd(t.usd) + '</span>' : '')); }).join(''); }
        [['cash', 'Cash'], ['coin', 'Memecoins'], ['stock', 'Stocks'], ['trending', 'Trending now']].forEach(function (g) { var L = S.cat.filter(function (t) { return t.kind === g[0] && match(t); }); if (L.length) html += '<div class="tl-sec">' + g[1] + '</div>' + L.slice(0, 80).map(function (t) { return row(t); }).join(''); });
        box.innerHTML = html || '<p style="color:var(--dim);font-size:13.5px;padding:10px 4px">Nothing matches. Paste the token’s mint address.</p>'; }
      paint(); inp.addEventListener('input', paint); setTimeout(function () { inp.focus(); }, 50);
      box.addEventListener('click', function (e) { var b = e.target.closest('.tl-row'); if (!b) return; var m = b.dataset.m;
        if (b.dataset.look) { b.querySelector('em').textContent = 'reading…'; lookup(m).then(function (t) { closeModal(); resolve(t); }).catch(function (er) { b.querySelector('em').textContent = er.message; }); return; }
        var t = S.catMap[m] || (S.wv && S.wv.tokens.find(function (x) { return x.mint === m; })); if (t && !S.catMap[m]) { t = norm(t); S.catMap[m] = t; S.cat.push(t); } closeModal(); resolve(S.catMap[m] || t); });
    }); }); }
  function flow(title, steps, intro) { var body = openModal(title, '<div class="flow">' + (intro ? '<p>' + intro + '</p>' : '') + '<ol class="fsteps">' + steps.map(function (s, i) { return '<li data-i="' + i + '"><i></i><span>' + s + '</span></li>'; }).join('') + '</ol><p class="ferr" hidden></p></div>');
    var F = { set: function (i, st, text) { var li = $('li[data-i="' + i + '"]', body); if (!li) return; li.className = st || ''; if (text) li.querySelector('span').innerHTML = text; },
      fail: function (i, msg) { F.set(i, 'err'); var p = $('.ferr', body); p.hidden = false; p.style.color = 'var(--down)'; p.textContent = msg; }, body: body };
    return F; }

  // ---------------------------------------------------------------- local tickets (this browser)
  var LT = 'block:tickets';
  function loadT() { try { return JSON.parse(localStorage.getItem(LT) || '[]'); } catch (e) { return []; } }
  function saveT(L) { try { localStorage.setItem(LT, JSON.stringify(L.slice(0, 120))); } catch (e) {} paintCnt(); }
  function addT(t) { var L = loadT().filter(function (x) { return x.id !== t.id; }); L.unshift(t); saveT(L); }
  function setTStatus(id, st) { var L = loadT(); L.forEach(function (x) { if (x.id === id) x.status = st; }); saveT(L); }
  function paintCnt() { var n = loadT().filter(function (t) { return t.status === 'open' || !t.status; }).length, c = $('#mineCnt'); c.hidden = !n; c.textContent = n; }
  function linkFor(tx) { return location.origin + '/desk#take=' + B.b64url(tx); }
  function ticketRec(r, tx, role) { return { id: r.id, tx: tx, a: r.a, b: r.b, give: { symbol: r.legA.symbol, ui: r.legA.ui, mint: r.legA.mint, logo: B.logoKey(r.legA), icon: r.legA.icon }, get: { symbol: r.legB.symbol, ui: r.legB.ui, mint: r.legB.mint, logo: B.logoKey(r.legB), icon: r.legB.icon }, nonceAccount: r.nonceAccount, created: Date.now(), role: role, status: r.status }; }

  // ---------------------------------------------------------------- wallet
  function paintWallet() { var a = BW.address, btn = $('#wbtn');
    if (!a) { btn.classList.remove('on'); $('#wlabel').textContent = 'Connect wallet'; $('#wmenu').hidden = true; S.wv = null; paintNew(); return; }
    btn.classList.add('on'); $('#wlabel').textContent = B.short(a, 4); $('#wmAddr').textContent = B.short(a, 6); $('#wmScan').href = B.solscan(a, 'account'); if (BW.icon) $('#wmIcon').src = BW.icon;
    B.api('wallet', { addr: a }).then(function (v) { if (BW.address !== a) return; S.wv = v; $('#wmBal').textContent = B.sol(v.sol, 4) + (v.totalUsd ? ' · wallet ' + B.usd(v.totalUsd, true) : ''); paintNew(); if (S.view === 'slots') slots(); }).catch(function () { $('#wmBal').textContent = 'balance unavailable right now'; });
    paintNew(); if (S.review) renderReview(S.review); }
  BW.on(function (ev) { if (ev === 'list') return; paintWallet(); if (ev === 'connect' && S.view === 'mine') mine(); });
  $('#wbtn').addEventListener('click', function (e) { e.stopPropagation(); if (BW.address) { $('#wmenu').hidden = !$('#wmenu').hidden; } else BW.picker(); });
  document.addEventListener('click', function (e) { if (!e.target.closest('#wmenu')) $('#wmenu').hidden = true; });
  $('#wmenu').addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (!b) return; var act = b.dataset.act; $('#wmenu').hidden = true;
    if (act === 'copy') B.copy(BW.address, 'Address copied'); if (act === 'out') BW.disconnect(); if (act === 'switch') BW.disconnect().then(function () { BW.picker(); }); });
  function needWallet() { return BW.address ? Promise.resolve(BW.address) : BW.picker().then(function (a) { if (!a) throw new Error('Connect a wallet first'); return a; }); }
  // sign with the wallet, then send through BLOCK's relay (which waits for confirmation)
  function signSend(txB64) { return BW.signTx(txB64).then(function (s) { return B.post('send', { txs: [s] }, 60000); }); }
  function walletErr(e) { var m = (e && e.message) || String(e); if (/reject|denied|cancel|declin/i.test(m)) return 'You declined in your wallet. Nothing was signed.'; return m; }

  // ---------------------------------------------------------------- routing
  function show(v) { S.view = v; $$('.view').forEach(function (x) { x.classList.toggle('on', x.dataset.view === v); }); $$('.d-tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.v === v); });
    if (v === 'mine') mine(); if (v === 'board') board(); if (v === 'tools') tools(); if (v === 'slots') slots(); window.scrollTo(0, 0); }
  function route() { var h = location.hash || '#new';
    if (h.indexOf('#take=') === 0) { show('take'); var tx = h.slice(6); $('#tkIn').value = location.origin + '/desk' + h.slice(0, 40) + '…'; S.rvInput = { tx: B.unb64url(tx) }; return loadReview(); }
    if (h.indexOf('#t=') === 0) { show('take'); $('#tkIn').value = location.href; S.rvInput = { id: h.slice(3) }; return loadReview(); }
    var v = h.slice(1); show(['new', 'take', 'mine', 'board', 'tools', 'slots'].indexOf(v) >= 0 ? v : 'new'); }
  addEventListener('hashchange', route);

  // ---------------------------------------------------------------- NEW TICKET
  var amtA = $('#amtA'), amtB = $('#amtB'), cp = $('#cp');
  function num(v) { var x = parseFloat(String(v).replace(/,/g, '').replace(/\s/g, '')); return isFinite(x) ? x : 0; }
  function setTok(side, t) { S[side === 'a' ? 'give' : 'get'] = t; tokBtn($(side === 'a' ? '#tokA' : '#tokB'), t); paintNew(); if (side === 'a') poolPreview(); }
  $('#tokA').addEventListener('click', function () { pick('You give').then(function (t) { if (t) { if (S.get && S.get.mint === t.mint) setTok('b', S.give); setTok('a', t); } }); });
  $('#tokB').addEventListener('click', function () { pick('You get', { holdings: false }).then(function (t) { if (t) { if (S.give && S.give.mint === t.mint) setTok('a', S.get); setTok('b', t); } }); });
  $('#flip').addEventListener('click', function () { var g = S.give, a = amtA.value; S.give = S.get; S.get = g; amtA.value = amtB.value; amtB.value = a; tokBtn($('#tokA'), S.give); tokBtn($('#tokB'), S.get); paintNew(); poolPreview(); });
  $('#maxA').addEventListener('click', function () { if (!S.give) return; var h = held(S.give.mint); if (h == null) return B.toast('Connect a wallet to use your balance.'); if (S.give.mint === SOL) h = Math.max(0, h - 0.02); amtA.value = trimNum(h); paintNew(); poolPreview(); });
  $('#balA').addEventListener('click', function () { $('#maxA').click(); });
  $('#mktB').addEventListener('click', function () { var pa = S.give && priceOf(S.give.mint), pb = S.get && priceOf(S.get.mint), a = num(amtA.value); if (!(pa && pb && a)) return B.toast('Pick both tokens and an amount first.'); amtB.value = trimNum(a * pa / pb); paintNew(); });
  function trimNum(x) { if (!isFinite(x) || x <= 0) return ''; var d = x >= 1000 ? 2 : x >= 1 ? 4 : 8; return String(+x.toFixed(d)); }
  [amtA, amtB].forEach(function (i) { i.addEventListener('input', function () { i.value = i.value.replace(/[^0-9.,]/g, ''); paintNew(); if (i === amtA) poolPreview(); }); });
  $('#cpPaste').addEventListener('click', function () { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { cp.value = t.trim(); paintNew(); }).catch(function () { cp.focus(); }); else cp.focus(); });
  cp.addEventListener('input', paintNew);
  function cpState() { var v = cp.value.trim(); if (!v) return { ok: false, msg: 'Only this wallet will be able to settle the ticket.' }; if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return { ok: false, bad: true, msg: 'That doesn’t look like a Solana address.' }; if (v === BW.address) return { ok: false, bad: true, msg: 'That’s your own wallet. Paste the other side’s.' }; return { ok: true, msg: 'Only ' + B.short(v, 5) + ' can settle this ticket.' }; }
  function paintNew() { var g = S.give, t = S.get, a = num(amtA.value), b = num(amtB.value), st = B.state.stats || {}, sp = priceOf(SOL);
    var pa = g && priceOf(g.mint), pb = t && priceOf(t.mint), va = pa && a ? pa * a : null, vb = pb && b ? pb * b : null;
    $('#valA').textContent = va ? '≈ ' + B.usd(va) : ' '; $('#valB').textContent = vb ? '≈ ' + B.usd(vb) : ' ';
    var h = g ? held(g.mint) : null; $('#balA').textContent = h != null && g ? 'balance ' + B.amount(h) : ''; var hb = t ? held(t.mint) : null; $('#balB').textContent = hb != null && t ? 'you hold ' + B.amount(hb) : '';
    $('#balA').classList.toggle('down', !!(h != null && a > h));
    var r = $('#ratio'); if (g && t && a && b) { var px = b / a, edge = va && vb ? (vb - va) / va : null; r.innerHTML = '1 ' + esc(g.symbol) + ' = <b>' + B.amount(px) + ' ' + esc(t.symbol) + '</b>' + (edge != null ? ' · <span class="' + (edge >= 0 ? 'up' : 'down') + '">' + Math.abs(edge * 100).toFixed(2) + '% ' + (edge >= 0 ? 'above' : 'below') + ' market</span>' : ' · no market price to compare'); } else r.innerHTML = ' ';
    var c = cpState(), hint = $('#cpHint'); hint.textContent = c.msg; hint.className = 'hint mono' + (c.bad ? ' bad' : c.ok ? ' good' : '');
    $('#pvA').textContent = g && a ? B.amount(a) + ' ' + g.symbol : (g ? g.symbol : '—'); $('#pvB').textContent = t && b ? B.amount(b) + ' ' + t.symbol : (t ? t.symbol : '—');
    $('#pvAv').textContent = va ? '≈ ' + B.usd(va) : ' '; $('#pvBv').textContent = vb ? '≈ ' + B.usd(vb) : ' '; $('#pvBlock').classList.toggle('ready', !!(g && t && a && b && c.ok));
    if (st.priority) $('#pvPrio').textContent = B.sol(st.priority.lamports / 1e9, 6); if (st.rent) { $('#pvAta').textContent = B.sol(st.rent.tokenAccount / 1e9, 6); $('#pvSlot').textContent = B.sol(st.rent.nonce / 1e9, 7) + ', refundable'; }
    var fee = 0; if (st.feeBps) { var v = Math.max(va || 0, vb || 0); fee = sp && v ? Math.max(st.feeMinSol, Math.min(st.feeMaxSol, v * st.feeBps / 1e4 / sp)) : st.feeMinSol; $('#pvFee').textContent = (st.feeBps / 100).toFixed(2) + '% · ' + B.sol(fee, 6); } else $('#pvFee').textContent = 'off right now';
    var btn = $('#build'), lbl = !BW.address ? 'Connect a wallet' : !g ? 'Pick what you give' : !t ? 'Pick what you get' : !a ? 'Enter how much you give' : !b ? 'Enter how much you get' : (h != null && a > h) ? 'You don’t hold that much ' + g.symbol : !c.ok ? 'Paste their wallet' : 'Build and sign';
    btn.textContent = lbl; btn.disabled = !!BW.address && lbl !== 'Build and sign'; }
  var pT = null; function poolPreview() { clearTimeout(pT); var g = S.give, a = num(amtA.value), out = $('#pvPoolT');
    if (!g) { out.innerHTML = 'Pick what you give to see what the pool would pay for it right now.'; return; } if (g.kind === 'cash' || g.mint === SOL) { out.innerHTML = 'You’re giving ' + esc(g.symbol) + ', so there’s no pool sell to compare. The price is whatever you both sign.'; return; }
    if (!a) { out.innerHTML = 'Enter an amount to ask Jupiter what the pool would pay.'; return; }
    out.innerHTML = 'Asking Jupiter…'; pT = setTimeout(function () { B.api('poolcheck', { mint: g.mint, amount: a }, 20000).then(function (q) { if (num(amtA.value) !== a) return;
      out.innerHTML = 'Selling ' + B.amount(q.amount) + ' ' + esc(g.symbol) + ' into the pool right now pays about <b>' + B.usd(q.poolUsd) + '</b> (' + B.sol(q.poolSol, 3) + '), a <b class="down">' + q.impactPct.toFixed(2) + '%</b> price impact, or <b>' + B.usd(q.lossUsd) + '</b> left on the table. Route: ' + esc((q.route || []).join(' → ')) + '.';
    }).catch(function (e) { out.textContent = 'Jupiter: ' + e.message; }); }, 450); }
  // token checks for the preview
  function warnPreview() { var box = $('#pvWarn'), L = [S.give, S.get].filter(Boolean); if (!L.length) { box.hidden = true; return; }
    Promise.all(L.map(function (t) { return t.mint === SOL ? null : B.api('token', { mint: t.mint }).catch(function () { return null; }); })).then(function (R) { var html = '', bad = false;
      R.forEach(function (t) { if (!t) return; if (!t.ok) { bad = true; html += '<div><b>' + esc(t.symbol) + ' can’t trade here:</b> ' + esc(t.block) + '.</div>'; } (t.warn || []).forEach(function (w) { html += '<div><b>' + esc(t.symbol) + ':</b> ' + esc(w) + '.</div>'; }); });
      box.innerHTML = html; box.hidden = !html; box.classList.toggle('bad', bad); }); }
  function tokChanged() { warnPreview(); }
  ['#tokA', '#tokB', '#flip'].forEach(function (s) { $(s).addEventListener('click', function () { setTimeout(tokChanged, 400); }); });

  $('#build').addEventListener('click', function () { if (!BW.address) return BW.picker(); buildFlow(); });
  function avoidList() { return loadT().filter(function (t) { return t.role === 'a' && (t.status === 'open' || !t.status) && t.nonceAccount; }).map(function (t) { return t.nonceAccount; }); }
  function buildFlow(offerId) {
    var g = S.give, t = S.get, a = num(amtA.value), b = num(amtB.value), cpW = cp.value.trim(), me = BW.address;
    var F = flow(offerId ? 'Take this offer' : 'Build your ticket', ['Build the transaction', 'Open a ticket slot (first time only)', 'Sign your half in your wallet', 'Check it the way they will'], offerId ? 'You start the trade on this offer. It settles when its maker signs.' : 'Nothing moves until they sign too.');
    var req = offerId ? { wallet: me, offerId: offerId, avoid: avoidList() } : { wallet: me, counterparty: cpW, give: { mint: g.mint, amount: a }, get: { mint: t.mint, amount: b }, avoid: avoidList() };
    F.set(0, 'on');
    function build(round) { return B.post('buildTicket', req).then(function (r) {
      if (r.needsNonce) { if (round) throw new Error('the ticket slot is still opening; try again in a few seconds'); F.set(0, 'ok'); F.set(1, 'on', 'Open ticket slot block-' + r.slot + ': ' + B.sol(r.rentSol, 7) + ' rent, refundable. Approve it in your wallet.');
        return signSend(r.txs[0]).then(function () { F.set(1, 'ok', 'Ticket slot block-' + r.slot + ' is open'); F.set(0, 'on', 'Build the transaction'); return build(1); }); }
      return r; }); }
    build(0).then(function (r) { F.set(0, 'ok', 'Built: ' + r.bytes + ' bytes, ticket ' + r.id); if (!$('li[data-i="1"].ok', F.body)) F.set(1, 'ok', 'Using ticket slot block-' + r.slot);
      F.set(2, 'on'); return BW.signTx(r.txs[0]).then(function (signed) { F.set(2, 'ok', 'Signed by your wallet'); F.set(3, 'on'); return B.post('review', { tx: signed }).then(function (rv) { return { r: r, signed: signed, rv: rv }; }); }); })
    .then(function (x) { F.set(3, 'ok', 'Read back from the bytes: ' + (x.rv.sim && x.rv.sim.ok ? 'simulation passes' : 'simulation: ' + esc(JSON.stringify(x.rv.sim && x.rv.sim.err))));
      addT(ticketRec(x.rv, x.signed, 'a'));
      if (offerId) return B.post('submitTicket', { tx: x.signed, offerId: offerId }).then(function () { setTimeout(function () { closeModal(); done(x, true); }, 500); });
      setTimeout(function () { closeModal(); done(x); }, 500); })
    .catch(function (e) { if (e.message === 'closed') return; var i = $$('.fsteps li', F.body).findIndex(function (li) { return li.className === 'on'; }); F.fail(i < 0 ? 0 : i, walletErr(e)); }); }
  function done(x, offer) { var link = linkFor(x.signed), st = B.state.stats || {}, box = $('#done'), rv = x.rv;
    box.innerHTML = '<span class="lbl mono">Ticket ' + esc(rv.id) + ' · signed by you</span><h2>' + (offer ? 'Sent to the maker’s inbox.' : 'Send this link to ' + esc(B.short(rv.b, 5)) + '.') + '</h2><p>' + (offer ? 'The maker sees it under My tickets and settles it with one signature. You can also send them the link.' : 'The signed ticket is inside the link. Anyone can open it, but only ' + esc(B.short(rv.b, 5)) + ' can settle it. It stays valid until it settles or you cancel it.') + '</p>' +
      '<div class="linkbox"><code>' + esc(link) + '</code><button class="btn btn-w btn-sm" data-a="copy">Copy link</button></div>' +
      '<div class="acts"><a class="btn btn-g btn-sm" href="' + esc('/desk#take=' + B.b64url(x.signed)) + '">Open the review</a>' + (st.storage && !offer ? '<button class="btn btn-g btn-sm" data-a="inbox">Also put it in their inbox</button>' : '') + '<button class="btn btn-g btn-sm" data-a="new">New ticket</button></div>';
    box.hidden = false; box.scrollIntoView({ behavior: B.rm ? 'auto' : 'smooth', block: 'center' });
    box.onclick = function (e) { var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
      if (a === 'copy') B.copy(link, 'Link copied'); if (a === 'new') { box.hidden = true; amtA.value = amtB.value = ''; cp.value = ''; paintNew(); }
      if (a === 'inbox') { b.classList.add('busy'); B.post('submitTicket', { tx: x.signed, note: $('#note').value }).then(function (r) { b.classList.remove('busy'); b.textContent = 'In their inbox'; b.disabled = true; B.toast('Posted. Short link: ' + location.origin + '/desk#t=' + r.id, 'ok', 7000); }).catch(function (e) { b.classList.remove('busy'); B.toast(e.message, 'err'); }); } }; }

  // ---------------------------------------------------------------- TAKE / REVIEW
  $('#tkGo').addEventListener('click', function () { var v = $('#tkIn').value.trim(); if (!v) return B.toast('Paste the link you were sent.');
    var m = v.match(/#take=([A-Za-z0-9_\-+/=]+)/), m2 = v.match(/#t=([A-Za-z0-9xy_-]{6,20})/);
    if (m) { location.hash = 'take=' + m[1]; return; } if (m2) { location.hash = 't=' + m2[1]; return; }
    if (/^[A-Za-z0-9_\-+/=]{200,}$/.test(v)) { location.hash = 'take=' + B.b64url(B.unb64url(v)); return; } B.toast('That isn’t a BLOCK link.', 'err'); });
  $('#tkIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#tkGo').click(); });
  function loadReview() { var box = $('#rv'); box.hidden = false; box.className = 'rv'; box.innerHTML = '<div class="rv-h"><span class="badge b-void">reading</span><span class="rv-id">Parsing the transaction and simulating it on mainnet…</span></div>';
    return B.post('review', S.rvInput, 40000).then(function (r) { S.review = r; renderReview(r); if (r.status !== 'open') { var L = loadT(); if (L.some(function (t) { return t.id === r.id; })) setTStatus(r.id, r.status); } })
      .catch(function (e) { box.innerHTML = '<div class="rv-h"><span class="badge b-failed">can’t read</span><span class="rv-id">' + esc(e.message) + '</span></div><div class="rv-act"><p>Check that you copied the whole link. A BLOCK link is long because the signed ticket travels inside it.</p></div>'; }); }
  function legHTML(L, cls, label, who) { return '<div class="rv-leg ' + cls + '"><span class="lbl mono">' + label + '</span><div class="tl">' + B.icon(L, 40) + '<div><b>' + B.amount(L.ui) + ' ' + esc(L.symbol) + '</b><br><em class="mono">' + (L.usd != null ? '≈ ' + B.usd(L.usd) + ' at ' + B.price(L.price) : 'no market price') + '</em></div></div><span class="who">' + who + '</span></div>'; }
  function renderReview(r) { var me = BW.address, isA = me === r.a, isB = me === r.b, box = $('#rv'), stc = { open: 'b-open', settled: 'b-settled', void: 'b-void', failed: 'b-failed' }[r.status] || 'b-void';
    var stTxt = { open: 'open · waiting for ' + (isB ? 'you' : B.short(r.b)), settled: 'settled', void: 'cancelled or used', failed: 'failed' }[r.status] || r.status;
    var first = isB ? legHTML(r.legB, 'rv-a', 'You give', 'from you, ' + B.short(r.b)) : legHTML(r.legA, 'rv-a', isA ? 'You give' : 'Starter gives', 'from ' + (isA ? 'you, ' : '') + B.short(r.a));
    var second = isB ? legHTML(r.legA, 'rv-b', 'You get', 'from the starter, ' + B.short(r.a)) : legHTML(r.legB, 'rv-b', isA ? 'You get' : 'Other side gives', 'from ' + B.short(r.b));
    var edgeTxt = ''; if (r.legA.usd && r.legB.usd) { var give = isB ? r.legB.usd : r.legA.usd, get = isB ? r.legA.usd : r.legB.usd, e = (get - give) / give; edgeTxt = (isA || isB ? 'At market prices you give ' + B.usd(give) + ' and get ' + B.usd(get) + ': ' : 'At market prices the starter gives ' + B.usd(give) + ' for ' + B.usd(get) + ': ') + '<span class="' + (e >= 0 ? 'up' : 'down') + '">' + B.pct(e * 100) + '</span> versus market.'; }
    var chk = ['<li>Read from the transaction’s own bytes: exactly two legs, one from each wallet.</li>', '<li>Each leg lands in the receiver’s own token account.</li>', '<li>Only Solana’s System, Token, Token-2022, Associated Token, Memo and Compute Budget programs.</li>', '<li>The starter’s signature checks out against this exact message.</li>'];
    if (r.status === 'open') { chk.push('<li>The nonce is current: this ticket hasn’t been cancelled or used.</li>');
      chk.push(r.sim && r.sim.ok ? '<li>Simulated on mainnet just now: it succeeds' + (r.sim.units ? ', using ' + B.int(r.sim.units) + ' compute units' : '') + '.</li>' : '<li class="no">The mainnet simulation fails right now<small>' + esc(r.sim ? (r.sim.logs && r.sim.logs.length ? r.sim.logs.join(' · ') : JSON.stringify(r.sim.err)) : 'no result') + '</small></li>');
      if (r.funded.a != null) chk.push('<li class="' + (r.funded.a ? '' : 'no') + '">' + (r.funded.a ? 'The starter still holds their leg.' : 'The starter no longer holds their leg, so it can’t settle yet.') + '</li>');
      if (r.funded.b != null) chk.push('<li class="' + (r.funded.b ? '' : 'no') + '">' + (r.funded.b ? (isB ? 'You hold your leg.' : 'The other side holds their leg.') : (isB ? 'You don’t hold enough ' + esc(r.legB.symbol) + ' for this right now.' : 'The other side doesn’t hold their leg right now.')) + '</li>'); }
    [r.legA, r.legB].forEach(function (L) { (L.warn || []).forEach(function (w) { chk.push('<li class="wn">' + esc(L.symbol) + ': ' + esc(w) + '</li>'); }); (L.notes || []).forEach(function (n) { chk.push('<li class="wn" style="opacity:.8">' + esc(L.symbol) + ': ' + esc(n) + '</li>'); }); });
    var fees = '<li><span>Network · 2 signatures</span><b>0.00001 SOL</b></li><li><span>Priority fee</span><b>' + B.sol((r.priority.lamports || 0) / 1e9, 6) + '</b></li><li><span>Desk fee</span><b>' + (r.feeLamports ? B.sol(r.feeLamports / 1e9, 6) : 'none') + '</b></li><li><span>New token accounts</span><b>rent, if needed</b></li><li><span>Transaction size</span><b>' + r.bytes + ' / 1,232 bytes</b></li><li><span>Ticket slot</span><b>block-' + r.slot + '</b></li>';
    var act = '';
    if (r.status === 'settled') act = '<p>Settled in slot ' + B.int(r.settledSlot) + '. Both legs moved in this one transaction.</p><a class="btn btn-w btn-sm" target="_blank" rel="noopener" href="' + B.solscan(r.sig) + '">View on Solscan ↗</a>';
    else if (r.status === 'void') act = '<p>The starter cancelled this ticket, or its slot was used for another trade. Its signature can never land.</p>';
    else if (r.status === 'failed') act = '<p>This transaction landed and failed, so nothing moved.</p><a class="btn btn-g btn-sm" target="_blank" rel="noopener" href="' + B.solscan(r.sig) + '">View on Solscan ↗</a>';
    else if (!me) act = '<p>Connect the wallet this ticket names, ' + esc(B.short(r.b, 5)) + ', to settle it.</p><button class="btn btn-w" data-a="connect">Connect wallet</button>';
    else if (isB) act = '<p>Signing completes the transaction. Both legs move in the same slot, or nothing moves.</p><button class="btn btn-w" data-a="settle"' + (r.funded.b === false ? ' disabled' : '') + '>Sign and settle</button>';
    else if (isA) act = '<p>You started this ticket. Send the link to ' + esc(B.short(r.b, 5)) + '. Cancelling advances your nonce, so this signature can never land.</p><button class="btn btn-g" data-a="copy">Copy link</button><button class="btn btn-g" data-a="cancel">Cancel ticket</button>';
    else act = '<p>This ticket names ' + esc(B.short(r.b, 5)) + ' as the only wallet that can settle it. You’re connected as ' + esc(B.short(me, 4)) + '.</p><button class="btn btn-g" data-a="switch">Switch wallet</button>';
    box.className = 'rv ' + r.status; box.hidden = false;
    box.innerHTML = '<div class="rv-h"><span class="badge ' + stc + '">' + esc(stTxt) + '</span><span class="rv-id">ticket ' + esc(r.id) + ' · starter ' + esc(B.short(r.a)) + ' · for ' + esc(B.short(r.b)) + '</span></div>' +
      '<div class="rv-legs">' + first + '<div class="rv-mid"><i></i></div>' + second + '</div>' + (edgeTxt ? '<p class="rv-edge">' + edgeTxt + '</p>' : '') + (r.note ? '<div class="rv-note">“' + esc(r.note) + '”</div>' : '') +
      '<div class="rv-grid"><div><span class="lbl mono">Checks</span><ul class="rv-checks">' + chk.join('') + '</ul></div><div><span class="lbl mono">Paid by the starter</span><ul class="rv-fees mono">' + fees + '</ul></div></div><div class="rv-act">' + act + '</div>';
    box.onclick = function (e) { var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
      if (a === 'connect' || a === 'switch') return (a === 'switch' ? BW.disconnect() : Promise.resolve()).then(function () { return BW.picker(); });
      if (a === 'copy') return B.copy(linkFor(r.tx), 'Link copied');
      if (a === 'settle') return settle(r, b); if (a === 'cancel') return cancel(r, b); }; }
  function settle(r, btn) { btn.classList.add('busy'); var signed;
    BW.signTx(r.tx).then(function (s) { signed = s; btn.textContent = 'Settling…'; return B.post('send', { txs: [s] }, 60000); })
      .then(function (out) { boom(); addT(Object.assign(ticketRec(r, r.tx, 'b'), { status: 'settled' })); B.toast('Settled. Both legs moved in one transaction.', 'ok', 6000); return loadReview(); })
      .catch(function (e) { btn.classList.remove('busy'); btn.textContent = 'Sign and settle'; B.toast(walletErr(e), 'err', 7000); }); }
  function cancel(r, btn) { btn.classList.add('busy');
    B.post('buildCancel', { wallet: BW.address, tx: r.tx }).then(function (c) { return signSend(c.txs[0]); }).then(function () { setTStatus(r.id, 'void'); B.toast('Cancelled. That signature can never land now.', 'ok'); return loadReview(); })
      .catch(function (e) { btn.classList.remove('busy'); B.toast(walletErr(e), 'err', 7000); }); }
  function boom() { if (B.rm || !window.gsap) return; var d = document.createElement('div'); d.className = 'boom'; d.innerHTML = '<div class="bk"><div class="h1"></div><div class="s"></div><div class="h2b"></div></div>'; document.body.appendChild(d);
    var tl = gsap.timeline({ onComplete: function () { d.remove(); } }); tl.fromTo(d.querySelector('.h1'), { xPercent: -120, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.45, ease: 'power4.in' }, 0).fromTo(d.querySelector('.h2b'), { xPercent: 120, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.45, ease: 'power4.in' }, 0)
      .to(d.querySelector('.s'), { opacity: 1, duration: 0.08 }).to(d.querySelector('.bk'), { scale: 1.04, duration: 0.12, yoyo: true, repeat: 1 }).to(d, { opacity: 0, duration: 0.5, delay: 0.5 }); }

  // ---------------------------------------------------------------- MY TICKETS
  function mine() { var box = $('#mineList'), L = loadT();
    var paint = function (inbox) { var all = L.slice(); (inbox || []).forEach(function (t) { if (!all.some(function (x) { return x.id === t.id; })) all.push({ id: t.id, tx: t.tx, a: t.a, b: t.b, give: { symbol: t.legA.symbol, ui: t.legA.ui, mint: t.legA.mint }, get: { symbol: t.legB.symbol, ui: t.legB.ui, mint: t.legB.mint }, created: t.created, role: t.role === 'started' ? 'a' : 'b', status: t.status, stored: true }); });
      if (!all.length) { box.innerHTML = '<div class="empty-c"><b>No tickets in this browser yet.</b>Tickets you build or open here show up with their live status. Nothing is stored on a server unless you post to the board.<br><a class="btn btn-w btn-sm" href="#new">Build a ticket</a></div>'; return; }
      var me = BW.address, waiting = all.filter(function (t) { return t.status === 'open' && me && t.b === me; });
      var rows = function (list) { return list.map(function (t) { var st = t.status || 'open', cls = { open: 'b-open', settled: 'b-settled', void: 'b-void', failed: 'b-failed' }[st] || 'b-void', mineA = t.role === 'a';
        return '<div class="row"><div class="pair">' + B.icon(t.give, 30) + B.icon(t.get, 30) + '</div><div class="rl"><b>' + B.amount(t.give.ui) + ' ' + esc(t.give.symbol) + ' ⇄ ' + B.amount(t.get.ui) + ' ' + esc(t.get.symbol) + '</b><span><span class="badge ' + cls + '" style="height:20px;font-size:9.5px;margin-right:8px">' + esc(st === 'void' ? 'cancelled' : st) + '</span>' + (mineA ? 'you started · for ' + B.short(t.b) : 'from ' + B.short(t.a)) + ' · ' + B.ago(t.created) + '</span></div><div class="ra">' +
          (t.tx ? '<a class="btn btn-g btn-sm" href="/desk#take=' + B.b64url(t.tx) + '">Review</a><button class="btn btn-g btn-sm" data-copy="' + esc(t.id) + '">Copy link</button>' : '') + '</div></div>'; }).join(''); };
      box.innerHTML = (waiting.length ? '<div class="sub-h">Waiting for your signature</div>' + rows(waiting) : '') + '<div class="sub-h">All tickets</div>' + rows(all.filter(function (t) { return waiting.indexOf(t) < 0; }));
      box.onclick = function (e) { var b = e.target.closest('[data-copy]'); if (!b) return; var t = all.find(function (x) { return x.id === b.dataset.copy; }); if (t && t.tx) B.copy(linkFor(t.tx), 'Link copied'); }; };
    paint();
    var txs = L.filter(function (t) { return t.tx && t.status !== 'settled'; }).map(function (t) { return t.tx; });
    var p1 = txs.length ? B.post('status', { txs: txs }).then(function (r) { L.forEach(function (t) { var s = r.status[t.id]; if (s) t.status = s.status; }); saveT(L); }).catch(function () {}) : Promise.resolve();
    var p2 = BW.address && B.state.stats && B.state.stats.storage ? B.api('tickets', { wallet: BW.address }).then(function (j) { return j.tickets; }).catch(function () { return []; }) : Promise.resolve([]);
    Promise.all([p1, p2]).then(function (x) { L = loadT(); paint(x[1]); }); }

  // ---------------------------------------------------------------- BOARD
  function board() { var body = $('#boardBody'), st = B.state.stats;
    if (!st) { body.innerHTML = '<div class="empty-c">Reading the desk…</div>'; return B.on('stats', function () { if (S.view === 'board') board(); }); }
    if (!st.storage) { body.innerHTML = '<div class="empty-c"><b>The public board is closed right now.</b>Deal links work without it: build a ticket for a named wallet and send them the link. The board opens when offer storage is switched on for this desk.<br><a class="btn btn-w btn-sm" href="#new">Build a ticket</a></div>'; return; }
    body.innerHTML = '<div class="empty-c">Loading offers…</div>';
    B.api('offers').then(function (j) { var O = (j.offers || []).filter(function (o) { return o.status === 'open'; }), me = BW.address;
      var list = O.length ? O.map(function (o) { return '<div class="row"><div class="pair">' + B.icon({ symbol: o.give.symbol, mint: o.give.mint, icon: o.icons && o.icons.give }, 30) + B.icon({ symbol: o.want.symbol, mint: o.want.mint, icon: o.icons && o.icons.want }, 30) + '</div><div class="rl"><b>Gives ' + B.amount(o.give.ui) + ' ' + esc(o.give.symbol) + ' · wants ' + B.amount(o.want.ui) + ' ' + esc(o.want.symbol) + '</b><span>' + (o.giveUsd ? '≈ ' + B.usd(o.giveUsd) + ' for ' + B.usd(o.wantUsd) + ' · ' : '') + 'maker ' + B.short(o.maker) + (o.private ? ' · private' : '') + ' · ends ' + new Date(o.expires).toLocaleDateString() + (o.funded === false ? ' · maker no longer holds it' : '') + (o.note ? ' · “' + esc(o.note) + '”' : '') + '</span></div><div class="ra">' + (me === o.maker ? '<button class="btn btn-g btn-sm" data-cx="' + o.id + '">Cancel offer</button>' : '<button class="btn btn-w btn-sm" data-take="' + o.id + '">Take</button>') + '</div></div>'; }).join('') : '<div class="empty-c"><b>No open offers yet.</b>Post the first one below.</div>';
      body.innerHTML = '<div class="list">' + list + '</div><div class="bform"><span class="lbl mono">Post an offer</span><div class="two-i"><button class="tok empty" id="boG" type="button">You give</button><input class="md-search" id="boGa" placeholder="Amount you give" inputmode="decimal"></div><div class="two-i"><button class="tok empty" id="boW" type="button">You want</button><input class="md-search" id="boWa" placeholder="Amount you want" inputmode="decimal"></div><div class="two-i"><input class="md-search" id="boP" placeholder="Only for this wallet (optional)"><input class="md-search" id="boN" placeholder="Note (optional)" maxlength="140"></div><button class="btn btn-w" id="boGo" type="button">Sign and post</button><p class="fine">Posting signs a message, not a transaction. It moves nothing and costs nothing.</p></div>';
      var bo = { g: null, w: null }; $('#boG').onclick = function () { pick('You give').then(function (t) { if (t) { bo.g = t; tokBtn($('#boG'), t); } }); }; $('#boW').onclick = function () { pick('You want', { holdings: false }).then(function (t) { if (t) { bo.w = t; tokBtn($('#boW'), t); } }); };
      $('#boGo').onclick = function () { var btn = this; if (!bo.g || !bo.w) return B.toast('Pick both tokens.'); needWallet().then(function (me) { btn.classList.add('busy'); return B.post('prepareOffer', { wallet: me, give: { mint: bo.g.mint, amount: num($('#boGa').value) }, get: { mint: bo.w.mint, amount: num($('#boWa').value) }, private: $('#boP').value.trim() || null, note: $('#boN').value, hours: 72 }); })
        .then(function (p) { return BW.signMsg(p.message).then(function (sig) { return B.post('postOffer', { offer: p.offer, sig: sig, enc: 'base64' }); }); }).then(function () { B.toast('Offer posted.', 'ok'); board(); }).catch(function (e) { btn.classList.remove('busy'); B.toast(walletErr(e), 'err'); }); };
      body.onclick = function (e) { var t = e.target.closest('[data-take]'), c = e.target.closest('[data-cx]');
        if (t) needWallet().then(function () { buildFlow(t.dataset.take); }).catch(function (er) { B.toast(walletErr(er), 'err'); });
        if (c) needWallet().then(function (me) { return B.post('prepareCancelOffer', { wallet: me, id: c.dataset.cx }); }).then(function (p) { return BW.signMsg(p.message).then(function (sig) { return B.post('cancelOffer', { id: c.dataset.cx, sig: sig, enc: 'base64' }); }); }).then(function () { B.toast('Offer cancelled.', 'ok'); board(); }).catch(function (er) { B.toast(walletErr(er), 'err'); }); }; })
      .catch(function (e) { body.innerHTML = '<div class="empty-c">' + esc(e.message) + '</div>'; }); }
  B.on('stats', function (s) { $('#boardState').textContent = s.storage ? 'open' : 'closed'; $('#noteF').hidden = !s.storage; paintNew(); });

  // ---------------------------------------------------------------- TOOLS
  var toolsInit = false;
  function tools() { if (toolsInit) return; toolsInit = true;
    catP.then(function () { S.tools.t = S.catMap[BONK] || null; S.tools.h = S.catMap[BONK] || null; tokBtn($('#tiTok'), S.tools.t); tokBtn($('#thTok'), S.tools.h); });
    $('#tiTok').onclick = function () { pick('Pool check', { holdings: true }).then(function (t) { if (t) { S.tools.t = t; tokBtn($('#tiTok'), t); } }); };
    $('#thTok').onclick = function () { pick('Find a buyer').then(function (t) { if (t) { S.tools.h = t; tokBtn($('#thTok'), t); } }); };
    $('#tiGo').onclick = function () { var t = S.tools.t, o = $('#tiOut'); if (!t) return; o.textContent = 'Asking Jupiter…'; B.api('poolcheck', { mint: t.mint, usd: num($('#tiUsd').value) }).then(function (q) { o.innerHTML = 'Selling ' + B.usd(q.spotUsd) + ' of ' + esc(q.token.symbol) + ' right now:<span class="bigv">' + q.impactPct.toFixed(2) + '% impact</span>The pool pays about <b>' + B.usd(q.poolUsd) + '</b> (' + B.sol(q.poolSol, 3) + '). That’s <b>' + B.usd(q.lossUsd) + '</b> left on the table. Route: ' + esc((q.route || []).join(' → ')) + '.'; }).catch(function (e) { o.textContent = e.message; }); };
    $('#tbAddr').value = BW.address || ''; $('#tbGo').onclick = function () { var a = $('#tbAddr').value.trim() || BW.address, o = $('#tbOut'); if (!a) return B.toast('Paste a wallet address, or connect yours.'); o.textContent = 'Reading the wallet and quoting each bag…';
      B.api('bags', { addr: a }, 40000).then(function (v) { if (!v.bags.length) { o.textContent = 'No bags over $20 in this wallet.'; return; } o.innerHTML = '<div class="scroll"><table><tr><th>Bag</th><th>Value</th><th>Pool impact</th><th>Left on table</th></tr>' + v.bags.map(function (b) { return '<tr><td><span class="tk2">' + B.icon(b, 20) + esc(b.symbol) + '</span></td><td>' + B.usd(b.usd) + '</td><td class="down">' + (b.impactPct != null ? b.impactPct.toFixed(2) + '%' : '—') + '</td><td>' + (b.lossUsd != null ? B.usd(b.lossUsd) : '—') + '</td></tr>'; }).join('') + '</table></div>'; }).catch(function (e) { o.textContent = e.message; }); };
    $('#thGo').onclick = function () { var t = S.tools.h, o = $('#thOut'); if (!t) return; o.textContent = 'Reading the largest holders…'; B.api('holders', { mint: t.mint }, 30000).then(function (h) { o.innerHTML = '<p style="margin:0 0 8px">Wallets that already hold size are natural buyers for a block. Pool and program accounts are marked.</p><div class="scroll"><table><tr><th>Holder</th><th>Share</th><th>Value</th></tr>' + h.holders.slice(0, 20).map(function (x) { return '<tr><td><a href="' + B.solscan(x.owner, 'account') + '" target="_blank" rel="noopener">' + B.short(x.owner, 5) + '</a>' + (x.wallet ? '' : ' <span style="color:var(--dim)">program</span>') + '</td><td>' + (x.pct != null ? x.pct.toFixed(2) + '%' : '—') + '</td><td>' + B.usd(x.usd, true) + '</td></tr>'; }).join('') + '</table></div>'; }).catch(function (e) { o.textContent = e.message; }); };
    var od = $('#tdOut'); od.textContent = 'Reading recent trades…'; B.api('dumps', null, 40000).then(function (d) { var L = (d.dumps || []).slice(0, 30); if (!L.length) { od.textContent = 'No sells over $500 in the trending pools just now.'; return; } od.innerHTML = '<div class="scroll"><table><tr><th>Coin</th><th>Sold</th><th>Of the pool</th><th>Wallet</th><th>When</th></tr>' + L.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td class="down">$' + B.int(x.usd) + '</td><td>' + (x.ofPool != null ? (x.ofPool * 100).toFixed(2) + '%' : '—') + '</td><td>' + B.short(x.wallet) + '</td><td>' + (x.tx ? '<a href="' + B.solscan(x.tx) + '" target="_blank" rel="noopener">' + B.ago(x.at) + ' ↗</a>' : B.ago(x.at)) + '</td></tr>'; }).join('') + '</table></div>'; }).catch(function (e) { od.textContent = e.message; }); }

  // ---------------------------------------------------------------- SLOTS
  function slots() { var body = $('#slotsBody'); if (!BW.address) { body.innerHTML = '<div class="empty-c"><b>Connect a wallet to see its slots.</b>Slot addresses are derived from your wallet with the seeds block-0 to block-7.<br><button class="btn btn-w btn-sm" id="slC">Connect wallet</button></div>'; $('#slC').onclick = function () { BW.picker(); }; return; }
    body.innerHTML = '<div class="empty-c">Reading your slots from the chain…</div>';
    B.api('nonces', { wallet: BW.address }).then(function (j) { var N = j.nonces, open = loadT().filter(function (t) { return t.role === 'a' && (t.status === 'open' || !t.status); }), held = {}; open.forEach(function (t) { held[t.nonceAccount] = t; });
      body.innerHTML = '<div class="sgrid">' + N.map(function (n) { var t = held[n.address], cls = !n.exists ? '' : (t || n.busy) ? 'busy' : 'ready';
        return '<div class="sl ' + cls + '"><b>block-' + n.slot + '</b><span>' + (n.exists ? B.short(n.address, 6) + '<br>' + B.sol(n.lamports / 1e9, 7) : 'not opened') + '</span><em>' + (!n.exists ? 'empty' : t ? 'holding ' + esc(t.give.symbol) + ' ⇄ ' + esc(t.get.symbol) : n.busy ? 'holding a ticket' : 'ready') + '</em></div>'; }).join('') + '</div>' +
        '<div class="sacts"><button class="btn btn-g btn-sm" id="slOpen">Open a slot</button><button class="btn btn-g btn-sm" id="slClose">Close free slots</button><p>' + N.filter(function (n) { return n.exists; }).length + ' of 8 open. Slots holding a ticket from this browser are kept.</p></div>';
      $('#slOpen').onclick = function () { var b = this; b.classList.add('busy'); B.post('buildNonce', { wallet: BW.address }).then(function (r) { return signSend(r.txs[0]); }).then(function () { B.toast('Slot opened.', 'ok'); slots(); }).catch(function (e) { b.classList.remove('busy'); B.toast(walletErr(e), 'err'); }); };
      $('#slClose').onclick = function () { var b = this; b.classList.add('busy'); B.post('buildNonceRefund', { wallet: BW.address, keep: Object.keys(held) }).then(function (r) { return signSend(r.txs[0]).then(function () { B.toast('Closed ' + r.slots + ' slot' + (r.slots > 1 ? 's' : '') + ', ' + B.sol(r.sol, 6) + ' back to your wallet.', 'ok'); }); }).then(slots).catch(function (e) { b.classList.remove('busy'); B.toast(walletErr(e), 'err'); }); }; })
      .catch(function (e) { body.innerHTML = '<div class="empty-c">' + esc(e.message) + '</div>'; }); }

  // ---------------------------------------------------------------- start
  var q = new URLSearchParams(location.search);
  catP.then(function () { var g = q.get('give'), t = q.get('get');
    var dflt = function (m) { return m ? lookup(m).catch(function () { return null; }) : Promise.resolve(null); };
    Promise.all([dflt(g), dflt(t)]).then(function (x) { if (x[0]) setTok('a', x[0]); if (x[1]) setTok('b', x[1]); if (!S.get) setTok('b', S.catMap[g === SOL ? USDC : SOL] || null); if (!x[0] && !g) tokBtn($('#tokA'), null); tokChanged(); }); });
  tokBtn($('#tokA'), null); tokBtn($('#tokB'), null); paintCnt(); paintNew(); route();
})();
