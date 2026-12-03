/**
 * Write the demo scan file data/seed-lots.csv (see src/lib/seed.ts).
 *
 * Run: npm run seed -- [scan date YYYY-MM-DD, default today UTC]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { isoDate } from "../src/lib/clock";
import { lotsToCsv } from "../src/lib/lots";
import { seedLots } from "../src/lib/seed";

const scanDate = process.argv[2] ?? isoDate(Date.now());
const lots = seedLots(scanDate);
mkdirSync("data", { recursive: true });
writeFileSync("data/seed-lots.csv", lotsToCsv(lots));
console.log(`Wrote data/seed-lots.csv: ${lots.length} lots, scan date ${scanDate}`);
