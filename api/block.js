// BLOCK API: block trades for memecoins and stocks on Solana.
// A block trade is ONE Solana transaction with two legs and two signatures. The wallet that starts it signs first, against a durable nonce
// so its signature stays valid for days; the other wallet's signature settles it. Both legs move in the same transaction or neither does.
// There is no BLOCK program, no escrow account and no desk key: only Solana's own System, Token, Token-2022, Associated Token, Memo and
// Compute Budget programs. A signed ticket can travel inside a link (nothing stored), or be posted to the board (Vercel Blob, optional).
// Status always comes from the chain. Every settled trade sends 0 SOL to a fixed tag address, so one RPC call lists them all.
//
// GET  a=stats · a=slot · a=wall · a=markets · a=token&mint= · a=impact&mint= · a=pain · a=poolcheck&mint=&amount=|usd= · a=anatomy&give=&get=
//      a=dumps · a=settled · a=nonces&wallet= · a=wallet&addr= · a=bags&addr= · a=holders&mint= · a=offers · a=offer&id= · a=ticket&id=
//      a=tickets&wallet= · a=simLegs&wa=&wb=&giveMint=&give=&getMint=&get=
// POST a=buildTicket · a=review · a=status · a=submitTicket · a=buildCancel · a=buildNonce · a=buildNonceRefund · a=prepareOffer · a=postOffer
//      a=prepareCancelOffer · a=cancelOffer · a=send
const { Connection, PublicKey, Keypair, SystemProgram, ComputeBudgetProgram, Transaction, TransactionInstruction, NonceAccount, NONCE_ACCOUNT_LENGTH, VersionedTransaction } = require('@solana/web3.js');
const SPL = require('@solana/spl-token');
const { ed25519 } = require('@noble/curves/ed25519');
const bs58 = (m => m.default || m)(require('bs58'));
const crypto = require('crypto');
const CFG = require('./block-config.json');

// ---------------------------------------------------------------- RPC with fallback: a rate-limited or failing endpoint hands the request to the next one
const RPCS = (process.env.RPC_ONLY ? [process.env.RPC_URL] : [process.env.RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']).filter(Boolean);
async function rpcFetch(url, opts) { let last = null; for (let round = 0; round < 2; round++) { for (const u of RPCS) { try { const r = await fetch(u, { ...opts, signal: AbortSignal.timeout(12000) }); if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) { last = r; continue; } return r; } catch (e) { last = e; } } await sleep(600); } if (last instanceof Error) throw last; return last; }
const conn = new Connection(RPCS[0], { commitment: 'confirmed', fetch: rpcFetch, disableRetryOnRateLimit: true });
const JUP = process.env.JUP_BASE || 'https://lite-api.jup.ag';
const GT = process.env.GT_BASE || 'https://api.geckoterminal.com';
const SOL = 'So11111111111111111111111111111111111111112';
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const CB = ComputeBudgetProgram.programId;
const TAG = new PublicKey(process.env.BLOCK_TAG || CFG.tag);
const TREASURY = (() => { try { const t = process.env.BLOCK_TREASURY || CFG.treasury; return t ? new PublicKey(t) : null; } catch { return null; } })();
const FEE_BPS = Math.max(0, Math.min(100, +(process.env.BLOCK_FEE_BPS ?? CFG.feeBps ?? 30)));
const FEE_MIN = CFG.feeMinLamports || 500000, FEE_MAX = CFG.feeMaxLamports || 5e9;
const CU_LIMIT = +(process.env.BLOCK_CU_LIMIT || CFG.cuLimit || 200000), CU_PRICE = +(process.env.BLOCK_CU_PRICE || CFG.cuPriceMicroLamports || 50000);
const PRIORITY_LAMPORTS = Math.ceil(CU_LIMIT * CU_PRICE / 1e6);
const SLOTS = 8, SEED = 'block-', PFX = 'block/';
const PROGRAMS = { [SystemProgram.programId.toBase58()]: 'System', [SPL.TOKEN_PROGRAM_ID.toBase58()]: 'Token', [SPL.TOKEN_2022_PROGRAM_ID.toBase58()]: 'Token-2022', [SPL.ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()]: 'Associated Token', [MEMO.toBase58()]: 'Memo', [CB.toBase58()]: 'Compute Budget' };
const ALLOWED = new Set(Object.keys(PROGRAMS));

const out = (res, code, b, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(b)); };
const body = req => new Promise(ok => { if (req.body) return ok(typeof req.body === 'string' ? JSON.parse(req.body) : req.body); let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } }); });
const pk = (s, what) => { try { return new PublicKey(String(s || '').trim()); } catch { throw new Error(what || 'bad address'); } };
const wallet = (s, what) => { const p = pk(s, what); if (!PublicKey.isOnCurve(p.toBytes())) throw new Error((what || 'that address') + ': not a wallet anyone can sign with'); return p; };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rid = () => crypto.randomBytes(9).toString('base64').replace(/\+/g, 'x').replace(/\//g, 'y').replace(/=+$/, '');
const safeId = s => String(s || '').replace(/[^A-Za-z0-9xy_-]/g, '').slice(0, 20);
async function getJ(url, ms = 8000) { for (let k = 0; k < 2; k++) { const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } }); if (r.status === 429 && !k) { await sleep(1200); continue; } if (!r.ok) throw new Error(url.split('/')[2] + ' answered ' + r.status); return r.json(); } }
const memoIx = (signer, text) => new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') });
const ser = t => Buffer.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })).toString('base64');
const unlink = s => { s = String(s || '').trim().replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return s; }; // deal links carry base64url
const cache = new Map(); const memo = async (k, ttl, fn) => { const c = cache.get(k); if (c && Date.now() - c.t < ttl) return c.v; const v = await fn(); cache.set(k, { t: Date.now(), v }); if (cache.size > 2000) cache.delete(cache.keys().next().value); return v; };
const rent = size => memo('rent:' + size, 3600000, () => conn.getMinimumBalanceForRentExemption(size));

