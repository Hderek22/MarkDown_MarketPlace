/**
 * Store agent: turns scanned lots into listings.
 *
 * 1. A Claude agent, running as the store account, mints one NFT per lot with the Agent Kit's
 *    mint_non_fungible_token_tool (the only tool it has; at most 10 lots per call).
 * 2. Code checks each minted serial's metadata on the mirror node to map serial -> lot, so a lot is
 *    only listed if the chain shows exactly what was asked for.
 * 3. Code posts a clock message (new session), one listing per lot and its opening price to the topic.
 */
import { anthropic } from "@ai-sdk/anthropic";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { coreTokenPlugin } from "@hashgraph/hedera-agent-kit/plugins";
import { HederaAIToolkit } from "@hashgraph/hedera-agent-kit-ai-sdk";
import { generateText, stepCountIs, wrapLanguageModel } from "ai";
import { type SimClock, startClock, simNow } from "./clock";
import { account, clientFor, ensureBalance, mirrorGetFresh } from "./hedera";
import { type ListedLot, type LotInput, lotMetadata, lotTitle } from "./lots";
import { type ClockMsg, type ListingMsg, type OrderBook, type PriceMsg, postMessage } from "./orderbook";
import { daysLeft, markdownFor, priceLot, usdPerHbar, usdToTinybar } from "./pricing";

export const AGENT_MODEL = "claude-sonnet-5-5";
const MINT_BATCH = 10; // Hedera limit per mint transaction

export function lotsTokenId(): string {
  const id = process.env.LOTS_TOKEN_ID;
  if (!id) throw new Error("LOTS_TOKEN_ID is not set in .env.local (run npm run setup:accounts)");
  return id;
}

type Log = (line: string) => void;

const toNum = (v: unknown): number =>
  typeof v === "number" ? v : typeof v === "object" && v && "low" in v ? Number((v as { low: number }).low) : Number(v);

/** Ask the store agent to mint one NFT per lot. Returns lots with serials, verified on the mirror node. */
async function mintLots(lots: LotInput[], log: Log): Promise<ListedLot[]> {
  const tokenId = lotsTokenId();
  const client = clientFor("STORE");
  try {
    const toolkit = new HederaAIToolkit({
      client,
      configuration: {
        plugins: [coreTokenPlugin],
        tools: ["mint_non_fungible_token_tool"],
        context: { mode: AgentMode.AUTONOMOUS, accountId: account("STORE").id.toString() },
      },
    });

    const metas = lots.map(lotMetadata);
    const result = await generateText({
      model: wrapLanguageModel({ model: anthropic(AGENT_MODEL), middleware: toolkit.middleware() }),
      tools: toolkit.getTools(),
      stopWhen: stepCountIs(4),
      system:
        "You are the store agent for a grocery dairy department on Hedera testnet. Each short-dated lot " +
        `is one NFT in the collection ${tokenId}. Mint exactly one NFT per lot in a single tool call, ` +
        "passing each lot's metadata string unchanged as its URI, in the order given. Then reply in one line.",
      prompt: `Mint these ${lots.length} lots:\n${lots.map((l, i) => `${lotTitle(l)}: ${metas[i]}`).join("\n")}`,
    });

    const serials: number[] = [];
    for (const step of result.steps) {
      for (const r of step.toolResults) {
        const raw = (r.output as { raw?: { status?: string; serials?: unknown[]; transactionId?: string } }).raw;
        if (raw?.status === "SUCCESS" && raw.serials) serials.push(...raw.serials.map(toNum));
      }
    }
    const mintTxId =
      result.steps.flatMap((s) => s.toolResults).map((r) => (r.output as { raw?: { transactionId?: string } }).raw?.transactionId).find(Boolean) ?? "";
    log(`Store agent: ${result.text.trim()}`);
    if (serials.length !== lots.length) throw new Error(`Store agent minted ${serials.length} of ${lots.length} lots`);

    // Map serial -> lot by what is actually on chain.
    const listed: ListedLot[] = [];
    const unclaimed = new Map(metas.map((m, i) => [m, i]));
    for (const serial of serials) {
      const nft = await mirrorGetFresh<{ metadata: string }>(`/tokens/${tokenId}/nfts/${serial}`);
      const meta = Buffer.from(nft.metadata, "base64").toString("utf8");
      const i = unclaimed.get(meta);
      if (i === undefined) throw new Error(`Serial ${serial} has unexpected metadata "${meta}"`);
      unclaimed.delete(meta);
      listed.push({ ...lots[i], tokenId, serial, mintTxId });
    }
    return listed;
  } finally {
    client.close();
  }
}

