import type { LogRow } from "@/lib/market-view";
import { simTime } from "./use-market";

const ACTION_STYLE: Record<string, string> = {
  buy: "bg-emerald-100 text-emerald-800",
  settled: "bg-emerald-600 text-white",
  approved: "bg-emerald-100 text-emerald-800",
  wait: "bg-sky-100 text-sky-800",
  needs_approval: "bg-amber-100 text-amber-900",
  skip: "bg-zinc-100 text-zinc-600",
  rejected: "bg-zinc-200 text-zinc-700",
  failed: "bg-red-100 text-red-800",
  data: "bg-violet-100 text-violet-800",
};

const BY_LABEL: Record<string, string> = { agent: "agent", rules: "guardrail", human: "person", store: "store" };

/** Decision trail: one line per decision, with who made it and the reason. */
export function LogList({ rows, hideRules = false, limit }: { rows: LogRow[]; hideRules?: boolean; limit?: number }) {
  const shown = (hideRules ? rows.filter((r) => r.by !== "rules" || r.action !== "skip") : rows).slice(0, limit);
  if (shown.length === 0) return <p className="text-sm text-zinc-500">No decisions yet this session.</p>;
  return (
    <ul className="divide-y rounded-lg border bg-white text-sm">
      {shown.map((r) => (
        <li key={`${r.seq}-${r.action}-${r.serial}-${r.buyerName}`} className="flex flex-wrap items-baseline gap-x-2 px-3 py-2">
          <span className="w-20 shrink-0 font-mono text-xs text-zinc-500">{simTime(r.simTime)}</span>
          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold uppercase ${ACTION_STYLE[r.action] ?? "bg-zinc-100"}`}>
            {r.action.replace("_", " ")}
          </span>
          <span className="font-medium">{r.buyerName}</span>
          <span className="text-zinc-500">
            {r.serial ? `#${r.serial} ` : ""}{r.title} · {BY_LABEL[r.by] ?? r.by}
          </span>
          <span className="basis-full pl-[5.5rem] text-zinc-800">
            {r.text}
            {r.url && (
              <>
                {" "}
                <a className="text-emerald-700 underline" href={r.url} target="_blank" rel="noreferrer">
                  HashScan
                </a>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