// ---------------------------------------------------------------- storage: Vercel Blob, write-once JSON. Optional: deal links work without it.
const blob = () => require('@vercel/blob');
const STORAGE = () => !!process.env.BLOB_READ_WRITE_TOKEN;
async function putJSON(path, obj) { if (!STORAGE()) throw new Error('the board is closed right now. send a deal link instead'); return blob().put(PFX + path, JSON.stringify(obj), { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', cacheControlMaxAge: 31536000 }); }
async function putMark(path) { if (!STORAGE()) throw new Error('the board is closed right now'); return blob().put(PFX + path, '1', { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'text/plain' }); }
async function listAll(prefix) { if (!STORAGE()) return []; const L = []; let cursor; do { const r = await blob().list({ prefix: PFX + prefix, cursor, limit: 1000 }); L.push(...r.blobs); cursor = r.hasMore ? r.cursor : null; } while (cursor && L.length < 5000); return L; }
const jsonCache = new Map();
async function readJSON(url) { if (jsonCache.has(url)) return jsonCache.get(url); const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('not found'); const j = await r.json(); jsonCache.set(url, j); return j; }
const blobBase = () => { const id = (process.env.BLOB_STORE_ID || '').replace(/^store_/, '') || String(process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3] || ''; return id ? `https://${id.toLowerCase()}.public.blob.vercel-storage.com/` : null; };
async function readPath(path) { const b = blobBase(); if (!b) throw new Error('the board is closed right now'); return readJSON(b + PFX + path); }

// ---------------------------------------------------------------- tokens: what a mint is, whether it can move wallet to wallet, and its price
const STOCKS = CFG.stocks, STOCK = Object.fromEntries(STOCKS.map(s => [s.mint, s])), MEMES = CFG.memes, MEME = Object.fromEntries(MEMES.map(m => [m.mint, m])), THIN = 5000;
const TL = 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/';
const ICONS = Object.fromEntries([[SOL, TL + SOL + '/logo.png'], ...CFG.cash.map(c => [c.mint, TL + c.mint + '/logo.png'])]);
async function jupInfo(mints) { const o = {}; const L = [...new Set(mints)].filter(Boolean);
  for (let i = 0; i < L.length; i += 90) { try { const j = await getJ(`${JUP}/tokens/v2/search?query=${L.slice(i, i + 90).join(',')}`);
    for (const t of j || []) { const thin = STOCK[t.id] && (t.liquidity ?? 0) < THIN; o[t.id] = { symbol: MEME[t.id] ? MEME[t.id].sym : STOCK[t.id] ? STOCK[t.id].tok : t.symbol, name: t.name, icon: t.icon || null, decimals: t.decimals, usd: thin ? null : t.usdPrice ?? null, ch24: thin ? null : t.stats24h ? t.stats24h.priceChange ?? null : null, mcap: t.mcap ?? t.fdv ?? null, liquidity: t.liquidity ?? null, verified: !!t.isVerified, holders: t.holderCount ?? null, program: t.tokenProgram || null, vol24: t.stats24h ? (t.stats24h.buyVolume || 0) + (t.stats24h.sellVolume || 0) : null }; } } catch { } }
  for (const m of L) if (ICONS[m]) o[m] = { ...(o[m] || {}), icon: (o[m] && o[m].icon) || ICONS[m] }; return o; }
const effMultiplier = st => { if (!st) return 1; const now = Date.now() / 1000; const m = +(now >= +(st.newMultiplierEffectiveTimestamp || 0) && st.newMultiplier ? st.newMultiplier : st.multiplier); return m > 0 ? m : 1; };
async function mintInfo(mintStr) { const mint = pk(mintStr, 'bad mint address').toBase58();
  return memo('mint:' + mint, 300000, async () => {
    if (mint === SOL) return { mint, native: true, symbol: 'SOL', name: 'Solana', decimals: 9, program: null, multiplier: 1, ok: true, warn: [], notes: [], block: null, kind: 'sol', ext: [] };
    const acc = await conn.getParsedAccountInfo(new PublicKey(mint)); const v = acc.value; if (!v) throw new Error('that mint does not exist on Solana');
    const prog = v.owner.toBase58(); if (prog !== SPL.TOKEN_PROGRAM_ID.toBase58() && prog !== SPL.TOKEN_2022_PROGRAM_ID.toBase58()) throw new Error('that address is not a token mint');
    const info = v.data.parsed && v.data.parsed.info; if (!info || v.data.parsed.type !== 'mint') throw new Error('that address is not a token mint');
    const ext = Object.fromEntries((info.extensions || []).map(e => [e.extension, e.state || {}])); const warn = [], notes = []; let block = null;
    const tf = ext.transferFeeConfig; if (tf && ((tf.newerTransferFee && +tf.newerTransferFee.transferFeeBasisPoints > 0) || (tf.olderTransferFee && +tf.olderTransferFee.transferFeeBasisPoints > 0))) block = 'it takes a fee on every transfer, so the other side would get less than they signed for';
    if (ext.transferHook && ext.transferHook.programId) block = 'it runs a transfer hook (outside code on every transfer)';
    if (ext.nonTransferable) block = 'it cannot be transferred';
    if (ext.pausableConfig && ext.pausableConfig.paused) block = 'its issuer has paused transfers';
    if (ext.defaultAccountState && ext.defaultAccountState.accountState === 'frozen') block = 'new holders start frozen by its issuer';
    if (ext.permanentDelegate && ext.permanentDelegate.delegate) warn.push('its issuer keeps a permanent delegate that can move or burn tokens in any account');
    if (info.freezeAuthority) warn.push('its issuer can freeze token accounts');
    if (ext.pausableConfig && !ext.pausableConfig.paused) warn.push('its issuer can pause transfers, which would stop an open ticket from settling');
    if (ext.transferHook && !ext.transferHook.programId && ext.transferHook.authority) notes.push('a transfer hook can be switched on later by its authority; a ticket would then fail, not misfire');
    if (info.mintAuthority) notes.push('its supply can still grow (the mint authority is live)');
    if (ext.scaledUiAmountConfig) notes.push('balances show through a multiplier the issuer updates for corporate actions; you sign raw units');
    const stock = STOCK[mint] || null;
    return { mint, native: false, decimals: info.decimals, program: prog, token2022: prog === SPL.TOKEN_2022_PROGRAM_ID.toBase58(), multiplier: effMultiplier(ext.scaledUiAmountConfig), ok: !block, block, warn, notes, ext: Object.keys(ext), mintAuthority: !!info.mintAuthority, freezeAuthority: !!info.freezeAuthority, kind: stock ? 'stock' : 'coin', stock: stock ? { sym: stock.sym, name: stock.name, tok: stock.tok } : null };
  }); }
async function token(mintStr) { const m = await mintInfo(mintStr), J = (await memo('jup:' + m.mint, 30000, () => jupInfo([m.mint])))[m.mint] || {};
  return { ...m, symbol: m.stock ? m.stock.tok : (J.symbol || m.symbol || m.mint.slice(0, 4)), name: m.stock ? m.stock.name : (J.name || m.name || ''), icon: J.icon || null, usd: J.usd ?? null, ch24: J.ch24 ?? null, mcap: J.mcap ?? null, liquidity: J.liquidity ?? null, verified: !!J.verified, holders: J.holders ?? null }; }
const toRaw = (ui, t) => { const x = Number(ui); if (!(x > 0) || !isFinite(x)) throw new Error('enter an amount above zero'); const raw = BigInt(Math.floor(x / (t.multiplier || 1) * 10 ** t.decimals + 1e-6)); if (raw <= 0n) throw new Error('that amount is too small'); return raw; };
const toUi = (raw, t) => Number(BigInt(raw)) / 10 ** t.decimals * (t.multiplier || 1);
async function solUsd() { return memo('solusd', 30000, async () => ((await jupInfo([SOL]))[SOL] || {}).usd || null); }

// ---------------------------------------------------------------- balances
async function balanceOf(owner, t) { const w = new PublicKey(owner);
  if (t.native) return BigInt(await conn.getBalance(w));
  const r = await conn.getTokenAccountsByOwner(w, { mint: new PublicKey(t.mint) }); let raw = 0n; for (const x of r.value) raw += BigInt(SPL.unpackAccount(x.pubkey, x.account, x.account.owner).amount.toString()); return raw; }
async function walletView(addr) { const w = pk(addr, 'bad wallet address');
  const [bal, a1, a2] = await Promise.all([conn.getBalance(w), conn.getParsedTokenAccountsByOwner(w, { programId: SPL.TOKEN_PROGRAM_ID }), conn.getParsedTokenAccountsByOwner(w, { programId: SPL.TOKEN_2022_PROGRAM_ID })]);
  const held = {}; for (const x of [...a1.value, ...a2.value]) { const i = x.account.data.parsed.info, ui = +i.tokenAmount.uiAmount || 0, raw = BigInt(i.tokenAmount.amount); if (raw <= 0n) continue; const h = held[i.mint] || (held[i.mint] = { raw: 0n, ui: 0 }); h.raw += raw; h.ui += ui; }
  const mints = Object.keys(held), info = await jupInfo([SOL, ...mints]), su = (info[SOL] || {}).usd ?? null;
  const tokens = mints.map(m => { const t = info[m] || {}, st = STOCK[m]; return { mint: m, amount: held[m].ui, raw: held[m].raw.toString(), symbol: st ? st.tok : (t.symbol || m.slice(0, 4)), name: st ? st.name : (t.name || ''), icon: t.icon || null, usd: t.usd != null ? t.usd * held[m].ui : null, price: t.usd ?? null, stock: !!st, verified: !!t.verified }; }).sort((x, y) => (y.usd || 0) - (x.usd || 0));
  const sol = bal / 1e9; return { wallet: w.toBase58(), sol, solUsd: su, solValue: su != null ? sol * su : null, tokens, totalUsd: (su != null ? sol * su : 0) + tokens.reduce((a, t) => a + (t.usd || 0), 0) }; }

// ---------------------------------------------------------------- durable nonces: up to 8 per wallet, at fixed addresses derived from the wallet ("block-0" … "block-7")
const nonceAddr = (w, k) => PublicKey.createWithSeed(w, SEED + k, SystemProgram.programId);
async function nonces(walletStr) { const w = pk(walletStr, 'bad wallet address'); const addrs = await Promise.all(Array.from({ length: SLOTS }, (_, k) => nonceAddr(w, k)));
  const [accs, idx] = await Promise.all([conn.getMultipleAccountsInfo(addrs), listAll('tw/' + w.toBase58() + '/').catch(() => [])]);
  const busy = new Set(); for (const b of idx) { const p = b.pathname.split('/').pop().split('~'); if (p[3] === 'a') busy.add(p[1] + ':' + p[2]); }
  return addrs.map((a, k) => { const acc = accs[k]; let nonce = null; if (acc && acc.data.length === NONCE_ACCOUNT_LENGTH) { try { nonce = NonceAccount.fromAccountData(acc.data).nonce; } catch { } }
    return { slot: k, address: a.toBase58(), exists: !!acc, lamports: acc ? acc.lamports : 0, nonce, busy: !!(nonce && busy.has(k + ':' + nonce)) }; }); }
async function buildNonce(req) { const b = await body(req), w = wallet(b.wallet, 'connect a wallet first'); const N = await nonces(w.toBase58()); const free = N.find(n => !n.exists); if (!free) throw new Error('all 8 of your ticket slots exist already');
  const lam = await rent(NONCE_ACCOUNT_LENGTH); const t = new Transaction();
  t.add(...SystemProgram.createNonceAccount({ fromPubkey: w, noncePubkey: new PublicKey(free.address), basePubkey: w, seed: SEED + free.slot, authorizedPubkey: w, lamports: lam }).instructions, memoIx(w, 'block:slot:' + free.slot));
  const { blockhash } = await conn.getLatestBlockhash('confirmed'); t.recentBlockhash = blockhash; t.feePayer = w; return { slot: free.slot, address: free.address, rentSol: lam / 1e9, txs: [ser(t)] }; }
async function buildNonceRefund(req) { const b = await body(req), w = wallet(b.wallet, 'connect a wallet first'); const keep = new Set((b.keep || []).map(String)); const N = (await nonces(w.toBase58())).filter(n => n.exists && !n.busy && !keep.has(n.address)); if (!N.length) throw new Error('no free ticket slots to close');
  const t = new Transaction(); for (const n of N) t.add(SystemProgram.nonceWithdraw({ noncePubkey: new PublicKey(n.address), authorizedPubkey: w, toPubkey: w, lamports: n.lamports }));
  const { blockhash } = await conn.getLatestBlockhash('confirmed'); t.recentBlockhash = blockhash; t.feePayer = w; return { slots: N.length, sol: N.reduce((a, n) => a + n.lamports, 0) / 1e9, txs: [ser(t)] }; }

// ---------------------------------------------------------------- the trade: two legs, one transaction
function legIxs(payer, from, to, t, raw) { if (t.native) return [SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: BigInt(raw) })];
  const mint = new PublicKey(t.mint), prog = new PublicKey(t.program), src = SPL.getAssociatedTokenAddressSync(mint, from, true, prog), dst = SPL.getAssociatedTokenAddressSync(mint, to, true, prog);
  return [SPL.createAssociatedTokenAccountIdempotentInstruction(payer, dst, to, mint, prog), SPL.createTransferCheckedInstruction(src, mint, dst, from, BigInt(raw), t.decimals, [], prog)]; }
// a fee into an empty treasury must lift it past Solana's rent-exempt minimum, or the whole trade fails
let treasBal = { t: 0, v: null };
async function treasuryLamports() { if (treasBal.v != null && Date.now() - treasBal.t < 60000) return treasBal.v; try { treasBal = { t: Date.now(), v: await conn.getBalance(TREASURY) }; return treasBal.v; } catch { return null; } }
async function feeFor(tA, rawA, tB, rawB) { if (!TREASURY || !FEE_BPS) return 0; const su = await solUsd(); const vA = tA.usd != null ? toUi(rawA, tA) * tA.usd : null, vB = tB.usd != null ? toUi(rawB, tB) * tB.usd : null; const v = Math.max(vA || 0, vB || 0);
  let f = !(su > 0) || !(v > 0) ? 1000000 : Math.max(FEE_MIN, Math.min(FEE_MAX, Math.round(v * FEE_BPS / 1e4 / su * 1e9)));
  const r0 = await rent(0).catch(() => 890880), tb = await treasuryLamports(); if (tb == null || tb < r0) f = Math.max(f, r0 - (tb || 0) + 10000); return f; }
function tradeTx({ a, b, tA, rawA, tB, rawB, nonceAccount, nonceValue, feeLamports, id }) { const t = new Transaction(); t.feePayer = a; t.recentBlockhash = nonceValue;
  if (nonceAccount) t.add(SystemProgram.nonceAdvance({ noncePubkey: nonceAccount, authorizedPubkey: a }));   // must be first: it is what keeps the signature valid
  t.add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU_LIMIT }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }));
  t.add(...legIxs(a, a, b, tA, rawA), ...legIxs(a, b, a, tB, rawB));
  if (feeLamports > 0 && TREASURY) t.add(SystemProgram.transfer({ fromPubkey: a, toPubkey: TREASURY, lamports: feeLamports }));
  t.add(memoIx(a, 'block:' + id), SystemProgram.transfer({ fromPubkey: a, toPubkey: TAG, lamports: 0 })); return t; }
