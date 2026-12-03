/**
 * x402 on Hedera: MarkDown Marketplace sells a demand signal at GET /api/data/demand for a small HBAR
 * fee, paid to the marketplace account. Buyer agents pay it themselves before deciding.
 *
 * The facilitator (Blocky402 on testnet) verifies the buyer's signed transfer, adds its own signature
 * as fee payer and submits it, so the buyer pays only the data price.
 */
import { x402Client } from "@x402/core/client";
import { decodePaymentResponseHeader, type HTTPAdapter, x402HTTPResourceServer } from "@x402/core/http";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme as ClientScheme } from "@x402/hedera/exact/client";
import { ExactHederaScheme as ServerScheme } from "@x402/hedera/exact/server";
import type { BuyerProfile } from "./buyers";
import type { DemandSignal } from "./demand";
import { account } from "./hedera";

const NETWORK = "hedera:testnet" as const;
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL ?? "https://api.testnet.blocky402.com";
export const DATA_ROUTE = "/api/data/demand";
export const DATA_PRICE_TINYBAR = 5_000_000; // 0.05 HBAR
/** Buyer-side guardrail: the agent's x402 client refuses to pay more than this for one data call. */
const MAX_DATA_TINYBAR = 10_000_000; // 0.1 HBAR

function marketAccountId(): string {
  const id = process.env.MARKET_ACCOUNT_ID;
  if (!id) throw new Error("MARKET_ACCOUNT_ID is not set");
  return id;
}

/** Where the app is served, for the agent's own data call. */
export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

// ---------- Resource server (the paid endpoint) ----------

const g = globalThis as unknown as { __x402Server?: Promise<x402HTTPResourceServer> };

export function dataPaywall(): Promise<x402HTTPResourceServer> {
  g.__x402Server ??= (async () => {
    const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL })).register(NETWORK, new ServerScheme());
    const server = new x402HTTPResourceServer(resourceServer, {
      [`GET ${DATA_ROUTE}`]: {
        accepts: {
          scheme: "exact",
          network: NETWORK,
          payTo: marketAccountId(),
          price: { amount: String(DATA_PRICE_TINYBAR), asset: "0.0.0" }, // HBAR, in tinybars
          maxTimeoutSeconds: 120,
        },
        description: "Demand signal: how past lots of an item sold at each markdown, from the order-book topic",
        mimeType: "application/json",
      },
    });
    await server.initialize();
    return server;
  })().catch((err) => {
    g.__x402Server = undefined; // retry on the next request
    throw err;
  });
  return g.__x402Server;
}

export function requestAdapter(req: Request): HTTPAdapter {
  const url = new URL(req.url);
  return {
    getHeader: (name) => req.headers.get(name) ?? undefined,
    getMethod: () => req.method,
    getPath: () => url.pathname,
    getUrl: () => req.url,
    getAcceptHeader: () => req.headers.get("accept") ?? "",
    getUserAgent: () => req.headers.get("user-agent") ?? "",
    getQueryParams: () => Object.fromEntries(url.searchParams),
    getQueryParam: (name) => url.searchParams.get(name) ?? undefined,
  };
}

// ---------- Client (the buyer agent pays) ----------

export interface PaidDemand {
  signal: DemandSignal;
  txId: string;
  priceHbar: number;
}

/** Buy the demand signal for one item as this buyer. Throws if the payment or the call fails. */
export async function buyDemandSignal(profile: BuyerProfile, item: string): Promise<PaidDemand> {
  const acct = account(profile.role);
  const signer = createClientHederaSigner(acct.id.toString(), acct.key, { network: NETWORK });
  const market = marketAccountId();
  const client = x402Client.fromConfig({
    schemes: [{ network: NETWORK, client: new ClientScheme(signer) }],
    spendControls: { allowedAssets: [{ network: NETWORK, asset: "0.0.0", maxAmountPerPayment: String(MAX_DATA_TINYBAR) }] },
    policies: [(_v, reqs) => reqs.filter((r) => r.payTo === market)], // pay only the marketplace
  });
  const paidFetch = wrapFetchWithPayment(fetch, client);
  const res = await paidFetch(`${appUrl()}${DATA_ROUTE}?item=${encodeURIComponent(item)}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`data call failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const header = res.headers.get("PAYMENT-RESPONSE");
  if (!header) throw new Error("data call returned no payment receipt");
  const settled = decodePaymentResponseHeader(header);
  return { signal: (await res.json()) as DemandSignal, txId: settled.transaction, priceHbar: DATA_PRICE_TINYBAR / 1e8 };
}
