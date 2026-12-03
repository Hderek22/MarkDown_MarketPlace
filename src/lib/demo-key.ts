/**
 * Optional guard for a public deployment: when DEMO_KEY is set, routes that spend HBAR (scan, limits,
 * approvals, pickup confirmations) need it in the x-demo-key header. Reading the market stays open.
 */
import { timingSafeEqual } from "node:crypto";

export function demoKeyRejection(request: Request): Response | null {
  const expected = process.env.DEMO_KEY;
  if (!expected) return null;
  const given = request.headers.get("x-demo-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length === b.length && timingSafeEqual(a, b)) return null;
  return Response.json({ error: "This action needs the demo key." }, { status: 401 });
}
