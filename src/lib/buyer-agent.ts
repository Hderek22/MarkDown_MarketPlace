/**
 * Buyer agent: watches the order book and decides, lot by lot, whether to buy now or wait for the
 * next markdown (a descending-price auction).
 *
 * Who decides what:
 * - Rules (buyers.ts) decide whether a lot is allowed at all: shopping list, max unit price, days left,
 *   drive time, budget. A lot that fails gets a "skip" decision with the rule's reason; no LLM call.
 * - The LLM (Claude, through Agent Kit) decides WHEN to buy an allowed lot, and writes the reason.
 * - The tools re-check every rule before paying, so the LLM cannot buy outside the limits.
 * - Lots above the approval threshold wait for a human (buyer page), never auto-buy.
 *
 * - Before deciding, the agent pays (x402, 0.05 HBAR) for a demand signal per item: how past lots of
 *   that item sold at each markdown. Once per item per session; if it fails, the agent decides without it.
 *
 * Tools come from a custom Agent Kit plugin: settle_lot and pass_lot.
 */
import { anthropic } from "@ai-sdk/anthropic";
import { AgentMode, BaseTool, type Plugin } from "@hashgraph/hedera-agent-kit";
import { HederaAIToolkit } from "@hashgraph/hedera-agent-kit-ai-sdk";
import type { Client } from "@hiero-ledger/sdk";
import { generateText, stepCountIs, wrapLanguageModel } from "ai";
import { z } from "zod";
import { BUYERS, type BuyerProfile, buyerAccountId, checkLimits, limitsFor, wantsLot } from "./buyers";
import { DAY_MS, simNow } from "./clock";
import { clientFor, hashscanTx } from "./hedera";
import { lotKey, lotTitle } from "./lots";
import { type DataPurchaseMsg, type DecisionAction, type DecisionMsg, type LotState, type OrderBook, postMessage } from "./orderbook";
import { markdownFor, priceLot } from "./pricing";
import { settleLot } from "./settlement";
import { AGENT_MODEL } from "./store-agent";
import { buyDemandSignal } from "./x402";

type Log = (line: string) => void;

/** Decisions this process already posted (buyer|lot|markdown), so mirror-node lag can't cause repeats. */
export type DecidedSet = Set<string>;
const decidedKey = (buyer: string, lot: LotState, markdown: number | null | undefined) =>
  `${buyer}|${lotKey(lot.listing.tokenId, lot.listing.serial)}|${markdown}`;

/** Post a decision to the order book, paid by the buyer's account. */
export async function postDecision(
  ob: OrderBook,
  profile: BuyerProfile,
  lot: LotState,
  action: DecisionAction,
  reason: string,
  by: DecisionMsg["by"],
  decided?: DecidedSet,
) {
  const buyer = buyerAccountId(profile.role);
  const msg: DecisionMsg = {
    type: "decision",
    buyer,
    buyerName: profile.name,
    tokenId: lot.listing.tokenId,
    serial: lot.listing.serial,
    action,
    reason: reason.slice(0, 240),
    by,
    markdown: lot.price?.markdown ?? null,
    priceHbar: lot.price?.priceHbar ?? null,
    simTime: ob.clock ? new Date(simNow(ob.clock)).toISOString() : new Date().toISOString(),
  };
  decided?.add(decidedKey(buyer, lot, msg.markdown));
  lot.decisions.set(buyer, { ...msg, seq: 0 }); // visible locally before the mirror node catches up
  const client = clientFor(profile.role);
  try {
    await postMessage(client, msg);
  } finally {
    client.close();
  }
  return msg;
}

// ---------- Custom Agent Kit plugin: settle_lot and pass_lot ----------

interface ToolDeps {
  ob: OrderBook;
  profile: BuyerProfile;
  decided: DecidedSet;
  log: Log;
}

const settleParams = z.object({
  serial: z.number().int().describe("Serial number of the lot NFT to buy"),
  reason: z.string().describe("One line for the audit trail, e.g. 'Bought 6 dozen eggs at 50% off: 2 days left, 12 min away'"),
});