async function checkLegs(aStr, bStr, legA, legB) { const a = wallet(aStr, 'connect a wallet first'), b = wallet(bStr, 'the other wallet'); if (a.equals(b)) throw new Error('you can’t trade with yourself');
  if (!legA || !legB || !legA.mint || !legB.mint) throw new Error('pick what you give and what you get');
  const [tA, tB] = await Promise.all([token(legA.mint), token(legB.mint)]); if (tA.mint === tB.mint) throw new Error('pick two different tokens');
  for (const t of [tA, tB]) if (!t.ok) throw new Error(`${t.symbol} can’t trade here: ${t.block}`);
  const rawA = legA.raw ? BigInt(legA.raw) : toRaw(legA.amount, tA), rawB = legB.raw ? BigInt(legB.raw) : toRaw(legB.amount, tB); return { a, b, tA, tB, rawA, rawB }; }
// build: the starting wallet signs this, then shares it as a link (or posts it when the board is open)
async function buildTicket(req) { const B = await body(req); let a = B.wallet, bW = B.counterparty, legA = B.give, legB = B.get, offer = null;
  if (B.offerId) { offer = await readPath('o/' + safeId(B.offerId) + '.json'); const st = await offerStatus([offer]); if (st[offer.id].status !== 'open') throw new Error('this offer is ' + st[offer.id].status);
    if (offer.private && offer.private !== a) throw new Error('this offer is private to another wallet'); bW = offer.maker; legA = { mint: offer.want.mint, raw: offer.want.raw }; legB = { mint: offer.give.mint, raw: offer.give.raw }; }
  if (!bW) throw new Error('paste the wallet you are trading with');
  const L = await checkLegs(a, bW, legA, legB);
  // the starter must hold their leg, plus SOL for the fee, rent for new token accounts and the network
  const [haveA, sol, ataRent] = await Promise.all([balanceOf(L.a.toBase58(), L.tA), conn.getBalance(L.a), rent(220).catch(() => 2039280)]);
  if (haveA < L.rawA) throw new Error(`you hold ${toUi(haveA, L.tA).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${L.tA.symbol}, not enough for this trade`);
  const avoid = new Set((B.avoid || []).map(String));
  const N = await nonces(L.a.toBase58()); const slot = N.find(n => n.exists && n.nonce && !n.busy && !avoid.has(n.address));
  if (!slot) { if (N.every(n => n.exists)) throw new Error('all 8 of your ticket slots hold open tickets. cancel one first'); return { needsNonce: true, ...(await buildNonce({ body: { wallet: L.a.toBase58() } })) }; }
  const fee = await feeFor(L.tA, L.rawA, L.tB, L.rawB); const need = fee + 2 * ataRent + 10000 + PRIORITY_LAMPORTS + (L.tA.native ? Number(L.rawA) : 0);
  if (sol < need) throw new Error(`you need about ${(need / 1e9).toFixed(4)} SOL for this (fee, token accounts and network)`);
  const id = rid(); const t = tradeTx({ ...L, nonceAccount: new PublicKey(slot.address), nonceValue: slot.nonce, feeLamports: fee, id });
  return { id, slot: slot.slot, nonceAccount: slot.address, nonce: slot.nonce, feeSol: fee / 1e9, priorityLamports: PRIORITY_LAMPORTS, offerId: offer ? offer.id : null, counterparty: L.b.toBase58(), give: { symbol: L.tA.symbol, ui: toUi(L.rawA, L.tA) }, get: { symbol: L.tB.symbol, ui: toUi(L.rawB, L.tB) }, bytes: t.serialize({ requireAllSignatures: false, verifySignatures: false }).length, txs: [ser(t)] }; }

