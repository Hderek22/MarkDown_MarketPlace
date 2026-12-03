/**
 * Markdown curve (a descending-price, Dutch-style auction) and USD -> HBAR conversion.
 *
 * Days left counts selling days including today: code date today = 1 (last day).
 *   4+ days left: full retail
 *   3 days: 25% off   2 days: 50% off   1 day (last day): 70% off
 *   0 or less: expired, never sold (donation offers happen before this, never after)
 */
import { DAY_MS, isoDate } from "./clock";
import type { LotInput } from "./lots";
import { mirrorGet } from "./hedera";

export const PLATFORM_FEE_RATE = 0.03; // paid by the vendor out of proceeds, never added to the buyer's price

export function daysLeft(codeDate: string, simNowMs: number): number {
  const today = Date.parse(`${isoDate(simNowMs)}T00:00:00Z`);
  return Math.round((Date.parse(`${codeDate}T00:00:00Z`) - today) / DAY_MS) + 1;
}

/** Markdown as a fraction (0.25 = 25% off), or null when expired. */
export function markdownFor(days: number): number | null {
  if (days <= 0) return null;
  if (days === 1) return 0.7;
  if (days === 2) return 0.5;
  if (days === 3) return 0.25;
  return 0;
}

export interface LotPrice {
  daysLeft: number;
  markdown: number | null; // null = expired
  priceUsd: number | null; // whole lot
  retailUsd: number; // whole lot at full price
}

export function priceLot(lot: LotInput, simNowMs: number): LotPrice {
  const days = daysLeft(lot.codeDate, simNowMs);
  const markdown = markdownFor(days);
  const retailUsd = round2(lot.retailUsd * lot.units);
  return { daysLeft: days, markdown, retailUsd, priceUsd: markdown === null ? null : round2(retailUsd * (1 - markdown)) };
}

/** Split a sale into the store's 97% and the marketplace's 3%, in tinybars so the legs add up exactly. */
export function splitSale(priceTinybar: bigint): { storeTinybar: bigint; feeTinybar: bigint } {
  const feeTinybar = (priceTinybar * BigInt(Math.round(PLATFORM_FEE_RATE * 10_000))) / BigInt(10_000);
  return { storeTinybar: priceTinybar - feeTinybar, feeTinybar };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * USD per HBAR from the network's live exchange rate (mirror node), cached for 5 minutes.
 * HBAR_USD in env overrides it (e.g. for an offline demo).
 */
let cachedRate: { usdPerHbar: number; atMs: number } | null = null;
export async function usdPerHbar(): Promise<number> {
  const override = Number(process.env.HBAR_USD);
  if (override > 0) return override;
  if (cachedRate && Date.now() - cachedRate.atMs < 5 * 60_000) return cachedRate.usdPerHbar;
  const body = await mirrorGet<{ current_rate: { cent_equivalent: number; hbar_equivalent: number } }>(
    "/network/exchangerate",
  );
  const usd = body.current_rate.cent_equivalent / body.current_rate.hbar_equivalent / 100;
  cachedRate = { usdPerHbar: usd, atMs: Date.now() };
  return usd;
}

export function usdToTinybar(usd: number, rate: number): bigint {
  return BigInt(Math.round((usd / rate) * 1e8));
}

export const tinybarToHbar = (t: bigint) => Number(t) / 1e8;
