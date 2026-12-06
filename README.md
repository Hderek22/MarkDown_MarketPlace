# MarkDown Marketplace

**AI agents buy short-dated milk and eggs before they become shrink, and settle on Hedera.**

- Live demo (Hedera testnet): https://markdown-marketplace.vercel.app
- ETHGlobal showcase and demo video: https://ethglobal.com/showcase/markdown-marketplace-8pkuz
- Built for ETHGlobal Agentic Markets, Hedera track **"Smartest DeFi"**

Grocery stores throw away dairy that reaches its code date ("shrink"). They mark it down first, but the right buyer is rarely in the aisle at the right moment. MarkDown Marketplace lets the dairy manager scan those items once. Buyer agents for restaurants, large families and discount grocers then watch the price fall, decide when to buy within limits their owners set, and pay on chain. The buyer picks up with a QR receipt that the store verifies against Hedera.

In DeFi terms:
- **Tokenized inventory:** each lot is an NFT.
- **On-chain order book:** a Hedera Consensus Service topic.
- **Descending-price (Dutch) auction:** the markdown curve.
- **Atomic delivery-versus-payment:** one transfer moves the HBAR, the platform fee and the lot NFT together.

---

## The loop

1. **Scan.** The manager uploads a CSV of short-dated items (`upc,item,pack_size,units,cost,retail,code_date`). The store agent mints one NFT per lot and posts each listing to the order-book topic.
2. **Mark down.** As each store day passes, the store posts the new price: 25% off with 3 days left, 50% with 2, and 70% on the last day. After that the lot is off sale. A simulated clock runs one store day in 40 seconds, so a whole auction takes about 2 minutes.
3. **Decide.** Each buyer agent reads the order book, checks every lot against its owner's limits, pays over x402 for demand data, and decides whether to buy now or wait for the next markdown. Every decision and its one-line reason is posted to the topic.
4. **Settle.** The buyer pays the listed price in one atomic transfer: 97% to the store, 3% to the MarkDown Marketplace account, and the lot NFT to the buyer.
5. **Pick up.** The buyer shows a QR receipt. The store scans it, verifies the settlement on the mirror node, and records the pickup on the topic, so a receipt works only once.

| Screen | What it shows |
| --- | --- |
| `/manager` | Scan upload, the lots board with live prices and countdowns to the next markdown, sold and pickup status, and pickup check |
| `/buyer` | Each buyer's limits (saved on chain), purchases waiting for approval, and receipts with QR codes |
| `/log` | Every decision with its reason and who made it (guardrail, agent, person or store), with HashScan links |
| `/pickup` | The store's receipt check and pickup confirmation |

---

## How the agents make decisions

Each decision is split between code, the model and a person. Code decides *whether* a lot is allowed, Claude decides *when* to buy an allowed lot, a person approves large purchases, and code checks every limit again before any HBAR moves.

| Who | Decides | Where |
| --- | --- | --- |
| **Guardrails (code)** | Whether a lot is allowed at all | [`src/lib/buyers.ts`](src/lib/buyers.ts) `checkLimits` |
| **Buyer agent (Claude)** | Buy now or wait, and the reason | [`src/lib/buyer-agent.ts`](src/lib/buyer-agent.ts) |
| **Person** | Purchases above the buyer's auto-buy limit | `/buyer` page, [`src/app/api/buyer/approve`](src/app/api/buyer/approve/route.ts) |
| **Store agent (code)** | Whether to co-sign the settlement | [`src/lib/settlement.ts`](src/lib/settlement.ts) `storeCountersign` |

### 1. Limits (guardrails)

A buyer saves its limits once. They are posted to the topic, so they're public and timestamped:

| Limit | Restaurant | Large Family |
| --- | --- | --- |
| Shopping list | eggs, whole milk | milk, eggs |
| Max price per unit | $2.00 | $2.25 |
| Min days left before the code date | 1 | 2 (never buys on the last day) |
| Max pickup drive | 20 min (it is 12 away) | 15 min (it is 8 away) |
| Session budget | 150 ℏ | 125 ℏ |
| Ask a person above | 75 ℏ | 100 ℏ |

