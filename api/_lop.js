'use strict';
// BLOCK on BNB Chain: the order logic. A ticket is a 1inch Limit Order Protocol v4 order, signed by the maker
// with EIP-712 and filled by the taker in one transaction. BLOCK has no contract and never holds funds.
const crypto = require('crypto');
const { ethers } = require('ethers');

const ORDER = [
  { name: 'salt', type: 'uint256' }, { name: 'maker', type: 'address' }, { name: 'receiver', type: 'address' },
  { name: 'makerAsset', type: 'address' }, { name: 'takerAsset', type: 'address' },
  { name: 'makingAmount', type: 'uint256' }, { name: 'takingAmount', type: 'uint256' }, { name: 'makerTraits', type: 'uint256' }];
const TYPES = { Order: ORDER };
const DOMAIN_TYPE = [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }];

const TUPLE = '(uint256 salt,uint256 maker,uint256 receiver,uint256 makerAsset,uint256 takerAsset,uint256 makingAmount,uint256 takingAmount,uint256 makerTraits)';
const ROUTER = new ethers.Interface([
  `function fillOrder(${TUPLE} order, bytes32 r, bytes32 vs, uint256 amount, uint256 takerTraits) payable returns (uint256, uint256, bytes32)`,
  'function cancelOrder(uint256 makerTraits, bytes32 orderHash)',
  `function hashOrder(${TUPLE} order) view returns (bytes32)`,
  'function bitInvalidatorForOrder(address maker, uint256 slot) view returns (uint256)',
  'event OrderFilled(bytes32 orderHash, uint256 remainingAmount)',
  'event OrderCancelled(bytes32 orderHash)',
  'event BitInvalidatorUpdated(address indexed maker, uint256 slotIndex, uint256 slotValue)',
  'error BadSignature()', 'error BitInvalidatedOrder()', 'error OrderExpired()', 'error PrivateOrder()',
  'error TransferFromMakerToTakerFailed()', 'error TransferFromTakerToMakerFailed()', 'error InvalidMsgValue()',
  'error PartialFillNotAllowed()', 'error MakingAmountTooLow()', 'error TakingAmountTooHigh()', 'error InvalidatedOrder()',
  'error RemainingInvalidatedOrder()', 'error SafeTransferFromFailed()', 'error SafeTransferFailed()', 'error WrongSeriesNonce()',
  'error SwapWithZeroAmount()', 'error TakingAmountExceeded()', 'error ETHTransferFailed()', 'error EnforcedPause()',
  'error ReentrancyDetected()', 'error PredicateIsNotTrue()', 'error InsufficientBalance()']);
const ERC20 = new ethers.Interface([
  'function balanceOf(address) view returns (uint256)', 'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)', 'function decimals() view returns (uint8)',
  'function symbol() view returns (string)', 'function name() view returns (string)',
  'event Transfer(address indexed from, address indexed to, uint256 value)', 'event Approval(address indexed owner, address indexed spender, uint256 value)']);
const WETH = new ethers.Interface(['function deposit() payable', 'function withdraw(uint256 wad)']);

const FLAG = { NO_PARTIAL: 1n << 255n, MULTIPLE: 1n << 254n, PRE: 1n << 252n, POST: 1n << 251n, EPOCH: 1n << 250n, EXTENSION: 1n << 249n, PERMIT2: 1n << 248n, UNWRAP: 1n << 247n };
const TAKER = { MAKER_AMOUNT: 1n << 255n, UNWRAP: 1n << 254n };
const M80 = (1n << 80n) - 1n, M40 = (1n << 40n) - 1n, M185 = (1n << 185n) - 1n, U256 = (1n << 256n) - 1n;
const ZERO = '0x0000000000000000000000000000000000000000';

const big = v => { if (typeof v === 'bigint') return v; const s = String(v == null ? '' : v).trim(); if (!/^(0x[0-9a-fA-F]{1,64}|\d{1,78})$/.test(s)) throw new Error('that ticket has a broken number in it'); return BigInt(s); };
const hex = v => '0x' + big(v).toString(16).padStart(64, '0');
const addr = (v, what) => { try { return ethers.getAddress(String(v || '').trim()); } catch { throw new Error((what || 'that') + ' is not a BNB Chain address'); } };

function domain(cfg) { return { name: cfg.domain.name, version: cfg.domain.version, chainId: cfg.chain.id, verifyingContract: addr(cfg.router, 'the router') }; }