// parse a trade out of its own bytes, so what we show is exactly what the transaction does. light = structure only (no RPC).
function parseShape(txB64) { let t; try { t = Transaction.from(Buffer.from(unlink(txB64), 'base64')); } catch { throw new Error('that is not a BLOCK ticket'); }
  const ix = t.instructions; if (!t.feePayer) throw new Error('no fee payer');
  for (const i of ix) if (!ALLOWED.has(i.programId.toBase58())) throw new Error('this transaction calls a program BLOCK does not allow');
  const a = t.feePayer, adv = ix[0]; if (!adv || !adv.programId.equals(SystemProgram.programId) || adv.data.readUInt32LE(0) !== 4) throw new Error('a ticket must start by advancing its nonce');
  const nonceAccount = adv.keys[0].pubkey; if (!adv.keys[2].pubkey.equals(a)) throw new Error('the nonce must belong to the wallet that started the trade');
  const mem = ix.find(i => i.programId.equals(MEMO)); const m = mem && mem.data.toString('utf8').match(/^block:([A-Za-z0-9xy_-]{6,20})$/); if (!m) throw new Error('missing the block: memo');
  if (!mem.keys[0] || !mem.keys[0].pubkey.equals(a)) throw new Error('the memo must be signed by the starter');
  const legs = []; let fee = 0n, cuLimit = null, cuPrice = 0n, tagged = false;
  for (const i of ix.slice(1)) { const p = i.programId.toBase58();
    if (p === CB.toBase58()) { const k = i.data[0]; if (k === 2) cuLimit = i.data.readUInt32LE(1); else if (k === 3) cuPrice = i.data.readBigUInt64LE(1); else throw new Error('unexpected compute budget instruction'); continue; }
    if (p === SystemProgram.programId.toBase58()) { const k = i.data.readUInt32LE(0); if (k !== 2) throw new Error('unexpected system instruction'); const lam = i.data.readBigUInt64LE(4), from = i.keys[0].pubkey, to = i.keys[1].pubkey;
      if (to.equals(TAG) && lam === 0n) { tagged = true; continue; } if (TREASURY && to.equals(TREASURY) && from.equals(a)) { fee += lam; continue; } legs.push({ mint: SOL, from: from.toBase58(), to: to.toBase58(), raw: lam.toString() }); continue; }
    if (p === SPL.TOKEN_PROGRAM_ID.toBase58() || p === SPL.TOKEN_2022_PROGRAM_ID.toBase58()) { if (i.data[0] !== 12) throw new Error('unexpected token instruction'); const raw = i.data.readBigUInt64LE(1), mint = i.keys[1].pubkey.toBase58(), owner = i.keys[3].pubkey, dst = i.keys[2].pubkey;
      legs.push({ mint, from: owner.toBase58(), toAta: dst.toBase58(), raw: raw.toString(), program: p, decimals: i.data[9] }); continue; }
    if (p === SPL.ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()) { if (!(i.data.length === 1 && i.data[0] === 1) || !i.keys[0].pubkey.equals(a)) throw new Error('unexpected token-account instruction'); continue; } }
  if (!tagged) throw new Error('missing the BLOCK tag');
  if (legs.length !== 2) throw new Error('a ticket has exactly two legs'); const L1 = legs.find(l => l.from === a.toBase58()), L2 = legs.find(l => l.from !== a.toBase58()); if (!L1 || !L2) throw new Error('each side must send exactly one leg');
  const b = new PublicKey(L2.from);
  for (const [L, to] of [[L1, b], [L2, a]]) { if (L.mint === SOL) { if (L.to !== to.toBase58()) throw new Error('a SOL leg goes to the wrong wallet'); continue; } const ata = SPL.getAssociatedTokenAddressSync(new PublicKey(L.mint), to, true, new PublicKey(L.program)).toBase58(); if (ata !== L.toAta) throw new Error('a leg goes to the wrong token account'); }
  const sigA = t.signatures.find(s => s.publicKey.equals(a)), sigB = t.signatures.find(s => s.publicKey.equals(b));
  return { t, id: m[1], a: a.toBase58(), b: b.toBase58(), nonceAccount: nonceAccount.toBase58(), nonce: t.recentBlockhash, legA: { mint: L1.mint, raw: L1.raw }, legB: { mint: L2.mint, raw: L2.raw }, feeLamports: Number(fee),
    priority: { units: cuLimit, microLamports: cuPrice.toString(), lamports: cuLimit ? Math.ceil(cuLimit * Number(cuPrice) / 1e6) : 0 }, sigA: sigA && sigA.signature ? bs58.encode(sigA.signature) : null, sigB: sigB && sigB.signature ? bs58.encode(sigB.signature) : null,
    signedA: !!(sigA && sigA.signature && ed25519.verify(sigA.signature, t.serializeMessage(), a.toBytes())), bytes: t.serialize({ requireAllSignatures: false, verifySignatures: false }).length }; }
async function parseTrade(txB64) { const P = parseShape(txB64); const N = await nonces(P.a); const slot = N.find(n => n.address === P.nonceAccount); if (!slot) throw new Error('that nonce is not one of the starter’s BLOCK ticket slots');
  return { ...P, slot: slot.slot, currentNonce: slot.nonce }; }
// status straight from the chain: settled (its first signature landed), failed, void (its nonce moved: cancelled or used), or open
async function ticketStatus(list) { const outS = {}; list = list.filter(t => t && t.sig && t.nonceAccount); if (!list.length) return outS;
  for (let i = 0; i < list.length; i += 100) { const part = list.slice(i, i + 100); const [st, accs] = await Promise.all([conn.getSignatureStatuses(part.map(t => t.sig), { searchTransactionHistory: true }), conn.getMultipleAccountsInfo(part.map(t => new PublicKey(t.nonceAccount)))]);
    part.forEach((t, k) => { const s = st.value[k]; let cur = null; const acc = accs[k]; if (acc && acc.data.length === NONCE_ACCOUNT_LENGTH) { try { cur = NonceAccount.fromAccountData(acc.data).nonce; } catch { } }
      outS[t.id] = s && !s.err && /confirmed|finalized/.test(s.confirmationStatus || '') ? { status: 'settled', slot: s.slot } : s && s.err ? { status: 'failed', err: s.err } : cur !== t.nonce ? { status: 'void' } : { status: 'open' }; }); }
  return outS; }
// the full review a counterparty sees before signing: legs, values, checks, a mainnet simulation, and the status
async function review(req) { const B = await body(req); let txB64 = B.tx, stored = null;
  if (!txB64 && B.id) { stored = await readPath('t/' + safeId(B.id) + '.json'); txB64 = stored.tx; }
  if (!txB64) throw new Error('nothing to review');
  const P = await parseTrade(txB64); if (!P.signedA) throw new Error('the starter has not signed this ticket (or the signature is wrong)');
  const [S, tA, tB, su] = await Promise.all([ticketStatus([{ id: P.id, sig: P.sigA, nonceAccount: P.nonceAccount, nonce: P.nonce }]), token(P.legA.mint), token(P.legB.mint), solUsd()]);
  const st = S[P.id] || { status: 'open' }; let status = st.status; if (status === 'open' && P.nonce !== P.currentNonce) status = 'void';
  const uiA = toUi(P.legA.raw, tA), uiB = toUi(P.legB.raw, tB), vA = tA.usd != null ? uiA * tA.usd : null, vB = tB.usd != null ? uiB * tB.usd : null;
  let sim = null, funded = { a: null, b: null };
  if (status === 'open') {
    try { const r = await conn.simulateTransaction(new VersionedTransaction(P.t.compileMessage()), { sigVerify: false }); sim = { ok: !r.value.err, err: r.value.err, units: r.value.unitsConsumed ?? null, logs: (r.value.logs || []).filter(l => /rror|insufficient|failed|frozen|paused/i.test(l)).slice(-4) }; } catch (e) { sim = { ok: false, err: String(e.message || e).slice(0, 160) }; }
    try { const [ha, hb] = await Promise.all([balanceOf(P.a, tA), balanceOf(P.b, tB)]); funded = { a: ha >= BigInt(P.legA.raw), b: hb >= BigInt(P.legB.raw) }; } catch { }
  }
  const leg = (L, t, ui, v) => ({ mint: L.mint, raw: L.raw, ui, usd: v, symbol: t.symbol, name: t.name, icon: t.icon, decimals: t.decimals, kind: t.kind, price: t.usd, ch24: t.ch24, warn: t.warn, notes: t.notes, token2022: !!t.token2022, liquidity: t.liquidity });
  return { id: P.id, a: P.a, b: P.b, status, settledSlot: st.slot || null, err: st.err || null, sig: P.sigA, signed: { a: true, b: !!P.sigB }, nonceAccount: P.nonceAccount, slot: P.slot, nonce: P.nonce,
    legA: leg(P.legA, tA, uiA, vA), legB: leg(P.legB, tB, uiB, vB), edge: vA && vB ? (vB - vA) / vA : null, feeLamports: P.feeLamports, priority: P.priority, bytes: P.bytes, sim, funded, solUsd: su,
    note: stored ? stored.note : null, offerId: stored ? stored.offerId : null, stored: !!stored, tx: status === 'open' ? Buffer.from(unlink(txB64), 'base64').toString('base64') : null }; }
async function statusMany(req) { const B = await body(req); const list = [];
  for (const x of (B.txs || []).slice(0, 60)) { try { const P = parseShape(x); list.push({ id: P.id, sig: P.sigA, nonceAccount: P.nonceAccount, nonce: P.nonce }); } catch { } }
  return { status: await ticketStatus(list) }; }
async function submitTicket(req) { const B = await body(req); const P = await parseTrade(String(B.tx || ''));
  if (!P.signedA) throw new Error('the trade is not signed by its starter'); if (P.nonce !== P.currentNonce) throw new Error('that nonce has moved on; build the trade again');
  const offerId = B.offerId ? safeId(B.offerId) : null;
  if (offerId) { const o = await readPath('o/' + offerId + '.json'); if (o.maker !== P.b || o.give.mint !== P.legB.mint || o.give.raw !== P.legB.raw || o.want.mint !== P.legA.mint || o.want.raw !== P.legA.raw) throw new Error('this trade does not match the offer'); }
  const [tA, tB] = await Promise.all([token(P.legA.mint), token(P.legB.mint)]);
  const ticket = { v: 1, id: P.id, offerId, a: P.a, b: P.b, legA: { ...P.legA, symbol: tA.symbol, decimals: tA.decimals, ui: toUi(P.legA.raw, tA) }, legB: { ...P.legB, symbol: tB.symbol, decimals: tB.decimals, ui: toUi(P.legB.raw, tB) }, feeLamports: P.feeLamports, nonceAccount: P.nonceAccount, slot: P.slot, nonce: P.nonce, sig: P.sigA, tx: ser(P.t), note: clean(B.note, 140), created: Date.now() };
  await putJSON('t/' + ticket.id + '.json', ticket);
  await Promise.all([putMark(`tw/${P.a}/${ticket.id}~${P.slot}~${P.nonce}~a`), putMark(`tw/${P.b}/${ticket.id}~${P.slot}~${P.nonce}~b`), offerId ? putMark(`to/${offerId}/${ticket.id}`) : null]);
  cache.delete('tickets:' + P.a); cache.delete('tickets:' + P.b); return { id: ticket.id, sig: P.sigA }; }