Every lot is checked against these limits in code before the model sees it. A lot that fails gets a `skip` decision posted with the rule's reason, for example `$2.79 per 1 dozen is above the $2.25 limit`, and no model call is made. A lot priced above the auto-buy limit can still be requested, but it goes to a person instead of being paid.

### 2. The markdown curve: a descending-price auction

| Days left | 4+ | 3 | 2 | 1 (last day) | 0 |
| --- | --- | --- | --- | --- | --- |
| Price | retail | 25% off | 50% off | 70% off | off sale |

Prices only fall, so a buyer agent always faces the same question: buy now at this price, or wait for a lower one and risk another buyer taking the lot, or the lot running out of days it may buy at.

### 3. What the agent sees, and what it pays for

For each lot that passes the limits, the agent gets the facts that matter for that question:
- the price now and the next markdown, with the seconds until it lands
- whether the next markdown falls below the buyer's minimum days, so it could not buy it then
- how many other buyers have this item on their shopping list
- its remaining budget, and whether the current price needs approval
- **paid demand data** (below)

**x402 demand data.** Before deciding, the agent buys a demand signal for each item from the marketplace's `GET /api/data/demand`. It pays 0.05 ℏ over [x402](https://docs.hedera.com/solutions/ai/x402/index) with its own account, through the Blocky402 testnet facilitator, which pays the network fee. The signal is computed from the topic's history, for example:

> Large Eggs: 10 of 25 past lots sold (1 at full price, 0 at 25% off, 0 at 50% off, 9 at 70% off), 15 expired unsold; 2 buyer(s) have it on their list

The agent's x402 client has its own guardrails: it pays at most 0.1 ℏ per call, and only to the marketplace account. Each data purchase is posted to the topic with its payment transaction.

### 4. The decision and its reason

Claude (`claude-sonnet-5-5`, through the Hedera Agent Kit and the Vercel AI SDK) makes exactly one tool call per lot:

- `settle_lot`: buy now. If the price is above the auto-buy limit, this sends the lot to a person instead.
- `pass_lot`: wait for the next markdown, or skip the lot.

Both tools come from a custom Agent Kit plugin. Each call carries a one-line reason for a store manager, with the numbers that drove it. Real reasons from testnet runs:

- `Waiting: 70% off in 32s (~49.46 ℏ, auto-buy); 9 of 10 past sales were at 70% off`
- `Bought 2 gal whole milk at 50% off: 2 days left, 70% not allowed, 1 rival buyer`
- `Skipping eggs: 123.73 ℏ needs approval; after milks only ~5 ℏ left, 50% price 82.36 unaffordable`
- `Bought 3 dozen large eggs at 70% off: last day, lot expires in 37s, 12 min away, 49.45 HBAR`

### 5. Checks again before paying

`settle_lot` doesn't trust the model. Before building the payment it checks every limit again: shopping list, price, days left, drive time, budget and approval. If a check fails, the purchase is blocked and logged as a guardrail decision. The store then validates the transaction before co-signing (see Settlement), so neither the model nor the buyer can underpay or skip the fee.

### 6. Audit trail

Every decision is a message on the order-book topic: guardrail skips, agent buys and waits, approvals and rejections, failures, data purchases, settlements and pickups. Each message records who decided (`rules`, `agent` or `human`) and why. The `/log` page reads it back from the mirror node, and anyone can check it on HashScan.

### Competing agents

Both buyers want eggs and milk, with different limits. The family needs 2 days left, so it must buy at 50% off or not at all. The restaurant can wait for 70% off on the last day. Each agent sees how many rivals want the item. When two buyers go for the same lot, the store co-signs only one, and the chain settles only one. The losing buyer pays only the network fee and logs `Lost the lot: Large Family bought it first for 45.5 ℏ`.

---

