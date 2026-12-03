/**
 * Shared Hedera helpers: testnet client, account keys from env, mirror node reads.
 * Env is read lazily so scripts can load .env.local first (Next.js loads it on its own).
 * Testnet only, never mainnet.
 */
import { AccountId, Client, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";

export const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
export const HASHSCAN = "https://hashscan.io/testnet";

export type Role = "HEDERA" | "STORE" | "BUYER" | "FAMILY" | "MARKET";

export interface Account {
  id: AccountId;
  key: PrivateKey;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local`);
  return value;
}

/** Account ID and private key for a role. HEDERA is the operator that pays fees. */
/** Just the account ID (no private key needed), e.g. the fee account the server only pays into. */
export function accountId(role: Role): AccountId {
  return AccountId.fromString(requireEnv(`${role}_ACCOUNT_ID`));
}

export function account(role: Role): Account {
  const raw = requireEnv(`${role}_PRIVATE_KEY`);
  // The operator's key type comes from HEDERA_KEY_TYPE; store and buyer keys are always ECDSA (setup script).
  const ed25519 = role === "HEDERA" && process.env.HEDERA_KEY_TYPE?.toUpperCase() === "ED25519";
  return {
    id: AccountId.fromString(requireEnv(`${role}_ACCOUNT_ID`)),
    key: ed25519 ? PrivateKey.fromStringED25519(raw) : PrivateKey.fromStringECDSA(raw),
  };
}

/** Testnet client that signs and pays as the given role. Call client.close() when done. */
export function clientFor(role: Role): Client {
  const acct = account(role);
  // The SDK's default cap (2 HBAR) is below the cost of a batch NFT mint (~0.4 HBAR per NFT).
  return Client.forTestnet().setOperator(acct.id, acct.key).setDefaultMaxTransactionFee(new Hbar(20));
}

/** Testnet client with the operator paying fees. Call client.close() when done. */
export function operatorClient(): Client {
  return clientFor("HEDERA");
}

export async function mirrorGet<T>(path: string): Promise<T> {
  const res = await fetch(`${MIRROR}${path}`);
  if (!res.ok) throw new Error(`Mirror node ${path} failed: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Like mirrorGet, but for something just written on chain: the mirror node lags consensus by a few
 * seconds, so retry on 404 for up to ~20 seconds.
 */
export async function mirrorGetFresh<T>(path: string, tries = 10): Promise<T> {
  for (let i = 1; ; i++) {
    const res = await fetch(`${MIRROR}${path}`);
    if (res.ok) return (await res.json()) as T;
    if (res.status !== 404 || i >= tries) throw new Error(`Mirror node ${path} failed: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

export interface TopicMessage {
  sequenceNumber: number;
  consensusTimestamp: string;
  text: string;
}

/** Messages on a topic in order, decoded from base64. */
export async function readTopicMessages(topicId: string, afterSeq = 0): Promise<TopicMessage[]> {
  const body = await mirrorGet<{
    messages: { sequence_number: number; consensus_timestamp: string; message: string }[];
  }>(
    // The mirror node rejects sequencenumber=gt:0, so filter only when resuming.
    `/topics/${topicId}/messages?order=asc&limit=100${afterSeq > 0 ? `&sequencenumber=gt:${afterSeq}` : ""}`,
  );
  return body.messages.map((m) => ({
    sequenceNumber: m.sequence_number,
    consensusTimestamp: m.consensus_timestamp,
    text: Buffer.from(m.message, "base64").toString("utf8"),
  }));
}

/** HashScan link for a transaction ID like 0.0.123@1700000000.123456789. */
export function hashscanTx(transactionId: string): string {
  return `${HASHSCAN}/transaction/${transactionId}`;
}

export async function hbarBalance(accountId: string): Promise<number> {
  const body = await mirrorGet<{ balance: { balance: number } }>(`/accounts/${accountId}`);
  return body.balance.balance / 1e8;
}

/** Top up a role's account from the operator when it falls below minHbar. Returns HBAR sent (0 if none). */
export async function ensureBalance(role: Role, minHbar: number, topUpHbar: number): Promise<number> {
  const target = account(role);
  if ((await hbarBalance(target.id.toString())) >= minHbar) return 0;
  const client = operatorClient();
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(account("HEDERA").id, new Hbar(-topUpHbar))
      .addHbarTransfer(target.id, new Hbar(topUpHbar))
      .setTransactionMemo(`top up ${role.toLowerCase()} for fees`)
      .execute(client);
    await tx.getReceipt(client);
    return topUpHbar;
  } finally {
    client.close();
  }
}
