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

export type OrderBookMsg = ClockMsg | ListingMsg | PriceMsg;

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
}

/** In-memory view of the topic, synced incrementally from the mirror node. */
export class OrderBook {
  lastSeq = 0;
  clock: ClockMsg | null = null;
  clockSeq = 0;
  lots = new Map<string, LotState>(); // current session only, keyed tokenId/serial

  constructor(readonly topicId = orderBookTopicId()) {}

  /** Fetch messages newer than the last one seen and apply them. Returns how many were new. */
  async sync(): Promise<number> {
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
        break;
      case "listing":
        if (this.clock) this.lots.set(lotKey(msg.tokenId, msg.serial), { listing: msg, listedSeq: seq, price: null });
        break;
      case "price": {
        const lot = this.lots.get(lotKey(msg.tokenId, msg.serial));
        if (lot) lot.price = msg;
        break;
      }
    }
  }
}