## Settlement: atomic delivery-versus-payment

One `TransferTransaction` with three legs. All of them succeed or none do:

| Leg | From | To |
| --- | --- | --- |
| Listed price (e.g. 49.45 ℏ) | buyer | store gets 97% (47.9665 ℏ) |
| | | MarkDown Marketplace gets 3% (1.4835 ℏ) |
| Lot NFT | store | buyer |

The buyer agent builds and signs the transaction. The store agent co-signs only if all of these hold:
- the transaction carries exactly one NFT leg, from the store
- it has exactly three HBAR legs
- the buyer pays at least the posted price
- the store and fee split is exactly 97/3, to the tinybar

The store's key never leaves the store.

The pickup QR encodes a link to `/pickup?tx=<settlement transaction>`. The check reads that transaction from the mirror node, not from our own records. It confirms:
- the transfer succeeded
- the lot NFT went from the store to the buyer
- the store and the fee were paid
- the buyer still holds the NFT
- the lot hasn't already been picked up

## Economic model

MarkDown Marketplace runs as a **nonprofit model**, funded by a **3% platform fee on each sale**:
- **The vendor pays the fee out of the sale proceeds.** The buyer pays only the listed price; the fee is never added on top.
- The fee goes to a dedicated MarkDown Marketplace account, separate from the store, buyer and operator accounts. Its private key is not on the server.
- The paid demand data (0.05 ℏ per call) is a second, small income stream to the same account.
- The store recovers cost on stock it would otherwise throw away. The `shrink recovered` counter on every screen totals it.

## Path to real money

The demo runs on testnet HBAR. A production version would let shoppers pay with ordinary dollars, without the marketplace ever holding their money:

1. **Price and settle in USDC.** USDC is a dollar stablecoin issued natively on Hedera as a token. A $5.69 lot would cost 5.69 USDC: no HBAR price swings, and the store receives something it can turn back into dollars. In the code, the settlement's three HBAR legs become USDC token legs, and accounts associate with the USDC token. The x402 package used here already supports USDC on Hedera.
2. **Buyers fund their own accounts through a fiat on-ramp.** A buyer pays by card or bank transfer with a regulated on-ramp provider, and the USDC lands in the buyer's own Hedera account. The on-ramp handles identity checks and card disputes; MarkDown Marketplace never touches dollars.
3. **Agents spend under an on-chain allowance.** The buyer grants the agent's key an allowance (HIP-336) up to a set amount. The agent can't spend beyond it, so the budget is enforced by Hedera itself, on top of the guardrails in our code. The buyer keeps control of the account and can lower or revoke the allowance at any time.
4. **Buyers fund once and spend many times.** Card fees (typically a percentage plus a fixed amount per charge) are heavy on a $3 lot. A buyer tops up a balance once, and the agent spends it across many small purchases.

We deliberately avoided a model where the marketplace takes card payments and buys on the shopper's behalf. Holding customers' funds brings money-transmission licensing and compliance duties. A card payment can also be disputed after the on-chain sale is final and the lot has been picked up.

---

## Architecture

```mermaid
flowchart LR
  subgraph Web["Next.js app (Vercel)"]
    M["/manager"] --- API
    B["/buyer"] --- API
    L["/log, /pickup"] --- API
    API["API routes<br/>scan · orderbook · limits · approve · pickup"]
    D["/api/data/demand<br/>(x402 paywall)"]
  end

  subgraph Agents
    SA["Store agent<br/>mints lots, posts listings and prices,<br/>co-signs settlements"]
    BA["Buyer agents x2<br/>Claude + Agent Kit<br/>settle_lot · pass_lot"]
  end

  subgraph Hedera["Hedera testnet"]
    HTS["HTS: MarkDown Lots<br/>(one NFT per lot)"]
    HCS["HCS: order-book topic<br/>listings · prices · limits · decisions ·<br/>data buys · settlements · pickups"]
    XFER["Atomic transfer<br/>buyer → store 97% + fee 3%,<br/>NFT store → buyer"]
    MIRROR["Mirror node REST"]
  end

  FAC["Blocky402<br/>x402 facilitator"]

  API --> SA & BA
  SA --> HTS & HCS
  BA --> HCS
  BA -- "pays 0.05 ℏ" --> D
  D -- "verify / settle" --> FAC --> Hedera
  BA -- "signs" --> XFER
  SA -- "validates, co-signs" --> XFER
  MIRROR --> API
  HCS -.-> MIRROR
```