class SettleLotTool extends BaseTool<z.infer<typeof settleParams>, z.infer<typeof settleParams>> {
  method = "settle_lot";
  name = "Settle Lot";
  description =
    "Buy a whole lot at the store's posted price in one atomic Hedera transfer: HBAR from the buyer " +
    "(97% to the store, 3% platform fee to MarkDown Marketplace) and the lot NFT to the buyer. " +
    "Every buyer limit is re-checked first. Lots above the approval threshold are sent to a human instead of paid.";
  parameters = settleParams;
  constructor(private deps: ToolDeps) {
    super();
  }
  async normalizeParams(params: z.infer<typeof settleParams>) {
    return settleParams.parse(params);
  }
  async shouldSecondaryAction() {
    return false;
  }
  async coreAction({ serial, reason }: z.infer<typeof settleParams>) {
    const { ob, profile, decided, log } = this.deps;
    const lot = [...ob.lots.values()].find((l) => l.listing.serial === serial);
    if (!lot) return { raw: { status: "ERROR", error: "unknown lot" }, humanMessage: `No lot #${serial} in this session.` };

    if (lot.sold && lot.sold.buyer !== buyerAccountId(profile.role)) {
      const why = `Lost the lot: ${lot.sold.buyerName} bought it first for ${lot.sold.priceHbar} ℏ`;
      await postDecision(ob, profile, lot, "failed", why, "rules", decided);
      log(`${profile.name}: #${serial} ${why}`);
      return { raw: { status: "LOST", error: why }, humanMessage: why };
    }
    const check = checkLimits(ob, lot, limitsFor(ob, profile));
    if (!check.ok && check.reason.startsWith("needs approval")) {
      await postDecision(ob, profile, lot, "needs_approval", `${reason} (${check.reason})`, "agent", decided);
      log(`${profile.name}: #${serial} sent for human approval: ${reason}`);
      return { raw: { status: "PENDING_APPROVAL" }, humanMessage: `Lot #${serial} is waiting for human approval.` };
    }
    if (!check.ok) {
      await postDecision(ob, profile, lot, "skip", `Blocked by guardrail: ${check.reason}`, "rules", decided);
      log(`${profile.name}: #${serial} blocked by guardrail: ${check.reason}`);
      return { raw: { status: "BLOCKED", error: check.reason }, humanMessage: `Blocked by guardrail: ${check.reason}` };
    }
    try {
      const s = await settleLot(ob, profile, lot);
      await postDecision(ob, profile, lot, "buy", reason, "agent", decided);
      log(`${profile.name}: BOUGHT #${serial} for ${s.priceHbar} ℏ (fee ${s.feeHbar} ℏ): ${reason}  ${hashscanTx(s.txId)}`);
      return { raw: { status: "SUCCESS", txId: s.txId }, humanMessage: `Bought lot #${serial} for ${s.priceHbar} ℏ. Transaction ${s.txId}.` };
    } catch (err) {
      let msg = err instanceof Error ? err.message : String(err);
      // Two buyers went for the same lot: the store co-signs only one, the chain settles only one.
      let why: string;
      if (lot.sold && lot.sold.buyer !== buyerAccountId(profile.role)) why = `Lost the lot: ${lot.sold.buyerName} bought it first`;
      else if (msg.includes("INSUFFICIENT_ACCOUNT_BALANCE") || msg.includes("INSUFFICIENT_PAYER_BALANCE"))
        why = "Payment failed: not enough HBAR in the buyer account (nothing was transferred)";
      else why = `Purchase failed: ${msg}`;
      msg = why;
      await postDecision(ob, profile, lot, "failed", why, "rules", decided);
      log(`${profile.name}: #${serial} purchase failed: ${msg}`);
      return { raw: { status: "ERROR", error: msg }, humanMessage: `Purchase failed: ${msg}` };
    }
  }
}

const passParams = z.object({
  serial: z.number().int().describe("Serial number of the lot NFT"),
  action: z.enum(["wait", "skip"]).describe("wait = maybe buy at a later markdown; skip = not buying this lot"),
  reason: z.string().describe("One line for the audit trail, e.g. 'Waiting: 70% off in 25s, still 1 day left'"),
});

class PassLotTool extends BaseTool<z.infer<typeof passParams>, z.infer<typeof passParams>> {
  method = "pass_lot";
  name = "Pass On Lot";
  description = "Record a decision not to buy a lot right now (wait for a lower price, or skip it), with the reason.";
  parameters = passParams;
  constructor(private deps: ToolDeps) {
    super();
  }
  async normalizeParams(params: z.infer<typeof passParams>) {
    return passParams.parse(params);
  }
  async shouldSecondaryAction() {
    return false;
  }
  async coreAction({ serial, action, reason }: z.infer<typeof passParams>) {
    const { ob, profile, decided, log } = this.deps;
    const lot = [...ob.lots.values()].find((l) => l.listing.serial === serial);
    if (!lot) return { raw: { status: "ERROR", error: "unknown lot" }, humanMessage: `No lot #${serial} in this session.` };
    await postDecision(ob, profile, lot, action, reason, "agent", decided);
    log(`${profile.name}: ${action.toUpperCase()} #${serial}: ${reason}`);
    return { raw: { status: "SUCCESS" }, humanMessage: `Recorded: ${action} on lot #${serial}.` };
  }
}

