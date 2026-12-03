/**
 * Milestone 1 chain proof, straight SDK (no agent yet). On testnet:
 *   1. Transfer HBAR buyer -> store
 *   2. Create a lot token (store is treasury; memo carries lot metadata)
 *   3. Create an HCS topic
 *   4. Post a listing message to the topic
 *   5. Atomic settle preview: HBAR buyer -> store and lot token store -> buyer in ONE transaction
 *   6. Read the topic back from the mirror node
 *
 * Run: npm run chain-proof
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import {
  Hbar,
  TokenCreateTransaction,
  TokenSupplyType,
  TokenType,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { HASHSCAN, account, hashscanTx, operatorClient, readTopicMessages } from "../src/lib/hedera";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const client = operatorClient();
  const operator = account("HEDERA");
  const store = account("STORE");
  const buyer = account("BUYER");

  try {
    // 1. Plain HBAR transfer, signed by the buyer (operator pays the fee).
    const transfer = await (
      await new TransferTransaction()
        .addHbarTransfer(buyer.id, new Hbar(-1))
        .addHbarTransfer(store.id, new Hbar(1))
        .setTransactionMemo("chain proof: hbar transfer")
        .freezeWith(client)
        .sign(buyer.key)
    ).execute(client);
    await transfer.getReceipt(client);
    console.log(`1. HBAR transfer 1 ℏ buyer -> store   ${hashscanTx(transfer.transactionId.toString())}`);

    // 2. Lot token: one token per lot, units = supply, store is treasury.
    const lot = { item: "Whole Milk", pack: "1 gal", units: 12, cost: 2.89, code: "2026-12-06" };
    const tokenTx = await (
      await new TokenCreateTransaction()
        .setTokenName(`${lot.item} ${lot.pack} exp ${lot.code}`)
        .setTokenSymbol("LOT")
        .setTokenType(TokenType.FungibleCommon)
        .setDecimals(0)
        .setInitialSupply(lot.units)
        .setSupplyType(TokenSupplyType.Finite)
        .setMaxSupply(lot.units)
        .setTreasuryAccountId(store.id)
        .setTokenMemo(JSON.stringify(lot)) // memo max 100 bytes
        .freezeWith(client)
        .sign(store.key)
    ).execute(client);
    const tokenId = (await tokenTx.getReceipt(client)).tokenId!;
    console.log(`2. Lot token ${tokenId} (${lot.units} units)   ${HASHSCAN}/token/${tokenId}`);

    // 3. Topic: the order book. Only the operator (our agents) may post.
    const topicTx = await new TopicCreateTransaction()
      .setTopicMemo("MarkDown Marketplace order book (chain proof)")
      .setSubmitKey(operator.key.publicKey)
      .execute(client);
    const topicId = (await topicTx.getReceipt(client)).topicId!;
    console.log(`3. Topic ${topicId}   ${HASHSCAN}/topic/${topicId}`);

    // 4. Listing message.
    const listing = { type: "listing", tokenId: tokenId.toString(), ...lot, priceHbar: 2 };
    const msgTx = await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(JSON.stringify(listing))
      .execute(client);
    const seq = (await msgTx.getReceipt(client)).topicSequenceNumber;
    console.log(`4. Posted listing, sequence #${seq}`);

    // 5. Atomic settlement preview: both legs succeed or neither does. Buyer auto-associates the token.
    const qty = 2;
    const settle = await (
      await (
        await new TransferTransaction()
          .addHbarTransfer(buyer.id, new Hbar(-listing.priceHbar * qty))
          .addHbarTransfer(store.id, new Hbar(listing.priceHbar * qty))
          .addTokenTransfer(tokenId, store.id, -qty)
          .addTokenTransfer(tokenId, buyer.id, qty)
          .setTransactionMemo(`settle ${tokenId} x${qty}`)
          .freezeWith(client)
          .sign(buyer.key)
      ).sign(store.key)
    ).execute(client);
    await settle.getReceipt(client);
    const settleId = settle.transactionId.toString();
    console.log(`5. Atomic settle: ${qty} units for ${listing.priceHbar * qty} ℏ   ${hashscanTx(settleId)}`);

    await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(JSON.stringify({ type: "settlement", tokenId: tokenId.toString(), qty, txId: settleId }))
      .execute(client)
      .then((tx) => tx.getReceipt(client));

    // 6. Read back from the mirror node (it lags consensus by a few seconds).
    let messages: Awaited<ReturnType<typeof readTopicMessages>> = [];
    for (let i = 0; i < 15 && messages.length < 2; i++) {
      await sleep(2000);
      messages = await readTopicMessages(topicId.toString());
    }
    if (messages.length < 2) throw new Error(`Mirror node returned ${messages.length}/2 messages after 30s`);
    console.log("6. Read back from mirror node:");
    for (const m of messages) console.log(`   #${m.sequenceNumber} ${m.text}`);

    console.log("\nChain proof passed.");
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
