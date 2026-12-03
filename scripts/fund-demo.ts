/**
 * Get accounts ready for a demo run: set each buyer to BUYER_TARGET_HBAR, taking HBAR from the
 * store's sales proceeds first (keeping STORE_KEEP_HBAR for its fees), then from the operator.
 * A buyer holding more than the target sends the extra back to the operator. Store proceeds above
 * what the buyers need also go back to the operator.
 * Payments recycle this way, so a demo only burns network fees (testnet faucet: 20 HBAR a day).
 *
 * Run: npm run fund
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { type Role, account, clientFor, hbarBalance } from "../src/lib/hedera";

const BUYER_TARGET_HBAR = 200;
const STORE_KEEP_HBAR = 40;
const BUYERS: Role[] = ["BUYER", "FAMILY"];

async function send(from: Role, to: Role, hbar: number, memo: string) {
  const client = clientFor(from);
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(account(from).id, Hbar.fromTinybars(-Math.round(hbar * 1e8)))
      .addHbarTransfer(account(to).id, Hbar.fromTinybars(Math.round(hbar * 1e8)))
      .setTransactionMemo(memo)
      .execute(client);
    await tx.getReceipt(client);
  } finally {
    client.close();
  }
}

async function main() {
  // Read the store's spare HBAR once and count it down here: the mirror node lags the transfers below.
  let storeSpare = Math.floor(((await hbarBalance(account("STORE").id.toString())) - STORE_KEEP_HBAR) * 100) / 100;
  for (const buyer of BUYERS) {
    const id = account(buyer).id.toString();
    let need = BUYER_TARGET_HBAR - (await hbarBalance(id));
    if (need < -1) {
      const extra = Math.floor(-need * 100) / 100;
      await send(buyer, "HEDERA", extra, "demo reset: return extra working balance");
      console.log(`${buyer}: -${extra} ℏ extra returned to operator`);
      continue;
    }
    if (need <= 1) {
      console.log(`${buyer} ${id} already has about ${BUYER_TARGET_HBAR} ℏ`);
      continue;
    }
    const fromStore = Math.max(0, Math.min(need, storeSpare));
    if (fromStore > 0) {
      await send("STORE", buyer, fromStore, "demo reset: recycle sales proceeds");
      storeSpare -= fromStore;
      console.log(`${buyer}: +${fromStore} ℏ recycled from store proceeds`);
      need -= fromStore;
    }
    if (need > 0.01) {
      const fromOp = Math.ceil(need * 100) / 100;
      await send("HEDERA", buyer, fromOp, "demo reset: fund buyer");
      console.log(`${buyer}: +${fromOp} ℏ from operator`);
    }
  }
  if (storeSpare > 1) {
    const back = Math.floor(storeSpare * 100) / 100;
    await send("STORE", "HEDERA", back, "demo reset: return extra proceeds");
    console.log(`STORE: -${back} ℏ extra proceeds returned to operator`);
  }
  await new Promise((r) => setTimeout(r, 4000)); // mirror node lags a few seconds behind the transfers
  for (const role of ["HEDERA", "STORE", ...BUYERS, "MARKET"] as Role[]) {
    console.log(`${role.padEnd(6)} ${account(role).id}  ${(await hbarBalance(account(role).id.toString())).toFixed(2)} ℏ`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
