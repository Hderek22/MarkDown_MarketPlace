/**
 * Write the demo scan file data/seed-lots.csv (see src/lib/seed.ts).
 *
 * Run: npm run seed -- [scan date YYYY-MM-DD, default today UTC] [--quick for 3 lots]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { isoDate } from "../src/lib/clock";
import { lotsToCsv } from "../src/lib/lots";
import { seedLots } from "../src/lib/seed";

const args = process.argv.slice(2);
const quick = args.includes("--quick");
const scanDate = args.find((a) => !a.startsWith("--")) ?? isoDate(Date.now());
const file = quick ? "data/seed-lots-quick.csv" : "data/seed-lots.csv";
const lots = seedLots(scanDate, quick);
mkdirSync("data", { recursive: true });
writeFileSync(file, lotsToCsv(lots));
console.log(`Wrote ${file}: ${lots.length} lots, scan date ${scanDate}`);
