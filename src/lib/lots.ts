/**
 * Lots: what the dairy manager scans. One lot = one NFT in the "MarkDown Lots" collection.
 *
 * CSV columns (header row required):
 *   upc,item,pack_size,units,cost,retail,code_date
 * cost and retail are per unit in USD; code_date is YYYY-MM-DD (last day the item may be sold).
 * retail is needed because markdowns are taken off the retail price.
 */

export interface LotInput {
  upc: string;
  item: string;
  packSize: string;
  units: number;
  costUsd: number; // per unit
  retailUsd: number; // per unit
  codeDate: string; // YYYY-MM-DD
}

/** A lot once it is on chain: the NFT serial identifies it. */
export interface ListedLot extends LotInput {
  tokenId: string;
  serial: number;
  mintTxId: string;
}

export const lotKey = (tokenId: string, serial: number) => `${tokenId}/${serial}`;

const HEADER = ["upc", "item", "pack_size", "units", "cost", "retail", "code_date"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class CsvError extends Error {}

/** Parse and validate a scan CSV. Throws CsvError listing every bad row. */
export function parseLotsCsv(text: string): LotInput[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (lines.length === 0) throw new CsvError("CSV is empty");

  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const missing = HEADER.filter((h) => !header.includes(h));
  if (missing.length) throw new CsvError(`CSV header is missing: ${missing.join(", ")}`);
  const col = (cells: string[], name: (typeof HEADER)[number]) => cells[header.indexOf(name)]?.trim() ?? "";

  const lots: LotInput[] = [];
  const errors: string[] = [];
  lines.slice(1).forEach((line, i) => {
    const row = i + 2;
    if (line.includes('"')) return errors.push(`row ${row}: quotes are not supported; remove commas from item names`);
    const cells = line.split(",");
    const lot: LotInput = {
      upc: col(cells, "upc"),
      item: col(cells, "item"),
      packSize: col(cells, "pack_size"),
      units: Number(col(cells, "units")),
      costUsd: Number(col(cells, "cost")),
      retailUsd: Number(col(cells, "retail")),
      codeDate: col(cells, "code_date"),
    };
    const problems: string[] = [];
    if (!/^\d{8,14}$/.test(lot.upc)) problems.push("upc must be 8 to 14 digits");
    if (!lot.item) problems.push("item is empty");
    if (!lot.packSize) problems.push("pack_size is empty");
    if (!Number.isInteger(lot.units) || lot.units < 1) problems.push("units must be a whole number of 1 or more");
    if (!(lot.costUsd > 0)) problems.push("cost must be more than 0");
    if (!(lot.retailUsd > 0)) problems.push("retail must be more than 0");
    if (!DATE_RE.test(lot.codeDate) || Number.isNaN(Date.parse(lot.codeDate))) problems.push("code_date must be YYYY-MM-DD");
    if (problems.length) errors.push(`row ${row}: ${problems.join("; ")}`);
    else lots.push(lot);
  });

  if (errors.length) throw new CsvError(errors.join("\n"));
  if (lots.length === 0) throw new CsvError("CSV has no lots");
  return lots;
}

export function lotsToCsv(lots: LotInput[]): string {
  const rows = lots.map((l) =>
    [l.upc, l.item, l.packSize, l.units, l.costUsd.toFixed(2), l.retailUsd.toFixed(2), l.codeDate].join(","),
  );
  return [HEADER.join(","), ...rows].join("\n") + "\n";
}

/** Compact record stored as the NFT's metadata (Hedera limit: 100 bytes). Full details go on the topic. */
export function lotMetadata(lot: LotInput): string {
  const meta = `MDLOT|${lot.upc}|${lot.codeDate}|${lot.units}|${Math.round(lot.retailUsd * 100)}`;
  if (Buffer.byteLength(meta) > 100) throw new Error(`Lot metadata over 100 bytes: ${meta}`);
  return meta;
}

export const lotTitle = (lot: LotInput) => `${lot.item} ${lot.packSize} x${lot.units}`;