async function getTicket(id) { const t = await readPath('t/' + safeId(id) + '.json'); return review({ body: { tx: t.tx } }).then(r => ({ ...r, note: t.note, offerId: t.offerId, stored: true })); }
async function walletTickets(w) { const W = pk(w, 'bad wallet address').toBase58(); return memo('tickets:' + W, 10000, async () => { const idx = await listAll('tw/' + W + '/'); const ids = [...new Set(idx.map(b => b.pathname.split('/').pop().split('~')[0]))].slice(-200);
  const T = (await Promise.all(ids.map(id => readPath('t/' + id + '.json').catch(() => null)))).filter(Boolean); const S = await ticketStatus(T);
  return T.map(t => ({ ...t, tx: S[t.id] && S[t.id].status === 'open' ? t.tx : null, ...S[t.id], role: t.a === W ? 'started' : 'counterparty' })).sort((x, y) => y.created - x.created); }); }
// cancel = advance the nonce. The old signature can never land after that.
async function buildCancel(req) { const B = await body(req), w = wallet(B.wallet, 'connect a wallet first'); let txB64 = B.tx;
  if (!txB64 && B.id) txB64 = (await readPath('t/' + safeId(B.id) + '.json')).tx;
  const P = parseShape(txB64); if (P.a !== w.toBase58()) throw new Error('only the wallet that started a ticket can cancel it');
  const s = (await ticketStatus([{ id: P.id, sig: P.sigA, nonceAccount: P.nonceAccount, nonce: P.nonce }]))[P.id]; if (s.status !== 'open') throw new Error('this ticket is already ' + s.status);
  const tx = new Transaction().add(SystemProgram.nonceAdvance({ noncePubkey: new PublicKey(P.nonceAccount), authorizedPubkey: w }), memoIx(w, 'block:cancel:' + P.id)); const { blockhash } = await conn.getLatestBlockhash('confirmed'); tx.recentBlockhash = blockhash; tx.feePayer = w;
  cache.delete('tickets:' + P.a); cache.delete('tickets:' + P.b); return { id: P.id, txs: [ser(tx)] }; }

// ---------------------------------------------------------------- the board: an offer is a free signed message; anyone can start a trade on it, the maker's signature settles
const offerMsg = o => `BLOCK offer ${o.id}\nmaker: ${o.maker}\ngive: ${o.give.ui} ${o.give.symbol} (${o.give.mint}, raw ${o.give.raw})\nget: ${o.want.ui} ${o.want.symbol} (${o.want.mint}, raw ${o.want.raw})\nprivate: ${o.private || 'no'}\nexpires: ${new Date(o.expires).toISOString()}\nThis only lists the offer. No tokens move until both wallets sign one trade.`;
const decSig = B => { const raw = String(B.sig || ''); const sig = B.enc === 'base64' ? Buffer.from(raw, 'base64') : Buffer.from(bs58.decode(raw)); if (sig.length !== 64) throw new Error('bad signature'); return sig; };
async function prepareOffer(req) { const B = await body(req), maker = wallet(B.wallet, 'connect a wallet first').toBase58(); const priv = B.private ? wallet(B.private, 'the private wallet').toBase58() : null; if (!STORAGE()) throw new Error('the board is closed right now. send a deal link instead');
  const L = await checkLegs(maker, priv || Keypair.generate().publicKey.toBase58(), B.give, B.get); const have = await balanceOf(maker, L.tA); if (have < L.rawA) throw new Error(`you hold ${toUi(have, L.tA).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${L.tA.symbol}, not enough to offer this`);
  const hours = Math.max(1, Math.min(24 * 30, Math.round(+B.hours || 72)));
  const o = { v: 1, id: rid(), maker, give: { mint: L.tA.mint, symbol: L.tA.symbol, decimals: L.tA.decimals, raw: L.rawA.toString(), ui: +toUi(L.rawA, L.tA).toPrecision(12) }, want: { mint: L.tB.mint, symbol: L.tB.symbol, decimals: L.tB.decimals, raw: L.rawB.toString(), ui: +toUi(L.rawB, L.tB).toPrecision(12) }, private: priv, note: clean(B.note, 140), created: Date.now(), expires: Date.now() + hours * 3600000 };
  return { offer: o, message: offerMsg(o) }; }
async function postOffer(req) { const B = await body(req), o = B.offer; if (!o || !o.id || !o.maker) throw new Error('nothing to post'); const msg = offerMsg(o);
  const sig = decSig(B); if (!ed25519.verify(sig, Buffer.from(msg, 'utf8'), new PublicKey(o.maker).toBytes())) throw new Error('the signature does not match this offer');
  if (Date.now() - o.created > 15 * 60000) throw new Error('this offer was prepared too long ago; prepare it again');
  const L = await checkLegs(o.maker, o.private || Keypair.generate().publicKey.toBase58(), { mint: o.give.mint, raw: o.give.raw }, { mint: o.want.mint, raw: o.want.raw }); if (L.rawA.toString() !== o.give.raw || L.rawB.toString() !== o.want.raw) throw new Error('amounts changed');
  const stored = { ...o, note: clean(o.note, 140), msg, sig: bs58.encode(sig) }; await putJSON('o/' + o.id + '.json', stored); cache.delete('offers'); return { id: o.id }; }
async function prepareCancelOffer(req) { const B = await body(req); const o = await readPath('o/' + safeId(B.id) + '.json'); if (o.maker !== pk(B.wallet, 'connect a wallet first').toBase58()) throw new Error('only its maker can cancel an offer'); return { message: `BLOCK cancel offer ${o.id}` }; }
async function cancelOffer(req) { const B = await body(req); const o = await readPath('o/' + safeId(B.id) + '.json'); const sig = decSig(B);
  if (!ed25519.verify(sig, Buffer.from(`BLOCK cancel offer ${o.id}`, 'utf8'), new PublicKey(o.maker).toBytes())) throw new Error('bad signature'); await putMark('ox/' + o.id); cache.delete('offers'); return { ok: true }; }
async function offerStatus(list) { const outS = {}; if (!list.length) return outS; const [cx, tx] = await Promise.all([listAll('ox/'), listAll('to/')]); const cancelled = new Set(cx.map(b => b.pathname.split('/').pop()));
  const want = new Set(list.map(o => o.id)), byOffer = {}; for (const b of tx) { const parts = b.pathname.split('/'), oid = parts[parts.length - 2]; if (want.has(oid)) (byOffer[oid] = byOffer[oid] || []).push(parts[parts.length - 1]); }
  const T = (await Promise.all([].concat(...Object.values(byOffer)).slice(0, 400).map(id => readPath('t/' + id + '.json').catch(() => null)))).filter(Boolean); const S = await ticketStatus(T);
  for (const o of list) { const tk = T.filter(t => t.offerId === o.id), settled = tk.find(t => S[t.id] && S[t.id].status === 'settled'), pending = tk.filter(t => S[t.id] && S[t.id].status === 'open');
    outS[o.id] = { status: settled ? 'filled' : cancelled.has(o.id) ? 'cancelled' : Date.now() > o.expires ? 'expired' : 'open', funded: null, pending: pending.map(t => ({ id: t.id, taker: t.a, created: t.created })), fill: settled ? { id: settled.id, sig: settled.sig, taker: settled.a } : null }; }
  const open = list.filter(o => outS[o.id].status === 'open').slice(0, 80); for (let i = 0; i < open.length; i += 10) await Promise.all(open.slice(i, i + 10).map(async o => { try { outS[o.id].funded = (await balanceOf(o.maker, { native: o.give.mint === SOL, mint: o.give.mint })) >= BigInt(o.give.raw); } catch { outS[o.id].funded = null; } }));
  return outS; }
async function offers() { if (!STORAGE()) return []; return memo('offers', 12000, async () => { const L = (await listAll('o/')).filter(b => b.pathname.endsWith('.json')).sort((x, y) => new Date(y.uploadedAt) - new Date(x.uploadedAt)).slice(0, 300);
  const O = (await Promise.all(L.map(b => readJSON(b.url).catch(() => null)))).filter(Boolean); const S = await offerStatus(O);
  const mints = [...new Set(O.flatMap(o => [o.give.mint, o.want.mint]))], J = await jupInfo(mints), su = await solUsd();
  const val = leg => { const j = J[leg.mint] || {}; const p = leg.mint === SOL ? su : j.usd; return p != null ? leg.ui * p : null; };
  return O.map(o => ({ ...o, msg: undefined, ...S[o.id], giveUsd: val(o.give), wantUsd: val(o.want), icons: { give: (J[o.give.mint] || {}).icon || null, want: (J[o.want.mint] || {}).icon || null } })); }); }

