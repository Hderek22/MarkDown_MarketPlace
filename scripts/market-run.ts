/**
 * Run the market from the command line for the current session: price drops on the simulated clock,
 * and buyer agents deciding and buying. Stops when every lot is sold or expired.
 * Purchases above a buyer's approval threshold wait for a human on the /buyer page.
 *
 * Run: npm run market   (after npm run store:list, or a scan on /manager)
 * Don't run it while /manager or /buyer is open: both would drive the same session.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { marketTick, newMarketState, sessionOver } from "../src/lib/market-loop";
import { OrderBook } from "../src/lib/orderbook";

const TICK_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const state = newMarketState(new OrderBook());
  await state.ob.sync();
  if (!state.ob.clock) throw new Error("No session on the topic yet. Run npm run store:list first.");
  console.log(`Session from ${state.ob.clock.scanDate}, ${state.ob.lots.size} lots. Market running...`);

  while (!sessionOver(state)) {
    await marketTick(state, (line) => console.log(line), true);
    await sleep(TICK_MS);
  }
  const sold = [...state.ob.lots.values()].filter((l) => l.sold);
  const fees = sold.reduce((s, l) => s + l.sold!.feeHbar, 0);
  console.log(`Session over: ${sold.length} of ${state.ob.lots.size} lots sold, ${fees.toFixed(2)} ℏ in platform fees.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
