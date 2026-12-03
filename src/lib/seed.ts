/**
 * Demo scan data: milk and egg lots with code dates 2 to 4 days after the scan date, so the
 * simulated clock walks every lot down the markdown curve.
 * Modeled on typical dairy markdown patterns; no real store names, banners or figures.
 * UPCs use number system 4 (reserved for in-store use), so they cannot match a real product.
 *
 * Lots are small (1 to 3 units, a case split at scan time). That keeps lot prices, the 3% fee and
 * buyers' working balances low, because testnet HBAR is scarce (the faucet gives 20 a day).
 */
import { addDays } from "./clock";
import type { LotInput } from "./lots";

function upc(n: number): string {
  // 4 + 10-digit item number + UPC-A check digit
  const body = `4${String(n).padStart(10, "0")}`;
  const sum = [...body].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return body + ((10 - (sum % 10)) % 10);
}

// [item, pack size, units, cost, retail, days from scan date to code date, in the quick seed]
const ROWS: [string, string, number, number, number, number, boolean][] = [
  ["Whole Milk", "1 gal", 2, 2.89, 3.79, 2, true],
  ["2% Reduced Fat Milk", "1 gal", 2, 2.79, 3.69, 3, false],
  ["Fat Free Milk", "1/2 gal", 2, 1.69, 2.29, 2, true],
  ["Chocolate Milk", "1 qt", 3, 1.09, 1.69, 3, false],
  ["Organic Whole Milk", "1/2 gal", 1, 3.49, 4.99, 4, false],
  ["Large Eggs", "1 dozen", 3, 1.95, 2.79, 3, true],
  ["Large Eggs", "18 ct", 2, 2.89, 3.99, 4, false],
  ["Cage-Free Brown Eggs", "1 dozen", 1, 3.19, 4.49, 2, false],
];

/** The demo scan. `quick` gives 3 lots (cheaper to mint) for development testing; demos use all 8. */
export function seedLots(scanDate: string, quick = false): LotInput[] {
  return ROWS.flatMap(([item, packSize, units, costUsd, retailUsd, days, inQuick], i) =>
    quick && !inQuick ? [] : [{ upc: upc(1001 + i), item, packSize, units, costUsd, retailUsd, codeDate: addDays(scanDate, days) }],
  );
}
