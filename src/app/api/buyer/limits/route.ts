/**
 * POST /api/buyer/limits  { role, limits }: the buyer posts its standing limits to the order-book
 * topic (paid by the buyer's account), so the mandate the agent works under is on chain.
 */
import { z } from "zod";
import { BUYERS, buyerAccountId } from "@/lib/buyers";
import { clientFor } from "@/lib/hedera";
import { market } from "@/lib/market-view";
import { type LimitsMsg, postMessage } from "@/lib/orderbook";
import { demoKeyRejection } from "@/lib/demo-key";

const body = z.object({
  role: z.string(),
  limits: z.object({
    wants: z.array(z.string().trim().min(1)).min(1).max(10),
    maxUnitPriceUsd: z.number().positive().max(100),
    minDaysLeft: z.number().int().min(1).max(7),
    maxDriveMinutes: z.number().int().min(1).max(240),
    fulfillment: z.enum(["pickup", "delivery"]),
    budgetHbar: z.number().positive().max(10_000),
    approvalAboveHbar: z.number().nonnegative().max(10_000),
  }),
});

export async function POST(request: Request) {
  const denied = demoKeyRejection(request);
  if (denied) return denied;
  const parsed = body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, { status: 400 });
  const profile = BUYERS.find((b) => b.role === parsed.data.role);
  if (!profile) return Response.json({ error: "unknown buyer" }, { status: 400 });

  const msg: LimitsMsg = {
    type: "limits",
    buyer: buyerAccountId(profile.role),
    buyerName: profile.name,
    driveMinutes: profile.driveMinutes,
    ...parsed.data.limits,
  };
  const client = clientFor(profile.role);
  try {
    const { sequence, txId } = await postMessage(client, msg);
    market().ob.limits.set(msg.buyer, { ...msg, seq: sequence }); // use them now, before the mirror node catches up
    return Response.json({ ok: true, sequence, txId });
  } finally {
    client.close();
  }
}
