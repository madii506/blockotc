// BLOCK API: block trades for memecoins and stocks on BNB Chain.
// A ticket is a 1inch Limit Order Protocol v4 order: the maker signs it (EIP-712, free, no transaction), the taker fills it with one
// transaction that moves both legs or neither. Settlement runs on the 1inch Aggregation Router v6 already deployed on BNB Chain.
// There is no BLOCK contract, no escrow and no desk key. A signed ticket can travel inside a link (nothing stored), or be posted to the
// board (Vercel Blob, optional). Status always comes from the chain; the ledger only lists fills it has verified from their receipts.
//
// GET  a=stats · a=block · a=wall · a=markets · a=universe · a=img&u= · a=token&addr= · a=impact&addr= · a=pain · a=poolcheck&addr=&usd=|amount=
//      a=anatomy · a=dumps · a=settled · a=wallet&addr= · a=bags&addr= · a=approvals&addr= · a=offers · a=tickets&wallet= · a=receipt&hash=
// POST a=prepare · a=save · a=review · a=status · a=cancel · a=record · a=revoke
const L = require('./_lop.js');
const { ethers } = L;
const crypto = require('crypto');
const CFG = process.env.BLOCK_CONFIG ? require(process.env.BLOCK_CONFIG) : require('./block-config.json'); // static path so Vercel bundles the config

const CHAIN = CFG.chain, ROUTER = L.addr(CFG.router), WBNB = L.addr(CFG.wbnb), TAG = CFG.tag, NATIVE = 'BNB', PFX = 'bnb/';
const RPCS = (process.env.RPC_ONLY ? [process.env.RPC_URL] : [process.env.RPC_URL, 'https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.binance.org', 'https://bsc-dataseed1.defibit.io']).filter(Boolean);
const DS = process.env.DS_BASE || 'https://api.dexscreener.com', GT = process.env.GT_BASE || 'https://api.geckoterminal.com', KY = process.env.KY_BASE || 'https://aggregator-api.kyberswap.com';
const EEE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const GAS = { fill: 125000, approve: 46000, wrap: 45000, cancel: 48000 }; // typical units on BNB Chain, shown as estimates only

const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isHash = s => /^0x[0-9a-fA-F]{64}$/.test(String(s || ''));
const lc = s => String(s).toLowerCase();
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; const v = await fn(); cache.set(k, { t: Date.now(), v }); if (cache.size > 3000) cache.delete(cache.keys().next().value); return v; };
async function getJ(url, ms = 8000, headers) { for (let k = 0; k < 2; k++) { const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json', ...(headers || {}) } }); if (r.status === 429 && !k) { await sleep(1200); continue; } if (!r.ok) throw new Error(url.split('/')[2] + ' answered ' + r.status); return r.json(); } }
const b64u = s => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---------------------------------------------------------------- RPC: JSON-RPC over fetch, batched, with fallback endpoints
let rid = 1;
async function rpcRaw(payload) { let last = null;
  for (let round = 0; round < 2; round++) for (const u of RPCS) {
    try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(12000) });
      if (r.status === 429 || r.status >= 500 || r.status === 403) { last = new Error('rpc ' + r.status); continue; } return await r.json(); } catch (e) { last = e; } }
  throw new Error('BNB Chain RPC is not answering right now' + (last ? ' (' + String(last.message || last).slice(0, 60) + ')' : '')); }
async function rpc(method, params) { const j = await rpcRaw({ jsonrpc: '2.0', id: rid++, method, params }); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result; }
async function batch(reqs) { const outB = new Array(reqs.length).fill(null);
  for (let i = 0; i < reqs.length; i += 40) { const part = reqs.slice(i, i + 40).map((q, k) => ({ jsonrpc: '2.0', id: i + k + 1, method: q.method, params: q.params }));
    const j = await rpcRaw(part); const arr = Array.isArray(j) ? j : [j];
    for (const x of arr) if (x && x.id != null && !x.error) outB[x.id - 1] = x.result; }
  return outB; }
const call = (to, data, from, value) => rpc('eth_call', [{ to, data, ...(from ? { from } : {}), ...(value ? { value: '0x' + BigInt(value).toString(16) } : {}) }, 'latest']);
const calls = list => batch(list.map(c => ({ method: 'eth_call', params: [{ to: c.to, data: c.data }, 'latest'] })));
const u256 = h => { try { return h && h !== '0x' ? BigInt(h) : null; } catch { return null; } };
const head = () => memo('head', 1500, async () => { const b = await rpc('eth_getBlockByNumber', ['latest', false]); return { number: parseInt(b.number, 16), ts: parseInt(b.timestamp, 16), at: Date.now() }; });
const gasPrice = () => memo('gas', 15000, async () => BigInt(await rpc('eth_gasPrice', [])));

// ---------------------------------------------------------------- storage: Vercel Blob, write-once JSON. Optional: deal links work without it.
const blob = () => require('@vercel/blob');
const STORAGE = () => !!process.env.BLOB_READ_WRITE_TOKEN;
async function putJSON(path, obj, overwrite) { if (!STORAGE()) throw new Error('the board is closed right now. send a deal link instead'); return blob().put(PFX + path, JSON.stringify(obj), { access: 'public', addRandomSuffix: false, allowOverwrite: !!overwrite, contentType: 'application/json', cacheControlMaxAge: overwrite ? 60 : 31536000 }); }
async function listAll(prefix) { if (!STORAGE()) return []; const Lb = []; let cursor; do { const r = await blob().list({ prefix: PFX + prefix, cursor, limit: 1000 }); Lb.push(...r.blobs); cursor = r.hasMore ? r.cursor : null; } while (cursor && Lb.length < 5000); return Lb; }
const jsonCache = new Map();
async function readJSON(url) { if (jsonCache.has(url)) return jsonCache.get(url); const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('not found'); const j = await r.json(); jsonCache.set(url, j); if (jsonCache.size > 3000) jsonCache.delete(jsonCache.keys().next().value); return j; }
const keyOf = b => b.pathname.slice(PFX.length);
const exists = async path => (await listAll(path)).some(b => keyOf(b) === path);
const readKey = async path => { const b = (await listAll(path)).find(x => keyOf(x) === path); if (!b) throw new Error('not found'); return readJSON(b.url); };

