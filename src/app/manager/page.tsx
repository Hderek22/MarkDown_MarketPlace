"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { LotRow } from "@/lib/market-view";
import { LogList } from "../components/log-list";
import { Totals } from "../components/totals";
import { hbar, pct, simTime, usd, useMarket } from "../components/use-market";
import { demoFetch } from "../components/demo-fetch";

function Status({ l }: { l: LotRow }) {
  if (l.soldTo) {
    return (
      <span className="text-emerald-800">
        Sold to {l.soldTo} · {hbar(l.soldPriceHbar)}
        {l.soldUrl && (
          <>
            {" "}
            <a className="underline" href={l.soldUrl} target="_blank" rel="noreferrer">
              tx
            </a>
          </>
        )}
        <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${l.pickedUp ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-900"}`}>
          {l.pickedUp ? "picked up" : "awaiting pickup"}
        </span>
      </span>
    );
  }
  if (l.markdown === null) return <span className="text-zinc-400">Expired: off sale, not sold</span>;
  return (
    <span className="text-zinc-600">
      {l.nextDropSeconds !== null &&
        (l.nextMarkdown === null ? `expires in ${l.nextDropSeconds}s` : `${pct(l.nextMarkdown)} in ${l.nextDropSeconds}s`)}
    </span>
  );
}

const TIER_STYLE = (m: number | null) =>
  m === null ? "bg-zinc-100 text-zinc-500" : m >= 0.7 ? "bg-red-100 text-red-800" : m >= 0.5 ? "bg-amber-100 text-amber-900" : m > 0 ? "bg-yellow-50 text-yellow-800" : "bg-zinc-100 text-zinc-700";

export default function ManagerPage() {
  const router = useRouter();
  const view = useMarket();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function scan(body: string | null, quick = false) {
    setBusy(true);
    setError(null);
    setLog(["Store agent is minting one NFT per lot..."]);
    try {
      const res = await demoFetch(body === null ? `/api/scan?demo=${quick ? "quick" : "1"}` : "/api/scan", {
        method: "POST",
        headers: { "content-type": "text/csv" },
        body: body ?? "",
      });
      const data = await res.json();
      setLog(data.log ?? []);
      if (!res.ok) setError(data.error ?? "Scan failed");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Dairy manager</h1>
          <p className="text-sm text-zinc-600">Scan short-dated milk and eggs. The store agent lists each lot on Hedera.</p>
        </div>
        {view?.clock && (
          <p className="text-sm text-zinc-600">
            Store time <span className="font-mono font-semibold text-zinc-900">{simTime(view.clock.simNow)}</span> · 1 day ={" "}
            {view.clock.secondsPerDay}s
          </p>
        )}
      </div>

      <section className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border bg-white p-4">
        <label className={`cursor-pointer rounded bg-zinc-900 px-3 py-2 text-sm text-white ${busy ? "opacity-50" : ""}`}>
          Upload scan CSV
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) await scan(await file.text());
            }}
          />
        </label>
        <button className="rounded border px-3 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => scan(null)}>
          Scan demo lots (8)
        </button>
        <button className="rounded border px-3 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => scan(null, true)}>
          Quick scan (3)
        </button>
        <span className="text-xs text-zinc-500">CSV columns: upc,item,pack_size,units,cost,retail,code_date</span>
        <form
          className="ml-auto flex items-center gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget).get("tx")?.toString().trim() ?? "";
            const tx = v.includes("tx=") ? (new URL(v).searchParams.get("tx") ?? "") : v;
            if (tx) router.push(`/pickup?tx=${encodeURIComponent(tx)}`);
          }}
        >
          <input name="tx" className="w-64 rounded border px-2 py-1.5 font-mono text-xs" placeholder="Pickup: paste receipt link or tx ID" />
          <button className="rounded border px-3 py-1.5">Check</button>
        </form>
      </section>

      {(log.length > 0 || error) && (
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-zinc-900 p-3 text-xs text-zinc-100">
          {log.join("\n")}
          {error && `\n${error}`}
        </pre>
      )}

      {view && (
        <div className="mt-4">
          <Totals view={view} />
        </div>
      )}

      <section className="mt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Lots board</h2>
          {view && (
            <a className="text-sm underline" href={view.topicUrl} target="_blank" rel="noreferrer">
              Order book on HashScan
            </a>
          )}
        </div>
        {!view ? (
          <p className="mt-2 text-sm text-zinc-500">Loading the order book from Hedera...</p>
        ) : view.lots.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No lots listed yet. Scan some to start a session.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-lg border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3">Code date</th>
                  <th className="px-3">Days left</th>
                  <th className="px-3">Markdown</th>
                  <th className="px-3 text-right">Price</th>
                  <th className="px-3 text-right">Price (ℏ)</th>
                  <th className="px-3 text-right">Cost</th>
                  <th className="px-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {view.lots.map((l) => (
                  <tr key={l.key} className={`border-b last:border-0 ${!l.soldTo && l.markdown === null ? "text-zinc-400" : ""}`}>
                    <td className="px-3 py-2">
                      <a className="font-mono text-xs text-zinc-500 underline" href={l.nftUrl} target="_blank" rel="noreferrer">
                        #{l.serial}
                      </a>{" "}
                      {l.title}
                    </td>
                    <td className="whitespace-nowrap px-3 font-mono text-xs">{l.codeDate}</td>
                    <td className="px-3">{Math.max(l.daysLeft, 0)}</td>
                    <td className="px-3">
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${l.soldTo ? "bg-emerald-100 text-emerald-800" : TIER_STYLE(l.markdown)}`}>{l.soldTo ? "sold" : pct(l.markdown)}</span>
                    </td>
                    <td className="px-3 text-right tabular-nums">
                      {l.markdown !== null && l.markdown > 0 && <span className="mr-1 text-xs text-zinc-400 line-through">{usd(l.retailUsd)}</span>}
                      {usd(l.priceUsd)}
                    </td>
                    <td className="px-3 text-right tabular-nums">{l.markdown === null || l.priceHbar === null ? "–" : l.priceHbar.toFixed(2)}</td>
                    <td className="px-3 text-right tabular-nums text-zinc-500">{usd(l.costUsd)}</td>
                    <td className="px-3">
                      <Status l={l} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {view && (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-semibold">Latest agent decisions</h2>
          <LogList rows={view.log} hideRules limit={8} />
        </section>
      )}
    </main>
  );
}
