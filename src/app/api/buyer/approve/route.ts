/**
 * POST /api/buyer/approve  { role, serial, approve }: a person approves or rejects a purchase the
 * buyer agent sent for approval (price above the auto-buy limit). Approval still re-checks every
 * other limit and pays the current posted price.
 */
import { z } from "zod";
import { postDecision } from "@/lib/buyer-agent";
import { BUYERS } from "@/lib/buyers";
import { hashscanTx } from "@/lib/hedera";
import { market } from "@/lib/market-view";
import { settleLot } from "@/lib/settlement";
import { demoKeyRejection } from "@/lib/demo-key";

export const maxDuration = 60;

const body = z.object({ role: z.string(), serial: z.number().int(), approve: z.boolean() });

export async function POST(request: Request) {
  const denied = demoKeyRejection(request);
  if (denied) return denied;
  const parsed = body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const { role, serial, approve } = parsed.data;
  const profile = BUYERS.find((b) => b.role === role);
  if (!profile) return Response.json({ error: "unknown buyer" }, { status: 400 });

  const { ob, decided } = market();
  await ob.sync();
  const lot = [...ob.lots.values()].find((l) => l.listing.serial === serial);
  if (!lot) return Response.json({ error: `no lot #${serial} in this session` }, { status: 404 });

  if (!approve) {
    await postDecision(ob, profile, lot, "rejected", "Rejected by a person on the buyer page", "human", decided);
    return Response.json({ ok: true });
  }
  try {
    const s = await settleLot(ob, profile, lot, { approved: true });
    await postDecision(ob, profile, lot, "approved", `Approved by a person: paid ${s.priceHbar} ℏ`, "human", decided);
    return Response.json({ ok: true, txId: s.txId, url: hashscanTx(s.txId) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await postDecision(ob, profile, lot, "failed", `Approved, but purchase failed: ${msg}`, "human", decided);
    return Response.json({ error: msg }, { status: 409 });
  }
}