// ---------------------------------------------------------------- tokens
const TOK = (t, kind) => ({ addr: t.addr === 'native' ? NATIVE : L.addr(t.addr), sym: t.tok || t.sym, ticker: t.tok ? t.sym : null, name: t.name, dec: t.dec, kind: t.kind || kind, cg: t.cg || null, logo: t.logo || null, img: t.img || null });
const LIST = [...CFG.cash.map(t => TOK(t, 'cash')), ...CFG.majors.map(t => TOK(t, 'major')), ...CFG.memes.map(t => TOK(t, 'coin')), ...CFG.stocks.map(t => TOK(t, t.kind || 'stock'))];
const BY = Object.fromEntries(LIST.map(t => [lc(t.addr), t]));
const ERC = LIST.filter(t => t.addr !== NATIVE);
const WBNB_T = { addr: WBNB, sym: 'WBNB', name: 'Wrapped BNB', dec: 18, kind: 'major', logo: (BY[lc(NATIVE)] || {}).logo || null };
BY[lc(WBNB)] = WBNB_T;
const okName = s => !/(nigg|fag|retard|hitler|nazi|rape)/i.test(String(s || ''));

async function meta(a) {
  if (a === NATIVE || lc(a) === 'bnb') return BY.bnb;
  const A = L.addr(a, 'that token'); if (BY[lc(A)]) return BY[lc(A)];
  return memo('meta:' + A, 3600000, async () => {
    const [s, n, d] = await calls([{ to: A, data: L.ERC20.encodeFunctionData('symbol') }, { to: A, data: L.ERC20.encodeFunctionData('name') }, { to: A, data: L.ERC20.encodeFunctionData('decimals') }]);
    const dec = u256(d); if (dec == null || dec > 36n) throw new Error('that address is not a token on BNB Chain');
    const str = h => { try { return L.ERC20.decodeFunctionResult('symbol', h)[0]; } catch { try { return ethers.decodeBytes32String(h); } catch { return ''; } } };
    return { addr: A, sym: clean(str(s), 16) || A.slice(0, 6), name: clean(str(n), 40), dec: Number(dec), kind: 'token', logo: null };
  });
}
// prices: CoinGecko for the configured universe (one call for every id; pool prices of thin bStock pairs are often stale or wrong),
// Dexscreener for liquidity, images and any other token, used as a price only when its deepest pair holds real liquidity
const CG = process.env.CG_BASE || 'https://api.coingecko.com', CG_IDS = [...new Set(['binancecoin', ...LIST.map(t => t.cg).filter(Boolean)])], DS_MIN_LIQ = 10000;
let cgLast = { t: 0, v: null };
async function cgPrices() { if (cgLast.v && Date.now() - cgLast.t < 60000) return cgLast.v;
  try { const j = await getJ(`${CG}/api/v3/simple/price?vs_currencies=usd&include_24hr_change=true&ids=${CG_IDS.join(',')}`, 9000, process.env.CG_KEY ? { 'x-cg-demo-api-key': process.env.CG_KEY } : undefined); cgLast = { t: Date.now(), v: j }; return j; }
  catch { return cgLast.v && Date.now() - cgLast.t < 900000 ? cgLast.v : {}; } }
async function dsPairs(want) { const key = 'ds:' + want.map(lc).sort().join(','); return memo(key, 30000, async () => { const P = {};
  for (let i = 0; i < want.length; i += 30) { let arr = []; try { arr = await getJ(`${DS}/tokens/v1/bsc/${want.slice(i, i + 30).join(',')}`, 9000); } catch { }
    for (const p of Array.isArray(arr) ? arr : []) { const b = p && p.baseToken; if (!b || !b.address) continue; const k = lc(b.address); const liq = +((p.liquidity || {}).usd || 0);
      if (!P[k] || liq > P[k].liq) P[k] = { usd: p.priceUsd != null ? +p.priceUsd : null, ch24: p.priceChange && p.priceChange.h24 != null ? +p.priceChange.h24 : null, liq, img: (p.info || {}).imageUrl || null, pair: p.pairAddress, dex: p.dexId, vol24: +((p.volume || {}).h24 || 0), mcap: p.marketCap != null ? +p.marketCap : (p.fdv != null ? +p.fdv : null) }; } }
  return P; }); }
async function prices(addrs) {
  const want = [...new Set(addrs.filter(a => a && a !== NATIVE).map(a => L.addr(a)))]; if (!want.includes(WBNB)) want.push(WBNB);
  const [C, D] = await Promise.all([cgPrices(), dsPairs(want)]); const P = {};
  for (const a of want) { const k = lc(a), t = BY[k], d = D[k] || {}, c = t && t.cg ? C[t.cg] : (k === lc(WBNB) ? C.binancecoin : null); const dsOk = d.usd != null && d.liq >= DS_MIN_LIQ;
    P[k] = { usd: c && c.usd != null ? +c.usd : (dsOk ? d.usd : null), ch24: c && c.usd_24h_change != null ? +c.usd_24h_change : (dsOk ? d.ch24 : null), liq: d.liq || null, img: d.img || null, pair: d.pair || null, dex: d.dex || null, vol24: d.vol24 || null, mcap: d.mcap ?? null, src: c && c.usd != null ? 'CoinGecko' : (dsOk ? 'Dexscreener' : null) }; }
  P.bnb = C.binancecoin && C.binancecoin.usd != null ? { ...P[lc(WBNB)], usd: +C.binancecoin.usd, ch24: C.binancecoin.usd_24h_change != null ? +C.binancecoin.usd_24h_change : null, src: 'CoinGecko' } : P[lc(WBNB)];
  return P; }
const bnbUsd = async () => ((await prices([])).bnb || {}).usd ?? null;
const view = (t, P) => { const p = P[lc(t.addr === NATIVE ? WBNB : t.addr)] || {}; return { addr: t.addr, sym: t.sym, ticker: t.ticker || null, name: t.name, dec: t.dec, kind: t.kind, logo: t.logo || null, img: p.img || t.img || null, usd: p.usd ?? null, ch24: p.ch24 ?? null, liq: p.liq || null, mcap: p.mcap ?? null, vol24: p.vol24 ?? null }; };
const ui = (raw, dec) => Number(ethers.formatUnits(BigInt(raw), dec));
const toRaw = (amount, dec) => { const s = String(amount == null ? '' : amount).trim().replace(/,/g, ''); if (!/^\d*\.?\d+$/.test(s) || !(+s > 0)) throw new Error('enter an amount'); const [w, f = ''] = s.split('.'); if (f.length > dec) throw new Error(`that token has ${dec} decimals`); return ethers.parseUnits(w + (f ? '.' + f : ''), dec); };

