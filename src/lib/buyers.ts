/**
 * Demo buyers and the hard limits (guardrails) every purchase must pass.
 * Rules decide WHETHER a lot is allowed; the buyer agent (LLM) only decides WHEN to buy an allowed lot.
 */
import { simNow } from "./clock";
import { type Role, account } from "./hedera";
import { lotTitle } from "./lots";
import type { BuyerLimits, LimitsMsg, LotState, OrderBook } from "./orderbook";
import { priceLot } from "./pricing";

export interface BuyerProfile {
  role: Role;
  name: string;
  driveMinutes: number; // fixed per demo buyer (no maps API)
  defaults: BuyerLimits;
}

export const BUYERS: BuyerProfile[] = [
  {
    role: "BUYER",
    name: "Restaurant",
    driveMinutes: 12,
    defaults: {
      wants: ["eggs", "whole milk"],
      maxUnitPriceUsd: 2.0,
      minDaysLeft: 1,
      maxDriveMinutes: 20,
      fulfillment: "pickup",
      budgetHbar: 300,
      approvalAboveHbar: 150,
    },
  },
  {
    role: "FAMILY",
    name: "Large Family",
    driveMinutes: 8,
    defaults: {
      wants: ["milk", "eggs"],
      maxUnitPriceUsd: 2.25,
      minDaysLeft: 2, // a family needs time to use it up: never buys on the last day
      maxDriveMinutes: 15,
      fulfillment: "pickup",
      budgetHbar: 250,
      approvalAboveHbar: 200,
    },
  },
];

export function buyerProfile(role: Role): BuyerProfile {
  const p = BUYERS.find((b) => b.role === role);
  if (!p) throw new Error(`No buyer profile for ${role}`);
  return p;
}

export const buyerAccountId = (role: Role) => account(role).id.toString();

/** The buyer's limits from the topic, or its defaults if it never posted any. */
export function limitsFor(ob: OrderBook, profile: BuyerProfile): LimitsMsg {
  const id = buyerAccountId(profile.role);
  return (
    ob.limits.get(id) ?? {
      type: "limits",
      buyer: id,
      buyerName: profile.name,
      driveMinutes: profile.driveMinutes,
      ...profile.defaults,
    }
  );
}

export const wantsLot = (limits: BuyerLimits, item: string) =>
  limits.wants.some((w) => item.toLowerCase().includes(w.trim().toLowerCase()));

export type LimitCheck = { ok: true } | { ok: false; reason: string };

/**
 * Hard guardrails, checked in code before any payment. `ignoreApproval` is for a purchase a human
 * has already approved.
 */
export function checkLimits(
  ob: OrderBook,
  lot: LotState,
  limits: LimitsMsg,
  opts: { ignoreApproval?: boolean } = {},
): LimitCheck & { priceHbar?: number } {
  const { listing, price } = lot;
  const title = lotTitle(listing);
  if (!ob.clock) return { ok: false, reason: "no market session" };
  if (lot.sold) return { ok: false, reason: `${title} already sold` };
  if (!wantsLot(limits, listing.item)) return { ok: false, reason: `${listing.item} is not on the shopping list` };

  const now = priceLot(listing, simNow(ob.clock));
  if (now.markdown === null || now.priceUsd === null) return { ok: false, reason: `${title} is past its code date` };
  if (!price || price.priceHbar === null || price.markdown !== now.markdown) {
    return { ok: false, reason: `${title}: store has not posted the current price yet` };
  }
  if (now.daysLeft < limits.minDaysLeft) {
    return { ok: false, reason: `${now.daysLeft} day(s) left, below the ${limits.minDaysLeft}-day minimum` };
  }
  const unitUsd = now.priceUsd / listing.units;
  if (unitUsd > limits.maxUnitPriceUsd + 1e-9) {
    return { ok: false, reason: `$${unitUsd.toFixed(2)} per ${listing.packSize} is above the $${limits.maxUnitPriceUsd.toFixed(2)} limit` };
  }
  if (limits.driveMinutes > limits.maxDriveMinutes) {
    return { ok: false, reason: `${limits.driveMinutes} min drive is over the ${limits.maxDriveMinutes} min limit` };
  }
  const spent = ob.spentHbar(limits.buyer);
  if (spent + price.priceHbar > limits.budgetHbar) {
    return { ok: false, reason: `${price.priceHbar} ℏ would pass the ${limits.budgetHbar} ℏ budget (${spent} ℏ spent)` };
  }
  if (!opts.ignoreApproval && price.priceHbar > limits.approvalAboveHbar) {
    return { ok: false, reason: `needs approval: ${price.priceHbar} ℏ is above the ${limits.approvalAboveHbar} ℏ auto-buy limit`, priceHbar: price.priceHbar };
  }
  return { ok: true, priceHbar: price.priceHbar };
}
