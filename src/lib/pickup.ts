/**
 * Pickup: the buyer's receipt QR holds a link with the settlement transaction ID. The store checks
 * that transaction on the mirror node itself (not our own records), then records the pickup on
 * the topic so a receipt can only be used once.
 */
import { account, accountId, clientFor, hashscanTx, mirrorGet } from "./hedera";
import { lotKey } from "./lots";
import { type OrderBook, type PickupMsg, postMessage } from "./orderbook";
import { lotsTokenId } from "./store-agent";

/** "0.0.123@1700000000.123456789" or "0.0.123-1700000000-123456789" -> mirror node form. */
export function mirrorTxId(txId: string): string | null {
  const t = txId.trim();
  const m = t.match(/^(\d+\.\d+\.\d+)[@-](\d+)[.-](\d+)$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Mirror node form -> SDK/HashScan form "0.0.123@1700000000.123456789". */
const sdkTxId = (mirrorId: string) => mirrorId.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");

export interface PickupCheck {
  ok: boolean; // paid, and the lot can be handed over now
  txId: string;
  problems: string[];
  lot?: { serial: number; title: string; codeDate: string; units: number };
  buyer?: { accountId: string; name: string };
  paidHbar?: number;
  storeHbar?: number;
  feeHbar?: number;
  paidAt?: string; // consensus time, ISO
  pickedUp?: PickupMsg;
  hashscanUrl: string;
}

interface MirrorTx {
  result: string;
  name: string;
  consensus_timestamp: string;
  nft_transfers: { token_id: string; serial_number: number; sender_account_id: string; receiver_account_id: string }[];
  transfers: { account: string; amount: number }[];
}

export async function verifyPickup(ob: OrderBook, rawTxId: string): Promise<PickupCheck> {
  const mid = mirrorTxId(rawTxId);
  if (!mid) return { ok: false, txId: rawTxId, problems: ["That is not a Hedera transaction ID"], hashscanUrl: "" };
  const txId = sdkTxId(mid);
  const check: PickupCheck = { ok: false, txId, problems: [], hashscanUrl: hashscanTx(txId) };

  let tx: MirrorTx | undefined;
  try {
    tx = (await mirrorGet<{ transactions: MirrorTx[] }>(`/transactions/${mid}`)).transactions[0];
  } catch {
    /* 404 below */
  }
  if (!tx) {
    check.problems.push("No such transaction on Hedera testnet (if it was just paid, wait a few seconds)");
    return check;
  }
  if (tx.result !== "SUCCESS") check.problems.push(`Transaction did not succeed: ${tx.result}`);

  const storeId = account("STORE").id.toString();
  const marketId = accountId("MARKET").toString();
  const nft = tx.nft_transfers.find((n) => n.token_id === lotsTokenId() && n.sender_account_id === storeId);
  if (!nft) {
    check.problems.push("This transaction did not move a MarkDown lot from the store");
    return check;
  }
  const buyerId = nft.receiver_account_id;
  const amount = (acct: string) => tx!.transfers.filter((t) => t.account === acct).reduce((s, t) => s + t.amount, 0) / 1e8;
  check.storeHbar = amount(storeId);
  check.feeHbar = amount(marketId);
  check.paidHbar = Math.round((check.storeHbar + check.feeHbar) * 1e8) / 1e8; // the buyer's leg also carries the network fee
  check.paidAt = new Date(Number(tx.consensus_timestamp.split(".")[0]) * 1000).toISOString();
  if (!(check.storeHbar > 0)) check.problems.push("The store was not paid in this transaction");
  if (!(check.feeHbar > 0)) check.problems.push("The 3% platform fee was not paid in this transaction");

  await ob.sync();
  const settlement = ob.settlementsByTx.get(txId);
  const listing = ob.listingsAll.get(lotKey(nft.token_id, nft.serial_number));
  check.buyer = { accountId: buyerId, name: settlement?.buyerName ?? buyerId };
  check.lot = {
    serial: nft.serial_number,
    title: listing ? `${listing.item} ${listing.packSize} x${listing.units}` : `Lot #${nft.serial_number}`,
    codeDate: listing?.codeDate ?? "",
    units: listing?.units ?? 0,
  };

  // The buyer must still hold the lot NFT (a receipt can't be passed on after the lot was resold).
  const holder = await mirrorGet<{ account_id: string }>(`/tokens/${nft.token_id}/nfts/${nft.serial_number}`);
  if (holder.account_id !== buyerId) check.problems.push(`The lot NFT is now held by ${holder.account_id}, not the buyer`);

  check.pickedUp = ob.pickupsByTx.get(txId);
  if (check.pickedUp) check.problems.push(`Already picked up at ${check.pickedUp.at.slice(0, 16).replace("T", " ")} UTC`);

  check.ok = check.problems.length === 0;
  return check;
}

/** Hand the lot over: re-verify, then the store posts the pickup to the topic. */
export async function confirmPickup(ob: OrderBook, rawTxId: string): Promise<PickupCheck> {
  const check = await verifyPickup(ob, rawTxId);
  if (!check.ok) return check;
  const msg: PickupMsg = {
    type: "pickup",
    tokenId: lotsTokenId(),
    serial: check.lot!.serial,
    buyer: check.buyer!.accountId,
    buyerName: check.buyer!.name,
    settlementTxId: check.txId,
    at: new Date().toISOString(),
  };
  const client = clientFor("STORE");
  try {
    const { sequence } = await postMessage(client, msg);
    ob.pickupsByTx.set(check.txId, { ...msg, seq: sequence }); // visible before the mirror node catches up
  } finally {
    client.close();
  }
  return { ...check, ok: true, pickedUp: msg };
}
