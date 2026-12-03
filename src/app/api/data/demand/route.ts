/**
 * Paid data endpoint (x402): GET /api/data/demand?item=Large Eggs
 * Unpaid requests get 402 with the payment requirements; a paid request is verified, answered and
 * settled through the facilitator, with the receipt in the PAYMENT-RESPONSE header.
 */
import { connection } from "next/server";
import { demandSignal } from "@/lib/demand";
import { market } from "@/lib/market-view";
import { dataPaywall, requestAdapter } from "@/lib/x402";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const item = new URL(req.url).searchParams.get("item")?.trim();
  if (!item) return Response.json({ error: "item is required, e.g. ?item=Large Eggs" }, { status: 400 });

  const server = await dataPaywall();
  const adapter = requestAdapter(req);
  const result = await server.processHTTPRequest({ adapter, path: adapter.getPath(), method: "GET" });
  if (result.type === "payment-error") {
    const { status, headers, body } = result.response;
    return Response.json(body ?? {}, { status, headers });
  }
  if (result.type !== "payment-verified") return Response.json({ error: "route is not configured for payment" }, { status: 500 });

  const { ob } = market();
  await ob.sync();
  const signal = demandSignal(ob, item);

  const settled = await server.processSettlement(result.paymentPayload, result.paymentRequirements, result.declaredExtensions);
  if (!settled.success) return Response.json({ error: settled.errorReason ?? "settlement failed" }, { status: 402 });
  return Response.json(signal, { headers: settled.headers });
}
