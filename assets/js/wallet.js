/* BLOCK wallet: Wallet Standard discovery (Phantom, Solflare, Backpack, ...), a picker, connect, sign transactions and messages.
   Your keys never leave your wallet; BLOCK only asks it to sign what you start. */
(function () {
  'use strict';
  var LS = 'block:wallet', found = new Map(), subs = [];
  function emit(ev) { subs.forEach(function (f) { try { f(ev); } catch (e) { console.error(e); } }); }
  function isSol(w) { try { return w && w.features && w.features['standard:connect'] && (w.chains || []).some(function (c) { return String(c).indexOf('solana:') === 0; }); } catch (e) { return false; } }
  var reg = { register: function () { for (var i = 0; i < arguments.length; i++) { var w = arguments[i]; if (isSol(w) && !found.has(w.name)) found.set(w.name, w); } emit('list'); return function () {}; } };
  window.addEventListener('wallet-standard:register-wallet', function (e) { try { e.detail(reg); } catch (er) {} });
  try { window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: reg })); } catch (e) {}

  var cur = null, acct = null;
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function connect(name, silent) {
    var w = found.get(name); if (!w) return Promise.reject(new Error(name + ' is not installed in this browser'));
    return w.features['standard:connect'].connect(silent ? { silent: true } : undefined).then(function (r) {
      var a = (r && r.accounts && r.accounts[0]) || (w.accounts || [])[0]; if (!a) throw new Error('The wallet did not share an account');
      cur = w; acct = a; try { localStorage.setItem(LS, name); } catch (e) {}
      try { if (w.features['standard:events'] && !w.__blockEv) { w.__blockEv = true; w.features['standard:events'].on('change', function (ch) { if (ch.accounts && cur === w) { acct = ch.accounts[0] || null; if (!acct) cur = null; emit('change'); } }); } } catch (e) {}
      emit('connect'); return a.address;
    });
  }
  function disconnect() {
    var p = cur && cur.features['standard:disconnect'] ? cur.features['standard:disconnect'].disconnect().catch(function () {}) : Promise.resolve();
    return p.then(function () { cur = null; acct = null; try { localStorage.removeItem(LS); } catch (e) {} emit('disconnect'); });
  }
  function need() { if (!cur || !acct) throw new Error('Connect a wallet first'); }
  // sign one serialized transaction (base64 in, base64 out). Nothing is sent: BLOCK sends it, or carries it in a link.
  function signTx(txB64) {
    try { need(); } catch (e) { return Promise.reject(e); }
    var g = cur.features['solana:signTransaction']; if (!g) return Promise.reject(new Error('This wallet cannot sign transactions'));
    return g.signTransaction({ account: acct, transaction: unb64(txB64), chain: 'solana:mainnet' }).then(function (r) { r = Array.isArray(r) ? r[0] : r; return b64(r.signedTransaction); });
  }
  function signMsg(text) {
    try { need(); } catch (e) { return Promise.reject(e); }
    var g = cur.features['solana:signMessage']; if (!g) return Promise.reject(new Error('This wallet cannot sign messages'));
    return g.signMessage({ account: acct, message: new TextEncoder().encode(text) }).then(function (r) { r = Array.isArray(r) ? r[0] : r; return b64(r.signature); });
  }
  setTimeout(function () {
    var n = null; try { n = localStorage.getItem(LS); } catch (e) {} if (!n) return;
    var tries = 0; (function wait() { if (found.has(n)) connect(n, true).catch(function () {}); else if (tries++ < 20) setTimeout(wait, 150); })();
  }, 60);

  var KNOWN = [
    { name: 'Phantom', url: 'https://phantom.app/download', deep: function (u) { return 'https://phantom.app/ul/browse/' + encodeURIComponent(u) + '?ref=' + encodeURIComponent(location.origin); } },
    { name: 'Solflare', url: 'https://solflare.com/download', deep: function (u) { return 'https://solflare.com/ul/v1/browse/' + encodeURIComponent(u) + '?ref=' + encodeURIComponent(location.origin); } },
    { name: 'Backpack', url: 'https://backpack.app/download', deep: null }
  ];
  var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function picker() {
    return new Promise(function (resolve) {
      var m = document.getElementById('mw'); if (m) m.remove();
      m = document.createElement('div'); m.id = 'mw'; m.className = 'mw';
      var det = Array.from(found.values()), miss = KNOWN.filter(function (k) { return !found.has(k.name); });
      m.innerHTML = '<div class="mw-card" role="dialog" aria-modal="true" aria-label="Connect a wallet"><div class="mw-top"><b>Connect a wallet</b><button class="mw-close" aria-label="Close">×</button></div><div class="mw-list">' +
        det.map(function (w, i) { return '<button class="mw-row" data-w="' + esc(w.name) + '" style="--i:' + i + '"><img src="' + esc(w.icon) + '" alt=""><span>' + esc(w.name) + '</span><em>Detected</em></button>'; }).join('') +
        miss.map(function (k, i) { return '<a class="mw-row off" style="--i:' + (det.length + i) + '" target="_blank" rel="noopener" href="' + (mobile && k.deep ? k.deep(location.href) : k.url) + '"><i>' + k.name[0] + '</i><span>' + k.name + '</span><em>' + (mobile && k.deep ? 'Open in app' : 'Install') + '</em></a>'; }).join('') +
        '</div><p class="mw-note">BLOCK never holds your keys. Your wallet shows every transaction before you sign it.</p><p class="mw-err" hidden></p></div>';
      document.body.appendChild(m); requestAnimationFrame(function () { m.classList.add('on'); });
      function close(v) { m.classList.remove('on'); setTimeout(function () { m.remove(); }, 250); document.removeEventListener('keydown', escK); resolve(v || null); }
      function escK(e) { if (e.key === 'Escape') close(); }
      m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.mw-close')) close(); });
      Array.prototype.forEach.call(m.querySelectorAll('[data-w]'), function (b) {
        b.addEventListener('click', function () { b.classList.add('busy');
          connect(b.getAttribute('data-w')).then(function (a) { close(a); }, function (e) { var er = m.querySelector('.mw-err'); er.hidden = false; er.textContent = (e && e.message) || 'The connection was rejected'; b.classList.remove('busy'); }); });
      });
      document.addEventListener('keydown', escK);
    });
  }
  window.BW = { found: found, connect: connect, disconnect: disconnect, signTx: signTx, signMsg: signMsg, picker: picker, b64: b64, unb64: unb64,
    on: function (f) { subs.push(f); }, get address() { return acct ? acct.address : null; }, get name() { return cur ? cur.name : null; }, get icon() { return cur ? cur.icon : null; } };
})();