export async function priceMessage(lot: ListedLot, clock: SimClock, rate?: number): Promise<PriceMsg> {
  const now = simNow(clock);
  const p = priceLot(lot, now);
  const usdHbar = rate ?? (await usdPerHbar());
  return {
    type: "price",
    tokenId: lot.tokenId,
    serial: lot.serial,
    simTime: new Date(now).toISOString(),
    daysLeft: p.daysLeft,
    markdown: p.markdown,
    priceUsd: p.priceUsd,
    priceHbar: p.priceUsd === null ? null : Math.round(Number(usdToTinybar(p.priceUsd, usdHbar)) / 1e6) / 100,
    usdPerHbar: usdHbar,
  };
}

/**
 * Post a new price for every lot whose days-left changed since its last posted price
 * (25% -> 50% -> 70% off -> expired). Deterministic: the markdown curve decides, not the LLM.
 * `posted` remembers what this process already posted, so mirror-node lag can't cause duplicates.
 * Returns the messages posted.
 */
export async function postPriceDrops(ob: OrderBook, posted: Map<string, number>, log: Log = console.log) {
  await ob.sync();
  if (!ob.clock) return [];
  const clock = ob.clock;
  const now = simNow(clock);
  const due = [...ob.lots.entries()].filter(([key, lot]) => {
    const last = posted.get(key) ?? lot.price?.daysLeft;
    if (last === undefined) return true;
    // Post only when the markdown tier changes (or the lot expires), not on every day boundary.
    return last > 0 && markdownFor(daysLeft(lot.listing.codeDate, now)) !== markdownFor(last);
  });
  if (due.length === 0) return [];

  const rate = await usdPerHbar();
  const client = clientFor("STORE");
  try {
    return await Promise.all(
      due.map(async ([key, lot]) => {
        const price = await priceMessage(lot.listing, clock, rate);
        posted.set(key, price.daysLeft);
        await postMessage(client, price);
        log(
          `${price.simTime.slice(0, 16).replace("T", " ")} #${lot.listing.serial} ${lotTitle(lot.listing)}: ` +
            (price.markdown === null
              ? "expired, off sale"
              : `${price.daysLeft} day${price.daysLeft === 1 ? "" : "s"} left, ${Math.round(price.markdown * 100)}% off = ${price.priceHbar} ℏ`),
        );
        return price;
      }),
    );
  } finally {
    client.close();
  }
}

/** Full scan-to-listing: start a new session, mint, list and post opening prices. */
export async function listScan(lots: LotInput[], scanDate: string, log: Log = console.log) {
  const topped = await ensureBalance("STORE", 15, 30);
  if (topped) log(`Topped up store with ${topped} HBAR for fees`);

  // Never list what is already past its code date.
  const scanStart = startClock(scanDate).simStartMs;
  const sellable = lots.filter((l) => {
    const ok = daysLeft(l.codeDate, scanStart) > 0;
    if (!ok) log(`Skipped ${lotTitle(l)}: code date ${l.codeDate} has passed`);
    return ok;
  });
  if (sellable.length === 0) throw new Error("No sellable lots in this scan");

  const listed: ListedLot[] = [];
  for (let i = 0; i < sellable.length; i += MINT_BATCH) {
    listed.push(...(await mintLots(sellable.slice(i, i + MINT_BATCH), log)));
  }

  const store = account("STORE").id.toString();
  const rate = await usdPerHbar();
  const client = clientFor("STORE");
  try {
    // Start the clock after minting so the demo's 2 minutes aren't spent waiting on the agent.
    const clock = startClock(scanDate);
    const clockMsg: ClockMsg = { type: "clock", scanDate, ...clock };
    await postMessage(client, clockMsg);
    log(`Session started: sim ${scanDate} 07:00, 1 day = ${Math.round(86_400_000 / clock.speed / 1000)}s`);

    // Lots in parallel (each lot's listing before its price), so listing takes seconds, not a sim day.
    await Promise.all(
      listed.map(async (lot) => {
        const listing: ListingMsg = { type: "listing", store, ...lot };
        await postMessage(client, listing);
        const price = await priceMessage(lot, clock, rate);
        await postMessage(client, price);
        log(
          `Listed #${lot.serial} ${lotTitle(lot)} exp ${lot.codeDate}: ` +
            (price.markdown === null ? "expired" : `${Math.round(price.markdown * 100)}% off $${price.priceUsd} = ${price.priceHbar} ℏ`),
        );
      }),
    );
    return { clock, listed };
  } finally {
    client.close();
  }
}
