# Demo video plan (3 minutes)

The track requires showing **an agent making a decision and acting on it**, with on-chain proof. ETHGlobal wants the video between 2 and 4 minutes, so we aim for **3:00**. One quick session (3 lots) takes about 2 minutes of market time, so the wait between scan and sale is cut in editing; the times below are for the finished video.

## Before recording

1. `npm run fund`: buyers at 200 ℏ, store at 40 ℏ.
2. Use the live site, https://markdown-marketplace.vercel.app. Make sure nothing else drives the market: no `npm run market`, and no local dev tab open.
3. In the recording browser, open three tabs: `/manager`, `/log` and `/buyer` (select **Large Family**). Then save the demo key in that browser so no popup appears during the recording:
   - There's no field for the key. The site asks for it the first time you do something that spends HBAR.
   - On `/buyer`, click **Save limits** without changing anything. A browser popup asks for the demo key.
   - Paste the value of `VERCEL_DEMO_KEY` from `.env.local` and click OK. The limits save, and the browser remembers the key for this site.
   - If you mistype it, the popup comes back on your next action; paste it again.
   - The key is stored per browser. Use the same browser (and not a private window) for the recording.
4. Have a phone ready to scan the receipt QR, and a HashScan tab for the order-book topic.
5. Do one full rehearsal run first. It costs about 3 ℏ.

## Story

Told by Derek, a Total Loss Specialist: most of the job is keeping shrink down and watching good product get thrown away. The tool works for any short-dated department; the demo uses milk and eggs. Two roles, in order:

1. **The parent** in a large family on a tight budget, who goes through milk and eggs fast and would happily buy close-dated product to save money (the Large Family buyer).
2. **The dairy manager** who over-ordered and will have to answer to the Total Loss guy when shrink runs over budget.

What the quick scan lists: Whole Milk and Fat Free Milk with 2 days left (50% off), Large Eggs with 3 days left (25% off). The family's agent never buys on the last day, so it has to act within about 80 seconds or lose the milk.

## Shot list

| Time | Screen | Show | Say (short) |
| --- | --- | --- | --- |
| 0:00–0:20 | Camera on Derek | You | "I'm Derek, a Total Loss Specialist. Most of my job is shrink, and I watch good food get thrown out. MarkDown Marketplace lets buyers' agents buy short-dated product before it's lost. Today: milk and eggs." |
| 0:20–0:40 | `/buyer`, **Large Family** tab | Limits: milk and eggs, $2.25/unit max, at least 2 days left, 15 min drive, 125 ℏ budget, ask me above 100 ℏ. Click **Save limits**. | As the parent: "We go through milk fast. I set my limits once: price, days left, drive time, budget. My agent shops for me, never spends past them, and never buys on the last day." |
| 0:40–0:55 | `/manager` | Click **Quick scan (3)**; the lots board fills | As the dairy manager: "I over-ordered. Instead of writing it off, I scan it. Each lot becomes a token listed on Hedera." |
| 0:55–1:40 | `/manager`, then `/log` | Markdown badges and countdown. In the log: violet **DATA** rows, a **WAIT** or **BUY** with its reason, **SETTLED** (cut the wait before the sale) | "Prices drop each day: 25, 50, 70% off. My agent pays a few cents over x402 for demand data, then decides: buy now or wait. A restaurant's agent wants the same lots." Read the family's reason aloud. |
| 1:40–2:05 | HashScan | Open the family's **SETTLED** link: buyer −P, store +97%, marketplace +3%, NFT store → buyer | "One transaction: I pay, the store gets 97%, the marketplace 3%, and I get the lot. All or nothing." |
| 2:05–2:30 | `/buyer` (Large Family), phone, `/pickup` | Receipt QR; scan it with the phone; **Verify**; **Confirm pickup**; verify again, refused | Parent: "I show my receipt." Manager: "I scan it, it checks the payment on Hedera, and it only works once." |
| 2:30–2:45 | `/manager` | Shrink recovered, lots sold, platform fees | Manager: "This is what I show the Total Loss guy: product sold, not thrown out." |
| 2:45–3:00 | Camera on Derek (or the HashScan topic) | You | "Every decision and its reason is on Hedera Consensus Service, so it can be audited. Less waste, cheaper food, funded by a 3% fee." |

Tips:

- **Record the camera intro separately** and join it in editing. The market starts only when you click Quick scan, so there's no rush before that.
- **Lots sell within about 1–2 minutes of the scan**, so the raw recording runs longer than 3:00. Keep recording through the wait and cut it in editing so the decisions segment lands at about 45 seconds.
- **Stopwatch checkpoints** (for the parts you don't cut): scan by 0:55, HashScan by 1:40, pickup by 2:05, close by 2:45.
- **If the restaurant buys everything first**, the log shows the family agent's "Lost the lot" or its WAIT reason. Make it part of the story ("the restaurant beat me to it"), then show the restaurant's settlement on HashScan instead. To give the family the best chance, scan again rather than re-recording the rest.

## If something goes differently

- **Nothing sells in a session.** That's still a decision on chain (WAIT and SKIP rows with reasons), but run it again for the recording.
- **A purchase waits for approval** (the price is above the buyer's auto-buy limit). Show it on `/buyer` and click Approve: this is the human guardrail, worth showing if it happens.
- **Both buyers go for the same lot.** The log shows `Lost the lot: ... bought it first`, and the loser paid only the network fee. Worth a sentence.
