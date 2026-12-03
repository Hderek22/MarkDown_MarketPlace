/**
 * Milestone 1 agent proof: a Claude store agent lists one lot by calling an Agent Kit tool.
 *
 * - The agent runs AS the store account (it signs and pays fees), so the store is the token's
 *   treasury without the operator needing the store's key.
 * - Only create_fungible_token_tool is loaded, so the agent can't do anything else.
 * - Done check: the agent-created token is visible on HashScan.
 *
 * Run: npm run agent-proof
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { anthropic } from "@ai-sdk/anthropic";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { coreTokenPlugin } from "@hashgraph/hedera-agent-kit/plugins";
import { HederaAIToolkit } from "@hashgraph/hedera-agent-kit-ai-sdk";
import { Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { generateText, stepCountIs, wrapLanguageModel } from "ai";
import { HASHSCAN, account, clientFor, mirrorGet, operatorClient } from "../src/lib/hedera";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MODEL = "claude-sonnet-5-5";
const STORE_MIN_HBAR = 30; // token creates are paid by the store now; keep it topped up
const STORE_TOP_UP_HBAR = 50;

async function topUpStore() {
  const store = account("STORE");
  const body = await mirrorGet<{ balance: { balance: number } }>(`/accounts/${store.id}`);
  const hbar = body.balance.balance / 1e8;
  if (hbar >= STORE_MIN_HBAR) return;

  const op = operatorClient();
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(account("HEDERA").id, new Hbar(-STORE_TOP_UP_HBAR))
      .addHbarTransfer(store.id, new Hbar(STORE_TOP_UP_HBAR))
      .setTransactionMemo("top up store for agent fees")
      .execute(op);
    await tx.getReceipt(op);
    console.log(`Topped up store from ${hbar} ℏ with ${STORE_TOP_UP_HBAR} ℏ`);
  } finally {
    op.close();
  }
}

async function main() {
  await topUpStore();

  const store = account("STORE");
  const client = clientFor("STORE");

  try {
    const toolkit = new HederaAIToolkit({
      client,
      configuration: {
        plugins: [coreTokenPlugin],
        tools: ["create_fungible_token_tool"],
        context: { mode: AgentMode.AUTONOMOUS, accountId: store.id.toString() },
      },
    });

    const lot = { item: "Large Eggs", pack: "1 dozen", units: 18, cost: 1.95, codeDate: "2026-12-07" };

    const result = await generateText({
      model: wrapLanguageModel({ model: anthropic(MODEL), middleware: toolkit.middleware() }),
      tools: toolkit.getTools(),
      stopWhen: stepCountIs(4),
      system:
        "You are the store agent for a grocery dairy department on Hedera testnet. " +
        "List each short-dated lot as a fungible token: whole units (0 decimals), finite supply, " +
        "initial and max supply equal to the unit count, treasury is the store account. " +
        "Token name: '<item> <pack> exp <code date>'. Symbol: 'LOT'. " +
        "After the tool call, reply with one line giving the token ID.",
      prompt: `List this lot: ${JSON.stringify(lot)}`,
    });

    for (const step of result.steps) {
      for (const call of step.toolCalls) console.log(`Tool call: ${call.toolName} ${JSON.stringify(call.input)}`);
      for (const res of step.toolResults) console.log(`Tool result: ${JSON.stringify(res.output)}`);
    }
    console.log(`Agent: ${result.text}`);

    // Verify on chain rather than trusting the agent's words: newest token the store holds.
    // The mirror node lags consensus by a few seconds, so poll.
    let latest: { token_id: string; name: string } | undefined;
    for (let i = 0; i < 10 && !latest?.name.includes(lot.item); i++) {
      await sleep(2000);
      const body = await mirrorGet<{ tokens: { token_id: string; name: string }[] }>(
        `/tokens?account.id=${store.id}&order=desc&limit=1`,
      );
      latest = body.tokens[0];
    }
    if (!latest?.name.includes(lot.item)) {
      throw new Error("No agent-created token found for the store on the mirror node yet");
    }
    console.log(`\nAgent-created token ${latest.token_id} "${latest.name}"  ${HASHSCAN}/token/${latest.token_id}`);
    console.log(`Usage: ${result.totalUsage.inputTokens} in / ${result.totalUsage.outputTokens} out tokens`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