// ---------------------------------------------------------------- what the pool would do: Jupiter's best route for a size, and the impact curve
async function quoteSell(t, raw) { return getJ(`${JUP}/swap/v1/quote?inputMint=${t.mint}&outputMint=${SOL}&amount=${raw}&slippageBps=5000&restrictIntermediateTokens=true`, 10000); }
async function poolcheck(mintStr, amount, usd) { const t = await token(mintStr); if (t.native) throw new Error('pick a coin or a stock, not SOL'); const su = await solUsd();
  if (!(amount > 0) && usd > 0) { if (!(t.usd > 0)) throw new Error('no price for this token right now'); amount = usd / t.usd; }
  const raw = toRaw(amount, t); const q = await memo(`q:${t.mint}:${raw}`, 20000, () => quoteSell(t, raw)).catch(e => ({ error: e.message })); if (!q || !q.outAmount) throw new Error((q && q.error) || 'no route for this size right now');
  const spot = t.usd != null ? toUi(raw, t) * t.usd : null, got = +q.outAmount / 1e9 * (su || 0);
  return { token: { symbol: t.symbol, mint: t.mint, icon: t.icon, usd: t.usd, liquidity: t.liquidity }, amount: toUi(raw, t), spotUsd: spot, poolUsd: su ? got : null, poolSol: +q.outAmount / 1e9, impactPct: +q.priceImpactPct * 100, lossUsd: spot != null && su ? Math.max(0, spot - got) : null, route: [...new Set((q.routePlan || []).map(x => x.swapInfo.label))], at: Date.now() }; }
const SIZES = [1000, 10000, 50000, 250000];
async function impact(mintStr) { const t = await token(mintStr); if (t.native) throw new Error('pick a coin or a stock'); if (!(t.usd > 0)) throw new Error('no price for this token right now');
  return memo('impact:' + t.mint, 120000, async () => { const su = await solUsd(); const rows = [];
    for (const usd of SIZES) { try { const raw = toRaw(usd / t.usd, t); const q = await quoteSell(t, raw); const got = +q.outAmount / 1e9 * (su || 0); rows.push({ usd, impactPct: +q.priceImpactPct * 100, poolUsd: su ? got : null, lossUsd: su ? Math.max(0, usd - got) : null, route: [...new Set((q.routePlan || []).map(x => x.swapInfo.label))] }); } catch (e) { rows.push({ usd, error: e.message }); } await sleep(220); }
    return { token: { symbol: t.symbol, mint: t.mint, icon: t.icon, usd: t.usd, liquidity: t.liquidity, mcap: t.mcap }, solUsd: su, sizes: rows, at: Date.now() }; }); }
// the pain index: what selling $100K of each big memecoin through the pool costs right now
async function pain() { return memo('pain', 180000, async () => { const J = await jupInfo([SOL, ...MEMES.map(m => m.mint)]), su = (J[SOL] || {}).usd; const rows = [];
  for (const m of MEMES) { const j = J[m.mint] || {}; if (!(j.usd > 0) || !j.decimals && j.decimals !== 0) { rows.push({ symbol: m.sym, mint: m.mint, error: 'no price' }); continue; }
    try { const raw = BigInt(Math.floor(100000 / j.usd * 10 ** j.decimals)); const q = await quoteSell({ mint: m.mint }, raw); const got = +q.outAmount / 1e9 * (su || 0); rows.push({ symbol: m.sym, mint: m.mint, logo: m.logo, icon: j.icon, usd: j.usd, liquidity: j.liquidity, impactPct: +q.priceImpactPct * 100, lossUsd: su ? Math.max(0, 100000 - got) : null, route: [...new Set((q.routePlan || []).map(x => x.swapInfo.label))] }); } catch (e) { rows.push({ symbol: m.sym, mint: m.mint, logo: m.logo, error: e.message }); }
    await sleep(220); }
  return { size: 100000, solUsd: su, rows: rows.sort((x, y) => (y.impactPct ?? -1) - (x.impactPct ?? -1)), at: Date.now() }; }); }

// ---------------------------------------------------------------- x-ray: the exact instructions a ticket carries, built by the same code that builds yours
const IXN = { System: { 2: 'Transfer', 4: 'AdvanceNonceAccount' }, 'Compute Budget': { 2: 'SetComputeUnitLimit', 3: 'SetComputeUnitPrice' }, Token: { 12: 'TransferChecked' }, 'Token-2022': { 12: 'TransferChecked' }, 'Associated Token': { 1: 'CreateIdempotent' }, Memo: {} };
async function anatomy(q) { const give = q.get('give') || MEMES[0].mint, get = q.get('get') || SOL;
  return memo('anatomy:' + give + ':' + get, 300000, async () => { const [tA, tB] = await Promise.all([token(give), token(get)]); if (tA.mint === tB.mint) throw new Error('pick two different tokens');
    const a = Keypair.generate().publicKey, b = Keypair.generate().publicKey, nonceAccount = await nonceAddr(a, 0), nonceValue = Keypair.generate().publicKey.toBase58();
    const usd = 25000, rawA = tA.usd > 0 ? toRaw(usd / tA.usd, tA) : 10n ** BigInt(tA.decimals), rawB = tB.usd > 0 ? toRaw(usd / tB.usd, tB) : 10n ** BigInt(tB.decimals);
    const fee = TREASURY && FEE_BPS ? Math.max(FEE_MIN, Math.round(usd * FEE_BPS / 1e4 / ((await solUsd()) || 100) * 1e9)) : 0;
    const t = tradeTx({ a, b, tA, rawA, tB, rawB, nonceAccount, nonceValue, feeLamports: fee, id: 'xray0001' }); const msg = t.compileMessage();
    const who = k => k.equals(a) ? 'starter' : k.equals(b) ? 'other side' : k.equals(TAG) ? 'tag' : k.equals(nonceAccount) ? 'nonce' : TREASURY && k.equals(TREASURY) ? 'treasury' : null;
    const ixs = t.instructions.map(i => { const prog = PROGRAMS[i.programId.toBase58()] || '?'; const code = prog === 'System' ? i.data.readUInt32LE(0) : i.data[0]; const name = prog === 'Memo' ? 'Memo' : (IXN[prog] || {})[code] || 'Instruction';
      let amount = null; if (name === 'TransferChecked') { const raw = i.data.readBigUInt64LE(1), mint = i.keys[1].pubkey.toBase58(), tk = mint === tA.mint ? tA : tB; const u = toUi(raw, tk); amount = `${u.toLocaleString('en-US', u >= 1000 ? { maximumFractionDigits: 0 } : u >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 6 })} ${tk.symbol}`; }
      if (name === 'Transfer') { const lam = i.data.readBigUInt64LE(4); amount = `${(Number(lam) / 1e9).toLocaleString('en-US', { maximumFractionDigits: 9 })} SOL`; }
      if (name === 'SetComputeUnitLimit') amount = i.data.readUInt32LE(1).toLocaleString('en-US') + ' CU'; if (name === 'SetComputeUnitPrice') amount = Number(i.data.readBigUInt64LE(1)).toLocaleString('en-US') + ' µlamports/CU';
      if (name === 'Memo') amount = i.data.toString('utf8');
      const from = name === 'Transfer' || name === 'TransferChecked' ? who(name === 'Transfer' ? i.keys[0].pubkey : i.keys[3].pubkey) : null, to = name === 'Transfer' ? who(i.keys[1].pubkey) : null;
      return { program: prog, programId: i.programId.toBase58(), name, accounts: i.keys.length, dataBytes: i.data.length, signers: [...new Set(i.keys.filter(k => k.isSigner).map(k => who(k.pubkey)))], amount, from, to: to || (name === 'TransferChecked' ? (from === 'starter' ? 'other side' : 'starter') : null) }; });
    const bytes = t.serialize({ requireAllSignatures: false, verifySignatures: false }).length;
    return { give: { symbol: tA.symbol, mint: tA.mint, program: tA.native ? 'System' : PROGRAMS[tA.program], kind: tA.kind, decimals: tA.decimals }, get: { symbol: tB.symbol, mint: tB.mint, program: tB.native ? 'System' : PROGRAMS[tB.program], kind: tB.kind, decimals: tB.decimals }, sampleUsd: usd,
      bytes, limit: 1232, signatures: msg.header.numRequiredSignatures, accounts: msg.accountKeys.length, programs: [...new Set(ixs.map(i => i.program))], ixs, fee: fee / 1e9, priorityLamports: PRIORITY_LAMPORTS }; }); }

