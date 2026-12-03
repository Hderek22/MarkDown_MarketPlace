/**
 * POST /api/scan  body: scan CSV text (text/csv), or empty with ?demo=1 (8 demo lots) or ?demo=quick (3).
 * Runs the store agent: mints one NFT per lot, starts a session, posts listings. Returns the log.
 */
import { isoDate } from "@/lib/clock";
import { CsvError, type LotInput, parseLotsCsv } from "@/lib/lots";
import { resetMarketView } from "@/lib/market-view";
import { seedLots } from "@/lib/seed";
import { listScan } from "@/lib/store-agent";
import { demoKeyRejection } from "@/lib/demo-key";

export const maxDuration = 120;

export async function POST(request: Request) {
  const denied = demoKeyRejection(request);
  if (denied) return denied;
  const scanDate = isoDate(Date.now());
  let lots: LotInput[];
  try {
    const demo = new URL(request.url).searchParams.get("demo");
    lots = demo ? seedLots(scanDate, demo === "quick") : parseLotsCsv(await request.text());
  } catch (err) {
    if (err instanceof CsvError) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const log: string[] = [`Scanned ${lots.length} lots, scan date ${scanDate}`];
  try {
    const { listed } = await listScan(lots, scanDate, (line) => log.push(line));
    resetMarketView();
    return Response.json({ log, listed: listed.length });
  } catch (err) {
    log.push(`Failed: ${err instanceof Error ? err.message : String(err)}`);
    return Response.json({ error: "Listing failed", log }, { status: 500 });
  }
}
