/**
 * Server-side view of the market for the UI. One market state per server process, synced from the
 * mirror node. Reading it also runs a market tick (price drops, then buyer agents in the
 * background): on Vercel there is no always-on process, so the market moves whenever someone looks.
 */
import { BUYERS, type BuyerProfile, buyerAccountId, limitsFor } from "./buyers";
import { DAY_MS, simNow } from "./clock";
import { HASHSCAN, account, accountId, hashscanTx } from "./hedera";
import { lotKey, lotTitle } from "./lots";
import { type MarketState, marketTick, newMarketState } from "./market-loop";
import { type DecisionAction, type LimitsMsg, OrderBook, type SettlementMsg } from "./orderbook";
import { markdownFor, priceLot } from "./pricing";
import { lotsTokenId } from "./store-agent";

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
  soldPriceHbar: number | null;
  soldUrl: string | null;
  pickedUp: boolean;
  /** Real seconds until the next store day, and the markdown then (null = the lot expires). */
  nextDropSeconds: number | null;
  nextMarkdown: number | null;
}

export interface LogRow {
  seq: number;
  simTime: string;
  buyerName: string;
  serial: number;
  title: string;
  action: DecisionAction | "settled" | "data";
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

export interface Totals {
  lotsSold: number;
  recoveredUsd: number; // sales value of lots that would otherwise have been thrown out (shrink)
  costRecoveredUsd: number; // what those lots cost the store
  feesHbar: number; // 3% platform fees earned by MarkDown Marketplace
}

export interface MarketView {
  topicUrl: string;
  accounts: { storeUrl: string; marketUrl: string; lotsUrl: string };
  usdPerHbar: number | null;
  clock: { scanDate: string; simNow: string; secondsPerDay: number } | null;
  lots: LotRow[];
  log: LogRow[]; // newest first
  buyers: BuyerView[];
  session: Totals & { lotsListed: number; lotsOpen: number; lotsExpired: number };
  allTime: Totals; // every session on the topic
  feesHbar: number; // this session (kept for existing pages)
  recoveredUsd: number; // this session (kept for existing pages)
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

  const nextDayMs = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  const nextDropSeconds = clock ? Math.max(0, Math.round((nextDayMs - now) / clock.speed / 1000)) : null;

  const lots: LotRow[] = [...ob.lots.values()].map(({ listing, price, sold }) => {
    const p = priceLot(listing, now);
    const key = lotKey(listing.tokenId, listing.serial);
    titles.set(key, lotTitle(listing));
    const open = !sold && p.markdown !== null;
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
      soldPriceHbar: sold?.priceHbar ?? null,
      soldUrl: sold ? hashscanTx(sold.txId) : null,
      pickedUp: sold ? ob.pickupsByTx.has(sold.txId) : false,
      nextDropSeconds: open ? nextDropSeconds : null,
      nextMarkdown: open ? markdownFor(p.daysLeft - 1) : null,
    };
  });
  lots.sort((a, b) => a.codeDate.localeCompare(b.codeDate) || a.serial - b.serial);

  const log: LogRow[] = ob.log
    .map((m) => {
      const title = m.type === "data" ? m.item : (titles.get(lotKey(m.tokenId, m.serial)) ?? `lot #${m.serial}`);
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
      if (m.type === "data") {
        return {
          seq: m.seq,
          simTime: m.simTime,
          buyerName: m.buyerName,
          serial: 0,
          title: m.item,
          action: "data" as const,
          by: "agent" as const,
          text: `Paid ${m.priceHbar} ℏ over x402 for demand data: ${m.summary}`,
          url: hashscanTx(m.paymentTxId),
        };
      }
      return { seq: m.seq, simTime: m.simTime, buyerName: m.buyerName, serial: m.serial, title, action: m.action, by: m.by, text: m.reason, url: null };
    })
    .reverse();

  const totals = (settlements: SettlementMsg[]): Totals => {
    let recoveredUsd = 0;
    let costRecoveredUsd = 0;
    let feesHbar = 0;
    for (const s of settlements) {
      recoveredUsd += s.priceUsd;
      feesHbar += s.feeHbar;
      const l = ob.listingsAll.get(lotKey(s.tokenId, s.serial));
      if (l) costRecoveredUsd += l.costUsd * l.units;
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { lotsSold: settlements.length, recoveredUsd: r2(recoveredUsd), costRecoveredUsd: r2(costRecoveredUsd), feesHbar: r2(feesHbar) };
  };
  const sold = [...ob.lots.values()].filter((l) => l.sold);
  const session = totals(sold.map((l) => l.sold!));
  const lastPrice = [...ob.lots.values()].map((l) => l.price?.usdPerHbar).find((r) => r);
  return {
    topicUrl: `${HASHSCAN}/topic/${ob.topicId}`,
    accounts: {
      storeUrl: `${HASHSCAN}/account/${account("STORE").id}`,
      marketUrl: `${HASHSCAN}/account/${accountId("MARKET")}`,
      lotsUrl: `${HASHSCAN}/token/${lotsTokenId()}`,
    },
    usdPerHbar: lastPrice ?? null,
    session: {
      ...session,
      lotsListed: lots.length,
      lotsOpen: lots.filter((l) => !l.soldTo && l.markdown !== null).length,
      lotsExpired: lots.filter((l) => !l.soldTo && l.markdown === null).length,
    },
    allTime: totals([...ob.settlementsByTx.values()]),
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
