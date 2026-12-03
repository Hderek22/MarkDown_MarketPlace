/**
 * Server-side view of the market for the UI. One market state per server process, synced from the
 * mirror node. Reading it also runs a market tick (price drops, then buyer agents in the
 * background): on Vercel there is no always-on process, so the market moves whenever someone looks.
 */
import { BUYERS, type BuyerProfile, buyerAccountId, limitsFor } from "./buyers";
import { simNow } from "./clock";
import { HASHSCAN, hashscanTx } from "./hedera";
import { lotKey, lotTitle } from "./lots";
import { type MarketState, marketTick, newMarketState } from "./market-loop";
import { type DecisionAction, type LimitsMsg, OrderBook } from "./orderbook";
import { priceLot } from "./pricing";

const g = globalThis as unknown as { __market?: MarketState; __tick?: Promise<unknown> };

export function market(): MarketState {
  g.__market ??= newMarketState(new OrderBook());
  return g.__market;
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
  soldTo: string | null;
}

export interface LogRow {
  seq: number;
  simTime: string;
  buyerName: string;
  serial: number;
  title: string;
  action: DecisionAction | "settled";
  by: "agent" | "rules" | "human" | "store";
  text: string;
  url: string | null;
}

export interface BuyerView {
  role: string;
  name: string;
  accountId: string;
  limits: LimitsMsg;
  spentHbar: number;
  agentRunning: boolean;
  pending: { serial: number; title: string; priceHbar: number | null; markdown: number | null; reason: string }[];
  purchases: {
    serial: number;
    title: string;
    codeDate: string;
    priceHbar: number;
    feeHbar: number;
    markdown: number;
    txId: string;
    url: string;
    pickedUpAt: string | null;
  }[];
}

export interface MarketView {
  topicUrl: string;
  clock: { scanDate: string; simNow: string; secondsPerDay: number } | null;
  lots: LotRow[];
  log: LogRow[]; // newest first
  buyers: BuyerView[];
  feesHbar: number; // platform fees earned this session
  recoveredUsd: number; // sales value that would otherwise have been shrink
}

export async function marketView(): Promise<MarketView> {
  const state = market();
  // One tick at a time, even with several browser tabs polling.
  g.__tick ??= marketTick(state, (line) => console.log(`[market] ${line}`)).finally(() => (g.__tick = undefined));
  await g.__tick;

  const { ob } = state;
  const clock = ob.clock;
  const now = clock ? simNow(clock) : Date.now();
  const titles = new Map<string, string>();

  const lots: LotRow[] = [...ob.lots.values()].map(({ listing, price, sold }) => {
    const p = priceLot(listing, now);
    const key = lotKey(listing.tokenId, listing.serial);
    titles.set(key, lotTitle(listing));
    return {
      key,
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
      soldTo: sold?.buyerName ?? null,
    };
  });
  lots.sort((a, b) => a.codeDate.localeCompare(b.codeDate) || a.serial - b.serial);

  const log: LogRow[] = ob.log
    .map((m) => {
      const title = titles.get(lotKey(m.tokenId, m.serial)) ?? `lot #${m.serial}`;
      if (m.type === "settlement") {
        return {
          seq: m.seq,
          simTime: m.simTime,
          buyerName: m.buyerName,
          serial: m.serial,
          title,
          action: "settled" as const,
          by: "store" as const,
          text: `Paid ${m.priceHbar} ℏ at ${Math.round(m.markdown * 100)}% off: ${m.storeHbar} ℏ to store, ${m.feeHbar} ℏ platform fee`,
          url: hashscanTx(m.txId),
        };
      }
      return { seq: m.seq, simTime: m.simTime, buyerName: m.buyerName, serial: m.serial, title, action: m.action, by: m.by, text: m.reason, url: null };
    })
    .reverse();

  const sold = [...ob.lots.values()].filter((l) => l.sold);
  return {
    topicUrl: `${HASHSCAN}/topic/${ob.topicId}`,
    clock: clock
      ? { scanDate: clock.scanDate, simNow: new Date(now).toISOString(), secondsPerDay: Math.round(86_400 / clock.speed) }
      : null,
    lots,
    log,
    buyers: BUYERS.map((b) => buyerView(state, b)),
    feesHbar: Math.round(sold.reduce((s, l) => s + l.sold!.feeHbar, 0) * 100) / 100,
    recoveredUsd: Math.round(sold.reduce((s, l) => s + l.sold!.priceUsd, 0) * 100) / 100,
  };
}

function buyerView(state: MarketState, profile: BuyerProfile): BuyerView {
  const { ob } = state;
  const id = buyerAccountId(profile.role);
  const pending: BuyerView["pending"] = [];
  const purchases: BuyerView["purchases"] = [];
  for (const lot of ob.lots.values()) {
    const title = lotTitle(lot.listing);
    if (lot.sold?.buyer === id) {
      const s = lot.sold;
      purchases.push({
        serial: s.serial,
        title,
        codeDate: lot.listing.codeDate,
        priceHbar: s.priceHbar,
        feeHbar: s.feeHbar,
        markdown: s.markdown,
        txId: s.txId,
        url: hashscanTx(s.txId),
        pickedUpAt: ob.pickupsByTx.get(s.txId)?.at ?? null,
      });
      continue;
    }
    const d = lot.decisions.get(id);
    // Pending only while the lot is unsold, unexpired and still at the price the agent asked about.
    if (d?.action === "needs_approval" && !lot.sold && lot.price?.markdown !== null && lot.price?.markdown === d.markdown) {
      pending.push({ serial: lot.listing.serial, title, priceHbar: lot.price?.priceHbar ?? null, markdown: lot.price?.markdown ?? null, reason: d.reason });
    }
  }
  return {
    role: profile.role,
    name: profile.name,
    accountId: id,
    limits: limitsFor(ob, profile),
    spentHbar: ob.spentHbar(id),
    agentRunning: state.running.has(profile.role),
    pending,
    purchases,
  };
}

/** Forget local state so the next read starts from the topic (after a new scan). */
export function resetMarketView() {
  g.__market = newMarketState(new OrderBook());
}
