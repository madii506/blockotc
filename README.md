# BLOCK

Block trades for memecoins and stocks on Solana. Two legs, one transaction, both wallets sign. No pool, no slippage, no candle.

## What's here

| Path | What it is |
|---|---|
| `index.html` | Home: 3D seam hero, live wall, 12 numbered sections (live impact meter, pinned two-leg story, x-ray, durable nonces, assets, safety, compare, costs, ledger, markets, $BLOCK, FAQ) |
| `desk.html` | The desk: new ticket, take a ticket (deal links), my tickets, board, tools, ticket slots |
| `docs.html` | Full documentation and API reference |
| `404.html` | Not-found page |
| `api/block.js` | The engine (one Vercel function, Node 22) |
| `api/block-config.json` | Tag address, fee settings, compute budget, cash, 13 memecoins, 68 xStocks, wall order |
| `assets/` | CSS, JS, fonts (Geist), vendor libs (three r170, GSAP 3.12.5 + ScrollTrigger, Lenis), bundled logos, favicon set, og image |
| `dev/` | Local dev server with a fake Solana RPC, fixtures and tests (not needed in production) |

## How it works

A ticket is one Solana transaction: advance the starter's durable nonce, a compute budget (200,000 CU at 50,000 micro-lamports), both legs (`TransferChecked` or SOL transfers, creating token accounts if needed), an optional desk fee, a `block:<id>` memo and a 0-SOL transfer to the tag address. The starter signs first; the signed ticket travels inside the deal link (`/desk#take=<base64url>`); the named counterparty reviews it (parsed from its own bytes, signature verified, nonce checked, simulated on mainnet) and signs to settle. Cancel = advance the nonce. Only Solana's own programs are used; there is no BLOCK program and no custody.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Needed | What it does |
|---|---|---|
| `RPC_URL` | Strongly recommended | A private Solana RPC (Helius, Triton, QuickNode…). Public RPCs rate-limit simulations, holder lists and transaction history. Falls back to `api.mainnet-beta.solana.com`, then `solana-rpc.publicnode.com`. |
| `BLOCK_TREASURY` | Optional | The wallet that receives the desk fee. **If unset, the fee is off** and the site says so everywhere. |
| `BLOCK_FEE_BPS` | Optional | Desk fee in basis points, default 30 (0.30%). Min 0.0005 SOL, max 5 SOL per trade. |
| `BLOB_READ_WRITE_TOKEN` | Optional | Turns on the public board, inboxes and short links (create a Blob store in Vercel → Storage; Vercel adds this variable). Deal links work without it. |
| `BLOCK_TAG` | No | Override the tag address (default `Cfnz45hzdyhnSw9zVrAvbBigo4kY1pMLzjcBYrwjsyiK`, a fresh address nobody holds a key for). |
| `BLOCK_CU_LIMIT`, `BLOCK_CU_PRICE` | No | Compute budget per ticket (defaults 200000 and 50000). |

Set them yourself in the Vercel dashboard; never paste keys into chat.

## At launch

1. Edit `assets/js/config.js`: `ca` (the $BLOCK mint), `x` (profile URL), `buy`, `chart`. Every link stays hidden until its value is set.
2. After the first deploy, change the three `og:image` / `twitter:image` tags in `index.html`, `desk.html`, `docs.html` to the absolute URL (e.g. `https://your-domain/assets/img/og.png`) so X shows the card.
3. Run one small real trade between two of your own wallets (for example 0.01 SOL for 1 USDC) and check it on Solscan: it should show both legs, both signatures, the `block:` memo and the 0-SOL tag transfer. Then cancel a second small ticket to see the nonce advance. The engine is the d3sk engine that ran on mainnet, with BLOCK's changes (compute budget, deal links, new tag and seeds) verified on the local test chain only.

## Deploy (same path as the other sites)

1. Create a GitHub repo (e.g. `madii506/block`) and upload everything except `node_modules/` and `dev/` (dev is harmless if included).
2. Vercel → Add New → Project → import the repo → Deploy. `vercel.json` sets clean URLs (`/desk`, `/docs`), a 60 s function limit, caching and a strict CSP.
3. Add the environment variables above, then redeploy.

## Local development

```
npm install
node dev/server.cjs        # http://localhost:8930 (fake chain + real price snapshot from 13 Dec 2026)
node dev/unit.cjs          # builder/parser checks: sizes, tamper, foreign program
node dev/flow.cjs          # API flow: slot, build, sign, review, settle, cancel, bags
```

`dev/deskqa.cjs` drives the desk in a browser with two test wallets (maker and taker) end to end.

## Data sources

Jupiter lite API (prices, tokens, quotes), GeckoTerminal (trending pools, trades), Solana RPC (mints, balances, nonces, simulation, history). Everything is cached briefly server-side to stay inside public rate limits.