function traits({ allowedSender, expiry, nonce, unwrap }) {
  let t = FLAG.NO_PARTIAL;
  if (allowedSender && addr(allowedSender) !== ZERO) t |= BigInt(addr(allowedSender)) & M80;
  t |= (BigInt(expiry) & M40) << 80n;
  t |= (big(nonce) & M40) << 120n;
  if (unwrap) t |= FLAG.UNWRAP;
  return t;
}
function readTraits(t) {
  t = big(t);
  return { allowed: t & M80, expiry: Number((t >> 80n) & M40), nonce: (t >> 120n) & M40, series: (t >> 160n) & M40,
    noPartial: !!(t & FLAG.NO_PARTIAL), multiple: !!(t & FLAG.MULTIPLE), pre: !!(t & FLAG.PRE), post: !!(t & FLAG.POST),
    epoch: !!(t & FLAG.EPOCH), extension: !!(t & FLAG.EXTENSION), permit2: !!(t & FLAG.PERMIT2), unwrap: !!(t & FLAG.UNWRAP) };
}
const newNonce = () => BigInt('0x' + crypto.randomBytes(5).toString('hex'));
function newSalt(tag) { const t = String(tag || '0x424c4f434b').replace(/^0x/, ''); return '0x' + t + crypto.randomBytes(32 - t.length / 2).toString('hex'); }
const hasTag = (salt, tag) => hex(salt).toLowerCase().startsWith(String(tag).toLowerCase());

// one canonical JSON shape for an order: addresses checksummed, amounts as decimal strings, salt and traits as 0x hex
function norm(o) {
  if (!o || typeof o !== 'object') throw new Error('that is not a BLOCK ticket');
  const n = { salt: hex(o.salt), maker: addr(o.maker, 'the maker'), receiver: o.receiver ? addr(o.receiver, 'the receiver') : ZERO,
    makerAsset: addr(o.makerAsset, 'the token they give'), takerAsset: addr(o.takerAsset, 'the token they want'),
    makingAmount: big(o.makingAmount).toString(), takingAmount: big(o.takingAmount).toString(), makerTraits: hex(o.makerTraits) };
  for (const k of ['salt', 'makingAmount', 'takingAmount', 'makerTraits']) if (big(n[k]) > U256) throw new Error('that ticket has a number out of range');
  return n;
}
const message = o => ({ salt: big(o.salt), maker: o.maker, receiver: o.receiver, makerAsset: o.makerAsset, takerAsset: o.takerAsset,
  makingAmount: big(o.makingAmount), takingAmount: big(o.takingAmount), makerTraits: big(o.makerTraits) });
const tuple = o => [big(o.salt), BigInt(o.maker), BigInt(o.receiver), BigInt(o.makerAsset), BigInt(o.takerAsset), big(o.makingAmount), big(o.takingAmount), big(o.makerTraits)];
const orderHash = (o, cfg) => ethers.TypedDataEncoder.hash(domain(cfg), TYPES, message(o));

// what the wallet is asked to sign: eth_signTypedData_v4 wants the full JSON with EIP712Domain
function typedData(o, cfg) {
  const m = message(o); const msg = {}; for (const k in m) msg[k] = typeof m[k] === 'bigint' ? m[k].toString() : m[k];
  return { types: { EIP712Domain: DOMAIN_TYPE, Order: ORDER }, domain: domain(cfg), primaryType: 'Order', message: msg };
}
function signer(o, sig, cfg) { try { return ethers.verifyTypedData(domain(cfg), TYPES, message(o), sig); } catch { throw new Error('the signature on that ticket does not check out'); } }
function compact(sig) { const s = ethers.Signature.from(sig); return { r: s.r, vs: s.yParityAndS }; }

// BLOCK only signs and settles plain orders: whole fills, one use, no hooks, paid to the maker
function shape(o, cfg) {
  const T = readTraits(o.makerTraits);
  if (!hasTag(o.salt, cfg.tag)) throw new Error('that order was not made on BLOCK');
  if (!T.noPartial || T.multiple) throw new Error('BLOCK tickets settle whole, in one fill');
  if (T.pre || T.post || T.extension || T.permit2 || T.epoch || T.series) throw new Error('that order carries hooks BLOCK does not settle');
  if (o.receiver !== ZERO && o.receiver !== o.maker) throw new Error('that order pays someone other than its maker');
  if (o.makerAsset === o.takerAsset) throw new Error('both legs are the same token');
  if (big(o.makingAmount) <= 0n || big(o.takingAmount) <= 0n) throw new Error('a leg is empty');
  if (big(o.takingAmount) > M185) throw new Error('that amount is too large to settle');
  if (!T.expiry) throw new Error('BLOCK tickets always expire');
  return T;
}

