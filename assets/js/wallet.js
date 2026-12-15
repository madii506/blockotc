/* BLOCK wallet for BNB Chain: EIP-6963 discovery (MetaMask, Trust, Binance Wallet, OKX, Rabby, ...) plus window.ethereum, a picker,
   connect, switch to BNB Chain, sign typed data and send transactions. Your keys never leave your wallet; BLOCK only asks it to sign
   what you start, and your wallet shows every request before you approve it. */
(function () {
  'use strict';
  var LS = 'block:evm-wallet', found = new Map(), subs = [];
  function emit(ev) { subs.forEach(function (f) { try { f(ev); } catch (e) { console.error(e); } }); }
  window.addEventListener('eip6963:announceProvider', function (e) { var d = e.detail; if (!d || !d.info || !d.provider) return; if (!found.has(d.info.rdns || d.info.name)) { found.set(d.info.rdns || d.info.name, { id: d.info.rdns || d.info.name, name: d.info.name, icon: d.info.icon, provider: d.provider }); emit('list'); } });
  try { window.dispatchEvent(new Event('eip6963:requestProvider')); } catch (e) {}
  function legacy() { var eth = window.ethereum; if (!eth || found.size) return; var nm = eth.isTrust ? 'Trust Wallet' : eth.isBinance || eth.isBinanceChain ? 'Binance Wallet' : eth.isOkxWallet ? 'OKX Wallet' : eth.isRabby ? 'Rabby' : eth.isMetaMask ? 'MetaMask' : 'Browser wallet';
    found.set('injected', { id: 'injected', name: nm, icon: '', provider: eth }); emit('list'); }
  setTimeout(legacy, 400);

  var cur = null, acct = null, chainHex = null, CHAIN = { id: 56, hex: '0x38', name: 'BNB Chain', rpc: 'https://bsc-dataseed.binance.org', explorer: 'https://bscscan.com' };
  function setChain(c) { if (c && c.hex) CHAIN = { id: c.id, hex: String(c.hex).toLowerCase(), name: c.name || 'BNB Chain', rpc: c.rpc || CHAIN.rpc, explorer: c.explorer || CHAIN.explorer }; }
  function req(method, params) { if (!cur) return Promise.reject(new Error('Connect a wallet first')); return cur.provider.request({ method: method, params: params || [] }); }
  function watch(w) { if (w.__blockEv || !w.provider.on) return; w.__blockEv = true;
    w.provider.on('accountsChanged', function (a) { if (cur !== w) return; acct = a && a[0] ? a[0] : null; if (!acct) { cur = null; emit('disconnect'); } else emit('account'); });
    w.provider.on('chainChanged', function (c) { if (cur !== w) return; chainHex = String(c).toLowerCase(); emit('chain'); }); }
  function connect(id, silent) {
    var w = found.get(id); if (!w) return Promise.reject(new Error('That wallet is not installed in this browser'));
    return w.provider.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' }).then(function (a) {
      if (!a || !a[0]) throw new Error(silent ? 'not connected' : 'No account was shared');
      cur = w; acct = a[0]; watch(w); try { localStorage.setItem(LS, id); } catch (e) {}
      return w.provider.request({ method: 'eth_chainId' }).then(function (c) { chainHex = String(c).toLowerCase(); }).catch(function () {}).then(function () { emit('connect'); return acct; }); });
  }
  function disconnect() { var w = cur; cur = null; acct = null; try { localStorage.removeItem(LS); } catch (e) {}
    var p = w ? w.provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(function () {}) : Promise.resolve(); emit('disconnect'); return p; }
  // every write goes through this: be on BNB Chain first, ask to add it if the wallet doesn't know it
  function ensureChain() { if (!cur) return Promise.reject(new Error('Connect a wallet first'));
    return req('eth_chainId').then(function (c) { chainHex = String(c).toLowerCase(); if (chainHex === CHAIN.hex) return;
      return req('wallet_switchEthereumChain', [{ chainId: CHAIN.hex }]).catch(function (e) {
        if (e && (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(e.message || ''))) return req('wallet_addEthereumChain', [{ chainId: CHAIN.hex, chainName: CHAIN.name, nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 }, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.explorer] }]);
        throw e; }).then(function () { return req('eth_chainId'); }).then(function (c2) { chainHex = String(c2).toLowerCase(); if (chainHex !== CHAIN.hex) throw new Error('Switch your wallet to ' + CHAIN.name + ' first'); emit('chain'); }); }); }
  function signTyped(typed) { return ensureChain().then(function () { return req('eth_signTypedData_v4', [acct, JSON.stringify(typed)]); }); }
  // send one transaction request built by the desk ({to, data, value}); resolves with the hash once the wallet broadcasts it
  function sendTx(tx) { return ensureChain().then(function () { var t = { from: acct, to: tx.to, data: tx.data }; if (tx.value && tx.value !== '0x0') t.value = tx.value; return req('eth_sendTransaction', [t]); }); }
  // wait for the receipt: the wallet's own RPC first, the desk's API as a fallback
  function wait(hash, ms) { var t0 = Date.now(); ms = ms || 120000;
    return new Promise(function (ok, bad) { (function poll() {
      var viaWallet = cur ? req('eth_getTransactionReceipt', [hash]).then(function (r) { return r ? { status: r.status === '0x1' || r.status === 1 ? 'ok' : 'failed' } : { status: 'pending' }; }) : Promise.reject();
      viaWallet.catch(function () { return window.B ? B.api('receipt', { hash: hash }, 9000) : { status: 'pending' }; }).then(function (r) {
        if (r.status === 'ok') return ok(hash); if (r.status === 'failed') return bad(new Error('The transaction failed on chain'));
        if (Date.now() - t0 > ms) return bad(new Error('Still waiting for the network. Check your wallet activity.')); setTimeout(poll, 1200); }, function () { setTimeout(poll, 1500); }); })(); }); }
  setTimeout(function () { var n = null; try { n = localStorage.getItem(LS); } catch (e) {} if (!n) return;
    var tries = 0; (function w8() { if (found.has(n)) connect(n, true).catch(function () {}); else if (tries++ < 20) setTimeout(w8, 150); })(); }, 80);

  var KNOWN = [
    { name: 'MetaMask', url: 'https://metamask.io/download/', deep: function (u) { return 'https://metamask.app.link/dapp/' + u.replace(/^https?:\/\//, ''); } },
    { name: 'Trust Wallet', url: 'https://trustwallet.com/download', deep: function (u) { return 'https://link.trustwallet.com/open_url?coin_id=20000714&url=' + encodeURIComponent(u); } },
    { name: 'Binance Wallet', url: 'https://www.binance.com/en/web3wallet', deep: null }
  ];
  var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function picker() {
    return new Promise(function (resolve) { legacy();
      var m = document.getElementById('mw'); if (m) m.remove();
      m = document.createElement('div'); m.id = 'mw'; m.className = 'mw';
      var det = Array.from(found.values()), names = det.map(function (w) { return w.name.toLowerCase(); }), miss = KNOWN.filter(function (k) { return names.indexOf(k.name.toLowerCase()) < 0; });
      m.innerHTML = '<div class="mw-card" role="dialog" aria-modal="true" aria-label="Connect a wallet"><div class="mw-top"><b>Connect a wallet</b><button class="mw-close" aria-label="Close">×</button></div><div class="mw-list">' +
        det.map(function (w, i) { return '<button class="mw-row" data-w="' + esc(w.id) + '" style="--i:' + i + '">' + (w.icon ? '<img src="' + esc(w.icon) + '" alt="">' : '<i>' + esc(w.name[0]) + '</i>') + '<span>' + esc(w.name) + '</span><em>Detected</em></button>'; }).join('') +
        miss.map(function (k, i) { return '<a class="mw-row off" style="--i:' + (det.length + i) + '" target="_blank" rel="noopener" href="' + esc(mobile && k.deep ? k.deep(location.href) : k.url) + '"><i>' + k.name[0] + '</i><span>' + k.name + '</span><em>' + (mobile && k.deep ? 'Open in app' : 'Install') + '</em></a>'; }).join('') +
        '</div><p class="mw-note">BLOCK never holds your keys. Your wallet shows every signature and transaction before you approve it.</p><p class="mw-err" hidden></p></div>';
      document.body.appendChild(m); requestAnimationFrame(function () { m.classList.add('on'); });
      function close(v) { m.classList.remove('on'); setTimeout(function () { m.remove(); }, 250); document.removeEventListener('keydown', escK); resolve(v || null); }
      function escK(e) { if (e.key === 'Escape') close(); }
      m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.mw-close')) close(); });
      Array.prototype.forEach.call(m.querySelectorAll('[data-w]'), function (b) {
        b.addEventListener('click', function () { b.classList.add('busy');
          connect(b.getAttribute('data-w')).then(function (a) { close(a); }, function (e) { var er = m.querySelector('.mw-err'); er.hidden = false; er.textContent = (e && e.message) || 'The connection was rejected'; b.classList.remove('busy'); }); }); });
      document.addEventListener('keydown', escK); });
  }
  window.BW = { found: found, connect: connect, disconnect: disconnect, picker: picker, signTyped: signTyped, sendTx: sendTx, wait: wait, ensureChain: ensureChain, setChain: setChain,
    on: function (f) { subs.push(f); }, get address() { return acct; }, get name() { return cur ? cur.name : null; }, get icon() { return cur ? cur.icon : null; },
    get onChain() { return !!chainHex && chainHex === CHAIN.hex; }, get chain() { return CHAIN; } };
})();
