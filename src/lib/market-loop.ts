/**
 * One market tick: the store posts due price drops, then each buyer agent reacts to the new state.
 * Used by the CLI runner and by the web app (which ticks when the order book is read).
 */
import { type DecidedSet, runBuyerAgent } from "./buyer-agent";
import { BUYERS } from "./buyers";
import type { OrderBook } from "./orderbook";
import { postPriceDrops } from "./store-agent";

type Log = (line: string) => void;

export interface MarketState {
  ob: OrderBook;
  posted: Map<string, number>; // store: last posted days-left per lot
  decided: DecidedSet; // buyers: decisions already posted
  running: Map<string, Promise<void>>; // buyer role -> agent run in progress
}

export function newMarketState(ob: OrderBook): MarketState {
  return { ob, posted: new Map(), decided: new Set(), running: new Map() };
}

/**
 * Post price drops, then start each buyer agent that is not already running. Buyer runs take a few
 * seconds (LLM + chain), so they are not awaited unless `waitForBuyers` is set.
 */
export async function marketTick(state: MarketState, log: Log, waitForBuyers = false) {
  await postPriceDrops(state.ob, state.posted, log);
  const runs: Promise<void>[] = [];
  for (const profile of BUYERS) {
    if (state.running.has(profile.role)) continue;
    const run = runBuyerAgent(state.ob, profile, state.decided, log)
      .catch((err) => log(`${profile.name} agent error: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => state.running.delete(profile.role));
    state.running.set(profile.role, run);
    runs.push(run);
  }
  if (waitForBuyers) await Promise.all(runs);
}

/** True when every lot in the session is sold or expired. */
export function sessionOver(state: MarketState): boolean {
  const lots = [...state.ob.lots.values()];
  return lots.length > 0 && lots.every((l) => l.sold || l.price?.markdown === null);
}
