/**
 * One-time setup on TESTNET, from the operator account:
 * - Creates the store, buyer (restaurant, large family) and MarkDown Marketplace (fee) accounts.
 * - Creates the order-book HCS topic (ORDERBOOK_TOPIC_ID): any of those accounts may post; operator is admin.
 *   When a new posting account is added later, the topic's submit key is updated to include it.
 * - Creates the "MarkDown Lots" NFT collection (LOTS_TOKEN_ID): one NFT per lot, store is treasury
 *   and supply key, so the store agent mints. Created once (~20 HBAR, operator pays), minting is cheap.
 *
 * - Generates an ECDSA key per account, creates and funds the account.
 * - Unlimited automatic token associations, so lot tokens can be received without an associate step.
 * - Writes the new IDs and keys into .env.local. Private keys are never printed.
 * - Skips any role or topic already set in .env.local (safe to re-run).
 *
 * Run: npx tsx scripts/setup-accounts.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  KeyList,
  PrivateKey,
  TokenCreateTransaction,
  TokenSupplyType,
  TokenType,
  TopicCreateTransaction,
  TopicUpdateTransaction,
} from "@hiero-ledger/sdk";

const ENV_PATH = ".env.local";
config({ path: ENV_PATH, quiet: true });

const ROLES = [
  { prefix: "STORE", label: "Store (seller)", hbar: 20 },
  { prefix: "BUYER", label: "Buyer (restaurant)", hbar: 100 },
  { prefix: "MARKET", label: "MarkDown Marketplace (3% fee)", hbar: 10 },
  { prefix: "FAMILY", label: "Buyer (large family)", hbar: 50 },
] as const;

// Roles allowed to post to the order-book topic.
const TOPIC_POSTERS: readonly string[] = ["STORE", "BUYER", "MARKET", "FAMILY"];

const ACCOUNT_ID_RE = /^0\.0\.\d+$/;
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";

async function hbarBalance(accountId: string): Promise<number> {
  const res = await fetch(`${MIRROR}/accounts/${accountId}`);
  if (!res.ok) throw new Error(`Mirror node lookup for ${accountId} failed: HTTP ${res.status}`);
  const body = (await res.json()) as { balance: { balance: number } };
  return body.balance.balance / 1e8; // tinybars -> HBAR
}

function operatorKey(raw: string, type: string | undefined): PrivateKey {
  return type?.toUpperCase() === "ED25519"
    ? PrivateKey.fromStringED25519(raw)
    : PrivateKey.fromStringECDSA(raw);
}

function setEnvLine(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}=.*$`, "m");
  return re.test(text) ? text.replace(re, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
}

async function main() {
  const { HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY, HEDERA_KEY_TYPE } = process.env;
  if (!HEDERA_ACCOUNT_ID || !HEDERA_PRIVATE_KEY) {
    throw new Error("HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY must be set in .env.local");
  }

  // Testnet only, never mainnet.
  const client = Client.forTestnet().setOperator(
    AccountId.fromString(HEDERA_ACCOUNT_ID),
    operatorKey(HEDERA_PRIVATE_KEY, HEDERA_KEY_TYPE),
  );

  try {
    const todo = ROLES.filter((r) => !ACCOUNT_ID_RE.test(process.env[`${r.prefix}_ACCOUNT_ID`] ?? ""));
    const needTopic = !ACCOUNT_ID_RE.test(process.env.ORDERBOOK_TOPIC_ID ?? "");
    const needCollection = !ACCOUNT_ID_RE.test(process.env.LOTS_TOKEN_ID ?? "");
    if (todo.length === 0 && !needTopic && !needCollection) {
      console.log("Accounts, order-book topic and lots collection already set in .env.local. Nothing to do.");
      return;
    }

    const balance = await hbarBalance(HEDERA_ACCOUNT_ID);
    const needed = todo.reduce((sum, r) => sum + r.hbar, 0) + (needCollection ? 25 : 0) + 5; // + fees headroom
    console.log(`Operator ${HEDERA_ACCOUNT_ID} balance: ${balance} HBAR`);
    if (balance < needed) {
      throw new Error(`Need at least ${needed} HBAR. Top up at portal.hedera.com (testnet faucet).`);
    }

    let envText = readFileSync(ENV_PATH, "utf8");

    for (const role of todo) {
      const key = PrivateKey.generateECDSA();
      const receipt = await (
        await new AccountCreateTransaction()
          .setECDSAKeyWithAlias(key)
          .setInitialBalance(new Hbar(role.hbar))
          .setMaxAutomaticTokenAssociations(-1)
          .setAccountMemo(`MarkDown Marketplace ${role.label}`)
          .execute(client)
      ).getReceipt(client);

      const accountId = receipt.accountId!.toString();
      process.env[`${role.prefix}_PRIVATE_KEY`] = key.toStringRaw(); // for the topic step below
      envText = setEnvLine(envText, `${role.prefix}_ACCOUNT_ID`, accountId);
      envText = setEnvLine(envText, `${role.prefix}_PRIVATE_KEY`, key.toStringRaw().replace(/^(?!0x)/, "0x"));
      writeFileSync(ENV_PATH, envText); // save after each account so a later failure loses nothing

      console.log(
        `${role.label}: ${accountId} funded with ${role.hbar} HBAR  ` +
          `https://hashscan.io/testnet/account/${accountId}`,
      );
    }

    const posters = new KeyList(
      TOPIC_POSTERS.map((p) => PrivateKey.fromStringECDSA(process.env[`${p}_PRIVATE_KEY`]!).publicKey),
      1, // any one of them may post
    );

    if (!needTopic && todo.some((r) => TOPIC_POSTERS.includes(r.prefix))) {
      // A new posting account: replace the submit key (operator is the topic admin, and pays).
      await (
        await new TopicUpdateTransaction().setTopicId(process.env.ORDERBOOK_TOPIC_ID!).setSubmitKey(posters).execute(client)
      ).getReceipt(client);
      console.log(`Order-book topic ${process.env.ORDERBOOK_TOPIC_ID}: submit key now allows ${TOPIC_POSTERS.join(", ")}`);
    }

    if (needTopic) {
      const topicId = (
        await (
          await new TopicCreateTransaction()
            .setTopicMemo("MarkDown Marketplace order book")
            .setAdminKey(client.operatorPublicKey!)
            .setSubmitKey(posters)
            .execute(client)
        ).getReceipt(client)
      ).topicId!.toString();
      envText = setEnvLine(envText, "ORDERBOOK_TOPIC_ID", topicId);
      writeFileSync(ENV_PATH, envText);
      console.log(`Order-book topic: ${topicId}  https://hashscan.io/testnet/topic/${topicId}`);
    }

    if (needCollection) {
      const storeKey = PrivateKey.fromStringECDSA(process.env.STORE_PRIVATE_KEY!);
      const tokenId = (
        await (
          await (
            await new TokenCreateTransaction()
              .setTokenName("MarkDown Lots")
              .setTokenSymbol("MDLOT")
              .setTokenType(TokenType.NonFungibleUnique)
              .setSupplyType(TokenSupplyType.Infinite)
              .setTreasuryAccountId(process.env.STORE_ACCOUNT_ID!)
              .setSupplyKey(storeKey.publicKey)
              .setTokenMemo("One NFT per short-dated dairy lot")
              .freezeWith(client)
              .sign(storeKey) // treasury must sign; operator pays
          ).execute(client)
        ).getReceipt(client)
      ).tokenId!.toString();
      envText = setEnvLine(envText, "LOTS_TOKEN_ID", tokenId);
      writeFileSync(ENV_PATH, envText);
      console.log(`Lots NFT collection: ${tokenId}  https://hashscan.io/testnet/token/${tokenId}`);
    }

    console.log(`Saved to ${ENV_PATH} (keys not printed).`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
