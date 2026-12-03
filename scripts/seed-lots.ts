/**
 * Generate the demo scan file data/seed-lots.csv: 8 milk and egg lots with code dates 2 to 4 days
 * from the scan date, so the simulated clock walks every lot down the markdown curve.
 * Modeled on typical dairy markdown patterns; no real store names, banners or figures.
 * UPCs use number system 4 (reserved for in-store use), so they cannot match a real product.
 *
 * Run: npm run seed -- [scan date YYYY-MM-DD, default today UTC]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { addDays, isoDate } from "../src/lib/clock";
import { type LotInput, lotsToCsv } from "../src/lib/lots";

function upc(n: number): string {
  // 4 + 10-digit item number + UPC-A check digit
  const body = `4${String(n).padStart(10, "0")}`;
  const sum = [...body].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return body + ((10 - (sum % 10)) % 10);
}

const scanDate = process.argv[2] ?? isoDate(Date.now());

// [item, pack size, units, cost, retail, days from scan date to code date]
const ROWS: [string, string, number, number, number, number][] = [
  ["Whole Milk", "1 gal", 4, 2.89, 3.79, 2],
  ["2% Reduced Fat Milk", "1 gal", 3, 2.79, 3.69, 3],
  ["Fat Free Milk", "1/2 gal", 4, 1.69, 2.29, 2],
  ["Chocolate Milk", "1 qt", 6, 1.09, 1.69, 3],
  ["Organic Whole Milk", "1/2 gal", 2, 3.49, 4.99, 4],
  ["Large Eggs", "1 dozen", 6, 1.95, 2.79, 3],
  ["Large Eggs", "18 ct", 3, 2.89, 3.99, 4],
  ["Cage-Free Brown Eggs", "1 dozen", 2, 3.19, 4.49, 2],
];

const lots: LotInput[] = ROWS.map(([item, packSize, units, costUsd, retailUsd, days], i) => ({
  upc: upc(1001 + i),
  item,
  packSize,
  units,
  costUsd,
  retailUsd,
  codeDate: addDays(scanDate, days),
}));

mkdirSync("data", { recursive: true });
writeFileSync("data/seed-lots.csv", lotsToCsv(lots));
console.log(`Wrote data/seed-lots.csv: ${lots.length} lots, scan date ${scanDate}`);
