/** GET /api/orderbook: current session's lots with live prices (posts due price drops first). */
import { connection } from "next/server";
import { marketView } from "@/lib/market-view";

export async function GET() {
  await connection(); // always at request time, never prerendered
  return Response.json(await marketView());
}
