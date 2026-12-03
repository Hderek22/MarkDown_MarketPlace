# MarkDown Marketplace

Solo build for ETHGlobal's Agentic Markets hackathon. Hedera testnet only.
Submission due Sunday Dec 6, 12:00 PM ET (17:00 UTC). Target: submit by 11:00 AM ET.

## What we're building

A marketplace where agents buy short-dated dairy (milk and eggs) before it becomes shrink.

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
- Lots: Hedera Token Service, one token (or NFT) per lot, metadata = item, pack size, units, cost, code date.
- Order book and audit trail: one Hedera Consensus Service topic. Listings, purchases and settlements are posted there and read via the mirror node.
- Settlement: custom Agent Kit plugin exposing a `settle_lot` tool. One atomic transfer: HBAR buyer to store, lot token store to buyer.
- Pickup QR: encodes the settlement transaction ID. The manager view scans it and confirms payment on the mirror node.
- Scanning: CSV upload first (UPC, item, pack size, units, cost, code date). Phone camera barcode scanning in the browser only if time allows.
- Drive time: fixed per demo buyer. No maps API.
- State: no database. The topic is the record of truth; small in-memory cache for the UI.

## Secrets

- `.env.local` holds `HEDERA_ACCOUNT_ID`, `HEDERA_PRIVATE_KEY`, buyer/store test account keys, `ANTHROPIC_API_KEY`.
- `.env*` is in `.gitignore` from the first commit. Never log or commit keys.

## Pricing model

Markdown curve by days to code date: 25% off at 3 days, 50% at 2, 70% on the last day. A simulated clock lets 3 days pass in about 2 minutes for the demo.

## Milestones (build in this order; each has a done check)

1. **Chain proof (Thu evening):** script that transfers HBAR, creates a token, creates a topic, posts and reads a message. Then one agent calls one Agent Kit tool through Claude.
   Done: an agent-created token is visible on HashScan.
2. **Scan to listing (Fri):** CSV upload, seed 5 to 8 milk and egg lots, store agent mints a token per item, posts to the topic, lowers price on the simulated clock.
3. **First buyer (Fri):** buyer limits form + restaurant buyer agent that checks listings against limits and pays via `settle_lot`.
   Done: a scanned item goes from listing to sale on testnet with no manual step.
4. **Second buyer (Sat AM):** large family agent; handle two buyers wanting the same lot; run the full cycle 3 times.
5. **Pickup QR (Sat AM):** receipt with QR; manager view scans it and confirms payment.
6. **Screens (Sat PM):** manager view (upload/scan, lots board with live prices), buyer view (limits, purchases, QR), agent log with one-line reasons per decision ("Bought 2 gallons at 45% off: 2 days left, 12 minutes away"), HashScan links, "shrink recovered" dollar counter.
7. **Phone camera scanning (Sat PM, optional).**
8. **Deploy + track requirements (Sat 5 to 7 PM):** Vercel deploy; add whatever the chosen Hedera prize track requires (possibly an x402 paid endpoint). Donation offer only if ahead.
9. **Feature freeze Sat 8 PM.** Then README: problem, full loop, architecture diagram, how to run, Hedera services used and why, AI usage, all code written during the event.

## Cut order if behind (first cut first)

1. Donation offer
2. Delivery services (pickup only)
3. Phone camera scanning (CSV only)
4. Live LLM decisions (rules decide, LLM writes the one-line reason)
5. Vercel deploy (record locally)
6. UI polish

Never cut: buyer limits, real testnet payments, pickup QR.

## Open item

The Hedera prize track and its exact requirements are not confirmed yet. Derek reads them on the ETHGlobal dashboard and will update this section.