export function buyerPlugin(deps: ToolDeps): Plugin {
  return {
    name: "markdown-marketplace-buyer",
    description: "Buy short-dated dairy lots on the MarkDown Marketplace order book",
    tools: () => [new SettleLotTool(deps), new PassLotTool(deps)],
  };
}

// ---------- Paid data (x402) ----------

/** Demand summaries bought this session, keyed buyer|session|item. A failed purchase is not retried. */
const g = globalThis as unknown as { __demand?: Map<string, string | null> };
const demandBought = (g.__demand ??= new Map());

/** The demand summary for each item, buying it over x402 the first time this session. */
async function demandFor(ob: OrderBook, profile: BuyerProfile, items: string[], log: Log): Promise<Map<string, string | null>> {
  const buyer = buyerAccountId(profile.role);
  const out = new Map<string, string | null>();
  for (const item of items) {
    const key = `${buyer}|${ob.clockSeq}|${item.toLowerCase()}`;
    if (!demandBought.has(key)) {
      try {
        const paid = await buyDemandSignal(profile, item);
        demandBought.set(key, paid.signal.summary);
        const msg: DataPurchaseMsg = {
          type: "data",
          buyer,
          buyerName: profile.name,
          item,
          priceHbar: paid.priceHbar,
          paymentTxId: paid.txId,
          summary: paid.signal.summary.slice(0, 400),
          simTime: new Date(simNow(ob.clock!)).toISOString(),
        };
        const client = clientFor(profile.role);
        try {
          await postMessage(client, msg);
        } finally {
          client.close();
        }
        log(`${profile.name}: paid ${paid.priceHbar} ℏ (x402) for demand data on ${item}: ${hashscanTx(paid.txId)}`);
      } catch (err) {
        demandBought.set(key, null);
        log(`${profile.name}: demand data for ${item} unavailable, deciding without it (${(err as Error).message.slice(0, 160)})`);
      }
    }
    out.set(item, demandBought.get(key) ?? null);
  }
  return out;
}

// ---------- The agent run ----------

/** What the agent is told about one lot it may buy. */
function describeLot(ob: OrderBook, lot: LotState, limits: ReturnType<typeof limitsFor>, needsApproval: boolean, demand: string | null) {
  const clock = ob.clock!;
  const now = simNow(clock);
  const p = priceLot(lot.listing, now);
  const nextMidnight = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  const secondsToNext = Math.round((nextMidnight - now) / clock.speed / 1000);
  const nextDays = p.daysLeft - 1;
  const nextMarkdown = markdownFor(nextDays);
  const nextPriceUsd = nextMarkdown === null ? null : Math.round(p.retailUsd * (1 - nextMarkdown) * 100) / 100;
  const ratio = lot.price!.priceHbar! / p.priceUsd!;
  const nextHbar = nextPriceUsd === null ? null : Math.round(nextPriceUsd * ratio * 100) / 100;
  // Other buyers' shopping lists are visible on the topic (their limits); their other limits stay private here.
  const rivals = BUYERS.map((b) => limitsFor(ob, b)).filter((l) => l.buyer !== limits.buyer && wantsLot(l, lot.listing.item)).length;
  return {
    serial: lot.listing.serial,
    lot: lotTitle(lot.listing),
    codeDate: lot.listing.codeDate,
    daysLeft: p.daysLeft,
    markdownNow: `${Math.round(p.markdown! * 100)}% off`,
    priceNowHbar: lot.price!.priceHbar,
    unitPriceUsdNow: Math.round((p.priceUsd! / lot.listing.units) * 100) / 100,
    needsHumanApprovalAtThisPrice: needsApproval,
    nextMarkdown:
      nextMarkdown === null
        ? `none: the lot expires in ${secondsToNext}s and can no longer be bought`
        : `${Math.round(nextMarkdown * 100)}% off (~${nextHbar} ℏ) in ${secondsToNext}s` +
          (nextDays < limits.minDaysLeft ? ", but that is below your minimum days left, so you could not buy it then" : ""),
    otherBuyersWantingThisItem: rivals,
    pastDemandPaidData: demand ?? "not available",
  };
}

