"use client";

import { useState } from "react";
import { LogList } from "../components/log-list";
import { Totals } from "../components/totals";
import { useMarket } from "../components/use-market";

export default function LogPage() {
  const view = useMarket();
  const [buyer, setBuyer] = useState("all");
  const [showRules, setShowRules] = useState(false);

  if (!view) return <main className="mx-auto w-full max-w-6xl p-6 text-sm text-zinc-500">Loading the order book from Hedera...</main>;
  const rows = view.log.filter((r) => buyer === "all" || r.buyerName === buyer);

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <h1 className="text-2xl font-semibold">Agent log</h1>
      <p className="text-sm text-zinc-600">
        Every decision this session, with the reason. Guardrail decisions come from code (the buyer&apos;s limits); agent
        decisions from Claude; approvals from a person. All of it is on the{" "}
        <a className="underline" href={view.topicUrl} target="_blank" rel="noreferrer">
          order-book topic
        </a>
        .
      </p>

      <div className="mt-4">
        <Totals view={view} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
        {["all", ...view.buyers.map((b) => b.name)].map((b) => (
          <button key={b} className={`rounded px-3 py-1 ${buyer === b ? "bg-zinc-900 text-white" : "border bg-white"}`} onClick={() => setBuyer(b)}>
            {b === "all" ? "All buyers" : b}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-zinc-600">
          <input type="checkbox" checked={showRules} onChange={(e) => setShowRules(e.target.checked)} />
          Show guardrail skips (lots outside a buyer&apos;s limits)
        </label>
      </div>
      <div className="mt-3">
        <LogList rows={rows} hideRules={!showRules} />
      </div>
    </main>
  );
}
