/**
 * Run the simulated clock for the current session: every 2 seconds, post price drops to the
 * order-book topic as lots cross a day boundary. Stops when every lot is expired (or sold, later).
 *
 * Run: npm run store:clock   (after npm run store:list)
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { lotKey } from "../src/lib/lots";
import { OrderBook } from "../src/lib/orderbook";
import { postPriceDrops } from "../src/lib/store-agent";

const TICK_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const ob = new OrderBook();
  const posted = new Map<string, number>();
  await ob.sync();
  if (!ob.clock) throw new Error("No session on the topic yet. Run npm run store:list first.");
  console.log(`Session from ${ob.clock.scanDate}, ${ob.lots.size} lots. Posting price drops...`);

  for (;;) {
    await postPriceDrops(ob, posted);
    const open = [...ob.lots.values()].filter((l) => (posted.get(lotKey(l.listing.tokenId, l.listing.serial)) ?? l.price?.daysLeft ?? 1) > 0);
    if (open.length === 0) break;
    await sleep(TICK_MS);
  }
  console.log("Every lot has expired. Session over.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
