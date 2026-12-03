/**
 * Demand signal: how past lots of an item sold, read from the order-book topic's history.
 * Buyer agents pay for this over x402 (see x402.ts) before deciding buy-now vs wait.
 */
import { BUYERS, limitsFor, wantsLot } from "./buyers";
import { lotKey } from "./lots";
import type { OrderBook } from "./orderbook";

export interface DemandSignal {
  item: string;
  lotsClosed: number; // past lots of this item that sold or ran out of time
  lotsSold: number;
  soldAt: { full: number; "25%": number; "50%": number; "70%": number };
  buyersWatching: number; // buyers whose posted shopping list includes this item
  summary: string; // one line for the agent
}

const TIERS = ["full", "25%", "50%", "70%"] as const;
const tierOf = (markdown: number) => (markdown >= 0.7 ? "70%" : markdown >= 0.5 ? "50%" : markdown >= 0.25 ? "25%" : "full");

export function demandSignal(ob: OrderBook, item: string): DemandSignal {
  const want = item.trim().toLowerCase();
  const soldKeys = new Map<string, number>(); // lot key -> markdown it sold at
  for (const s of ob.settlementsByTx.values()) soldKeys.set(lotKey(s.tokenId, s.serial), s.markdown);

  const soldAt = { full: 0, "25%": 0, "50%": 0, "70%": 0 };
  let lotsClosed = 0;
  for (const [key, listing] of ob.listingsAll) {
    if (listing.item.toLowerCase() !== want) continue;
    const sold = soldKeys.get(key);
    const open = ob.lots.get(key);
    if (sold === undefined && open && open.price?.markdown !== null) continue; // still for sale: no outcome yet
    lotsClosed++;
    if (sold !== undefined) soldAt[tierOf(sold)]++;
  }
  const lotsSold = TIERS.reduce((n, t) => n + soldAt[t], 0);
  const buyersWatching = BUYERS.filter((b) => wantsLot(limitsFor(ob, b), item)).length;

  const summary =
    lotsClosed === 0
      ? `${item}: no past lots yet; ${buyersWatching} buyer(s) have it on their list`
      : `${item}: ${lotsSold} of ${lotsClosed} past lots sold (${TIERS.map((t) => `${soldAt[t]} at ${t === "full" ? "full price" : `${t} off`}`).join(", ")}), ` +
        `${lotsClosed - lotsSold} expired unsold; ${buyersWatching} buyer(s) have it on their list`;
  return { item, lotsClosed, lotsSold, soldAt, buyersWatching, summary };
}
