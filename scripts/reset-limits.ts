/**
 * Post every demo buyer's default limits to the order-book topic (each buyer pays for its own post),
 * undoing any changes made on the /buyer page.
 *
 * Run: npm run limits:reset
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { BUYERS, buyerAccountId } from "../src/lib/buyers";
import { clientFor } from "../src/lib/hedera";
import { type LimitsMsg, postMessage } from "../src/lib/orderbook";

async function main() {
  for (const b of BUYERS) {
    const msg: LimitsMsg = { type: "limits", buyer: buyerAccountId(b.role), buyerName: b.name, driveMinutes: b.driveMinutes, ...b.defaults };
    const client = clientFor(b.role);
    try {
      const { sequence } = await postMessage(client, msg);
      console.log(`${b.name}: default limits posted (#${sequence}): ${JSON.stringify(b.defaults)}`);
    } finally {
      client.close();
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