// ---------------------------------------------------------------- live data for the site
async function wall() { return memo('wall', 30000, async () => { const bySym = {}; for (const m of MEMES) bySym[m.sym] = { mint: m.mint, logo: m.logo, kind: 'coin' }; for (const s of STOCKS) bySym[s.tok] = { mint: s.mint, logo: s.tok.toUpperCase(), kind: 'stock' };
  const list = CFG.wall.map(s => ({ sym: s, ...(bySym[s] || {}) })).filter(x => x.mint); const J = await jupInfo([SOL, ...list.map(x => x.mint)]);
  return { at: Date.now(), sol: { usd: (J[SOL] || {}).usd ?? null, ch24: (J[SOL] || {}).ch24 ?? null }, tokens: list.map(x => ({ sym: x.sym, mint: x.mint, logo: x.logo, kind: x.kind, icon: (J[x.mint] || {}).icon || null, usd: (J[x.mint] || {}).usd ?? null, ch24: (J[x.mint] || {}).ch24 ?? null, liquidity: (J[x.mint] || {}).liquidity ?? null })) }; }); }
async function trending() { return memo('trending', 60000, async () => { const j = await getJ(`${GT}/api/v2/networks/solana/trending_pools?include=base_token,dex&page=1`, 9000); const seen = new Set(), rows = [];
  for (const p of j.data || []) { const at = p.attributes, mint = (((p.relationships || {}).base_token || {}).data || {}).id; const m = String(mint || '').replace(/^solana_/, ''); if (!m || seen.has(m) || m === SOL || STOCK[m]) continue; seen.add(m);
    rows.push({ mint: m, name: at.name.split(' / ')[0], quote: at.name.split(' / ')[1] || '', pool: at.address, dex: (((p.relationships || {}).dex || {}).data || {}).id || '', volume24h: +((at.volume_usd || {}).h24 || 0), ch24: +((at.price_change_percentage || {}).h24 || 0), reserveUsd: +(at.reserve_in_usd || 0), usd: +at.base_token_price_usd || null }); }
  return rows; }); }
async function markets() { return memo('markets', 30000, async () => { let coins = []; try { coins = (await trending()).slice(0, 18); } catch { }
  const J = await jupInfo([SOL, ...CFG.cash.map(c => c.mint), ...MEMES.map(m => m.mint), ...STOCKS.map(s => s.mint), ...coins.map(c => c.mint)]);
  const tk = m => { const j = J[m] || {}; return { icon: j.icon || null, usd: j.usd ?? null, ch24: j.ch24 ?? null, mcap: j.mcap ?? null, liquidity: j.liquidity ?? null, holders: j.holders ?? null, verified: !!j.verified, vol24: j.vol24 ?? null }; };
  return { at: Date.now(), sol: { mint: SOL, symbol: 'SOL', name: 'Solana', ...tk(SOL) }, cash: CFG.cash.map(c => ({ ...c, ...tk(c.mint) })), memes: MEMES.map(m => ({ mint: m.mint, symbol: m.sym, name: m.name, logo: m.logo, ...tk(m.mint) })),
    stocks: STOCKS.map(s => ({ mint: s.mint, symbol: s.tok, ticker: s.sym, name: s.name, kind: s.kind, ...tk(s.mint) })), trending: coins.map(c => ({ ...c, symbol: (J[c.mint] || {}).symbol || c.name, ...tk(c.mint), usd: (J[c.mint] || {}).usd ?? c.usd, ch24: (J[c.mint] || {}).ch24 ?? c.ch24 })) }; }); }
async function dumps() { return memo('dumps', 60000, async () => { let pools = []; try { const j = await getJ(`${GT}/api/v2/networks/solana/trending_pools?include=base_token,dex&page=1`, 9000); pools = (j.data || []).filter(p => +(p.attributes.reserve_in_usd || 0) > 75000).slice(0, 5); } catch { }
  const outD = []; for (const p of pools) { try { const tr = await getJ(`${GT}/api/v2/networks/solana/pools/${p.attributes.address}/trades?trade_volume_in_usd_greater_than=500`, 9000); const reserve = +(p.attributes.reserve_in_usd || 0);
      for (const x of (tr.data || []).slice(0, 30)) { const at = x.attributes; if (at.kind !== 'sell') continue; outD.push({ pool: p.attributes.address, name: p.attributes.name.split(' / ')[0], dex: ((p.relationships || {}).dex || {}).data ? p.relationships.dex.data.id : '', usd: +at.volume_in_usd, ofPool: reserve > 0 ? +at.volume_in_usd / reserve : null, price: +at.price_from_in_usd || null, at: Date.parse(at.block_timestamp), tx: at.tx_hash, wallet: at.tx_from_address, mint: (p.relationships.base_token.data.id || '').replace(/^solana_/, '') }); } } catch { } await sleep(250); }
  return { pools: pools.map(p => ({ address: p.attributes.address, name: p.attributes.name, dex: ((p.relationships || {}).dex || {}).data ? p.relationships.dex.data.id : '', volume24h: +((p.attributes.volume_usd || {}).h24 || 0), reserveUsd: +(p.attributes.reserve_in_usd || 0) })), dumps: outD.sort((x, y) => y.at - x.at).slice(0, 40), at: Date.now() }; }); }
// settled trades straight from the chain: every BLOCK trade pays 0 SOL to the tag, so its signatures are the ledger. No storage needed.
async function settled() { return memo('settled', 20000, async () => { const sigs = (await conn.getSignaturesForAddress(TAG, { limit: 120 })).filter(x => !x.err); const rows = [];
  for (let i = 0; i < sigs.length; i += 25) { const txs = await conn.getParsedTransactions(sigs.slice(i, i + 25).map(x => x.signature), { maxSupportedTransactionVersion: 0 }).catch(() => []);
    txs.forEach((t, k) => { if (!t || !t.meta || t.meta.err) return; const ins = t.transaction.message.instructions; const mm = ins.find(ix => ix.program === 'spl-memo' && typeof ix.parsed === 'string' && /^block:[A-Za-z0-9xy_-]{6,20}$/.test(ix.parsed)); if (!mm) return;
      const signers = t.transaction.message.accountKeys.filter(x => x.signer).map(x => x.pubkey.toString()); if (signers.length !== 2) return; const [a, b] = signers; const legs = [];
      for (const ix of ins) { const p = ix.parsed; if (!p || typeof p !== 'object') continue;
        if ((ix.program === 'spl-token' || ix.program === 'spl-token-2022') && p.type === 'transferChecked' && [a, b].includes(p.info.authority)) legs.push({ mint: p.info.mint, raw: p.info.tokenAmount.amount, decimals: p.info.tokenAmount.decimals, from: p.info.authority });
        else if (ix.program === 'system' && p.type === 'transfer' && ((p.info.source === a && p.info.destination === b) || (p.info.source === b && p.info.destination === a))) legs.push({ mint: SOL, raw: String(p.info.lamports), decimals: 9, from: p.info.source }); }
      if (legs.length === 2) rows.push({ id: mm.parsed.slice(6), sig: sigs[i + k].signature, at: t.blockTime, slot: t.slot, a, b, legs }); }); }
  const mints = [...new Set(rows.flatMap(r => r.legs.map(l => l.mint)))], J = await jupInfo(mints), su = await solUsd(); const mult = {};
  await Promise.all(mints.map(async m => { try { mult[m] = (await mintInfo(m)).multiplier || 1; } catch { mult[m] = 1; } }));
  for (const r of rows) { let best = 0; r.legs = r.legs.map(l => { const j = J[l.mint] || {}, ui = Number(BigInt(l.raw)) / 10 ** l.decimals * (mult[l.mint] || 1), p = l.mint === SOL ? su : j.usd, v = p != null ? ui * p : null; if (v > best) best = v; return { ...l, ui, symbol: l.mint === SOL ? 'SOL' : STOCK[l.mint] ? STOCK[l.mint].tok : (j.symbol || l.mint.slice(0, 4)), icon: j.icon || null, usd: v }; }); r.usd = best || null; }
  return { tag: TAG.toBase58(), trades: rows, totals: { trades: rows.length, volumeUsd: rows.reduce((s, r) => s + (r.usd || 0), 0) } }; }); }
async function holders(mintStr) { const t = await token(mintStr); if (t.native) throw new Error('pick a coin or a stock'); return memo('holders:' + t.mint, 90000, async () => {
  let top, sup; try { [top, sup] = await Promise.all([conn.getTokenLargestAccounts(new PublicKey(t.mint)), conn.getTokenSupply(new PublicKey(t.mint))]); } catch (e) { throw new Error('the public Solana RPC is rate-limiting holder lists right now. try again in a minute'); }
  const infos = await conn.getMultipleParsedAccounts(top.value.map(x => x.address)); const supply = +sup.value.amount;
  const rows = infos.value.map((x, i) => x ? { owner: x.data.parsed.info.owner, raw: top.value[i].amount } : null).filter(Boolean).map(r => { let isWallet = false; try { isWallet = PublicKey.isOnCurve(new PublicKey(r.owner).toBytes()); } catch { } const ui = toUi(r.raw, t); return { owner: r.owner, wallet: isWallet, ui, pct: supply ? +r.raw / supply * 100 : null, usd: t.usd != null ? ui * t.usd : null }; });
  return { token: { symbol: t.symbol, mint: t.mint, icon: t.icon, usd: t.usd, name: t.name, kind: t.kind }, holders: rows }; }); }
