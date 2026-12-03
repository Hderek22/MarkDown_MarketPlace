/**
 * One-time setup: create the store and buyer TESTNET accounts from the operator account.
 *
 * - Generates an ECDSA key per account, creates and funds the account.
 * - Unlimited automatic token associations, so lot tokens can be received without an associate step.
 * - Writes the new IDs and keys into .env.local. Private keys are never printed.
 * - Skips any role whose account ID in .env.local is already real (safe to re-run).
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
  PrivateKey,
} from "@hiero-ledger/sdk";

const ENV_PATH = ".env.local";
config({ path: ENV_PATH, quiet: true });

const ROLES = [
  { prefix: "STORE", label: "Store (seller)", hbar: 20 },
  { prefix: "BUYER", label: "Buyer (restaurant)", hbar: 100 },
] as const;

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
    if (todo.length === 0) {
      console.log("Store and buyer accounts already set in .env.local. Nothing to do.");
      return;
    }

    const balance = await hbarBalance(HEDERA_ACCOUNT_ID);
    const needed = todo.reduce((sum, r) => sum + r.hbar, 0) + 5; // + fees headroom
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
      envText = setEnvLine(envText, `${role.prefix}_ACCOUNT_ID`, accountId);
      envText = setEnvLine(envText, `${role.prefix}_PRIVATE_KEY`, key.toStringRaw().replace(/^(?!0x)/, "0x"));
      writeFileSync(ENV_PATH, envText); // save after each account so a later failure loses nothing

      console.log(
        `${role.label}: ${accountId} funded with ${role.hbar} HBAR  ` +
          `https://hashscan.io/testnet/account/${accountId}`,
      );
    }

    console.log(`Saved IDs and keys to ${ENV_PATH} (keys not printed).`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