async function token(a) { const t = await meta(a); const P = await prices([t.addr]); return view(t, P); }
async function universe() { return memo('universe', 120000, async () => { const P = await prices(ERC.map(t => t.addr)); return { at: Date.now(), wbnb: WBNB, router: ROUTER, chain: CHAIN, tokens: LIST.map(t => view(t, P)) }; }); }

// balances of the whole universe (plus WBNB) in one batched read
async function holdings(addr) { const W = L.addr(addr, 'that wallet');
  const toks = [...ERC, WBNB_T]; const [bal, ...rest] = await batch([{ method: 'eth_getBalance', params: [W, 'latest'] }, ...toks.map(t => ({ method: 'eth_call', params: [{ to: t.addr, data: L.ERC20.encodeFunctionData('balanceOf', [W]) }, 'latest'] }))]);
  const P = await prices(toks.map(t => t.addr)); const rows = [];
  const bnb = { ...view(BY.bnb, P), raw: (u256(bal) || 0n).toString() }; bnb.ui = ui(bnb.raw, 18); bnb.value = bnb.usd != null ? bnb.ui * bnb.usd : null;
  toks.forEach((t, i) => { const r = u256(rest[i]); if (!r) return; const v = { ...view(t, P), raw: r.toString() }; v.ui = ui(r, t.dec); v.value = v.usd != null ? v.ui * v.usd : null; rows.push(v); });
  rows.sort((x, y) => (y.value || 0) - (x.value || 0)); return { wallet: W, bnb, tokens: rows, total: [bnb, ...rows].reduce((s, x) => s + (x.value || 0), 0) }; }
async function walletView(addr) { return memo('wallet:' + lc(addr), 8000, () => holdings(addr)); }
async function approvals(addr) { const W = L.addr(addr, 'that wallet'); const toks = [...ERC, WBNB_T];
  const r = await calls(toks.map(t => ({ to: t.addr, data: L.ERC20.encodeFunctionData('allowance', [W, ROUTER]) })));
  return { wallet: W, router: ROUTER, approvals: toks.map((t, i) => ({ t, a: u256(r[i]) })).filter(x => x.a && x.a > 0n).map(x => ({ addr: x.t.addr, sym: x.t.sym, name: x.t.name, logo: x.t.logo, dec: x.t.dec, raw: x.a.toString(), unlimited: x.a >= (1n << 255n), ui: x.a >= (1n << 255n) ? null : ui(x.a, x.t.dec) })) }; }

// ---------------------------------------------------------------- pool quotes (KyberSwap aggregator, keyless): what the pools would pay right now
async function quote(tokenIn, amountIn, tokenOut) { const tin = tokenIn === NATIVE ? EEE : tokenIn, tout = !tokenOut || tokenOut === NATIVE ? EEE : tokenOut;
  const j = await getJ(`${KY}/bsc/api/v1/routes?tokenIn=${tin}&tokenOut=${tout}&amountIn=${BigInt(amountIn)}&gasInclude=true`, 10000, { 'x-client-id': 'block-desk' });
  const s = j && j.data && j.data.routeSummary; if (!s) throw new Error((j && j.message) || 'no route for that size'); const hops = new Set(); for (const leg of s.route || []) for (const h of leg) hops.add(h.exchange);
  return { amountOut: s.amountOut, inUsd: +s.amountInUsd || null, outUsd: +s.amountOutUsd || null, gasUsd: +s.gasUsd || null, dexes: [...hops].slice(0, 6), at: Date.now() }; }
async function poolcheck(a, usd, amount) { const t = await meta(a); if (t.addr === NATIVE) throw new Error('pick a coin or a stock, not BNB'); const P = await prices([t.addr]); const v = view(t, P);
  let raw; if (amount > 0) raw = toRaw(amount, t.dec); else { if (!(usd > 0) || !(v.usd > 0)) throw new Error('no market price for that token right now'); raw = toRaw((usd / v.usd).toFixed(Math.min(t.dec, 8)), t.dec); }
  return memo('pc:' + t.addr + ':' + raw, 15000, async () => { const q = await quote(t.addr, raw); const b = P.bnb && P.bnb.usd; const mkt = v.usd != null ? ui(raw, t.dec) * v.usd : null; const outBnb = ui(q.amountOut, 18); const outUsd = b ? outBnb * b : q.outUsd;
    return { token: v, raw: raw.toString(), amount: ui(raw, t.dec), marketUsd: mkt, outBnb, outUsd, impactPct: mkt && outUsd != null ? (outUsd / mkt - 1) * 100 : null, lossUsd: mkt && outUsd != null ? Math.max(0, mkt - outUsd) : null, bnbUsd: b || null, dexes: q.dexes, source: 'KyberSwap', at: q.at }; }); }
async function impact(a) { const t = await meta(a); return memo('impact:' + t.addr, 60000, async () => { const tiers = [1000, 10000, 50000, 250000], rows = [];
  for (const u of tiers) { try { const r = await poolcheck(t.addr, u); rows.push({ usd: u, outBnb: r.outBnb, poolUsd: r.outUsd, impactPct: r.impactPct != null ? -r.impactPct : null, lossUsd: r.lossUsd, route: r.dexes }); } catch (e) { rows.push({ usd: u, error: e.message }); } await sleep(120); }
  return { token: await token(t.addr), sizes: rows, source: 'KyberSwap', at: Date.now() }; }); }
async function pain() { return memo('pain', 180000, async () => { const rows = [];
  for (const m of LIST.filter(t => t.kind === 'coin').slice(0, 10)) { try { const r = await poolcheck(m.addr, 100000); rows.push({ addr: m.addr, sym: m.sym, name: m.name, logo: m.logo, usd: r.token.usd, liq: r.token.liq, outBnb: r.outBnb, outUsd: r.outUsd, impactPct: r.impactPct, lossUsd: r.lossUsd }); } catch { } await sleep(120); }
  return { size: 100000, rows: rows.sort((x, y) => (x.impactPct ?? 0) - (y.impactPct ?? 0)), bnbUsd: await bnbUsd(), source: 'KyberSwap', at: Date.now() }; }); }
