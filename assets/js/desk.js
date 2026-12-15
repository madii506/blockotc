/* BLOCK desk on BNB Chain: build a ticket, sign it (free), send the link; review a link, settle both legs in one transaction.
   Plus my tickets, the board, tools and approvals. Settlement runs on the 1inch Limit Order Protocol; BLOCK never holds funds. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var S = { view: 'new', give: null, get: null, tools: { t: null }, wv: null, cat: [], catMap: {}, review: null, rvInput: null, U: null };
  B.boot({});
  var esc = B.esc, lc = function (s) { return String(s || '').toLowerCase(); };

  // ---------------------------------------------------------------- token catalog + lookups
  function norm(t) { return t && { addr: t.addr, symbol: t.sym || t.symbol, sym: t.sym || t.symbol, name: t.name || '', dec: t.dec, logo: t.logo || null, img: t.img || null, usd: t.usd != null ? t.usd : null, ch24: t.ch24, kind: t.kind || null, liq: t.liq || null }; }
  function addCat(list, kind) { (list || []).forEach(function (t) { if (!t || !t.addr) return; var n = norm(t); n.kind = kind || n.kind; var k = lc(n.addr); if (!S.catMap[k]) { S.catMap[k] = n; S.cat.push(n); } else if (n.usd != null && S.catMap[k].usd == null) S.catMap[k].usd = n.usd; }); }
  var catP = Promise.all([B.api('universe', null, 25000).catch(function () { return null; }), B.api('markets', null, 25000).catch(function () { return null; })]).then(function (r) { var u = r[0], mk = r[1];
    if (u) { S.U = u; BW.setChain(u.chain); if (u.chain && u.chain.explorer) B.explorer = u.chain.explorer; addCat(u.tokens.filter(function (t) { return t.kind === 'major' || t.kind === 'cash'; }));
      addCat(u.tokens.filter(function (t) { return t.kind === 'coin'; })); addCat(u.tokens.filter(function (t) { return t.kind === 'stock' || t.kind === 'etf'; }), 'stock'); var b = S.catMap.bnb; if (b && b.usd) B.setLive('bnb', B.price(b.usd)); }
    if (mk) addCat((mk.trending || []).filter(function (t) { return !S.catMap[lc(t.addr)]; }), 'trending'); return S.cat; }).catch(function () { return S.cat; });
  function lookup(a) { var k = lc(a); if (S.catMap[k]) return Promise.resolve(S.catMap[k]); return B.api('token', { addr: a }).then(function (t) { var n = norm(t); S.catMap[k] = n; S.cat.push(n); return n; }); }
  function priceOf(a) { var t = S.catMap[lc(a)]; return t && t.usd > 0 ? t.usd : null; }
  function held(a) { if (!S.wv) return null; if (lc(a) === 'bnb') return S.wv.bnb.ui; var t = S.wv.tokens.find(function (x) { return lc(x.addr) === lc(a); }); return t ? t.ui : 0; }
  function tokBtn(el, t) { if (!t) { el.innerHTML = 'Pick a token'; el.classList.add('empty'); return; } el.classList.remove('empty'); el.innerHTML = B.icon(t, 26) + '<span>' + esc(t.symbol) + '</span>'; }

  // ---------------------------------------------------------------- modal + token picker + flow steps
  var md = $('#modal'), mdBody = $('#mdBody');
  function openModal(title, html) { $('#mdTitle').textContent = title; mdBody.innerHTML = html; md.hidden = false; return mdBody; }
  function closeModal() { md.hidden = true; mdBody.innerHTML = ''; if (S.flowReject) { var r = S.flowReject; S.flowReject = null; r(new Error('closed')); } }
  md.addEventListener('click', function (e) { if (e.target === md || e.target.closest('.md-x')) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !md.hidden) closeModal(); });
  function pick(title, opts) { opts = opts || {};
    return new Promise(function (resolve) { catP.then(function () {
      var body = openModal(title, '<input class="md-search" placeholder="Search a name, ticker, or paste a token address (0x…)" autocomplete="off" spellcheck="false"><div class="tl"></div>');
      var inp = $('.md-search', body), box = $('.tl', body);
      function row(t, extra) { return '<button class="tl-row" data-m="' + esc(t.addr) + '">' + B.icon(t, 30) + '<div><b>' + esc(t.symbol) + '</b><span>' + esc(t.name || t.kind || '') + '</span></div><em>' + (extra || (t.usd ? B.price(t.usd) : '')) + '</em></button>'; }
      function paint() { var q = inp.value.trim(), ql = q.toLowerCase(), html = '';
        if (/^0x[0-9a-fA-F]{40}$/.test(q) && !S.catMap[ql]) html += '<div class="tl-sec">Token address</div><button class="tl-row" data-m="' + esc(q) + '" data-look="1"><span class="ph" style="width:30px;height:30px">?</span><div><b>Use this token</b><span>' + esc(B.short(q, 6)) + '</span></div><em>look up</em></button>';
        var match = function (t) { return !ql || t.symbol.toLowerCase().indexOf(ql) >= 0 || (t.name || '').toLowerCase().indexOf(ql) >= 0 || lc(t.addr) === ql; };
        if (S.wv && opts.holdings !== false) { var hs = [S.wv.bnb].concat(S.wv.tokens).map(function (t) { var n = norm(t); n.amount = t.ui; n.value = t.value; return n; }).filter(function (t) { return t.amount > 0 && match(t); });
          if (hs.length) html += '<div class="tl-sec">In your wallet</div>' + hs.slice(0, 40).map(function (t) { return row(t, B.amount(t.amount) + (t.value != null ? '<br><span style="color:var(--dim)">' + B.usd(t.value) + '</span>' : '')); }).join(''); }
        [['major', 'BNB and majors'], ['cash', 'Stablecoins'], ['coin', 'Memecoins'], ['stock', 'Stocks (bStocks)'], ['trending', 'Trending on BNB Chain']].forEach(function (g) { var L = S.cat.filter(function (t) { return t.kind === g[0] && match(t); }); if (L.length) html += '<div class="tl-sec">' + g[1] + '</div>' + L.slice(0, 80).map(function (t) { return row(t); }).join(''); });
        box.innerHTML = html || '<p style="color:var(--dim);font-size:13.5px;padding:10px 4px">Nothing matches. Paste the token’s address.</p>'; }
      paint(); inp.addEventListener('input', paint); setTimeout(function () { inp.focus(); }, 50);
      box.addEventListener('click', function (e) { var b = e.target.closest('.tl-row'); if (!b) return; var m = b.dataset.m;
        if (b.dataset.look) { b.querySelector('em').textContent = 'reading…'; lookup(m).then(function (t) { closeModal(); resolve(t); }).catch(function (er) { b.querySelector('em').textContent = er.message; }); return; }
        var t = S.catMap[lc(m)]; if (!t && S.wv) { var w = S.wv.tokens.find(function (x) { return lc(x.addr) === lc(m); }); if (w) { t = norm(w); S.catMap[lc(m)] = t; S.cat.push(t); } } closeModal(); resolve(t || null); });
    }); }); }
  function flow(title, steps, intro) { var body = openModal(title, '<div class="flow">' + (intro ? '<p>' + intro + '</p>' : '') + '<ol class="fsteps">' + steps.map(function (s, i) { return '<li data-i="' + i + '"><i></i><span>' + s + '</span></li>'; }).join('') + '</ol><p class="ferr" hidden></p></div>');
    var F = { set: function (i, st, text) { var li = $('li[data-i="' + i + '"]', body); if (!li) return; li.className = st || ''; if (text) li.querySelector('span').innerHTML = text; },
      add: function (text) { var ol = $('.fsteps', body), i = ol.children.length, li = document.createElement('li'); li.dataset.i = i; li.innerHTML = '<i></i><span>' + text + '</span>'; ol.appendChild(li); return i; },
      fail: function (i, msg) { F.set(i, 'err'); var p = $('.ferr', body); p.hidden = false; p.style.color = 'var(--down)'; p.textContent = msg; }, body: body };
    return F; }
  function failAt(F, e) { if (e && e.message === 'closed') return; var li = $$('.fsteps li', F.body).find(function (x) { return x.className === 'on'; }); F.fail(li ? +li.dataset.i : 0, walletErr(e)); }

  // ---------------------------------------------------------------- local tickets (this browser)
  var LT = 'block:bnb-tickets';
  function loadT() { try { return JSON.parse(localStorage.getItem(LT) || '[]'); } catch (e) { return []; } }
  function saveT(L) { try { localStorage.setItem(LT, JSON.stringify(L.slice(0, 120))); } catch (e) {} paintCnt(); }
  function addT(t) { var L = loadT().filter(function (x) { return x.hash !== t.hash; }); L.unshift(t); saveT(L); }
  function setTStatus(h, st) { var L = loadT(); L.forEach(function (x) { if (x.hash === h) x.status = st; }); saveT(L); }
  function paintCnt() { var n = loadT().filter(function (t) { return t.status === 'open' || !t.status; }).length, c = $('#mineCnt'); c.hidden = !n; c.textContent = n; }
  function linkPath(o, s, n) { return '/desk#take=' + B.utf8b64url(JSON.stringify({ o: o, s: s, n: n || undefined })); }
  function linkFor(o, s, n) { return location.origin + linkPath(o, s, n); }
  function legRec(L) { return { sym: L.sym, amount: L.amount, addr: L.addr, logo: L.logo || null, img: L.img || null }; }
  function ticketRec(r, role) { return { hash: r.hash, o: r.order, s: r.sig, n: r.note || '', maker: r.maker, to: r.to || null, give: legRec(r.give), get: legRec(r.get), expiry: r.expiry, created: Date.now(), role: role, status: r.status ? r.status.status : 'open' }; }

  // ---------------------------------------------------------------- wallet
  function paintWallet() { var a = BW.address, btn = $('#wbtn');
    if (!a) { btn.classList.remove('on'); $('#wlabel').textContent = 'Connect wallet'; $('#wmenu').hidden = true; S.wv = null; paintNew(); return; }
    btn.classList.add('on'); $('#wlabel').textContent = BW.onChain || !S.U ? B.short(a, 4) : 'Switch to BNB Chain'; $('#wmAddr').textContent = B.short(a, 6); $('#wmScan').href = B.scan(a, 'address'); if (BW.icon) $('#wmIcon').src = BW.icon; else $('#wmIcon').removeAttribute('src');
    B.api('wallet', { addr: a }).then(function (v) { if (BW.address !== a) return; S.wv = v; $('#wmBal').textContent = B.bnb(v.bnb.ui, 4) + (v.total ? ' · wallet ' + B.usd(v.total, true) : ''); paintNew(); if (S.view === 'approvals') approvals(); }).catch(function () { $('#wmBal').textContent = 'balance unavailable right now'; });
    paintNew(); if (S.review) renderReview(S.review); }
  BW.on(function (ev) { if (ev === 'list') return; paintWallet(); if ((ev === 'connect' || ev === 'account') && S.view === 'mine') mine(); if ((ev === 'connect' || ev === 'account') && S.rvInput && S.view === 'take') loadReview(); });
  $('#wbtn').addEventListener('click', function (e) { e.stopPropagation(); if (BW.address) { if (!BW.onChain && S.U) return BW.ensureChain().then(paintWallet).catch(function (er) { B.toast(walletErr(er), 'err'); }); $('#wmenu').hidden = !$('#wmenu').hidden; } else BW.picker(); });
  document.addEventListener('click', function (e) { if (!e.target.closest('#wmenu')) $('#wmenu').hidden = true; });
  $('#wmenu').addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (!b) return; var act = b.dataset.act; $('#wmenu').hidden = true;
    if (act === 'copy') B.copy(BW.address, 'Address copied'); if (act === 'out') BW.disconnect(); if (act === 'switch') BW.disconnect().then(function () { BW.picker(); }); });
  function needWallet() { return BW.address ? Promise.resolve(BW.address) : BW.picker().then(function (a) { if (!a) throw new Error('Connect a wallet first'); return a; }); }
  function walletErr(e) { var m = (e && (e.shortMessage || e.message)) || String(e); if ((e && e.code === 4001) || /reject|denied|cancel|declin/i.test(m)) return 'You declined in your wallet. Nothing was signed or sent.'; return m; }
  // send one prepared transaction and wait until it is in a block
  function sendWait(tx) { return BW.sendTx(tx).then(function (h) { return BW.wait(h).then(function () { return h; }); }); }

  // ---------------------------------------------------------------- routing
  function show(v) { S.view = v; $$('.view').forEach(function (x) { x.classList.toggle('on', x.dataset.view === v); }); $$('.d-tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.v === v); });
    if (v === 'mine') mine(); if (v === 'board') board(); if (v === 'tools') tools(); if (v === 'approvals') approvals(); window.scrollTo(0, 0); }
  function route() { var h = location.hash || '#new'; if (!md.hidden) closeModal();
    if (h.indexOf('#take=') === 0) { show('take'); var raw = h.slice(6); $('#tkIn').value = location.origin + '/desk' + h.slice(0, 40) + '…';
      try { var j = JSON.parse(B.unutf8b64url(raw)); S.rvInput = { o: j.o, s: j.s, n: j.n }; } catch (e) { S.rvInput = null; $('#rv').hidden = false; $('#rv').innerHTML = '<div class="rv-h"><span class="badge b-failed">can’t read</span><span class="rv-id">That link is cut off or not a BLOCK link.</span></div>'; return; }
      return loadReview(); }
    var v = h.slice(1); show(['new', 'take', 'mine', 'board', 'tools', 'approvals'].indexOf(v) >= 0 ? v : 'new'); }
  addEventListener('hashchange', route);

  // ---------------------------------------------------------------- NEW TICKET
  var amtA = $('#amtA'), amtB = $('#amtB'), cp = $('#cp'), ttl = $('#ttl');
  function num(v) { var x = parseFloat(String(v).replace(/,/g, '').replace(/\s/g, '')); return isFinite(x) ? x : 0; }
  function setTok(side, t) { S[side === 'a' ? 'give' : 'get'] = t; tokBtn($(side === 'a' ? '#tokA' : '#tokB'), t); paintNew(); if (side === 'a') poolPreview(); warnPreview(); }
  $('#tokA').addEventListener('click', function () { pick('You give').then(function (t) { if (t) { if (S.get && lc(S.get.addr) === lc(t.addr)) setTok('b', S.give); setTok('a', t); } }); });
  $('#tokB').addEventListener('click', function () { pick('You get', { holdings: false }).then(function (t) { if (t) { if (S.give && lc(S.give.addr) === lc(t.addr)) setTok('a', S.get); setTok('b', t); } }); });
  $('#flip').addEventListener('click', function () { var g = S.give, a = amtA.value; S.give = S.get; S.get = g; amtA.value = amtB.value; amtB.value = a; tokBtn($('#tokA'), S.give); tokBtn($('#tokB'), S.get); paintNew(); poolPreview(); warnPreview(); });
  $('#maxA').addEventListener('click', function () { if (!S.give) return; var h = held(S.give.addr); if (h == null) return B.toast('Connect a wallet to use your balance.'); if (lc(S.give.addr) === 'bnb') h = Math.max(0, h - 0.005); amtA.value = trimNum(h); paintNew(); poolPreview(); });
  $('#balA').addEventListener('click', function () { $('#maxA').click(); });
  $('#mktB').addEventListener('click', function () { var pa = S.give && priceOf(S.give.addr), pb = S.get && priceOf(S.get.addr), a = num(amtA.value); if (!(pa && pb && a)) return B.toast('Pick both tokens and an amount first.'); amtB.value = trimNum(a * pa / pb); paintNew(); });
  function trimNum(x) { if (!isFinite(x) || x <= 0) return ''; var d = x >= 1000 ? 2 : x >= 1 ? 4 : 8; return String(+x.toFixed(d)); }
  [amtA, amtB].forEach(function (i) { i.addEventListener('input', function () { i.value = i.value.replace(/[^0-9.,]/g, ''); paintNew(); if (i === amtA) poolPreview(); }); });
  $('#cpPaste').addEventListener('click', function () { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { cp.value = t.trim(); paintNew(); }).catch(function () { cp.focus(); }); else cp.focus(); });
  cp.addEventListener('input', paintNew); if (ttl) ttl.addEventListener('change', paintNew);
  function cpState() { var v = cp.value.trim(); if (!v) return { ok: false, msg: 'Only this wallet will be able to settle the ticket.' }; if (!/^0x[0-9a-fA-F]{40}$/.test(v)) return { ok: false, bad: true, msg: 'That doesn’t look like a BNB Chain address (0x…).' }; if (BW.address && lc(v) === lc(BW.address)) return { ok: false, bad: true, msg: 'That’s your own wallet. Paste the other side’s.' }; return { ok: true, msg: 'Only ' + B.short(v, 5) + ' can settle this ticket.' }; }
  function ttlLabel() { var s = +(ttl && ttl.value) || 86400; return s >= 86400 ? (s / 86400) + (s === 86400 ? ' day' : ' days') : (s / 3600) + (s === 3600 ? ' hour' : ' hours'); }
  function paintNew() { var g = S.give, t = S.get, a = num(amtA.value), b = num(amtB.value), st = B.state.stats || {}, c0 = st.costs || null;
    var pa = g && priceOf(g.addr), pb = t && priceOf(t.addr), va = pa && a ? pa * a : null, vb = pb && b ? pb * b : null;
    $('#valA').textContent = va ? '≈ ' + B.usd(va) : ' '; $('#valB').textContent = vb ? '≈ ' + B.usd(vb) : ' ';
    var h = g ? held(g.addr) : null; $('#balA').textContent = h != null && g ? 'balance ' + B.amount(h) : ''; var hb = t ? held(t.addr) : null; $('#balB').textContent = hb != null && t ? 'you hold ' + B.amount(hb) : '';
    $('#balA').classList.toggle('down', !!(h != null && a > h));
    var r = $('#ratio'); if (g && t && a && b) { var px = b / a, edge = va && vb ? (vb - va) / va : null; r.innerHTML = '1 ' + esc(g.symbol) + ' = <b>' + B.amount(px) + ' ' + esc(t.symbol) + '</b>' + (edge != null ? ' · <span class="' + (edge >= 0 ? 'up' : 'down') + '">' + Math.abs(edge * 100).toFixed(2) + '% ' + (edge >= 0 ? 'above' : 'below') + ' market</span>' : ' · no market price to compare'); } else r.innerHTML = ' ';
    var c = cpState(), hint = $('#cpHint'); hint.textContent = c.msg; hint.className = 'hint mono' + (c.bad ? ' bad' : c.ok ? ' good' : '');
    $('#pvA').textContent = g && a ? B.amount(a) + ' ' + g.symbol : (g ? g.symbol : '—'); $('#pvB').textContent = t && b ? B.amount(b) + ' ' + t.symbol : (t ? t.symbol : '—');
    $('#pvAv').textContent = va ? '≈ ' + B.usd(va) : ' '; $('#pvBv').textContent = vb ? '≈ ' + B.usd(vb) : ' '; $('#pvBlock').classList.toggle('ready', !!(g && t && a && b && c.ok));
    var gBnb = g && lc(g.addr) === 'bnb', cost = function (k) { return c0 && c0[k] ? (c0[k].usd != null ? '≈ ' + B.usd(c0[k].usd) : B.bnb(c0[k].bnb, 6)) : '—'; };
    $('#pvSign').textContent = 'free · a signature, not a transaction'; $('#pvApprove').textContent = g ? cost('approve') + (gBnb ? ' + wrap ' + cost('wrap') : '') + ', only if needed' : '—';
    $('#pvFill').textContent = cost('fill') + ', paid by them'; $('#pvValid').textContent = ttlLabel() + ', or until you cancel'; $('#pvFee').textContent = st.feeBps ? (st.feeBps / 100).toFixed(2) + '%' : 'none';
    var btn = $('#build'), lbl = !BW.address ? 'Connect a wallet' : !g ? 'Pick what you give' : !t ? 'Pick what you get' : !a ? 'Enter how much you give' : !b ? 'Enter how much you get' : (h != null && a > h) ? 'You don’t hold that much ' + g.symbol : !c.ok ? 'Paste their wallet' : 'Build and sign';
    btn.textContent = lbl; btn.disabled = !!BW.address && lbl !== 'Build and sign'; }
  var pT = null; function poolPreview() { clearTimeout(pT); var g = S.give, a = num(amtA.value), out = $('#pvPoolT');
    if (!g) { out.innerHTML = 'Pick what you give to see what the pools would pay for it right now.'; return; } if (g.kind === 'cash' || lc(g.addr) === 'bnb') { out.innerHTML = 'You’re giving ' + esc(g.symbol) + ', so there’s no pool sell to compare. The price is whatever you both sign.'; return; }
    if (!a) { out.innerHTML = 'Enter an amount to ask KyberSwap what the pools would pay.'; return; }
    out.innerHTML = 'Asking KyberSwap…'; pT = setTimeout(function () { B.api('poolcheck', { addr: g.addr, amount: a }, 20000).then(function (q) { if (num(amtA.value) !== a) return;
      out.innerHTML = 'Selling ' + B.amount(q.amount) + ' ' + esc(g.symbol) + ' into the pools right now pays about <b>' + B.usd(q.outUsd) + '</b> (' + B.bnb(q.outBnb, 3) + ')' + (q.impactPct != null ? ', a <b class="down">' + q.impactPct.toFixed(2) + '%</b> hit, or <b>' + B.usd(q.lossUsd) + '</b> left on the table' : '') + '. Best route via ' + esc((q.dexes || []).join(', ') || 'KyberSwap') + '.';
    }).catch(function (e) { out.textContent = 'KyberSwap: ' + e.message; }); }, 450); }
  function warnPreview() { var box = $('#pvWarn'), L = [S.give, S.get].filter(Boolean), html = '';
    L.forEach(function (t) { if (t.usd == null && lc(t.addr) !== 'bnb') html += '<div><b>' + esc(t.symbol) + ':</b> no reliable market price right now, so the desk can’t show its dollar value. Check the amounts yourself.</div>';
      else if (t.kind === 'stock' && t.liq != null && t.liq < 20000) html += '<div><b>' + esc(t.symbol) + ':</b> its pools are thin (' + B.usd(t.liq, true) + ' of liquidity), which is what a block trade is for.</div>';
      if (t.kind === 'trending' || t.kind === 'token') html += '<div><b>' + esc(t.symbol) + ':</b> not on the desk’s list. Check the address: ' + esc(B.short(t.addr, 6)) + '.</div>'; });
    box.innerHTML = html; box.hidden = !html; box.classList.remove('bad'); }

  $('#build').addEventListener('click', function () { if (!BW.address) return BW.picker(); buildFlow(); });
  function buildFlow(boardMode, bo) {
    var g = bo ? bo.g : S.give, t = bo ? bo.w : S.get, a = bo ? bo.ga : num(amtA.value), b = bo ? bo.wa : num(amtB.value), to = boardMode ? null : cp.value.trim(), me = BW.address, life = bo ? bo.ttl : (+(ttl && ttl.value) || 86400);
    var F = flow(boardMode ? 'Post an offer' : 'Build your ticket', ['Check balances and build the ticket', 'Sign the ticket in your wallet (free, no transaction)', 'Check it the way they will'], boardMode ? 'Anyone can take a board offer until it expires or you cancel it.' : 'Nothing moves until they settle it. You can cancel any time before that.');
    var P;
    F.set(0, 'on');
    BW.ensureChain().then(function () { return B.post('prepare', { maker: me, to: to, board: !!boardMode, give: { token: g.addr, amount: String(a) }, get: { token: t.addr, amount: String(b) }, ttl: life }); })
      .then(function (p) { P = p; F.set(0, 'ok', 'Built: ' + B.amount(p.give.amount) + ' ' + esc(p.give.sym) + ' for ' + B.amount(p.get.amount) + ' ' + esc(p.get.sym));
        // wrap and approve first, if the wallet needs them (each is one small transaction)
        var idx = p.steps.map(function (s) { var i = F.add(esc(s.label)); var li = $('li[data-i="' + i + '"]', F.body), sig = $('li[data-i="1"]', F.body); sig.parentNode.insertBefore(li, sig); return i; });
        return p.steps.reduce(function (pr, s, k) { return pr.then(function () { F.set(idx[k], 'on'); return sendWait(s).then(function (h) { F.set(idx[k], 'ok', esc(s.label) + ' · <a href="' + B.scan(h) + '" target="_blank" rel="noopener">done ↗</a>'); }); }); }, Promise.resolve()); })
      .then(function () { F.set(1, 'on'); return BW.signTyped(P.typed); })
      .then(function (sig) { F.set(1, 'ok', 'Signed by your wallet'); F.set(2, 'on'); var note = boardMode ? (bo.note || '') : ($('#note') ? $('#note').value : '');
        return B.post('save', { o: P.order, s: sig, to: to, note: note, board: !!boardMode }).catch(function (e) { if (boardMode) throw e; return { hash: P.hash, link: linkPath(P.order, sig, note), stored: false }; })
          .then(function (sv) { return B.post('review', { o: P.order, s: sig, n: note }).then(function (rv) { return { sv: sv, rv: rv, sig: sig, note: note }; }); }); })
      .then(function (x) { F.set(2, 'ok', 'Read back from the signed order: ' + (x.rv.checks.makerHolds && x.rv.checks.makerApproved ? 'your leg is covered' : 'your leg is not covered yet'));
        var rec = ticketRec(x.rv, 'maker'); rec.to = to || null; addT(rec); setTimeout(function () { closeModal(); if (boardMode) { B.toast('Offer posted to the board.', 'ok'); board(); } else done(x); }, 500); })
      .catch(function (e) { failAt(F, e); }); }
  function done(x) { var rv = x.rv, link = linkFor(rv.order, rv.sig, x.note), box = $('#done'), to = cp.value.trim();
    box.innerHTML = '<span class="lbl mono">Ticket ' + esc(rv.hash.slice(0, 10)) + ' · signed by you</span><h2>Send this link to ' + esc(B.short(to, 5)) + '.</h2><p>The signed ticket is inside the link. Anyone can open it, but only ' + esc(B.short(to, 5)) + ' can settle it, until ' + new Date(rv.expiry * 1000).toLocaleString() + ' or until you cancel it.' + (x.sv.stored ? ' It is also in their inbox under My tickets.' : '') + '</p>' +
      '<div class="linkbox"><code>' + esc(link) + '</code><button class="btn btn-w btn-sm" data-a="copy">Copy link</button></div>' +
      '<div class="acts"><a class="btn btn-g btn-sm" href="' + esc(linkPath(rv.order, rv.sig, x.note)) + '">Open the review</a><button class="btn btn-g btn-sm" data-a="new">New ticket</button></div>';
    box.hidden = false; box.scrollIntoView({ behavior: B.rm ? 'auto' : 'smooth', block: 'center' });
    box.onclick = function (e) { var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a; if (a === 'copy') B.copy(link, 'Link copied'); if (a === 'new') { box.hidden = true; amtA.value = amtB.value = ''; cp.value = ''; paintNew(); } }; }

  // ---------------------------------------------------------------- TAKE / REVIEW
  $('#tkGo').addEventListener('click', function () { var v = $('#tkIn').value.trim(); if (!v) return B.toast('Paste the link you were sent.');
    var m = v.match(/#take=([A-Za-z0-9_\-]+)/); if (m) { location.hash = 'take=' + m[1]; return; } B.toast('That isn’t a BLOCK link.', 'err'); });
  $('#tkIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#tkGo').click(); });
  function loadReview() { var box = $('#rv'); box.hidden = false; box.className = 'rv'; box.innerHTML = '<div class="rv-h"><span class="badge b-void">reading</span><span class="rv-id">Checking the signature and reading both wallets on BNB Chain…</span></div>';
    return B.post('review', Object.assign({ taker: BW.address || null }, S.rvInput), 40000).then(function (r) { S.review = r; renderReview(r); var L = loadT(); if (L.some(function (t) { return t.hash === r.hash; })) setTStatus(r.hash, r.status.status); })
      .catch(function (e) { box.innerHTML = '<div class="rv-h"><span class="badge b-failed">can’t read</span><span class="rv-id">' + esc(e.message) + '</span></div><div class="rv-act"><p>Check that you copied the whole link. A BLOCK link is long because the signed ticket travels inside it.</p></div>'; }); }
  function legHTML(L, cls, label, who) { return '<div class="rv-leg ' + cls + '"><span class="lbl mono">' + label + '</span><div class="tl">' + B.icon(L, 40) + '<div><b>' + B.amount(L.amount) + ' ' + esc(L.sym) + '</b><br><em class="mono">' + (L.value != null ? '≈ ' + B.usd(L.value) + ' at ' + B.price(L.usd) : 'no market price') + '</em></div></div><span class="who">' + who + '</span></div>'; }
  var BADGE = { open: 'b-open', filled: 'b-settled', cancelled: 'b-void', expired: 'b-void', closed: 'b-void', unknown: 'b-void' };
  function renderReview(r) { var me = lc(BW.address), maker = lc(r.maker), isM = !!me && me === maker, C = r.checks, st = r.status.status, box = $('#rv');
    var isT = !!me && !isM && C.forYou === true, wrong = !!me && !isM && C.forYou === false;
    var stTxt = { open: 'open · ' + (r.private ? (isT ? 'waiting for you' : 'private ticket') : 'anyone can take it'), filled: 'settled', cancelled: 'cancelled', expired: 'expired', closed: 'used or cancelled', unknown: 'status unavailable' }[st] || st;
    var first = isM ? legHTML(r.give, 'rv-a', 'You give', 'from you, ' + B.short(r.maker)) : legHTML(r.get, 'rv-a', isT ? 'You give' : 'Taker gives', isT ? 'from you, ' + B.short(BW.address) : 'from the taker');
    var second = isM ? legHTML(r.get, 'rv-b', 'You get', 'from the taker') : legHTML(r.give, 'rv-b', isT ? 'You get' : 'Maker gives', 'from the maker, ' + B.short(r.maker));
    var edgeTxt = ''; if (r.give.value && r.get.value) { var e = isM ? (r.get.value - r.give.value) / r.give.value : (r.give.value - r.get.value) / r.get.value; edgeTxt = 'At market prices ' + (isM || !isT ? (isM ? 'you give ' : 'the maker gives ') + B.usd(r.give.value) + ' for ' + B.usd(r.get.value) : 'you give ' + B.usd(r.get.value) + ' for ' + B.usd(r.give.value)) + ': <span class="' + (e >= 0 ? 'up' : 'down') + '">' + B.pct(e * 100) + '</span> ' + (isM || isT ? 'for you ' : '') + 'versus market.'; }
    var chk = ['<li>The signature is the maker’s own, over these exact amounts and tokens (EIP-712).</li>', '<li>A plain BLOCK ticket: settles whole, in one fill, no hooks, paid to the maker.</li>', '<li>Settles on the 1inch Limit Order Protocol router <a href="' + B.scan(r.router, 'address') + '" target="_blank" rel="noopener">' + esc(B.short(r.router, 4)) + ' ↗</a>. BLOCK has no contract of its own.</li>'];
    chk.push('<li class="' + (r.private ? '' : 'wn') + '">' + (r.private ? 'Private: only the wallet it names can settle it.' : 'Open offer: any wallet can settle it.') + '</li>');
    chk.push('<li>Valid until ' + esc(new Date(r.expiry * 1000).toLocaleString()) + '.</li>');
    if (st === 'open') { chk.push('<li class="' + (C.makerHolds ? '' : 'no') + '">' + (C.makerHolds ? 'The maker holds their leg.' : 'The maker no longer holds their leg, so it can’t settle yet.') + '</li>');
      chk.push('<li class="' + (C.makerApproved ? '' : 'no') + '">' + (C.makerApproved ? 'The maker’s approval covers their leg.' : 'The maker’s approval no longer covers their leg.') + '</li>');
      if (me && !isM) { chk.push('<li class="' + (C.forYou ? '' : 'no') + '">' + (C.forYou ? 'This ticket is for your wallet.' : 'This ticket names a different wallet.') + '</li>');
        if (C.forYou) { chk.push('<li class="' + (C.youHold ? '' : 'no') + '">' + (C.youHold ? 'You hold your leg.' : 'You don’t hold enough ' + esc(r.get.sym) + ' for this right now.') + '</li>'); if (C.gas === false) chk.push('<li class="no">You may not have enough BNB for gas.</li>');
          chk.push(r.sim ? (r.sim.ok ? '<li>Simulated on BNB Chain just now: it settles.</li>' : '<li class="no">The simulation fails right now<small>' + esc(r.sim.error) + '</small></li>') : '<li class="wn">Simulated once your approval is in place.</li>'); } } }
    var c0 = r.costs, cost = function (k) { return c0 && c0[k] ? B.bnb(c0[k].bnb, 6) + (c0[k].usd != null ? ' · ' + B.usd(c0[k].usd) : '') : '—'; };
    var fees = '<li><span>Maker’s signature</span><b>free</b></li><li><span>Settle (one transaction)</span><b>' + cost('fill') + '</b></li><li><span>Approve your leg, if needed</span><b>' + cost('approve') + '</b></li><li><span>Desk fee</span><b>none</b></li><li><span>Gas price</span><b>' + (c0 ? c0.gwei.toFixed(c0.gwei < 1 ? 3 : 2) + ' gwei' : '—') + '</b></li>';
    var act = '', ok = st === 'open' && C.makerHolds && C.makerApproved;
    if (st === 'filled') act = '<p>Settled' + (r.status.at ? ' ' + esc(new Date(r.status.at).toLocaleString()) : '') + '. Both legs moved in this one transaction.</p>' + (r.status.tx ? '<a class="btn btn-w btn-sm" target="_blank" rel="noopener" href="' + B.scan(r.status.tx) + '">View on BscScan ↗</a>' : '');
    else if (st === 'cancelled') act = '<p>The maker cancelled this ticket on chain. Its signature can never settle.</p>' + (r.status.tx ? '<a class="btn btn-g btn-sm" target="_blank" rel="noopener" href="' + B.scan(r.status.tx) + '">View the cancel ↗</a>' : '');
    else if (st === 'closed') act = '<p>The router has marked this ticket as used: it was settled or cancelled. It can never settle again.</p>';
    else if (st === 'expired') act = '<p>This ticket expired. Ask the maker for a new one.</p>';
    else if (st === 'unknown') act = '<p>BNB Chain didn’t answer just now. Try again in a moment.</p><button class="btn btn-g btn-sm" data-a="reload">Check again</button>';
    else if (!me) act = '<p>' + (r.private ? 'Connect the wallet this ticket names to settle it.' : 'Connect a wallet to take this offer.') + '</p><button class="btn btn-w" data-a="connect">Connect wallet</button>';
    else if (isM) act = '<p>You made this ticket. Send the link' + (r.private ? ' to the wallet it names' : '') + '. Cancelling marks it used on chain, so this signature can never settle.</p><button class="btn btn-g" data-a="copy">Copy link</button><button class="btn btn-g" data-a="cancel">Cancel ticket</button>';
    else if (wrong) act = '<p>This ticket names another wallet as the only one that can settle it. You’re connected as ' + esc(B.short(me, 4)) + '.</p><button class="btn btn-g" data-a="switch">Switch wallet</button>';
    else { var n = r.txs.length, lbl = n > 1 ? 'Approve and settle' : 'Settle'; act = '<p>' + (n > 1 ? 'Two steps in your wallet: approve exactly your leg, then settle. ' : '') + 'Settling moves both legs in one transaction, or nothing moves.</p><button class="btn btn-w" data-a="settle"' + (ok && C.youHold !== false ? '' : ' disabled') + '>' + lbl + '</button>'; }
    box.className = 'rv ' + (st === 'filled' ? 'settled' : st === 'open' ? 'open' : 'void'); box.hidden = false;
    box.innerHTML = '<div class="rv-h"><span class="badge ' + (BADGE[st] || 'b-void') + '">' + esc(stTxt) + '</span><span class="rv-id">ticket ' + esc(r.hash.slice(0, 10)) + ' · maker ' + esc(B.short(r.maker)) + '</span></div>' +
      '<div class="rv-legs">' + first + '<div class="rv-mid"><i></i></div>' + second + '</div>' + (edgeTxt ? '<p class="rv-edge">' + edgeTxt + '</p>' : '') + (r.note ? '<div class="rv-note">“' + esc(r.note) + '”</div>' : '') +
      '<div class="rv-grid"><div><span class="lbl mono">Checks</span><ul class="rv-checks">' + chk.join('') + '</ul></div><div><span class="lbl mono">Costs on BNB Chain</span><ul class="rv-fees mono">' + fees + '</ul></div></div><div class="rv-act">' + act + '</div>';
    box.onclick = function (e) { var b = e.target.closest('[data-a]'); if (!b) return; var a = b.dataset.a;
      if (a === 'connect' || a === 'switch') return (a === 'switch' ? BW.disconnect() : Promise.resolve()).then(function () { return BW.picker(); });
      if (a === 'copy') return B.copy(linkFor(r.order, r.sig, r.note), 'Link copied'); if (a === 'reload') return loadReview();
      if (a === 'settle') return settle(r); if (a === 'cancel') return cancelT(r); }; }
  function settle(r) { var F = flow('Settle the ticket', r.txs.map(function (t) { return esc(t.label); }).concat(['Record it in the ledger']), 'Your wallet shows each transaction before you approve it.');
    var hashFill = null;
    r.txs.reduce(function (p, t, i) { return p.then(function () { F.set(i, 'on'); return sendWait(t).then(function (h) { if (t.kind === 'fill') hashFill = h; F.set(i, 'ok', esc(t.label) + ' · <a href="' + B.scan(h) + '" target="_blank" rel="noopener">done ↗</a>'); }); }); }, Promise.resolve())
      .then(function () { var k = r.txs.length; F.set(k, 'on'); return B.post('record', { tx: hashFill }).then(function () { F.set(k, 'ok', 'Recorded from its receipt'); }, function () { F.set(k, 'ok', 'Settled. The ledger will pick it up from the receipt.'); }); })
      .then(function () { boom(); var rec = ticketRec(r, 'taker'); rec.status = 'filled'; addT(rec); B.toast('Settled. Both legs moved in one transaction.', 'ok', 6000); setTimeout(closeModal, 700); return loadReview(); })
      .catch(function (e) { failAt(F, e); }); }
  function cancelT(r) { var F = flow('Cancel the ticket', ['Cancel it on chain', 'Record the cancel'], 'One small transaction marks the ticket used, so its signature can never settle.');
    F.set(0, 'on'); B.post('cancel', { o: r.order }).then(function (c) { return sendWait(c.tx); }).then(function (h) { F.set(0, 'ok', 'Cancelled · <a href="' + B.scan(h) + '" target="_blank" rel="noopener">view ↗</a>'); F.set(1, 'on'); return B.post('record', { tx: h, o: r.order }).catch(function () { return null; }); })
      .then(function () { F.set(1, 'ok'); setTStatus(r.hash, 'cancelled'); B.toast('Cancelled. That signature can never settle now.', 'ok'); setTimeout(closeModal, 600); if (S.view === 'take') loadReview(); if (S.view === 'board') board(); if (S.view === 'mine') mine(); })
      .catch(function (e) { failAt(F, e); }); }
  function boom() { if (B.rm || !window.gsap) return; var d = document.createElement('div'); d.className = 'boom'; d.innerHTML = '<div class="bk"><div class="h1"></div><div class="s"></div><div class="h2b"></div></div>'; document.body.appendChild(d);
    var tl = gsap.timeline({ onComplete: function () { d.remove(); } }); tl.fromTo(d.querySelector('.h1'), { xPercent: -120, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.45, ease: 'power4.in' }, 0).fromTo(d.querySelector('.h2b'), { xPercent: 120, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.45, ease: 'power4.in' }, 0)
      .to(d.querySelector('.s'), { opacity: 1, duration: 0.08 }).to(d.querySelector('.bk'), { scale: 1.04, duration: 0.12, yoyo: true, repeat: 1 }).to(d, { opacity: 0, duration: 0.5, delay: 0.5 }); }

  // ---------------------------------------------------------------- MY TICKETS
  function mine() { var box = $('#mineList'), L = loadT();
    var paint = function (inbox) { var all = L.slice(); (inbox || []).forEach(function (t) { if (!all.some(function (x) { return x.hash === t.hash; })) all.push({ hash: t.hash, o: t.o, s: t.s, n: t.note, maker: t.o.maker, to: t.to, give: t.give || null, get: t.get || null, created: t.at, role: t.role, status: t.status, stored: true }); });
      if (!all.length) { box.innerHTML = '<div class="empty-c"><b>No tickets in this browser yet.</b>Tickets you build or open here show up with their live status from BNB Chain' + (B.state.stats && B.state.stats.storage ? ', plus your inbox when a wallet is connected' : '') + '.<br><a class="btn btn-w btn-sm" href="#new">Build a ticket</a></div>'; return; }
      var me = lc(BW.address), waiting = all.filter(function (t) { return t.status === 'open' && me && t.role === 'taker' && lc(t.maker) !== me; });
      var leg = function (x, o, side) { return x ? B.amount(x.amount) + ' ' + esc(x.sym) : esc(B.short(side === 'give' ? o.makerAsset : o.takerAsset, 4)); };
      var rows = function (list) { return list.map(function (t) { var st = t.status || 'open', mk = t.role === 'maker';
        return '<div class="row"><div class="pair">' + (t.give ? B.icon(t.give, 30) + B.icon(t.get, 30) : '') + '</div><div class="rl"><b>' + leg(t.give, t.o, 'give') + ' ⇄ ' + leg(t.get, t.o, 'get') + '</b><span><span class="badge ' + (BADGE[st] || 'b-void') + '" style="height:20px;font-size:9.5px;margin-right:8px">' + esc(st === 'filled' ? 'settled' : st) + '</span>' + (mk ? 'you made it' + (t.to ? ' · for ' + B.short(t.to) : ' · board') : 'from ' + B.short(t.maker)) + ' · ' + B.ago(t.created) + '</span></div><div class="ra">' +
          '<a class="btn btn-g btn-sm" href="' + esc(linkPath(t.o, t.s, t.n)) + '">Review</a><button class="btn btn-g btn-sm" data-copy="' + esc(t.hash) + '">Copy link</button></div></div>'; }).join(''); };
      box.innerHTML = (waiting.length ? '<div class="sub-h">Waiting for you to settle</div>' + rows(waiting) : '') + '<div class="sub-h">All tickets</div>' + rows(all.filter(function (t) { return waiting.indexOf(t) < 0; }));
      box.onclick = function (e) { var b = e.target.closest('[data-copy]'); if (!b) return; var t = all.find(function (x) { return x.hash === b.dataset.copy; }); if (t) B.copy(linkFor(t.o, t.s, t.n), 'Link copied'); }; };
    paint();
    var open = L.filter(function (t) { return t.o && t.status !== 'filled' && t.status !== 'cancelled'; });
    var p1 = open.length ? B.post('status', { orders: open.map(function (t) { return t.o; }) }).then(function (r) { var m = {}; r.statuses.forEach(function (s) { m[s.hash] = s.status; }); L.forEach(function (t) { if (m[t.hash]) t.status = m[t.hash]; }); saveT(L); }).catch(function () {}) : Promise.resolve();
    var p2 = BW.address && B.state.stats && B.state.stats.storage ? B.api('tickets', { wallet: BW.address }).then(function (j) { return j.tickets; }).catch(function () { return []; }) : Promise.resolve([]);
    Promise.all([p1, p2]).then(function (x) { L = loadT(); paint(x[1]); }); }

  // ---------------------------------------------------------------- BOARD
  function board() { var body = $('#boardBody'), st = B.state.stats;
    if (!st) { body.innerHTML = '<div class="empty-c">Reading the desk…</div>'; return B.on('stats', function () { if (S.view === 'board') board(); }); }
    if (!st.storage) { body.innerHTML = '<div class="empty-c"><b>The public board is closed right now.</b>Deal links work without it: build a ticket for a named wallet and send them the link. The board opens when offer storage is switched on for this desk.<br><a class="btn btn-w btn-sm" href="#new">Build a ticket</a></div>'; return; }
    body.innerHTML = '<div class="empty-c">Loading offers…</div>';
    B.api('offers').then(function (j) { var O = (j.offers || []).filter(function (o) { return o.status === 'open'; }), me = lc(BW.address);
      var list = O.length ? O.map(function (o) { return '<div class="row"><div class="pair">' + B.icon(o.give, 30) + B.icon(o.get, 30) + '</div><div class="rl"><b>Gives ' + B.amount(o.give.amount) + ' ' + esc(o.give.sym) + ' · wants ' + B.amount(o.get.amount) + ' ' + esc(o.get.sym) + '</b><span>' + (o.give.value ? '≈ ' + B.usd(o.give.value) + (o.get.value ? ' for ' + B.usd(o.get.value) : '') + ' · ' : '') + 'maker ' + B.short(o.maker) + ' · ends ' + new Date(o.expiry * 1000).toLocaleString() + (o.note ? ' · “' + esc(o.note) + '”' : '') + '</span></div><div class="ra">' + (me === lc(o.maker) ? '<button class="btn btn-g btn-sm" data-cx="' + esc(o.hash) + '">Cancel offer</button>' : '<a class="btn btn-w btn-sm" href="' + esc(o.link) + '">Take</a>') + '</div></div>'; }).join('') : '<div class="empty-c"><b>No open offers yet.</b>Post the first one below.</div>';
      body.innerHTML = '<div class="list">' + list + '</div><div class="bform"><span class="lbl mono">Post an offer</span><div class="two-i"><button class="tok empty" id="boG" type="button">You give</button><input class="md-search" id="boGa" placeholder="Amount you give" inputmode="decimal"></div><div class="two-i"><button class="tok empty" id="boW" type="button">You want</button><input class="md-search" id="boWa" placeholder="Amount you want" inputmode="decimal"></div><div class="two-i"><select class="md-search" id="boT" aria-label="Valid for"><option value="3600">Valid 1 hour</option><option value="86400" selected>Valid 24 hours</option><option value="259200">Valid 3 days</option><option value="604800">Valid 7 days</option></select><input class="md-search" id="boN" placeholder="Note (optional)" maxlength="140"></div><button class="btn btn-w" id="boGo" type="button">Sign and post</button><p class="fine">Posting signs an order, not a transaction: it costs nothing. Approving your leg is one small transaction, only if your wallet hasn’t yet. Anyone can take the offer until it expires or you cancel it on chain.</p></div>';
      var bo = { g: null, w: null }; $('#boG').onclick = function () { pick('You give').then(function (t) { if (t) { bo.g = t; tokBtn($('#boG'), t); } }); }; $('#boW').onclick = function () { pick('You want', { holdings: false }).then(function (t) { if (t) { bo.w = t; tokBtn($('#boW'), t); } }); };
      $('#boGo').onclick = function () { if (!bo.g || !bo.w) return B.toast('Pick both tokens.'); var ga = num($('#boGa').value), wa = num($('#boWa').value); if (!ga || !wa) return B.toast('Enter both amounts.');
        needWallet().then(function () { buildFlow(true, { g: bo.g, w: bo.w, ga: ga, wa: wa, ttl: +$('#boT').value, note: $('#boN').value }); }).catch(function (e) { B.toast(walletErr(e), 'err'); }); };
      body.onclick = function (e) { var c = e.target.closest('[data-cx]'); if (!c) return; var o = O.find(function (x) { return x.hash === c.dataset.cx; }); if (!o) return;
        needWallet().then(function () { var j2 = JSON.parse(B.unutf8b64url(o.link.split('#take=')[1])); cancelT({ order: j2.o, hash: o.hash }); }).catch(function (er) { B.toast(walletErr(er), 'err'); }); }; })
      .catch(function (e) { body.innerHTML = '<div class="empty-c">' + esc(e.message) + '</div>'; }); }
  B.on('stats', function (s) { $('#boardState').textContent = s.storage ? 'open' : 'closed'; $('#noteF').hidden = !s.storage; paintNew(); });

  // ---------------------------------------------------------------- TOOLS
  var toolsInit = false;
  function tools() { if (toolsInit) return; toolsInit = true;
    catP.then(function () { S.tools.t = S.cat.find(function (t) { return t.kind === 'coin'; }) || null; tokBtn($('#tiTok'), S.tools.t); });
    $('#tiTok').onclick = function () { pick('Pool check', { holdings: true }).then(function (t) { if (t) { S.tools.t = t; tokBtn($('#tiTok'), t); } }); };
    $('#tiGo').onclick = function () { var t = S.tools.t, o = $('#tiOut'); if (!t) return; o.textContent = 'Asking KyberSwap…'; B.api('poolcheck', { addr: t.addr, usd: num($('#tiUsd').value) }, 25000).then(function (q) { o.innerHTML = 'Selling ' + B.usd(q.marketUsd) + ' of ' + esc(q.token.sym) + ' right now:<span class="bigv">' + (q.impactPct != null ? q.impactPct.toFixed(2) + '%' : '—') + '</span>The pools pay about <b>' + B.usd(q.outUsd) + '</b> (' + B.bnb(q.outBnb, 3) + '). That’s <b>' + B.usd(q.lossUsd) + '</b> left on the table. Route via ' + esc((q.dexes || []).join(', ') || 'KyberSwap') + '.'; }).catch(function (e) { o.textContent = e.message; }); };
    $('#tbAddr').value = BW.address || ''; $('#tbGo').onclick = function () { var a = $('#tbAddr').value.trim() || BW.address, o = $('#tbOut'); if (!a) return B.toast('Paste a wallet address, or connect yours.'); o.textContent = 'Reading the wallet and quoting each bag…';
      B.api('bags', { addr: a }, 45000).then(function (v) { if (!v.bags.length) { o.textContent = 'No bags over $20 from the desk’s list in this wallet.'; return; } o.innerHTML = '<div class="scroll"><table><tr><th>Bag</th><th>Value</th><th>Pool hit</th><th>Left on table</th></tr>' + v.bags.map(function (b) { return '<tr><td><span class="tk2">' + B.icon(b, 20) + esc(b.sym) + '</span></td><td>' + B.usd(b.value) + '</td><td class="down">' + (b.impactPct != null ? b.impactPct.toFixed(2) + '%' : '—') + '</td><td>' + (b.lossUsd != null ? B.usd(b.lossUsd) : '—') + '</td></tr>'; }).join('') + '</table></div>'; }).catch(function (e) { o.textContent = e.message; }); };
    var oc = $('#tcOut'); B.api('costs').then(function (c) { var row = function (n, k) { return '<tr><td>' + n + '</td><td>' + B.int(c[k].gas) + '</td><td>' + B.bnb(c[k].bnb, 6) + '</td><td>' + (c[k].usd != null ? B.usd(c[k].usd) : '—') + '</td></tr>'; };
      oc.innerHTML = '<div class="scroll"><table><tr><th>Step</th><th>Gas</th><th>BNB</th><th>USD</th></tr><tr><td>Sign a ticket</td><td>0</td><td>free</td><td>free</td></tr>' + row('Approve a leg', 'approve') + row('Wrap BNB', 'wrap') + row('Settle', 'fill') + row('Cancel', 'cancel') + '</table></div><p style="margin:8px 0 0">At ' + c.gwei.toFixed(c.gwei < 1 ? 3 : 2) + ' gwei right now. Gas units are typical figures; your wallet shows the exact fee.</p>'; }).catch(function (e) { oc.textContent = e.message; });
    var od = $('#tdOut'); od.textContent = 'Reading recent trades…'; B.api('dumps', null, 40000).then(function (d) { var L = (d.dumps || []).slice(0, 30); if (!L.length) { od.textContent = 'No sells over $1,000 in the trending pools just now.'; return; } od.innerHTML = '<div class="scroll"><table><tr><th>Coin</th><th>Sold</th><th>Of the pool</th><th>Wallet</th><th>When</th></tr>' + L.map(function (x) { return '<tr><td>' + esc(x.sym) + '</td><td class="down">$' + B.int(x.usd) + '</td><td>' + (x.ofPool != null ? (x.ofPool * 100).toFixed(2) + '%' : '—') + '</td><td>' + (x.wallet ? '<a href="' + B.scan(x.wallet, 'address') + '" target="_blank" rel="noopener">' + B.short(x.wallet) + '</a>' : '—') + '</td><td>' + (x.tx ? '<a href="' + B.scan(x.tx) + '" target="_blank" rel="noopener">' + B.ago(x.at) + ' ↗</a>' : B.ago(x.at)) + '</td></tr>'; }).join('') + '</table></div>'; }).catch(function (e) { od.textContent = e.message; }); }

  // ---------------------------------------------------------------- APPROVALS
  function approvals() { var body = $('#apBody'); if (!BW.address) { body.innerHTML = '<div class="empty-c"><b>Connect a wallet to see its approvals.</b>BLOCK asks for exact approvals, one leg at a time. This lists what the router may still move from your wallet, for every token on the desk’s list.<br><button class="btn btn-w btn-sm" id="apC">Connect wallet</button></div>'; $('#apC').onclick = function () { BW.picker(); }; return; }
    body.innerHTML = '<div class="empty-c">Reading approvals from BNB Chain…</div>';
    B.api('approvals', { addr: BW.address }).then(function (j) { if (!j.approvals.length) { body.innerHTML = '<div class="empty-c"><b>Nothing approved.</b>The router can’t move any token on the desk’s list from ' + esc(B.short(j.wallet, 5)) + '. Open tickets need their maker’s leg approved to settle.</div>'; return; }
      body.innerHTML = '<div class="list">' + j.approvals.map(function (a) { return '<div class="row"><div class="pair">' + B.icon(a, 30) + '</div><div class="rl"><b>' + (a.unlimited ? 'Unlimited' : B.amount(a.ui)) + ' ' + esc(a.sym) + '</b><span>the router may move this much · ' + esc(a.name || '') + '</span></div><div class="ra"><button class="btn btn-g btn-sm" data-rv="' + esc(a.addr) + '">Revoke</button></div></div>'; }).join('') + '</div><p class="fine" style="margin-top:14px">Revoking sets the allowance to 0 in one small transaction. An open ticket in that token can’t settle until you approve again.</p>';
      body.onclick = function (e) { var b = e.target.closest('[data-rv]'); if (!b) return; b.classList.add('busy'); B.post('revoke', { token: b.dataset.rv }).then(function (r) { return sendWait(r.tx); }).then(function () { B.toast('Revoked.', 'ok'); approvals(); }).catch(function (er) { b.classList.remove('busy'); B.toast(walletErr(er), 'err'); }); }; })
      .catch(function (e) { body.innerHTML = '<div class="empty-c">' + esc(e.message) + '</div>'; }); }

  // ---------------------------------------------------------------- start
  var q = new URLSearchParams(location.search);
  catP.then(function () { var g = q.get('give'), t = q.get('get');
    var dflt = function (m) { return m ? lookup(m).catch(function () { return null; }) : Promise.resolve(null); };
    Promise.all([dflt(g), dflt(t)]).then(function (x) { if (x[0]) setTok('a', x[0]); if (x[1]) setTok('b', x[1]); if (!S.get) setTok('b', S.catMap[lc(g) === 'bnb' ? lc((S.cat.find(function (c) { return c.symbol === 'USDT'; }) || {}).addr) : 'bnb'] || null); if (!x[0] && !g) tokBtn($('#tokA'), null); }); });
  tokBtn($('#tokA'), null); tokBtn($('#tokB'), null); paintCnt(); paintNew(); route();
})();