async function bags(addr) { const W = pk(addr, 'bad wallet address').toBase58(); return memo('bags:' + W, 60000, async () => { const v = await walletView(W); const list = v.tokens.filter(t => t.usd != null && t.usd >= 20).slice(0, 10);
  for (const t of list) { try { const q = await quoteSell({ mint: t.mint }, t.raw); t.impactPct = +q.priceImpactPct * 100; t.poolUsd = v.solUsd ? +q.outAmount / 1e9 * v.solUsd : null; t.lossUsd = t.poolUsd != null ? Math.max(0, t.usd - t.poolUsd) : null; } catch { t.impactPct = null; } await sleep(150); }
  return { ...v, bags: list }; }); }
async function slot() { return memo('slot', 1500, async () => ({ slot: await conn.getSlot('confirmed'), at: Date.now() })); }
async function stats() { const [S, O, r80, r165, r0, sl] = await Promise.all([settled().catch(() => ({ totals: { trades: 0, volumeUsd: 0 } })), offers().catch(() => []), rent(NONCE_ACCOUNT_LENGTH).catch(() => null), rent(165).catch(() => null), rent(0).catch(() => null), slot().catch(() => null)]);
  return { trades: S.totals.trades, volumeUsd: S.totals.volumeUsd, openOffers: O.filter(o => o.status === 'open').length, offers: O.length, feeBps: TREASURY ? FEE_BPS : 0, feeMinSol: FEE_MIN / 1e9, feeMaxSol: FEE_MAX / 1e9, treasury: TREASURY ? TREASURY.toBase58() : null,
    storage: STORAGE(), tag: TAG.toBase58(), rent: { nonce: r80, tokenAccount: r165, base: r0 }, priority: { units: CU_LIMIT, microLamports: CU_PRICE, lamports: PRIORITY_LAMPORTS }, slots: SLOTS, slot: sl ? sl.slot : null }; }
// a dry run of the two legs between any two wallets (normal blockhash, no nonce), simulated with signatures skipped
async function simLegs(q) { const L = await checkLegs(q.get('wa'), q.get('wb'), { mint: q.get('giveMint'), amount: +q.get('give') }, { mint: q.get('getMint'), amount: +q.get('get') }); const fee = await feeFor(L.tA, L.rawA, L.tB, L.rawB);
  const { blockhash } = await conn.getLatestBlockhash('confirmed'); const t = tradeTx({ ...L, nonceAccount: null, nonceValue: blockhash, feeLamports: fee, id: 'simulate1' });
  const r = await conn.simulateTransaction(new VersionedTransaction(t.compileMessage()), { sigVerify: false, replaceRecentBlockhash: true });
  return { give: `${toUi(L.rawA, L.tA)} ${L.tA.symbol}`, get: `${toUi(L.rawB, L.tB)} ${L.tB.symbol}`, bytes: t.serialize({ requireAllSignatures: false, verifySignatures: false }).length, feeSol: fee / 1e9, err: r.value.err, units: r.value.unitsConsumed, logs: (r.value.logs || []).filter(l => /rror|insufficient|failed/i.test(l)).slice(-8), warn: { a: L.tA.warn, b: L.tB.warn } }; }
// the RPC's raw errors, said plainly
function friendly(e) { const m = String((e && (e.transactionMessage || e.message)) || e); const logs = (e && e.transactionLogs ? e.transactionLogs.join(' ') : '') + ' ' + m;
  if (/BlockhashNotFound|blockhash not found|nonce/i.test(logs)) return 'this ticket was cancelled or already used (its nonce has moved on)';
  if (/insufficient (funds|lamports)|0x1\b|custom program error: 0x1/i.test(logs)) return 'one side no longer holds enough to settle this';
  if (/signature verification|missing signature/i.test(logs)) return 'a signature is missing or does not match';
  if (/frozen|0x11/i.test(logs)) return 'a token account in this trade is frozen by its issuer';
  if (/paused/i.test(logs)) return 'the token issuer has paused transfers';
  return 'the network refused the transaction: ' + m.split('\n')[0].slice(0, 140); }
// relay: only transactions that use the programs BLOCK builds with, fully signed
async function sendTxs(req) { const b = await body(req); if (!Array.isArray(b.txs) || !b.txs.length || b.txs.length > 4) throw new Error('nothing to send'); const sigs = [];
  for (const raw of b.txs) { const buf = Buffer.from(unlink(raw), 'base64'); let t; try { t = Transaction.from(buf); } catch { throw new Error('that is not a transaction BLOCK can send'); }
    for (const i of t.instructions) if (!ALLOWED.has(i.programId.toBase58())) throw new Error('BLOCK only relays its own kinds of transactions');
    if (t.signatures.some(s => !s.signature)) throw new Error('this transaction is missing a signature');
    let sig; try { sig = await conn.sendRawTransaction(buf, { skipPreflight: false, maxRetries: 3 }); } catch (e) { throw new Error(friendly(e)); } sigs.push(sig);
    for (let k = 0; k < 36; k++) { const s = (await conn.getSignatureStatuses([sig])).value[0]; if (s && s.err) throw new Error('the transaction failed on chain: ' + JSON.stringify(s.err)); if (s && /confirmed|finalized/.test(s.confirmationStatus || '')) break; await sleep(700); } }
  cache.clear(); return { sigs }; }

module.exports = async (req, res) => { if (req.method === 'GET') res.setHeader('access-control-allow-origin', '*');
  const q = new URL(req.url, 'http://x').searchParams, a = q.get('a'), P = req.method === 'POST';
  try {
    if (a === 'stats') return out(res, 200, await stats(), 's-maxage=10, stale-while-revalidate=30');
    if (a === 'slot') return out(res, 200, await slot(), 's-maxage=1');
    if (a === 'wall') return out(res, 200, await wall(), 's-maxage=30, stale-while-revalidate=120');
    if (a === 'markets') return out(res, 200, await markets(), 's-maxage=30, stale-while-revalidate=120');
    if (a === 'token') return out(res, 200, await token(q.get('mint')), 's-maxage=30');
    if (a === 'impact') return out(res, 200, await impact(q.get('mint')), 's-maxage=60, stale-while-revalidate=120');
    if (a === 'pain') return out(res, 200, await pain(), 's-maxage=120, stale-while-revalidate=300');
    if (a === 'poolcheck') return out(res, 200, await poolcheck(q.get('mint'), +q.get('amount'), +q.get('usd')), 's-maxage=15');
    if (a === 'anatomy') return out(res, 200, await anatomy(q), 's-maxage=300');
    if (a === 'dumps') return out(res, 200, await dumps(), 's-maxage=45, stale-while-revalidate=120');
    if (a === 'settled') return out(res, 200, await settled(), 's-maxage=15');
    if (a === 'offers') return out(res, 200, { storage: STORAGE(), offers: await offers() }, 's-maxage=8');
    if (a === 'offer') { const o = await readPath('o/' + safeId(q.get('id')) + '.json'); const S = await offerStatus([o]); return out(res, 200, { offer: { ...o, ...S[o.id] } }); }
    if (a === 'ticket') return out(res, 200, await getTicket(q.get('id')));
    if (a === 'tickets') return out(res, 200, { storage: STORAGE(), tickets: STORAGE() ? await walletTickets(q.get('wallet')) : [] });
    if (a === 'nonces') return out(res, 200, { nonces: await nonces(q.get('wallet')) });
    if (a === 'wallet') return out(res, 200, await walletView(q.get('addr')));
    if (a === 'bags') return out(res, 200, await bags(q.get('addr')), 's-maxage=30');
    if (a === 'holders') return out(res, 200, await holders(q.get('mint')), 's-maxage=60');
    if (a === 'simLegs') return out(res, 200, await simLegs(q));
    if (P && a === 'buildTicket') return out(res, 200, await buildTicket(req));
    if (P && a === 'review') return out(res, 200, await review(req));
    if (P && a === 'status') return out(res, 200, await statusMany(req));
    if (P && a === 'submitTicket') return out(res, 200, await submitTicket(req));
    if (P && a === 'buildCancel') return out(res, 200, await buildCancel(req));
    if (P && a === 'buildNonce') return out(res, 200, await buildNonce(req));
    if (P && a === 'buildNonceRefund') return out(res, 200, await buildNonceRefund(req));
    if (P && a === 'prepareOffer') return out(res, 200, await prepareOffer(req));
    if (P && a === 'postOffer') return out(res, 200, await postOffer(req));
    if (P && a === 'prepareCancelOffer') return out(res, 200, await prepareCancelOffer(req));
    if (P && a === 'cancelOffer') return out(res, 200, await cancelOffer(req));
    if (P && a === 'send') return out(res, 200, await sendTxs(req));
    return out(res, 404, { error: 'unknown action' });
  } catch (e) { return out(res, 400, { error: e.message || String(e) }); }
};
module.exports._t = { conn, parseShape, parseTrade, tradeTx, offerMsg, toRaw, toUi, effMultiplier, nonceAddr, mintInfo, cache, legIxs, anatomy };