async function bags(addr) { return memo('bags:' + lc(addr), 60000, async () => { const v = await holdings(addr); const list = v.tokens.filter(t => t.value != null && t.value >= 20).slice(0, 10);
  for (const t of list) { try { const r = await poolcheck(t.addr, 0, t.ui); Object.assign(t, { outBnb: r.outBnb, poolUsd: r.outUsd, impactPct: r.impactPct, lossUsd: r.lossUsd }); } catch { t.impactPct = null; } await sleep(120); }
  return { ...v, bags: list }; }); }

// ---------------------------------------------------------------- live market data for the site (GeckoTerminal, Dexscreener)
async function wall() { return memo('wall', 30000, async () => { const P = await prices(ERC.map(t => t.addr)); const bySym = Object.fromEntries(LIST.map(t => [t.sym, t]));
  return { at: Date.now(), bnb: view(BY.bnb, P), tokens: CFG.wall.map(s => bySym[s]).filter(Boolean).map(t => view(t, P)) }; }); }
async function trending() { return memo('trending', 60000, async () => { const j = await getJ(`${GT}/api/v2/networks/bsc/trending_pools?include=base_token,dex&page=1`, 9000);
  const inc = Object.fromEntries((j.included || []).map(x => [x.id, x.attributes || {}])); const seen = new Set(), rows = [];
  for (const p of j.data || []) { const at = p.attributes || {}, bid = (((p.relationships || {}).base_token || {}).data || {}).id || ''; const a = bid.replace(/^bsc_/, ''); let A; try { A = L.addr(a); } catch { continue; }
    if (seen.has(lc(A)) || lc(A) === lc(WBNB) || (BY[lc(A)] && BY[lc(A)].kind === 'cash')) continue; seen.add(lc(A)); const bt = inc[bid] || {};
    if (!okName(at.name) || !okName(bt.symbol)) continue;
    rows.push({ addr: A, sym: bt.symbol || String(at.name || '').split(' / ')[0], name: bt.name || '', img: bt.image_url && !/missing/.test(bt.image_url) ? bt.image_url : null, logo: (BY[lc(A)] || {}).logo || null,
      pool: at.address, dex: (((p.relationships || {}).dex || {}).data || {}).id || '', quote: String(at.name || '').split(' / ')[1] || '', usd: at.base_token_price_usd != null ? +at.base_token_price_usd : null,
      ch24: +((at.price_change_percentage || {}).h24 || 0), vol24: +((at.volume_usd || {}).h24 || 0), liq: +(at.reserve_in_usd || 0), mcap: at.market_cap_usd != null ? +at.market_cap_usd : (at.fdv_usd != null ? +at.fdv_usd : null) }); }
  return rows; }); }
async function markets() { return memo('markets', 30000, async () => { let hot = []; try { hot = (await trending()).slice(0, 18); } catch { }
  const P = await prices(ERC.map(t => t.addr)); const pick = k => LIST.filter(t => t.kind === k || (k === 'stock' && t.kind === 'etf')).map(t => view(t, P));
  return { at: Date.now(), bnb: view(BY.bnb, P), cash: pick('cash'), majors: pick('major').filter(t => t.addr !== NATIVE), memes: pick('coin'), stocks: pick('stock'), trending: hot }; }); }
async function dumps() { return memo('dumps', 60000, async () => { let pools = []; try { const j = await getJ(`${GT}/api/v2/networks/bsc/trending_pools?include=base_token,dex&page=1`, 9000); pools = (j.data || []).filter(p => +((p.attributes || {}).reserve_in_usd || 0) > 75000).slice(0, 5); } catch { }
  const outD = []; for (const p of pools) { const at0 = p.attributes; try { const tr = await getJ(`${GT}/api/v2/networks/bsc/pools/${at0.address}/trades?trade_volume_in_usd_greater_than=1000`, 9000); const reserve = +(at0.reserve_in_usd || 0);
      for (const x of (tr.data || []).slice(0, 40)) { const at = x.attributes; if (at.kind !== 'sell') continue; outD.push({ pool: at0.address, sym: String(at0.name || '').split(' / ')[0], dex: (((p.relationships || {}).dex || {}).data || {}).id || '', usd: +at.volume_in_usd, ofPool: reserve > 0 ? +at.volume_in_usd / reserve : null, price: +at.price_from_in_usd || null, at: Date.parse(at.block_timestamp), tx: at.tx_hash, wallet: at.tx_from_address, addr: String((((p.relationships || {}).base_token || {}).data || {}).id || '').replace(/^bsc_/, '') }); } } catch { } await sleep(250); }
  return { pools: pools.map(p => ({ address: p.attributes.address, name: p.attributes.name, dex: (((p.relationships || {}).dex || {}).data || {}).id || '', volume24h: +((p.attributes.volume_usd || {}).h24 || 0), reserveUsd: +(p.attributes.reserve_in_usd || 0) })), dumps: outD.filter(d => okName(d.sym)).sort((x, y) => y.at - x.at).slice(0, 40), at: Date.now() }; }); }
async function costs() { return memo('costs', 30000, async () => { const [g, b] = await Promise.all([gasPrice(), bnbUsd()]); const one = u => { const bn = Number(BigInt(u) * g) / 1e18; return { gas: u, bnb: bn, usd: b ? bn * b : null }; };
  return { gwei: Number(g) / 1e9, bnbUsd: b, fill: one(GAS.fill), approve: one(GAS.approve), wrap: one(GAS.wrap), cancel: one(GAS.cancel), sign: { gas: 0, bnb: 0, usd: 0 } }; }); }