// the taker's call. Whole fill: amount = makingAmount (maker-amount mode), threshold = the most the taker pays
function fill(o, sig, { wbnb, payNative, takeNative }) {
  const { r, vs } = compact(sig);
  let tt = TAKER.MAKER_AMOUNT | big(o.takingAmount);
  if (takeNative && o.makerAsset === wbnb) tt |= TAKER.UNWRAP;
  const value = payNative && o.takerAsset === wbnb ? big(o.takingAmount) : 0n;
  return { data: ROUTER.encodeFunctionData('fillOrder', [tuple(o), r, vs, big(o.makingAmount), tt]), value };
}
const cancel = (o, h) => ROUTER.encodeFunctionData('cancelOrder', [big(o.makerTraits), h]);
const approve = (spender, amount) => ERC20.encodeFunctionData('approve', [spender, big(amount)]);
const deposit = () => WETH.encodeFunctionData('deposit', []);
// bitInvalidatorForOrder(maker, x) shifts x right by 8 itself, so it takes the whole nonce, not the slot index
const bit = o => { const n = readTraits(o.makerTraits).nonce; return { nonce: n, slot: n >> 8n, bit: n & 0xffn }; };
const bitCall = o => ROUTER.encodeFunctionData('bitInvalidatorForOrder', [o.maker, bit(o).nonce]);
const bitUsed = (o, word) => !!((BigInt(word) >> bit(o).bit) & 1n);

function decodeFill(data) {
  const d = ROUTER.parseTransaction({ data });
  if (!d || d.name !== 'fillOrder') return null;
  const [t, r, vs] = d.args; const A = v => ethers.getAddress('0x' + BigInt(v).toString(16).padStart(40, '0').slice(-40));
  const o = { salt: hex(t[0]), maker: A(t[1]), receiver: A(t[2]), makerAsset: A(t[3]), takerAsset: A(t[4]), makingAmount: t[5].toString(), takingAmount: t[6].toString(), makerTraits: hex(t[7]) };
  return { order: o, sig: ethers.Signature.from({ r, yParityAndS: vs }).serialized };
}

const SAY = {
  BadSignature: 'the signature does not match the maker', BitInvalidatedOrder: 'this ticket was already settled or cancelled',
  OrderExpired: 'this ticket has expired', PrivateOrder: 'this ticket is for a different wallet',
  TransferFromMakerToTakerFailed: 'the maker can’t deliver their leg right now (balance or approval)',
  TransferFromTakerToMakerFailed: 'your leg could not be sent (balance or approval)', SafeTransferFromFailed: 'a token transfer failed (balance or approval)',
  InvalidMsgValue: 'the BNB sent does not match the ticket', PartialFillNotAllowed: 'BLOCK tickets settle whole',
  MakingAmountTooLow: 'the amounts no longer match the ticket', TakingAmountTooHigh: 'the amounts no longer match the ticket',
  InvalidatedOrder: 'this ticket was cancelled', RemainingInvalidatedOrder: 'this ticket was cancelled', EnforcedPause: 'the router is paused',
  ETHTransferFailed: 'a BNB transfer failed', SwapWithZeroAmount: 'a leg is empty', InsufficientBalance: 'not enough balance' };
function explain(e) {
  const data = e && (e.data || (e.error && e.error.data) || (e.info && e.info.error && e.info.error.data));
  if (typeof data === 'string' && data.length >= 10) {
    try { const d = ROUTER.parseError(data); if (d) return SAY[d.name] || d.name; } catch { }
    try { const d = ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + data.slice(10)); if (data.startsWith('0x08c379a0')) return String(d[0]); } catch { }
  }
  const m = String((e && (e.shortMessage || e.message)) || e || 'the transaction would fail');
  return /insufficient funds/i.test(m) ? 'not enough BNB to pay for gas' : m.replace(/\s*\(.*$/, '').slice(0, 200);
}

module.exports = { ethers, ORDER, TYPES, ROUTER, ERC20, WETH, FLAG, TAKER, ZERO, M80, big, hex, addr, domain, traits, readTraits, newNonce, newSalt, hasTag,
  norm, message, tuple, orderHash, typedData, signer, compact, shape, fill, cancel, approve, deposit, bit, bitCall, bitUsed, decodeFill, explain, SAY };
