# Demo video plan (5 minutes or less)

The track requires showing **an agent making a decision and acting on it**, with on-chain proof. One quick session (3 lots) takes about 2 minutes of market time, so it fits with room for the receipt and the HashScan proof.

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
| 0:00–0:40 | Camera on Derek | You | Who you are: a Total Loss Specialist. Most of your time goes to shrink, and you see too much waste. The idea: let buyers' agents buy short-dated product before it's thrown out. It works across the store; milk and eggs for the demo. |
| 0:40–1:15 | `/buyer`, **Large Family** tab | Limits: milk and eggs, $2.25/unit max, at least 2 days left, 15 min drive, 125 ℏ budget, ask me above 100 ℏ. Click **Save limits**. | As the parent: "We go through a gallon of milk every couple of days. I'll buy close-dated milk to save money. I set my limits once; my agent shops for me and never spends past them. I need 2 days to use it up, so it never buys on the last day." |
| 1:15–1:40 | `/manager` | Click **Quick scan (3)**; the lots board fills | As the dairy manager: "I over-ordered, and the Total Loss guy is coming. Instead of writing this off, I scan it. Each lot becomes a token listed on Hedera." |
| 1:40–2:50 | `/manager`, then `/log` | Markdown badges and countdown. In the log: violet **DATA** rows, a **WAIT** or **BUY** with its reason, **SETTLED** | "Prices drop each day: 25%, 50%, 70% off. My agent paid a few cents over x402 for demand data, then decided buy now or wait. And it's not alone: a restaurant's agent wants the same lots." Read the family's reason aloud. |
| 2:50–3:25 | HashScan | Open the family's **SETTLED** link: buyer −P, store +97%, marketplace +3%, NFT store → buyer | "One transaction: I pay, the store gets 97%, the marketplace 3%, I get the lot. All or nothing. The 3% comes out of the store's proceeds, not my price." |
| 3:25–4:05 | `/buyer` (Large Family), phone, `/pickup` | Receipt QR; scan it with the phone; **Verify**; **Confirm pickup**; verify again, refused | Parent: "I show my receipt at the store." Manager: "I scan it; it checks the payment on Hedera. A receipt works once." |
| 4:05–4:30 | `/manager` | Shrink recovered, lots sold, platform fees | Manager: "This is what I show the Total Loss guy: product sold instead of thrown out." |
| 4:30–4:55 | Camera on Derek (or the HashScan topic) | You | Back as yourself: every agent decision and its reason is recorded on Hedera Consensus Service, so it can be audited. Less waste, cheaper food for families, and a 3% fee funds the nonprofit model. |

Tips:

- **Record the camera intro separately** and join it in editing. The market starts only when you click Quick scan, so there's no rush before that.
- **Lots sell within about 1–2 minutes of the scan.** If the log is slow, keep talking over the markdown board, or cut the wait in editing.
- **If the restaurant buys everything first**, the log shows the family agent's "Lost the lot" or its WAIT reason. Make it part of the story ("the restaurant beat me to it"), then show the restaurant's settlement on HashScan instead. To give the family the best chance, scan again rather than re-recording the rest.

## If something goes differently

- **Nothing sells in a session.** That's still a decision on chain (WAIT and SKIP rows with reasons), but run it again for the recording.
- **A purchase waits for approval** (the price is above the buyer's auto-buy limit). Show it on `/buyer` and click Approve: this is the human guardrail, worth showing if it happens.
- **Both buyers go for the same lot.** The log shows `Lost the lot: ... bought it first`, and the loser paid only the network fee. Worth a sentence.
