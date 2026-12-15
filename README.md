# BLOCK

Block trades for memecoins and stocks on BNB Chain. Two legs, one transaction, both wallets sign, settled in one block.

## What's here

| Path | What it is |
|---|---|
| `index.html` | Home: an intro screen (once per session), 3D seam hero, live wall, 12 numbered sections (impact meter, pinned two-leg story, order x-ray, expiry, assets, safety, compare, costs, ledger, markets, $BLOCK, FAQ) |
| `desk.html` | The desk: new ticket, take a ticket (deal links), my tickets, board, tools, approvals |
| `docs.html` | Full documentation and API reference |
| `404.html` | Not-found page |
| `api/block.js` | The engine (one Vercel function, Node 22) |
| `api/_lop.js` | The order logic: 1inch Limit Order Protocol v4 orders, EIP-712 typed data, traits, fill and cancel calldata, error decoding |
| `api/block-config.json` | Chain, router, WBNB, EIP-712 domain, BLOCK tag, cash, majors, memecoins, 53 bStocks (with CoinGecko ids and logos), wall order |
| `assets/` | CSS, JS, fonts (Geist), vendor libs (three r170, GSAP 3.12.5 + ScrollTrigger, Lenis), BNB token logos (`assets/logos/bnb/`), favicon set, og image |
| `dev/` | Local dev server, mocks and tests (not needed in production) |

## How it works

A ticket is one order for the 1inch Limit Order Protocol v4, which runs inside the 1inch Aggregation Router v6 already deployed on BNB Chain (`0x111111125421cA6dc452d289314280a0f8842A65`). BLOCK deploys no contract.

1. The maker builds the order on the desk (`a=prepare`): both legs, the expiry, a random 40-bit nonce, "no partial fills", the counterparty's wallet as the only allowed taker (or nobody for a board offer), and a salt starting with BLOCK's tag `0x424c4f434b`.
2. If the router can't move the maker's leg yet, the wallet approves exactly that amount (and wraps BNB into WBNB when the maker gives BNB).
3. The maker signs the order with EIP-712 (`eth_signTypedData_v4`): free, not a transaction. The deal link carries the order and the signature.
4. The taker opens the link (`a=review`): signature, shape, status from the router's bit invalidator, both balances and approvals, a simulation of the exact fill.
5. The taker approves its leg if needed and sends `fillOrder` (one transaction). Both legs move, or it reverts. A taker paying BNB sends it as value and needs no approval; a maker asking for BNB receives plain BNB.
6. The desk records the fill from its receipt (`a=record`: `OrderFilled` with the ticket hash). Cancels are `cancelOrder`, checked through `BitInvalidatorUpdated`.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Needed | What it does |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Recommended | Turns on the public board, inboxes and the ledger (create a Blob store in Vercel → Storage; Vercel adds this variable). Deal links work without it. |
| `RPC_URL` | Optional | A private BNB Chain RPC. Falls back to `bsc-rpc.publicnode.com`, `bsc-dataseed.binance.org` and `bsc-dataseed1.defibit.io` (all checked: batches and revert data work). |
| `CG_KEY` | Optional | A CoinGecko demo key, sent as `x-cg-demo-api-key`, if the public price endpoint rate-limits the server. |

Set them yourself in the Vercel dashboard; never paste keys into chat.

## At launch

1. Edit `assets/js/config.js`: `ca` (the $BLOCK token), `x` (profile URL), `buy`, `chart`. Every link stays hidden until its value is set.
2. Run one small real trade between two of your own wallets (for example 1 USDT for a little BNB) and check it on BscScan: one `fillOrder` transaction on the router, both legs in it, and the ticket listed on the home ledger.

## Local development

```
npm install
# terminal 1: a local chain with the real LOP v4 code (see /home/claude/block/evm in the build notes)
node dev/bnb-server.cjs     # http://127.0.0.1:8960 (local chain + mocks of CoinGecko, Dexscreener, KyberSwap, GeckoTerminal)
node dev/flow-bnb.cjs       # API flow: prepare, approve, sign, save, review, fill, record, board, cancel, guards
node dev/desk-bnb.cjs       # the desk in a browser with two test wallets (maker and taker)
node dev/home-bnb.cjs       # every home section on desktop and phone
```

## Data sources

CoinGecko (prices and 24h change for the desk's list, one call), Dexscreener (liquidity, images, other tokens, used as a price only above $10K of liquidity), KyberSwap aggregator (pool quotes), GeckoTerminal (trending pools, trades), BNB Chain RPC (balances, approvals, router bits, simulations, receipts). Everything is cached briefly at the edge.

BLOCK is not affiliated with 1inch, BNB Chain, Binance or any token issuer.
