# Demo video plan (5 minutes or less)

The track requires showing **an agent making a decision and acting on it**, with on-chain proof. One quick session (3 lots) takes about 2 minutes of market time, so it fits with room for the receipt and the HashScan proof.

## Before recording

1. `npm run fund`: buyers at 200 ℏ, store at 40 ℏ.
2. Use the live site, https://markdown-marketplace.vercel.app. Make sure nothing else drives the market: no `npm run market`, and no local dev tab open.
3. In the recording browser, open three tabs: `/manager`, `/log` and `/buyer`. Then save the demo key in that browser so no popup appears during the recording:
   - There's no field for the key. The site asks for it the first time you do something that spends HBAR.
   - On `/buyer`, click **Save limits** without changing anything. A browser popup asks for the demo key.
   - Paste the value of `VERCEL_DEMO_KEY` from `.env.local` and click OK. The limits save, and the browser remembers the key for this site.
   - If you mistype it, the popup comes back on your next action; paste it again.
   - The key is stored per browser. Use the same browser (and not a private window) for the recording.
4. Have a phone ready to scan the receipt QR, and a HashScan tab for the order-book topic.
5. Do one full rehearsal run first. It costs about 3 ℏ.

## Shot list

| Time | Screen | Show | Say (short) |
| --- | --- | --- | --- |
| 0:00–0:20 | Home | Tagline, the five steps | Dairy near its code date becomes shrink. Here, AI agents buy it first and settle on Hedera. |
| 0:20–0:45 | `/buyer` | Restaurant limits: list, $2.00/unit, 1 day min, budget, ask me above 75 ℏ | The owner sets limits once; they're posted to Hedera. Code enforces them, and the agent only decides when to buy. |
| 0:45–1:10 | `/manager` | Click **Quick scan (3)**, then the scan log | The store agent mints one NFT per lot and lists it on the order-book topic. |
| 1:10–2:40 | `/manager`, then `/log` | Markdown badges and countdowns. In the log: guardrail skips, the violet **DATA** rows, a **WAIT** with its reason, then **BUY** and **SETTLED** | Prices drop each store day, a Dutch auction. Before deciding, each agent pays 0.05 ℏ over x402 for demand data. It waits while waiting is safe, then buys. Read one reason aloud. |
| 2:40–3:20 | HashScan | Open a **SETTLED** row's link: buyer −P, store +97%, marketplace +3%, NFT store → buyer, all in one transaction | Atomic delivery versus payment. The 3% comes out of the store's proceeds, not the buyer's price. Open a DATA row's link too: the buyer paid, and the facilitator paid the network fee. |
| 3:20–4:05 | `/buyer`, phone, `/pickup` | The receipt QR; scan it with the phone; **Verify** shows the checks; **Confirm pickup**; verify again and it's refused | The store checks the payment on the mirror node, not in our database. A receipt works once. |
| 4:05–4:35 | `/manager` or home | Shrink recovered, lots sold, platform fees | The store recovers cost on stock it would have thrown away. A 3% fee funds the nonprofit model. |
| 4:35–4:55 | HashScan topic | The message list: listings, prices, decisions, data, settlements | Every decision and its reason is on Hedera Consensus Service: the audit trail. |

## If something goes differently

- **Nothing sells in a session.** That's still a decision on chain (WAIT and SKIP rows with reasons), but run it again for the recording.
- **A purchase waits for approval** (the price is above the buyer's auto-buy limit). Show it on `/buyer` and click Approve: this is the human guardrail, worth showing if it happens.
- **Both buyers go for the same lot.** The log shows `Lost the lot: ... bought it first`, and the loser paid only the network fee. Worth a sentence.
