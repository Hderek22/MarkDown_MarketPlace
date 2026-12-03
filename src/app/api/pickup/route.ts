/**
 * GET  /api/pickup?tx=<settlement tx ID>  verify a receipt on the mirror node.
 * POST /api/pickup  { tx }                 verify again and record the pickup on the topic.
 */
import { connection } from "next/server";
import { market } from "@/lib/market-view";
import { confirmPickup, verifyPickup } from "@/lib/pickup";
import { demoKeyRejection } from "@/lib/demo-key";

export async function GET(request: Request) {
  await connection();
  const tx = new URL(request.url).searchParams.get("tx") ?? "";
  return Response.json(await verifyPickup(market().ob, tx));
}

export async function POST(request: Request) {
  const denied = demoKeyRejection(request);
  if (denied) return denied;
  const { tx } = (await request.json()) as { tx?: string };
  const result = await confirmPickup(market().ob, tx ?? "");
  return Response.json(result, { status: result.ok ? 200 : 409 });
}