// the x-ray: a real, unsigned example ticket and the exact call that settles it
async function anatomy(q) { const give = await meta(q.get('give') || (LIST.find(t => t.kind === 'coin') || ERC[0]).addr), get = await meta(q.get('get') || NATIVE); if (lc(give.addr) === lc(get.addr)) throw new Error('pick two different tokens');
  return memo('anatomy:' + give.addr + ':' + get.addr, 300000, async () => { const P = await prices([give.addr, get.addr]); const v = view(give, P), w = view(get, P); const b = w.usd;
  const dp = (x, d) => x.toFixed(Math.min(d, x >= 1 ? 4 : 10));
  const makingAmount = v.usd > 0 ? toRaw(dp(100000 / v.usd, give.dec), give.dec) : toRaw('1000', give.dec); const takingAmount = b > 0 ? toRaw(dp(98500 / b, get.dec), get.dec) : toRaw('100', get.dec);
  const now = Math.floor(Date.now() / 1000), maker = '0x' + '11'.repeat(20), taker = '0x' + '22'.repeat(20);
  const o = L.norm({ salt: L.newSalt(TAG), maker, receiver: L.ZERO, makerAsset: give.addr === NATIVE ? WBNB : give.addr, takerAsset: get.addr === NATIVE ? WBNB : get.addr, makingAmount, takingAmount, makerTraits: L.traits({ allowedSender: taker, expiry: now + 86400, nonce: L.newNonce(), unwrap: get.addr === NATIVE }) });
  const T = L.readTraits(o.makerTraits), h = L.orderHash(o, CFG); const f = L.fill(o, '0x' + '0'.repeat(128) + '1b', { wbnb: WBNB, payNative: get.addr === NATIVE, takeNative: give.addr === NATIVE });
  return { router: ROUTER, domain: L.domain(CFG), order: o, hash: h, traits: { allowedSender: '0x' + T.allowed.toString(16).padStart(20, '0'), expiry: T.expiry, nonce: T.nonce.toString(), noPartialFills: T.noPartial, unwrapToBnb: T.unwrap },
    give: { ...v, amount: ui(makingAmount, give.dec) }, get: { ...w, amount: ui(takingAmount, get.dec) }, call: { selector: f.data.slice(0, 10), bytes: (f.data.length - 2) / 2, value: f.value.toString() }, costs: await costs().catch(() => null) }; }); }

// ---------------------------------------------------------------- tickets
const legOf = async (side, a, raw) => { const t = await meta(a); const P = await prices([t.addr]); const v = view(t, P); const amt = ui(raw, t.dec); return { side, ...v, raw: raw.toString(), amount: amt, value: v.usd != null ? amt * v.usd : null }; };
function linkFor(o, s, note) { return '/desk#take=' + b64u(JSON.stringify({ o, s, n: note || undefined })); }

// step 1 for the maker: the order, the typed data to sign, and any wrap/approve the wallet needs first
async function prepare(req) { const B = await body(req); const maker = L.addr(B.maker, 'your wallet'); const board = !!B.board;
  const to = board ? null : L.addr(B.to, 'their wallet'); if (to && lc(to) === lc(maker)) throw new Error('that is your own wallet');
  const gT = await meta(B.give && B.give.token), tT = await meta(B.get && B.get.token); if (lc(gT.addr) === lc(tT.addr)) throw new Error('pick two different tokens');
  if ((gT.addr === NATIVE && lc(tT.addr) === lc(WBNB)) || (tT.addr === NATIVE && lc(gT.addr) === lc(WBNB))) throw new Error('BNB and WBNB are the same asset');
  const giveRaw = toRaw(B.give.amount, gT.dec), getRaw = toRaw(B.get.amount, tT.dec);
  const makerAsset = gT.addr === NATIVE ? WBNB : gT.addr, takerAsset = tT.addr === NATIVE ? WBNB : tT.addr;
  const ttl = Math.max(600, Math.min(30 * 86400, +B.ttl || 86400));
  const [bal, wb, allow] = await batch([
    gT.addr === NATIVE ? { method: 'eth_getBalance', params: [maker, 'latest'] } : { method: 'eth_call', params: [{ to: makerAsset, data: L.ERC20.encodeFunctionData('balanceOf', [maker]) }, 'latest'] },
    { method: 'eth_call', params: [{ to: WBNB, data: L.ERC20.encodeFunctionData('balanceOf', [maker]) }, 'latest'] },
    { method: 'eth_call', params: [{ to: makerAsset, data: L.ERC20.encodeFunctionData('allowance', [maker, ROUTER]) }, 'latest'] }]);
  const have = (u256(bal) || 0n) + (gT.addr === NATIVE ? (u256(wb) || 0n) : 0n);
  if (have < giveRaw) throw new Error(`you hold ${ui(have, gT.dec).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${gT.sym}, the ticket needs ${ui(giveRaw, gT.dec).toLocaleString('en-US', { maximumFractionDigits: 6 })}`);
  const steps = [];
  if (gT.addr === NATIVE) { const w = u256(wb) || 0n; if (w < giveRaw) steps.push({ kind: 'wrap', label: `Wrap ${ui(giveRaw - w, 18)} BNB into WBNB`, to: WBNB, data: L.deposit(), value: '0x' + (giveRaw - w).toString(16) }); }
  if ((u256(allow) || 0n) < giveRaw) steps.push({ kind: 'approve', label: `Let the router move exactly ${ui(giveRaw, gT.dec).toLocaleString('en-US', { maximumFractionDigits: 8 })} ${gT.addr === NATIVE ? 'WBNB' : gT.sym}`, to: makerAsset, data: L.approve(ROUTER, giveRaw), value: '0x0' });
  const o = L.norm({ salt: L.newSalt(TAG), maker, receiver: L.ZERO, makerAsset, takerAsset, makingAmount: giveRaw, takingAmount: getRaw,
    makerTraits: L.traits({ allowedSender: to || L.ZERO, expiry: Math.floor(Date.now() / 1000) + ttl, nonce: L.newNonce(), unwrap: tT.addr === NATIVE }) });
  const [give, get, c] = await Promise.all([legOf('give', gT.addr, giveRaw), legOf('get', tT.addr, getRaw), costs().catch(() => null)]);
  return { order: o, hash: L.orderHash(o, CFG), typed: L.typedData(o, CFG), steps, give, get, to, board, expiry: L.readTraits(o.makerTraits).expiry, costs: c, router: ROUTER }; }

const parseTicket = B => { const o = L.norm(B.o || B.order); const s = String(B.s || B.sig || ''); if (!/^0x[0-9a-fA-F]{130}$/.test(s)) throw new Error('that ticket is missing its signature'); const T = L.shape(o, CFG); const h = L.orderHash(o, CFG); if (L.signer(o, s, CFG) !== o.maker) throw new Error('the signature on that ticket is not the maker’s'); return { o, s, T, h }; };

