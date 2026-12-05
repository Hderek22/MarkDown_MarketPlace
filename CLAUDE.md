# MarkDown Marketplace

Solo build for ETHGlobal's Agentic Markets hackathon. Hedera testnet only.
Submission due Sunday Dec 6, 12:00 PM ET (17:00 UTC). Target: submit by 11:00 AM ET.

## Prize track: Hedera "Smartest DeFi"

Qualification (all required):
- An AI agent that decides on and executes at least one DeFi action on Hedera (trade, order, deposit, repayment or vote). Ours: the buyer agent reads the on-chain order book, decides against its limits, and executes an atomic trade (HBAR for a lot token).
- Public GitHub repo with a README covering setup, architecture and **how the agent makes its decisions**.
- Demo video, 5 minutes or less, showing the agent making a decision and acting on it.

Extra points, and where we cover them:
- Reacts to live data or on-chain events: buyer agents watch new listings and price drops on the HCS topic.
- Guardrails: buyer limits are spending limits; purchases above a set HBAR amount wait for human approval.
- Decision audit trail on HCS: every decision and its one-line reason is posted to the topic.
- Multiple agents coordinating or competing: two buyer agents compete for the same lot.
- Pays for its own data via x402: buyer agent pays a small x402 fee for a data input (e.g. pickup drive time or demand signal).
- On-chain agent identity (ERC-8004 or HCS-14): only if time allows.

DeFi framing for the README and demo: tokenized real-world inventory, on-chain order book (HCS), descending-price (Dutch) auction via the markdown curve, atomic delivery-versus-payment settlement.

## What we're building

A marketplace where agents buy short-dated dairy (milk and eggs) before it becomes shrink.
MarkDown Marketplace is run as a nonprofit model, funded by a 3% platform fee on each sale.

The full loop:

1. **Scan:** the dairy manager scans closed-dated items. Each becomes a listed lot with item, pack size, units, cost and code date.
2. **Set limits:** a buyer (restaurant, large family, discount grocer) saves limits once: max price, minimum days left before the code date, max pickup drive time, pickup or delivery.
3. **Match and pay:** buyer agents watch listings, buy what fits their limits, and pay on Hedera.
4. **Pick up:** the buyer gets a receipt with a QR code. The store scans it to confirm payment.
5. **Donate (stretch):** a day or two BEFORE the code date, unsold items trigger an email to the dairy manager offering pickup by a local nonprofit as a donation write-off. Never after expiry.

## Hackathon rules to respect

- Everything in this repo is written during the event, from an empty repo. Do not copy code from other projects. Public libraries and starter kits are fine.
- Commit after every working step with a clear message. No large single commits.
- Keep a running `AI_USAGE.md`: where Claude Code helped and what decisions Derek made.
- Seed data is generated here, modeled on realistic dairy markdown patterns. No real store names, banners or figures.
- Testnet only. Never mainnet.

## Stack

- Next.js (App Router) + TypeScript, deployed to Vercel. Two views: `/manager` and `/buyer`, plus a shared agent log.
- Hedera Agent Kit for JavaScript: `@hashgraph/hedera-agent-kit` with the Vercel AI SDK adapter `@hashgraph/hedera-agent-kit-ai-sdk`, and `@hiero-ledger/sdk`. Package names differ between current docs and older READMEs: go by docs.hedera.com and check installed versions before copying example code.
- LLM: Claude via the AI SDK Anthropic provider. Hedera's quickstart shows OpenAI, so verify Claude works with the adapter first. Fall back to OpenAI if not.
- Lots: Hedera Token Service, one NFT per lot in a single "MarkDown Lots" collection (`LOTS_TOKEN_ID`, created once; store is treasury and supply key). Buyers buy whole lots; the manager splits a case into smaller lots at scan time. NFT metadata (max 100 bytes) holds a compact lot record; the full listing (item, pack size, units, cost, code date) is on the topic. Decided because creating a token per lot costs ~20 testnet HBAR, while minting an NFT costs ~0.4.
- Order book and audit trail: one Hedera Consensus Service topic. Listings, purchases and settlements are posted there and read via the mirror node.
- Settlement: custom Agent Kit plugin exposing a `settle_lot` tool. One atomic transfer with three legs: buyer pays the listed price; store receives 97%; the MarkDown Marketplace account receives 3%; lot token store to buyer. All legs succeed or none do.
- Agents act as their own accounts: the store agent runs as the store account (pays its own listing fees, is token treasury); each buyer agent runs as its buyer account.
- x402: one paid data endpoint the buyer agent pays for before deciding.
- Pickup QR: encodes the settlement transaction ID. The manager view scans it and confirms payment on the mirror node.
- Scanning: CSV upload first (`upc,item,pack_size,units,cost,retail,code_date`; retail is needed because markdowns come off retail). Phone camera barcode scanning in the browser only if time allows.
- Drive time: fixed per demo buyer. No maps API.
- State: no database. The topic is the record of truth; small in-memory cache for the UI.

