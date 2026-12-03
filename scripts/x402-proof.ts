/**
 * x402 proof: a buyer pays the marketplace's data endpoint (needs `npm run dev` running) and prints
 * the demand signal and the payment on HashScan.
 *
 *   npm run x402-proof -- "Large Eggs" [BUYER|FAMILY]
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

async function main() {
  const { BUYERS } = await import("../src/lib/buyers");
  const { hashscanTx } = await import("../src/lib/hedera");
  const { appUrl, buyDemandSignal } = await import("../src/lib/x402");
  const item = process.argv[2] ?? "Large Eggs";
  const role = process.argv[3] ?? "FAMILY";
  const profile = BUYERS.find((b) => b.role === role);
  if (!profile) throw new Error(`unknown buyer role ${role}`);

  console.log(`${profile.name} buys demand data for "${item}" from ${appUrl()} ...`);
  const paid = await buyDemandSignal(profile, item);
  console.log(paid.signal.summary);
  console.log(`Paid ${paid.priceHbar} HBAR over x402: ${hashscanTx(paid.txId)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