// step 2 for the maker: keep the signed ticket (inbox + board need storage; the link never does)
async function save(req) { const B = await body(req); const { o, s, T, h } = parseTicket(B); const note = clean(B.note, 140); let to = null;
  if (B.to) { to = L.addr(B.to, 'their wallet'); if ((BigInt(to) & L.M80) !== T.allowed) throw new Error('that wallet is not the one this ticket was signed for'); }
  if (B.board && T.allowed !== 0n) throw new Error('only open offers go on the board');
  if (!B.board && T.allowed === 0n) throw new Error('a ticket needs their wallet; open offers go on the board');
  const rec = { o, s, note, to, at: Date.now(), board: !!B.board }; let stored = false;
  if (STORAGE()) { try { await putJSON('t/' + h + '.json', rec); stored = true; } catch (e) { if (!/exist/i.test(String(e.message))) throw e; stored = true; }
    const marks = [['w/' + lc(o.maker) + '/' + h, { h }]]; if (to) marks.push(['w/' + lc(to) + '/' + h, { h }]); if (B.board) marks.push(['o/' + h, { h, at: rec.at }]);
    await Promise.all(marks.map(([p, v]) => putJSON(p, v, true).catch(() => null))); cache.delete('offers'); }
  else if (B.board) throw new Error('the board is closed right now. send a deal link instead');
  return { hash: h, link: linkFor(o, s, note), stored, expiry: T.expiry }; }

// status straight from the chain: the bit is the truth; receipts we verified say whether it was a fill or a cancel
async function records() { return memo('records', 15000, async () => { const [f, x] = await Promise.all([listAll('f/'), listAll('x/')]); return { f: new Map(f.map(b => [keyOf(b).slice(2, 68), b.url])), x: new Map(x.map(b => [keyOf(b).slice(2, 68), b.url])) }; }); }
async function statusOf(list) { if (!list.length) return []; const [words, hd, R] = await Promise.all([calls(list.map(o => ({ to: ROUTER, data: L.bitCall(o) }))), head(), records().catch(() => ({ f: new Map(), x: new Map() }))]);
  return Promise.all(list.map(async (o, i) => { const h = L.orderHash(o, CFG), T = L.readTraits(o.makerTraits); const used = words[i] != null && L.bitUsed(o, words[i]);
    if (used) { if (R.f.has(h)) { const r = await readJSON(R.f.get(h)).catch(() => null); return { hash: h, status: 'filled', tx: r && r.tx, at: r && r.at }; }
      if (R.x.has(h)) { const r = await readJSON(R.x.get(h)).catch(() => null); return { hash: h, status: 'cancelled', tx: r && r.tx, at: r && r.at }; }
      return { hash: h, status: 'closed' }; }
    if (words[i] == null) return { hash: h, status: 'unknown' };
    return { hash: h, status: T.expiry < hd.ts ? 'expired' : 'open', expiry: T.expiry }; })); }
async function status(req) { const B = await body(req); const list = (Array.isArray(B.orders) ? B.orders : []).slice(0, 60).map(x => { try { return L.norm(x); } catch { return null; } }).filter(Boolean); return { statuses: await statusOf(list) }; }

// the taker's review: every number is read back from the signed order and the chain, never from what anyone typed
async function review(req) { const B = await body(req); const { o, s, T, h } = parseTicket(B); const taker = B.taker ? L.addr(B.taker, 'your wallet') : null;
  const payNative = lc(o.takerAsset) === lc(WBNB) && B.payWrapped !== true, takeNative = lc(o.makerAsset) === lc(WBNB) && B.takeWrapped !== true;
  const [st] = await statusOf([o]); const giveRaw = BigInt(o.makingAmount), getRaw = BigInt(o.takingAmount);
  const reads = [{ method: 'eth_call', params: [{ to: o.makerAsset, data: L.ERC20.encodeFunctionData('balanceOf', [o.maker]) }, 'latest'] }, { method: 'eth_call', params: [{ to: o.makerAsset, data: L.ERC20.encodeFunctionData('allowance', [o.maker, ROUTER]) }, 'latest'] }];
  if (taker) reads.push(payNative ? { method: 'eth_getBalance', params: [taker, 'latest'] } : { method: 'eth_call', params: [{ to: o.takerAsset, data: L.ERC20.encodeFunctionData('balanceOf', [taker]) }, 'latest'] },
    { method: 'eth_call', params: [{ to: o.takerAsset, data: L.ERC20.encodeFunctionData('allowance', [taker, ROUTER]) }, 'latest'] }, { method: 'eth_getBalance', params: [taker, 'latest'] });
  const r = await batch(reads); const mBal = u256(r[0]) || 0n, mAllow = u256(r[1]) || 0n;
  const [give, get, c] = await Promise.all([legOf('give', takeNative ? NATIVE : o.makerAsset, giveRaw), legOf('get', payNative ? NATIVE : o.takerAsset, getRaw), costs().catch(() => null)]);
  const checks = { makerHolds: mBal >= giveRaw, makerApproved: mAllow >= giveRaw, forYou: null, youHold: null, youApproved: null, gas: null };
  const txs = []; let sim = null;
  if (taker) { checks.forYou = T.allowed === 0n || (BigInt(taker) & L.M80) === T.allowed; if (lc(taker) === lc(o.maker)) checks.forYou = false;
    const tBal = u256(r[2]) || 0n, tAllow = u256(r[3]) || 0n, tBnb = u256(r[4]) || 0n; const gasNeed = c ? BigInt(Math.ceil(c.fill.bnb * 1e18 * 1.5)) + BigInt(Math.ceil(c.approve.bnb * 1e18)) : 0n;
    checks.youHold = tBal >= getRaw; checks.youApproved = payNative || tAllow >= getRaw; checks.gas = tBnb >= (payNative ? getRaw : 0n) + gasNeed;
    if (!payNative && tAllow < getRaw) txs.push({ kind: 'approve', label: `Let the router move exactly ${get.amount.toLocaleString('en-US', { maximumFractionDigits: 8 })} ${get.sym}`, to: o.takerAsset, data: L.approve(ROUTER, getRaw), value: '0x0' });
    const f = L.fill(o, s, { wbnb: WBNB, payNative, takeNative }); txs.push({ kind: 'fill', label: 'Settle both legs', to: ROUTER, data: f.data, value: '0x' + f.value.toString(16) });
    if (st.status === 'open' && checks.forYou && checks.youApproved && checks.makerHolds && checks.makerApproved) { try { await call(ROUTER, f.data, taker, f.value); sim = { ok: true }; } catch (e) { sim = { ok: false, error: L.explain(e) }; } } }
  const ratio = give.amount > 0 ? get.amount / give.amount : null; const prem = give.value && get.value ? (get.value / give.value - 1) * 100 : null;
  return { hash: h, order: o, sig: s, note: clean(B.n || B.note, 140), maker: o.maker, private: T.allowed !== 0n, expiry: T.expiry, status: st, give, get, ratio, premiumPct: prem, checks, txs, sim, costs: c, router: ROUTER, explorer: CHAIN.explorer, link: linkFor(o, s, clean(B.n || B.note, 140)) }; }

