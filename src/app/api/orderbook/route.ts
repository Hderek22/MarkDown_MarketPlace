/** GET /api/orderbook: current session's lots with live prices (posts due price drops first). */
import { after, connection } from "next/server";
import { market, marketView } from "@/lib/market-view";

// Buyer agent runs started by the tick finish after the response; on Vercel they need this long.
export const maxDuration = 120;

export async function GET() {
  await connection(); // always at request time, never prerendered
  const view = await marketView();
  const running = [...market().running.values()];
  if (running.length > 0) after(() => Promise.allSettled(running));
  return Response.json(view);
}
