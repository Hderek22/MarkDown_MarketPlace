/**
 * Scan to listing from the command line: read a scan CSV, have the store agent mint one NFT per lot,
 * start a new session on the order-book topic and post listings with opening prices.
 *
 * Run: npm run store:list -- [csv path, default data/seed-lots.csv] [scan date, default today UTC]
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { readFileSync } from "node:fs";
import { isoDate } from "../src/lib/clock";
import { HASHSCAN } from "../src/lib/hedera";
import { parseLotsCsv } from "../src/lib/lots";
import { orderBookTopicId } from "../src/lib/orderbook";
import { listScan, lotsTokenId } from "../src/lib/store-agent";

async function main() {
  const path = process.argv[2] ?? "data/seed-lots.csv";
  const scanDate = process.argv[3] ?? isoDate(Date.now());
  const lots = parseLotsCsv(readFileSync(path, "utf8"));
  console.log(`Scanned ${lots.length} lots from ${path}, scan date ${scanDate}`);

  const { listed } = await listScan(lots, scanDate);
  console.log(`\nListed ${listed.length} lots.`);
  console.log(`NFTs:  ${HASHSCAN}/token/${lotsTokenId()}`);
  console.log(`Topic: ${HASHSCAN}/topic/${orderBookTopicId()}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