async function cancel(req) { const B = await body(req); const o = L.norm(B.o || B.order); const h = L.orderHash(o, CFG); return { hash: h, tx: { kind: 'cancel', label: 'Cancel the ticket on chain', to: ROUTER, data: L.cancel(o, h), value: '0x0' } }; }
async function revoke(req) { const B = await body(req); const t = L.addr(B.token, 'that token'); return { tx: { kind: 'revoke', label: 'Set the router allowance to 0', to: t, data: L.approve(ROUTER, 0n), value: '0x0' } }; }
async function tickets(w) { const W = lc(L.addr(w, 'that wallet')); return memo('tickets:' + W, 10000, async () => { const idx = (await listAll('w/' + W + '/')).map(b => keyOf(b).split('/').pop()).filter(isHash).slice(-80);
  const recs = (await Promise.all(idx.map(h => readKey('t/' + h + '.json').catch(() => null)))).filter(Boolean); const S = await statusOf(recs.map(r => r.o));
  const legs = await Promise.all(recs.map(r => Promise.all([legOf('give', lc(r.o.makerAsset) === lc(WBNB) ? NATIVE : r.o.makerAsset, BigInt(r.o.makingAmount)), legOf('get', lc(r.o.takerAsset) === lc(WBNB) ? NATIVE : r.o.takerAsset, BigInt(r.o.takingAmount))]).catch(() => [null, null])));
  const slim = L0 => L0 && { sym: L0.sym, amount: L0.amount, addr: L0.addr, logo: L0.logo, img: L0.img };
  return recs.map((r, i) => ({ hash: S[i].hash, o: r.o, s: r.s, note: r.note, to: r.to, board: r.board, at: r.at, role: lc(r.o.maker) === W ? 'maker' : 'taker', give: slim(legs[i][0]), get: slim(legs[i][1]), ...S[i], link: linkFor(r.o, r.s, r.note) })).sort((x, y) => y.at - x.at); }); }
async function offers() { if (!STORAGE()) return []; return memo('offers', 12000, async () => { const idx = (await listAll('o/')).map(b => keyOf(b).slice(2)).filter(isHash).slice(-200);
  const recs = (await Promise.all(idx.map(h => readKey('t/' + h + '.json').catch(() => null)))).filter(Boolean); const S = await statusOf(recs.map(r => r.o));
  const rows = await Promise.all(recs.map(async (r, i) => { const [give, get] = await Promise.all([legOf('give', lc(r.o.makerAsset) === lc(WBNB) ? NATIVE : r.o.makerAsset, BigInt(r.o.makingAmount)), legOf('get', lc(r.o.takerAsset) === lc(WBNB) ? NATIVE : r.o.takerAsset, BigInt(r.o.takingAmount))]);
    return { hash: S[i].hash, maker: r.o.maker, note: r.note, at: r.at, give, get, ...S[i], link: linkFor(r.o, r.s, r.note) }; }));
  return rows.filter(x => x.status === 'open' || (x.status === 'filled' && Date.now() - (x.at || 0) < 7 * 86400000)).sort((x, y) => y.at - x.at); }); }

// a fill or a cancel only counts once its receipt says so. Anyone may report a hash: nothing is taken on trust.
async function record(req) { const B = await body(req); const hash = String(B.tx || ''); if (!isHash(hash)) throw new Error('that is not a transaction hash');
  let tx = null, rc = null; for (let k = 0; k < 20; k++) { [tx, rc] = await batch([{ method: 'eth_getTransactionByHash', params: [hash] }, { method: 'eth_getTransactionReceipt', params: [hash] }]); if (rc) break; await sleep(1000); }
  if (!tx || !rc) throw new Error('that transaction is not on chain yet'); if (lc(tx.to || '') !== lc(ROUTER)) throw new Error('that transaction is not a router call'); if (rc.status !== '0x1') throw new Error('that transaction failed on chain');
  const blk = await rpc('eth_getBlockByNumber', [rc.blockNumber, false]); const at = parseInt(blk.timestamp, 16) * 1000; const logs = rc.logs.filter(l => lc(l.address) === lc(ROUTER)).map(l => { try { return L.ROUTER.parseLog(l); } catch { return null; } }).filter(Boolean);
  const d = L.decodeFill(tx.input);
  if (d) { const o = L.norm(d.order); L.shape(o, CFG); const h = L.orderHash(o, CFG); if (L.signer(o, d.sig, CFG) !== o.maker) throw new Error('that fill is not a BLOCK ticket');
    if (!logs.some(e => e.name === 'OrderFilled' && e.args[0] === h)) throw new Error('that transaction did not fill the ticket');
    const [give, get] = await Promise.all([legOf('give', lc(o.makerAsset) === lc(WBNB) ? NATIVE : o.makerAsset, BigInt(o.makingAmount)), legOf('get', lc(o.takerAsset) === lc(WBNB) ? NATIVE : o.takerAsset, BigInt(o.takingAmount))]);
    const rec = { kind: 'fill', hash: h, tx: hash, block: parseInt(rc.blockNumber, 16), at, maker: o.maker, taker: L.addr(tx.from), give: { sym: give.sym, addr: o.makerAsset, amount: give.amount, logo: give.logo, img: give.img }, get: { sym: get.sym, addr: o.takerAsset, amount: get.amount, logo: get.logo, img: get.img }, usd: Math.max(give.value || 0, get.value || 0) || null };
    if (STORAGE()) { await putJSON('f/' + h + '.json', rec).catch(e => { if (!/exist/i.test(String(e.message))) throw e; }); cache.delete('records'); cache.delete('settled'); cache.delete('offers'); }
    return { recorded: STORAGE(), ...rec }; }
  const c = (() => { try { const p = L.ROUTER.parseTransaction({ data: tx.input }); return p && p.name === 'cancelOrder' ? p : null; } catch { return null; } })();
  if (c) { const o = B.o ? L.norm(B.o) : null; const h = c.args[1]; if (!o || L.orderHash(o, CFG) !== h || lc(o.maker) !== lc(tx.from)) throw new Error('send the ticket with its cancel transaction');
    const b = L.bit(o); if (!logs.some(e => e.name === 'BitInvalidatorUpdated' && lc(e.args[0]) === lc(o.maker) && e.args[1] === b.slot && ((e.args[2] >> b.bit) & 1n) === 1n)) throw new Error('that cancel did not touch this ticket');
    const rec = { kind: 'cancel', hash: h, tx: hash, at, maker: o.maker }; if (STORAGE()) { await putJSON('x/' + h + '.json', rec).catch(e => { if (!/exist/i.test(String(e.message))) throw e; }); cache.delete('records'); cache.delete('offers'); }
    return { recorded: STORAGE(), ...rec }; }
  throw new Error('that transaction is neither a fill nor a cancel'); }

