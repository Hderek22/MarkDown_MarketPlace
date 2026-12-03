"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { MarketView } from "@/lib/market-view";

const pct = (m: number | null) => (m === null ? "expired" : m === 0 ? "full price" : `${Math.round(m * 100)}% off`);
const usd = (n: number | null) => (n === null ? "-" : `$${n.toFixed(2)}`);

export default function ManagerPage() {
  const router = useRouter();
  const [view, setView] = useState<MarketView | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/orderbook");
        if (res.ok && !stop) setView(await res.json());
      } catch {
        /* keep last view */
      }
      if (!stop) setTimeout(poll, 2000);
    };
    poll();
    return () => {
      stop = true;
    };
  }, []);

  async function scan(body: string | null, quick = false) {
    setBusy(true);
    setError(null);
    setLog(["Store agent is minting lots..."]);
    try {
      const res = await fetch(body === null ? `/api/scan?demo=${quick ? "quick" : "1"}` : "/api/scan", {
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
    <main className="mx-auto w-full max-w-5xl p-6 font-sans">
      <h1 className="text-2xl font-semibold">Dairy manager</h1>
      <p className="text-sm text-zinc-600">Scan short-dated milk and eggs. The store agent lists each lot on Hedera.</p>

      <section className="mt-6 flex flex-wrap items-center gap-3 rounded border p-4">
        <label className="cursor-pointer rounded bg-black px-3 py-2 text-sm text-white">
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
        <button className="rounded border px-3 py-2 text-sm" disabled={busy} onClick={() => scan(null)}>
          Scan demo lots
        </button>
        <button className="rounded border px-3 py-2 text-sm" disabled={busy} onClick={() => scan(null, true)}>
          Quick scan (3 lots)
        </button>
        <span className="text-xs text-zinc-500">CSV columns: upc,item,pack_size,units,cost,retail,code_date</span>
      </section>

      {(log.length > 0 || error) && (
        <pre className="mt-4 whitespace-pre-wrap rounded bg-zinc-100 p-3 text-xs">
          {log.join("\n")}
          {error && `\n${error}`}
        </pre>
      )}

      <form
        className="mt-4 flex flex-wrap items-center gap-2 rounded border p-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget).get("tx")?.toString().trim() ?? "";
          const tx = v.includes("tx=") ? new URL(v).searchParams.get("tx") ?? "" : v;
          if (tx) router.push(`/pickup?tx=${encodeURIComponent(tx)}`);
        }}
      >
        <span className="font-semibold">Confirm a pickup</span>
        <input name="tx" className="min-w-64 flex-1 rounded border px-2 py-1 font-mono" placeholder="Scan the receipt QR with a phone, or paste its transaction ID" />
        <button className="rounded bg-black px-3 py-1 text-white">Check</button>
      </form>

      <section className="mt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Lots board</h2>
          {view?.clock && (
            <span className="text-sm text-zinc-600">
              Store time {view.clock.simNow.slice(0, 16).replace("T", " ")} UTC · 1 day = {view.clock.secondsPerDay}s ·{" "}
              <a className="underline" href={view.topicUrl} target="_blank" rel="noreferrer">
                order book on HashScan
              </a>
            </span>
          )}
        </div>
        {!view ? (
          <p className="mt-2 text-sm text-zinc-500">Loading...</p>
        ) : view.lots.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No lots listed yet.</p>
        ) : (
          <table className="mt-2 w-full text-left text-sm">
            <thead className="border-b text-zinc-500">
              <tr>
                <th className="py-1">Lot</th>
                <th>Code date</th>
                <th>Days left</th>
                <th>Markdown</th>
                <th>Retail</th>
                <th>Price</th>
                <th>Price (ℏ)</th>
                <th>Cost</th>
                <th>Sold to</th>
              </tr>
            </thead>
            <tbody>
              {view.lots.map((l) => (
                <tr key={l.key} className={`border-b ${l.markdown === null ? "text-zinc-400" : ""}`}>
                  <td className="py-1">
                    <a className="underline" href={l.nftUrl} target="_blank" rel="noreferrer">
                      #{l.serial}
                    </a>{" "}
                    {l.title}
                  </td>
                  <td>{l.codeDate}</td>
                  <td>{Math.max(l.daysLeft, 0)}</td>
                  <td>{pct(l.markdown)}</td>
                  <td>{usd(l.retailUsd)}</td>
                  <td>{usd(l.priceUsd)}</td>
                  <td>{l.markdown === null || l.priceHbar === null ? "-" : l.priceHbar.toFixed(2)}</td>
                  <td>{usd(l.costUsd)}</td>
                  <td>{l.soldTo ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
