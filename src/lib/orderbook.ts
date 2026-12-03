/**
 * The order book: one HCS topic is the record of truth. This file defines the messages and folds
 * them into current state. No database; the UI and agents keep an OrderBook in memory and sync it.
 *
 * A session starts with a "clock" message (posted when the manager uploads a scan). Only listings
 * and prices after the latest clock message belong to the current session.
 */
import { type Client, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import type { SimClock } from "./clock";
import { MIRROR, mirrorGet } from "./hedera";
import { type ListedLot, lotKey } from "./lots";

export interface ClockMsg extends SimClock {
  type: "clock";
  scanDate: string;
}

export interface ListingMsg extends ListedLot {
  type: "listing";
  store: string; // store account ID
}

export interface PriceMsg {
  type: "price";
  tokenId: string;
  serial: number;
  simTime: string; // ISO
  daysLeft: number;
  markdown: number | null; // null = expired, no longer for sale
  priceUsd: number | null;
  priceHbar: number | null;
  usdPerHbar: number;
}

/** A buyer's standing mandate, posted by the buyer. The latest one per buyer applies. */
export interface BuyerLimits {
  wants: string[]; // item keywords, e.g. "eggs", "whole milk"
  maxUnitPriceUsd: number; // most the buyer pays per unit (gallon, dozen...)
  minDaysLeft: number; // only buy with at least this many selling days left
  maxDriveMinutes: number;
  fulfillment: "pickup" | "delivery";
  budgetHbar: number; // most the agent may spend in one session
  approvalAboveHbar: number; // a lot priced above this waits for a human
}

export interface LimitsMsg extends BuyerLimits {
  type: "limits";
  buyer: string; // account ID
  buyerName: string;
  driveMinutes: number; // fixed per demo buyer (no maps API)
}

export type DecisionAction = "buy" | "wait" | "skip" | "needs_approval" | "approved" | "rejected" | "failed";

/** One agent decision with its one-line reason: the audit trail. */
export interface DecisionMsg {
  type: "decision";
  buyer: string;
  buyerName: string;
  tokenId: string;
  serial: number;
  action: DecisionAction;
  reason: string;
  by: "agent" | "rules" | "human";
  markdown: number | null;
  priceHbar: number | null;
  simTime: string;
}

/** Posted by the store after it co-signs and the atomic transfer succeeds. */
export interface SettlementMsg {
  type: "settlement";
  tokenId: string;
  serial: number;
  buyer: string;
  buyerName: string;
  priceHbar: number;
  storeHbar: number; // 97%
  feeHbar: number; // 3% to MarkDown Marketplace
  priceUsd: number;
  markdown: number;
  txId: string;
  simTime: string;
}

/** Posted by the store when the buyer collects a lot (its receipt QR was verified on chain). */
export interface PickupMsg {
  type: "pickup";
  tokenId: string;
  serial: number;
  buyer: string;
  buyerName: string;
  settlementTxId: string;
  at: string; // real time, ISO
}

/** Posted by a buyer after its agent pays for data over x402 (the payment itself is a separate transfer). */
export interface DataPurchaseMsg {
  type: "data";
  buyer: string;
  buyerName: string;
  item: string;
  priceHbar: number;
  paymentTxId: string;
  summary: string; // what the data said, as given to the agent
  simTime: string;
}

export type OrderBookMsg = ClockMsg | ListingMsg | PriceMsg | LimitsMsg | DecisionMsg | SettlementMsg | PickupMsg | DataPurchaseMsg;

export function orderBookTopicId(): string {
  const id = process.env.ORDERBOOK_TOPIC_ID;
  if (!id) throw new Error("ORDERBOOK_TOPIC_ID is not set in .env.local (run npm run setup:accounts)");
  return id;
}

/** Post a message; the client's operator pays and must be one of the topic's allowed posters. */
export async function postMessage(client: Client, msg: OrderBookMsg): Promise<{ sequence: number; txId: string }> {
  const json = JSON.stringify(msg);
  if (Buffer.byteLength(json) > 1024) throw new Error(`Order-book message over 1024 bytes (${msg.type})`);
  const tx = await new TopicMessageSubmitTransaction()
    .setTopicId(orderBookTopicId())
    .setMessage(json)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  return { sequence: Number(receipt.topicSequenceNumber), txId: tx.transactionId.toString() };
}

export interface LotState {
  listing: ListingMsg;
  listedSeq: number;
  price: PriceMsg | null; // latest posted price
  sold: SettlementMsg | null;
  /** Latest decision per buyer on this lot, keyed by buyer account ID. */
  decisions: Map<string, DecisionMsg & { seq: number }>;
}

export interface Seq {
  seq: number;
}

/** In-memory view of the topic, synced incrementally from the mirror node. */
export class OrderBook {
  lastSeq = 0;
  clock: ClockMsg | null = null;
  clockSeq = 0;
  lots = new Map<string, LotState>(); // current session only, keyed tokenId/serial
  limits = new Map<string, LimitsMsg & Seq>(); // latest per buyer; carries across sessions
  log: ((DecisionMsg | SettlementMsg | DataPurchaseMsg) & Seq)[] = []; // current session's audit trail, oldest first
  // Kept across sessions: a buyer may pick up after the store has started a new scan.
  listingsAll = new Map<string, ListingMsg>(); // keyed tokenId/serial
  settlementsByTx = new Map<string, SettlementMsg & Seq>();
  pickupsByTx = new Map<string, PickupMsg & Seq>();

  constructor(readonly topicId = orderBookTopicId()) {}

  /** Fetch messages newer than the last one seen and apply them. Returns how many were new. */
  async sync(): Promise<number> {
    // One sync at a time: two overlapping syncs would apply the same messages twice.
    this.syncing ??= (this.lastSeq === 0 ? this.initialLoad() : this.syncFrom()).finally(() => (this.syncing = undefined));
    return this.syncing;
  }
  private syncing?: Promise<number>;

  /** First load: fetch the whole history in parallel 100-message ranges, then apply in order. */
  private async initialLoad(): Promise<number> {
    type Page = { messages: { sequence_number: number; message: string }[] };
    const latest: Page = await mirrorGet(`/topics/${this.topicId}/messages?order=desc&limit=1`);
    const max = latest.messages[0]?.sequence_number ?? 0;
    const starts = Array.from({ length: Math.ceil(max / 100) }, (_, i) => i * 100 + 1);
    const pages: Page[] = [];
    for (let i = 0; i < starts.length; i += 8) {
      // at most 8 requests at a time, to be polite to the public mirror node
      pages.push(
        ...(await Promise.all(
          starts.slice(i, i + 8).map((s) =>
            mirrorGet<Page>(`/topics/${this.topicId}/messages?order=asc&limit=100&sequencenumber=gte:${s}&sequencenumber=lte:${s + 99}`),
          ),
        )),
      );
    }
    let count = 0;
    for (const page of pages) {
      for (const m of page.messages) {
        this.apply(m.sequence_number, Buffer.from(m.message, "base64").toString("utf8"));
        count++;
      }
    }
    this.lastSeq = Math.max(this.lastSeq, max);
    return count + (await this.syncFrom()); // anything posted meanwhile
  }

  private async syncFrom(): Promise<number> {
    let path: string | null = `/topics/${this.topicId}/messages?order=asc&limit=100${
      this.lastSeq > 0 ? `&sequencenumber=gt:${this.lastSeq}` : ""
    }`;
    let count = 0;
    while (path) {
      const body: {
        messages: { sequence_number: number; message: string }[];
        links: { next: string | null };
      } = await mirrorGet(path);
      for (const m of body.messages) {
        this.apply(m.sequence_number, Buffer.from(m.message, "base64").toString("utf8"));
        count++;
      }
      // links.next is a full /api/v1/... path
      path = body.links.next ? body.links.next.replace(new URL(MIRROR).pathname, "") : null;
    }
    return count;
  }

  private apply(seq: number, text: string) {
    this.lastSeq = Math.max(this.lastSeq, seq);
    let msg: OrderBookMsg;
    try {
      msg = JSON.parse(text);
    } catch {
      return; // not ours (e.g. a hand-posted test message)
    }
    switch (msg.type) {
      case "clock":
        this.clock = msg;
        this.clockSeq = seq;
        this.lots.clear();
        this.log = [];
        break;
      case "listing":
        this.listingsAll.set(lotKey(msg.tokenId, msg.serial), msg);
        if (this.clock) {
          this.lots.set(lotKey(msg.tokenId, msg.serial), {
            listing: msg,
            listedSeq: seq,
            price: null,
            sold: null,
            decisions: new Map(),
          });
        }
        break;
      case "price": {
        const lot = this.lots.get(lotKey(msg.tokenId, msg.serial));
        if (lot) lot.price = msg;
        break;
      }
      case "limits":
        this.limits.set(msg.buyer, { ...msg, seq });
        break;
      case "decision": {
        const lot = this.lots.get(lotKey(msg.tokenId, msg.serial));
        if (!lot) break;
        lot.decisions.set(msg.buyer, { ...msg, seq });
        this.log.push({ ...msg, seq });
        break;
      }
      case "settlement": {
        this.settlementsByTx.set(msg.txId, { ...msg, seq });
        const lot = this.lots.get(lotKey(msg.tokenId, msg.serial));
        if (!lot) break;
        lot.sold = msg;
        this.log.push({ ...msg, seq });
        break;
      }
      case "pickup":
        this.pickupsByTx.set(msg.settlementTxId, { ...msg, seq });
        break;
      case "data":
        if (this.clock) this.log.push({ ...msg, seq });
        break;
    }
  }

  /** HBAR a buyer has spent in the current session. */
  spentHbar(buyer: string): number {
    let total = 0;
    for (const lot of this.lots.values()) if (lot.sold?.buyer === buyer) total += lot.sold.priceHbar;
    return Math.round(total * 100) / 100;
  }
}
