import type { MarketView } from "@/lib/market-view";
import { hbar, usd } from "./use-market";

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-lg border p-4 ${accent ? "border-emerald-600 bg-emerald-50" : "bg-white"}`}>
      <p className="text-xs uppercase tracking-wide text-zinc-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${accent ? "text-emerald-800" : ""}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}

/** Headline numbers: shrink recovered, lots sold, platform fees, live HBAR rate. */
export function Totals({ view }: { view: MarketView }) {
  const s = view.session;
  return (
    <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat
        accent
        label="Shrink recovered"
        value={usd(s.recoveredUsd)}
        sub={`this session · ${usd(view.allTime.recoveredUsd)} all time`}
      />
      <Stat
        label="Lots sold"
        value={`${s.lotsSold} of ${s.lotsListed}`}
        sub={`${s.lotsOpen} open · ${s.lotsExpired} expired · ${usd(s.costRecoveredUsd)} of cost recovered`}
      />
      <Stat
        label="Platform fees (3%)"
        value={hbar(s.feesHbar)}
        sub={
          <>
            paid by the store ·{" "}
            <a className="underline" href={view.accounts.marketUrl} target="_blank" rel="noreferrer">
              {hbar(view.allTime.feesHbar)} all time
            </a>
          </>
        }
      />
      <Stat
        label="Live HBAR price"
        value={view.usdPerHbar ? `$${view.usdPerHbar.toFixed(4)}` : "–"}
        sub="network exchange rate, mirror node"
      />
    </section>
  );
}