## Secrets

- `.env.local` holds `HEDERA_ACCOUNT_ID`, `HEDERA_PRIVATE_KEY`, buyer/store test account keys, `ANTHROPIC_API_KEY`.
- `.env*` is in `.gitignore` from the first commit. Never log or commit keys.

## Economic model

- 3% platform fee on every sale, paid by the vendor out of sale proceeds. The buyer pays only the listed price; the fee is never added on top.
- The fee goes to a dedicated MarkDown Marketplace account (separate from the store, buyer and operator accounts).
- Do not describe the fee as a donation or as tax-deductible. Charitable write-off language belongs only to the donation offer (unsold items given to a nonprofit before the code date).
- Describe MarkDown Marketplace as a "nonprofit model" unless it is actually registered.

## Pricing model

Markdown curve by days to code date: 25% off at 3 days, 50% at 2, 70% on the last day. This is a descending-price (Dutch) auction: buyer agents decide whether to buy now or wait for a lower price and risk losing the lot. A simulated clock lets 3 days pass in about 2 minutes for the demo.

## Milestones (build in this order; each has a done check)

1. **Chain proof (Thu evening) — done:** script that transfers HBAR, creates a token, creates a topic, posts and reads a message. Then one agent calls one Agent Kit tool through Claude.
   Done: an agent-created token is visible on HashScan.
2. **Scan to listing (Fri) — done Thu:** CSV upload, seed 5 to 8 milk and egg lots, store agent mints a token per item, posts to the topic, lowers price on the simulated clock.
3. **First buyer (Fri) — done Thu:** buyer limits form + restaurant buyer agent that checks listings against limits and pays via `settle_lot` (three legs, including the 3% fee). Guardrail: purchases above a set HBAR amount wait for human approval. Each decision and its reason is posted to the topic.
   Done: a scanned item goes from listing to sale on testnet with no manual step.
4. **Second buyer (Sat AM) — done Thu:** large family agent; two buyers compete for the same lot (buy now vs wait for the next markdown); run the full cycle 3 times.
5. **Pickup QR (Sat AM) — done Thu:** receipt with QR; manager view scans it and confirms payment.
6. **Screens (Sat PM) — done Thu:** manager view (upload/scan, lots board with live prices), buyer view (limits, purchases, QR), agent log with one-line reasons per decision ("Bought 2 gallons at 45% off: 2 days left, 12 minutes away"), HashScan links, "shrink recovered" dollar counter.
7. **Phone camera scanning (Sat PM, optional).**
8. **Deploy + track extras (Sat 5 to 7 PM) — deploy and x402 done Thu:** Vercel deploy; x402 paid data endpoint the buyer agent pays for. HCS-14 / ERC-8004 agent identity and the donation offer only if ahead.
   Live at https://markdown-marketplace.vercel.app (every push to main deploys through the GitHub link; `npx vercel deploy --prod` also works). `DEMO_KEY` on Vercel gates the actions that spend HBAR; its value is `VERCEL_DEMO_KEY` in `.env.local`. `MARKET_PRIVATE_KEY` is deliberately not on Vercel. x402: `GET /api/data/demand`, 0.05 HBAR to the MARKET account, Blocky402 testnet facilitator.
9. **Feature freeze Sat 8 PM — README done Thu; demo video plan in `docs/demo-video.md`, recording pending.** Then README: problem, full loop, architecture diagram, how to run, **how the agents make decisions** (limits, markdown curve, buy-now-vs-wait, guardrails), economic model (3% vendor-paid fee), Hedera services used and why, AI usage, all code written during the event. Then record the demo video (ETHGlobal wants 2 to 4 minutes; target 3:00, within the track's 5-minute limit): an agent decides and executes a trade, with HashScan proof.

## Cut order if behind (first cut first)

1. Agent identity (HCS-14 / ERC-8004)
2. Donation offer
3. Delivery services (pickup only)
4. Phone camera scanning (CSV only)
5. x402 data purchase
6. Live LLM decisions (rules decide, LLM writes the one-line reason)
7. Vercel deploy (record locally)
8. UI polish

Never cut: buyer limits, real testnet payments, 3% fee leg, decision audit trail on HCS, pickup QR, README decision section, demo video.

## Open items

- Check on the ETHGlobal dashboard whether Hedera allows entering more than one of its tracks. If so, "Most Profitable Agent" is secondary (it also needs revenue from counterparties other than the builder).
