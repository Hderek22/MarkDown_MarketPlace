/**
 * Settlement: one atomic transfer, four legs, all or nothing.
 *   buyer  -P ℏ            (the posted price; the buyer pays nothing on top)
 *   store  +97% of P ℏ
 *   MarkDown Marketplace +3% of P ℏ  (platform fee, paid by the vendor out of proceeds)
 *   lot NFT store -> buyer
 *
 * The buyer builds and signs it (and pays the network fee). The store never shares its key: it
 * checks the transaction against its own order book, co-signs and submits it, then posts the
 * settlement to the topic.
 */
import { Hbar, Transaction, TransferTransaction } from "@hiero-ledger/sdk";
import { type BuyerProfile, checkLimits, limitsFor } from "./buyers";
import { simNow } from "./clock";
import { account, accountId, clientFor } from "./hedera";
import { lotKey } from "./lots";
import type { LotState, OrderBook, SettlementMsg } from "./orderbook";
import { postMessage } from "./orderbook";
import { priceLot, splitSale } from "./pricing";

const toTinybar = (hbar: number) => BigInt(Math.round(hbar * 1e8));
const tinybarToHbar = (t: bigint) => Number(t) / 1e8;

/** Serials the store is settling right now in this process (stops a double sale before the chain does). */
const inFlight = new Set<string>();

/** Buyer side: build and sign the settlement at the store's posted price. Returns transaction bytes. */
export async function buildSettlement(profile: BuyerProfile, lot: LotState, priceHbar: number): Promise<Uint8Array> {
  const buyer = account(profile.role);
  const store = account("STORE").id;
  const market = accountId("MARKET");
  const price = toTinybar(priceHbar);
  const { storeTinybar, feeTinybar } = splitSale(price);

  const client = clientFor(profile.role); // buyer is the payer of the network fee
  try {
    const tx = new TransferTransaction()
      .addHbarTransfer(buyer.id, Hbar.fromTinybars((-price).toString()))
      .addHbarTransfer(store, Hbar.fromTinybars(storeTinybar.toString()))
      .addHbarTransfer(market, Hbar.fromTinybars(feeTinybar.toString()))
      .addNftTransfer(lot.listing.tokenId, lot.listing.serial, store, buyer.id)
      .setTransactionMemo(`MarkDown lot #${lot.listing.serial}: ${profile.name}`)
      .freezeWith(client);
    await tx.sign(buyer.key);
    return tx.toBytes();
  } finally {
    client.close();
  }
}

export class SettlementRejected extends Error {}

/**
 * Store side: check a buyer-signed settlement against the store's order book, co-sign and submit.
 * Rejects anything that is not exactly one current, unsold lot for at least its posted price with
 * an exact 97/3 split.
 */
export async function storeCountersign(
  ob: OrderBook,
  bytes: Uint8Array,
  buyerName: string,
): Promise<SettlementMsg> {
  const tx = Transaction.fromBytes(bytes);
  if (!(tx instanceof TransferTransaction)) throw new SettlementRejected("not a transfer");

  const storeId = account("STORE").id.toString();
  const marketId = accountId("MARKET").toString();

  // Exactly one NFT leg: a lot NFT from the store to the buyer.
  if ([...tx.tokenTransfers.keys()].length > 0) throw new SettlementRejected("unexpected fungible token transfer");
  const nftLegs = [...tx.nftTransfers].flatMap(([tokenId, legs]) => legs.map((l) => ({ tokenId: tokenId.toString(), ...l })));
  if (nftLegs.length !== 1) throw new SettlementRejected("expected exactly one NFT transfer");
  const nft = nftLegs[0];
  const serial = Number(nft.serial);
  const buyerId = nft.recipient.toString();
  if (nft.sender.toString() !== storeId || nft.isApproved) throw new SettlementRejected("NFT must come from the store");

  await ob.sync();
  const key = lotKey(nft.tokenId, serial);
  const lot = ob.lots.get(key);
  if (!lot || !ob.clock) throw new SettlementRejected(`lot #${serial} is not listed in this session`);
  if (lot.sold) throw new SettlementRejected(`lot #${serial} is already sold`);
  if (inFlight.has(key)) throw new SettlementRejected(`lot #${serial}: another buyer's settlement is in progress`);
  const now = priceLot(lot.listing, simNow(ob.clock));
  if (now.markdown === null || now.priceUsd === null) throw new SettlementRejected(`lot #${serial} is past its code date`);
  if (!lot.price || lot.price.priceHbar === null) throw new SettlementRejected(`lot #${serial} has no posted price`);

  // Exactly three HBAR legs: buyer pays P, store gets 97%, marketplace gets 3%.
  const legs = new Map(tx.hbarTransfersList.map((t) => [t.accountId.toString(), t]));
  if (legs.size !== 3 || [...legs.values()].some((t) => t.isApproved)) throw new SettlementRejected("expected three HBAR legs");
  const paid = -BigInt(legs.get(buyerId)?.amount.toTinybars().toString() ?? "0");
  const toStore = BigInt(legs.get(storeId)?.amount.toTinybars().toString() ?? "0");
  const toMarket = BigInt(legs.get(marketId)?.amount.toTinybars().toString() ?? "0");
  if (paid < toTinybar(lot.price.priceHbar)) {
    throw new SettlementRejected(`pays ${tinybarToHbar(paid)} ℏ, below the posted ${lot.price.priceHbar} ℏ`);
  }
  const split = splitSale(paid);
  if (toStore !== split.storeTinybar || toMarket !== split.feeTinybar) throw new SettlementRejected("fee split is not exactly 97/3");

  inFlight.add(key);
  const store = account("STORE");
  const client = clientFor("STORE");
  try {
    await tx.sign(store.key);
    const response = await tx.execute(client);
    try {
      await response.getReceipt(client); // throws if the chain rejects it
    } catch (err) {
      // Another process settled this lot first: the NFT already moved, so the whole transfer failed
      // and the buyer paid nothing but the network fee.
      if (String(err).includes("SENDER_DOES_NOT_OWN_NFT_SERIAL_NO")) {
        throw new SettlementRejected(`lot #${serial} went to another buyer first (no payment taken)`);
      }
      throw err;
    }
    const settlement: SettlementMsg = {
      type: "settlement",
      tokenId: nft.tokenId,
      serial,
      buyer: buyerId,
      buyerName,
      priceHbar: tinybarToHbar(paid),
      storeHbar: tinybarToHbar(toStore),
      feeHbar: tinybarToHbar(toMarket),
      priceUsd: now.priceUsd,
      markdown: now.markdown,
      txId: response.transactionId.toString(),
      simTime: new Date(simNow(ob.clock)).toISOString(),
    };
    lot.sold = settlement; // visible locally before the mirror node catches up
    await postMessage(client, settlement);
    return settlement;
  } finally {
    inFlight.delete(key);
    client.close();
  }
}

/**
 * Buy a lot for a buyer: guardrails, buyer signs, store co-signs. `approved` skips only the
 * human-approval threshold (a person already said yes); every other limit still applies.
 */
export async function settleLot(
  ob: OrderBook,
  profile: BuyerProfile,
  lot: LotState,
  opts: { approved?: boolean } = {},
): Promise<SettlementMsg> {
  const check = checkLimits(ob, lot, limitsFor(ob, profile), { ignoreApproval: opts.approved });
  if (!check.ok) throw new SettlementRejected(check.reason);
  const bytes = await buildSettlement(profile, lot, check.priceHbar!);
  return storeCountersign(ob, bytes, profile.name);
}