**No database.** The topic is the record of truth. The app folds the topic's messages into an in-memory order book, read in parallel 100-message pages from the mirror node on first load and then incrementally. Reading `/api/orderbook` also advances the market: it posts any due markdowns, then runs the buyer agents in the background. On Vercel, Next's `after()` keeps those runs alive after the response.

### Hedera services used, and why

| Service | Used for | Why |
| --- | --- | --- |
| **Token Service (HTS)** | One NFT per lot in a single "MarkDown Lots" collection; the store is treasury and supply key | A lot becomes a transferable claim that can settle atomically with the payment. Minting an NFT costs about 0.4 ℏ, against about 20 ℏ for a new token per lot. The NFT metadata holds a compact lot record (`MDLOT\|upc\|code date\|units\|retail cents`). |
| **Consensus Service (HCS)** | The order book and the audit trail: one topic, 8 message types | Ordered, timestamped and public, at a fraction of a cent per message. Buyer limits and every decision are verifiable after the fact. |
| **Crypto transfer** | Settlement (HBAR and NFT in one transaction) and x402 payments | All legs or none, with no escrow contract. |
| **Mirror node** | Reading the order book, verifying pickups, live USD/HBAR rate | Free, public reads; pickup checks don't depend on our own records. |
| **Hedera Agent Kit** | The store agent mints with the kit's NFT tool; buyer tools are a custom plugin | Claude calls Hedera tools through the kit's AI SDK adapter. |
| **x402 on Hedera** | The paid demand-data endpoint | Agents pay per call with their own accounts; the facilitator pays the fee. |

### Order-book messages

| Type | Posted by | Meaning |
| --- | --- | --- |
| `clock` | store | A new session (one scan) starts; carries the simulated clock |
| `listing` | store | A lot: NFT serial, item, pack size, units, cost, retail, code date |
| `price` | store | The lot's markdown and price in USD and HBAR, posted when it changes |
| `limits` | buyer | The buyer's limits (latest one applies) |
| `decision` | buyer / person | buy, wait, skip, needs_approval, approved, rejected or failed, with the reason and who decided |
| `data` | buyer | An x402 data purchase: item, price, payment transaction, what the data said |
| `settlement` | store | A completed sale: price, store and fee amounts, transaction ID |
| `pickup` | store | A receipt was verified and the lot collected |