async function settled() { return memo('settled', 20000, async () => { const f = await listAll('f/'); const rows = (await Promise.all(f.slice(-300).map(b => readJSON(b.url).catch(() => null)))).filter(Boolean).sort((x, y) => y.at - x.at);
  return { storage: STORAGE(), router: ROUTER, explorer: CHAIN.explorer, trades: rows.slice(0, 120), totals: { trades: rows.length, volumeUsd: rows.reduce((s, r) => s + (r.usd || 0), 0) } }; }); }
async function stats() { const [S, O, hd, c] = await Promise.all([settled().catch(() => ({ totals: { trades: 0, volumeUsd: 0 } })), offers().catch(() => []), head().catch(() => null), costs().catch(() => null)]);
  return { trades: S.totals.trades, volumeUsd: S.totals.volumeUsd, openOffers: O.filter(o => o.status === 'open').length, offers: O.length, feeBps: 0, storage: STORAGE(), router: ROUTER, chain: CHAIN,
    block: hd ? hd.number : null, gwei: c ? c.gwei : null, bnbUsd: c ? c.bnbUsd : null, costs: c }; }
async function receipt(hash) { if (!isHash(hash)) throw new Error('that is not a transaction hash'); const r = await rpc('eth_getTransactionReceipt', [hash]); return r ? { status: r.status === '0x1' ? 'ok' : 'failed', block: parseInt(r.blockNumber, 16) } : { status: 'pending' }; }

// ---------------------------------------------------------------- logo proxy (resized, cached): token images come from many hosts
const IMG_HOST = /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?\//i, IMG_PRIVATE = /^https:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i;
async function img(res, u) { u = String(u || ''); if (!IMG_HOST.test(u) || IMG_PRIVATE.test(u) || u.length > 600) return out(res, 400, { error: 'bad image url' });
  const tryGet = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { accept: 'image/webp,image/avif,image/png,image/*' } }); const ct = r.headers.get('content-type') || ''; if (!r.ok || !/^image\//.test(ct)) throw new Error('not an image');
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > 1500000) throw new Error('too big'); return { b, ct }; };
  let got = null; try { got = await tryGet(`https://wsrv.nl/?url=${encodeURIComponent(u)}&w=96&h=96&fit=cover&output=webp&q=82`); } catch { try { got = await tryGet(u); } catch { } }
  if (!got) { res.statusCode = 404; res.setHeader('cache-control', 'public, s-maxage=3600'); return res.end(); }
  res.statusCode = 200; res.setHeader('content-type', got.ct); res.setHeader('cache-control', 'public, max-age=86400, s-maxage=2592000, immutable'); res.setHeader('x-content-type-options', 'nosniff'); return res.end(got.b); }

module.exports = async (req, res) => { if (req.method === 'GET') res.setHeader('access-control-allow-origin', '*');
  const q = new URL(req.url, 'http://x').searchParams, a = q.get('a'), P = req.method === 'POST';
  try {
    if (a === 'stats') return out(res, 200, await stats(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'block') return out(res, 200, await head(), 's-maxage=1');
    if (a === 'wall') return out(res, 200, await wall(), 's-maxage=30, stale-while-revalidate=120');
    if (a === 'markets') return out(res, 200, await markets(), 's-maxage=30, stale-while-revalidate=120');
    if (a === 'universe') return out(res, 200, await universe(), 's-maxage=120, stale-while-revalidate=600');
    if (a === 'token') return out(res, 200, await token(q.get('addr')), 's-maxage=30');
    if (a === 'impact') return out(res, 200, await impact(q.get('addr')), 's-maxage=60, stale-while-revalidate=120');
    if (a === 'pain') return out(res, 200, await pain(), 's-maxage=120, stale-while-revalidate=300');
    if (a === 'poolcheck') return out(res, 200, await poolcheck(q.get('addr'), +q.get('usd'), +q.get('amount')), 's-maxage=15');
    if (a === 'anatomy') return out(res, 200, await anatomy(q), 's-maxage=300');
    if (a === 'dumps') return out(res, 200, await dumps(), 's-maxage=45, stale-while-revalidate=120');
    if (a === 'costs') return out(res, 200, await costs(), 's-maxage=30');
    if (a === 'img') return img(res, q.get('u'));
    if (a === 'settled') return out(res, 200, await settled(), 's-maxage=15');
    if (a === 'offers') return out(res, 200, { storage: STORAGE(), offers: await offers() }, 's-maxage=8');
    if (a === 'tickets') return out(res, 200, { storage: STORAGE(), tickets: STORAGE() ? await tickets(q.get('wallet')) : [] });
    if (a === 'wallet') return out(res, 200, await walletView(q.get('addr')));
    if (a === 'bags') return out(res, 200, await bags(q.get('addr')), 's-maxage=30');
    if (a === 'approvals') return out(res, 200, await approvals(q.get('addr')));
    if (a === 'receipt') return out(res, 200, await receipt(q.get('hash')));
    if (P && a === 'prepare') return out(res, 200, await prepare(req));
    if (P && a === 'save') return out(res, 200, await save(req));
    if (P && a === 'review') return out(res, 200, await review(req));
    if (P && a === 'status') return out(res, 200, await status(req));
    if (P && a === 'cancel') return out(res, 200, await cancel(req));
    if (P && a === 'revoke') return out(res, 200, await revoke(req));
    if (P && a === 'record') return out(res, 200, await record(req));
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: e.message || String(e) }); }
};
module.exports._t = { L, CFG, LIST, prices, meta, statusOf, parseTicket, cache };
