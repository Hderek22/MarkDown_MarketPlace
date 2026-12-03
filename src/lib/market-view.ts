/**
 * Server-side view of the market for the UI. One OrderBook per server process, synced from the
 * mirror node. Reading it also posts any due price drops: on Vercel there is no always-on process
 * to run the simulated clock, so the store catches up whenever someone looks.
 */
import { simNow } from "./clock";
import { HASHSCAN } from "./hedera";
import { lotKey, lotTitle } from "./lots";
import { OrderBook } from "./orderbook";
import { priceLot } from "./pricing";
import { postPriceDrops } from "./store-agent";

const state = globalThis as unknown as { __ob?: OrderBook; __posted?: Map<string, number>; __tick?: Promise<unknown> };

function book() {
  state.__ob ??= new OrderBook();
  state.__posted ??= new Map();
  return state.__ob;
}

export interface LotRow {
  key: string;
  serial: number;
  title: string;
  upc: string;
  codeDate: string;
  costUsd: number; // whole lot
  retailUsd: number; // whole lot
  daysLeft: number;
  markdown: number | null;
  priceUsd: number | null;
  priceHbar: number | null; // last posted price on the topic
  nftUrl: string;
}

export interface MarketView {
  topicUrl: string;
  clock: { scanDate: string; simNow: string; secondsPerDay: number } | null;
  lots: LotRow[];
}

export async function marketView(): Promise<MarketView> {
  const ob = book();
  // One tick at a time, even with several browser tabs polling.
  state.__tick ??= postPriceDrops(ob, state.__posted!, () => {}).finally(() => (state.__tick = undefined));
  await state.__tick;

  const clock = ob.clock;
  const now = clock ? simNow(clock) : Date.now();
  const lots = [...ob.lots.values()].map(({ listing, price }) => {
    const p = priceLot(listing, now);
    return {
      key: lotKey(listing.tokenId, listing.serial),
      serial: listing.serial,
      title: lotTitle(listing),
      upc: listing.upc,
      codeDate: listing.codeDate,
      costUsd: Math.round(listing.costUsd * listing.units * 100) / 100,
      retailUsd: p.retailUsd,
      daysLeft: p.daysLeft,
      markdown: p.markdown,
      priceUsd: p.priceUsd,
      priceHbar: price?.priceHbar ?? null,
      nftUrl: `${HASHSCAN}/token/${listing.tokenId}/${listing.serial}`,
    };
  });
  lots.sort((a, b) => a.codeDate.localeCompare(b.codeDate) || a.serial - b.serial);

  return {
    topicUrl: `${HASHSCAN}/topic/${ob.topicId}`,
    clock: clock
      ? { scanDate: clock.scanDate, simNow: new Date(now).toISOString(), secondsPerDay: Math.round(86_400 / clock.speed) }
      : null,
    lots,
  };
}

/** Forget local state so the next read starts from the topic (after a new scan). */
export function resetMarketView() {
  state.__ob = new OrderBook();
  state.__posted = new Map();
}