Live on HashScan: [order-book topic](https://hashscan.io/testnet/topic/0.0.11717879) · [lot NFTs](https://hashscan.io/testnet/token/0.0.11717901) · [store](https://hashscan.io/testnet/account/0.0.11717527) · [MarkDown Marketplace fee account](https://hashscan.io/testnet/account/0.0.11717878)

---

## Run it

**Prerequisites:** Node 22 (`nvm use` reads `.nvmrc`), a Hedera testnet account from [portal.hedera.com](https://portal.hedera.com), and an Anthropic API key. A fresh setup needs about 450 ℏ on the operator account (new accounts, the NFT collection, and two buyers at 200 ℏ each); lower `BUYER_TARGET_HBAR` in `scripts/fund-demo.ts` to start smaller.

```bash
npm install
cp .env.example .env.local
# Fill in HEDERA_KEY_TYPE, HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY and ANTHROPIC_API_KEY.

npm run setup:accounts   # creates the store, two buyers and the fee account, the topic and the NFT
                         # collection, and writes their IDs and keys into .env.local (never printed)
npm run fund             # tops each buyer up to 200 ℏ
npm run dev              # http://localhost:3000
```

Open `/manager` and choose **Quick scan (3)**, or **Scan demo lots (8)**. Keep `/manager` or `/log` open: the market moves while a page polls it. Lots sell within about 2 minutes.

| Script | What it does |
| --- | --- |
| `npm run setup:accounts` | One-time testnet setup (safe to re-run; skips what exists) |
| `npm run fund` | Resets buyers to 200 ℏ, recycling the store's sale proceeds first |
| `npm run seed` | Writes `data/seed-lots.csv` (`-- --quick` for 3 lots) |
| `npm run store:list -- [csv] [date]` | Lists a scan from the command line |
| `npm run market` | Runs the market from the command line until every lot is sold or expired (close the web pages first: only one driver at a time) |
| `npm run x402-proof -- "Large Eggs" [BUYER\|FAMILY]` | One paid x402 data call, with the HashScan link (needs `npm run dev`) |
| `npm run limits:reset` | Posts each buyer's default limits again |
| `npm run chain-proof`, `npm run agent-proof` | The first-milestone checks: transfer, token, topic; one agent tool call through Claude |

**Deploy.** The repo deploys to Vercel. Set the same variables as `.env.local`, except `MARKET_PRIVATE_KEY`, which the server doesn't need. Set `DEMO_KEY` too: on a public URL, actions that spend HBAR (scan, limits, approve, pickup confirm) then need that key, and the pages ask for it once. Viewing stays open.

**Testnet budget.** The faucet gives 20 ℏ a day, so the demo is sized to it. Sale payments recycle through `npm run fund`. What a session actually burns is network fees, about 0.4 ℏ per NFT minted plus small topic and transfer fees: about 3 ℏ for a quick 3-lot session.

## Project layout

```
src/lib/
  hedera.ts        clients, accounts, mirror-node reads
  lots.ts          CSV parsing, NFT metadata
  pricing.ts       markdown curve, 97/3 split, live HBAR rate
  clock.ts         simulated store clock
  orderbook.ts     topic message types and the in-memory order book
  store-agent.ts   minting (Agent Kit), listings, price drops
  buyers.ts        buyer profiles and the guardrails
  buyer-agent.ts   the buyer agent: settle_lot / pass_lot plugin, x402 data, Claude
  settlement.ts    atomic transfer, store validation and co-sign
  demand.ts        the demand signal sold over x402
  x402.ts          x402 resource server and paying client
  pickup.ts        receipt verification on the mirror node
  market-loop.ts   one market tick: price drops, then buyer agents
  market-view.ts   the view the pages poll
src/app/           pages (/manager, /buyer, /log, /pickup) and API routes
scripts/           setup, funding, seed and command-line runs
```

## Limitations

- **Simulated clock:** a store day lasts 40 seconds so the demo fits in minutes.
- **Fixed drive times and pickup only:** each demo buyer has a fixed drive time (no maps API), and delivery isn't built.
- **One market driver:** the market advances while someone has a page open, and is meant to have one driver at a time. If two server instances drive it at once, the chain still settles each lot only once.
- **Dependency warnings:** `npm audit` reports advisories in `ws` and `ethers`, which come in through `@hiero-ledger/sdk`, `@hashgraph/hedera-agent-kit` and `@x402/hedera`. They aren't in code we wrote; fixing them would mean overriding the Hedera packages' own pinned versions.
- **Testnet only:** no mainnet configuration exists.

## Built during the event, with AI help

Every line here was written during the hackathon, starting from an empty repository; the commit history shows it step by step. Public libraries are used as published: Next.js, the Hiero SDK, Hedera Agent Kit, the Vercel AI SDK and x402. The seed data is generated and models realistic dairy markdown patterns, with no real store names or figures.

Claude Code helped write the code. [`AI_USAGE.md`](AI_USAGE.md) records where it helped and which decisions Derek made: the product, the prize track, the fee model, one NFT per lot, the testnet budget, and how keys reach the deployment.