/**
 * One decision pass for one buyer: rule-skips for lots that fail limits, then one LLM run over the
 * lots it may buy that it has not decided on at their current markdown.
 */
export async function runBuyerAgent(ob: OrderBook, profile: BuyerProfile, decided: DecidedSet, log: Log = console.log) {
  if (!ob.clock) return;
  const limits = limitsFor(ob, profile);
  const buyer = limits.buyer;

  const candidates: { lot: LotState; needsApproval: boolean }[] = [];
  for (const lot of ob.lots.values()) {
    if (lot.sold || !lot.price || lot.price.markdown === null || !wantsLot(limits, lot.listing.item)) continue;
    // Past its code date by the clock, even if the store hasn't posted the expiry yet: nothing to decide.
    if (priceLot(lot.listing, simNow(ob.clock)).markdown === null) continue;
    const key = decidedKey(buyer, lot, lot.price.markdown);
    const last = lot.decisions.get(buyer);
    if (decided.has(key) || (last && last.markdown === lot.price.markdown)) continue; // already decided at this price

    const check = checkLimits(ob, lot, limits);
    if (check.ok) candidates.push({ lot, needsApproval: false });
    else if (check.reason.startsWith("needs approval")) candidates.push({ lot, needsApproval: true });
    else if (!check.reason.includes("not posted the current price")) {
      await postDecision(ob, profile, lot, "skip", check.reason, "rules", decided);
      log(`${profile.name}: SKIP #${lot.listing.serial} (rules): ${check.reason}`);
    }
  }
  if (candidates.length === 0) return;

  const client: Client = clientFor(profile.role);
  try {
    const deps: ToolDeps = { ob, profile, decided, log };
    const toolkit = new HederaAIToolkit({
      client,
      configuration: {
        plugins: [buyerPlugin(deps)],
        tools: ["settle_lot", "pass_lot"],
        context: { mode: AgentMode.AUTONOMOUS, accountId: buyer },
      },
    });
    const demand = await demandFor(ob, profile, [...new Set(candidates.map((c) => c.lot.listing.item))], log);
    const spent = ob.spentHbar(buyer);
    const facts = {
      buyer: profile.name,
      driveMinutesToStore: limits.driveMinutes,
      fulfillment: limits.fulfillment,
      budgetLeftHbar: Math.round((limits.budgetHbar - spent) * 100) / 100,
      autoBuyLimitHbar: limits.approvalAboveHbar,
      lots: candidates.map((c) => describeLot(ob, c.lot, limits, c.needsApproval, demand.get(c.lot.listing.item) ?? null)),
    };

    const result = await generateText({
      model: wrapLanguageModel({ model: anthropic(AGENT_MODEL), middleware: toolkit.middleware() }),
      tools: toolkit.getTools(),
      stopWhen: stepCountIs(candidates.length + 2),
      system:
        `You are the purchasing agent for ${profile.name}, buying short-dated milk and eggs on Hedera testnet. ` +
        "Every lot below already passes the buyer's limits. Prices fall each store day (a descending-price " +
        "auction): full price, then 25%, 50% and 70% off on the last day, then the lot expires. Waiting gets a " +
        "lower price but risks another buyer taking the lot or the lot expiring. Get the shopping list as cheaply " +
        "as possible without losing lots you need. pastDemandPaidData (bought over x402) shows how earlier lots of " +
        "the same item sold: if most sold before the deeper markdowns, waiting is riskier. A lot marked needsHumanApprovalAtThisPrice will be sent to a " +
        "person rather than paid; you may request that now or wait for a cheaper price that you can buy alone. " +
        "Make exactly one tool call per lot: settle_lot to buy (or request approval), or pass_lot to wait or skip. " +
        "Each reason is one plain line under 110 characters that a store manager understands, with the numbers " +
        "that drove it, e.g. 'Bought 2 gal whole milk at 70% off: last day, 12 min away'.",
      prompt: JSON.stringify(facts, null, 2),
    });

    // Any lot the agent left without a decision gets an explicit wait, so the trail has no gaps.
    for (const c of candidates) {
      if (!decided.has(decidedKey(buyer, c.lot, c.lot.price!.markdown))) {
        await postDecision(ob, profile, c.lot, "wait", "No decision from the agent this round", "rules", decided);
      }
    }
    log(`${profile.name} agent: ${result.text.trim().split("\n")[0] || "(done)"}  [${result.totalUsage.inputTokens} in / ${result.totalUsage.outputTokens} out tokens]`);
  } finally {
    client.close();
  }
}
