"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { BuyerView } from "@/lib/market-view";
import type { BuyerLimits } from "@/lib/orderbook";
import { LogList } from "../components/log-list";
import { pct, useMarket } from "../components/use-market";
import { demoFetch } from "../components/demo-fetch";

type Purchase = BuyerView["purchases"][number];

/** Pickup receipt: the QR opens the store's pickup check for this settlement (any phone camera). */
function Receipt({ p, buyerName }: { p: Purchase; buyerName: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/pickup?tx=${encodeURIComponent(p.txId)}`;
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr);
  }, [link]);
  return (
    <div className="flex gap-4 rounded-lg border bg-white p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr ? <img src={qr} alt={`Pickup QR for lot #${p.serial}`} width={140} height={140} /> : <div className="h-[140px] w-[140px] bg-zinc-100" />}
      <div className="text-sm">
        <p className="font-semibold">
          #{p.serial} {p.title}
        </p>
        <p>
          {buyerName} paid {p.priceHbar} ℏ at {pct(p.markdown)} · code date {p.codeDate}
        </p>
        <p className="text-zinc-600">The store paid the {p.feeHbar} ℏ platform fee out of the sale; you paid only the listed price.</p>
        <p className={`mt-1 font-medium ${p.pickedUpAt ? "text-blue-700" : "text-green-700"}`}>
          {p.pickedUpAt ? `Picked up ${p.pickedUpAt.slice(0, 16).replace("T", " ")} UTC` : "Ready for pickup: show this QR at the store"}
        </p>
        <p className="mt-1 break-all font-mono text-xs text-zinc-500">{p.txId}</p>
        <a className="text-xs underline" href={p.url} target="_blank" rel="noreferrer">
          Payment on HashScan
        </a>
      </div>
    </div>
  );
}

function LimitsForm({ buyer, onSaved }: { buyer: BuyerView; onSaved: (msg: string) => void }) {
  const [form, setForm] = useState<BuyerLimits & { wantsText: string }>({ ...buyer.limits, wantsText: buyer.limits.wants.join(", ") });
  const [saving, setSaving] = useState(false);
  const num = (k: keyof BuyerLimits) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: Number(e.target.value) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { wantsText, ...rest } = form;
    const limits = { ...rest, wants: wantsText.split(",").map((w) => w.trim()).filter(Boolean) };
    const res = await demoFetch("/api/buyer/limits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: buyer.role, limits }),
    });
    const data = await res.json();
    setSaving(false);
    onSaved(res.ok ? `Limits saved on chain (topic message #${data.sequence})` : `Not saved: ${data.error}`);
  }

  const field = "mt-1 w-full rounded border px-2 py-1";
  return (
    <form onSubmit={save} className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
      <label className="col-span-2">
        Shopping list (comma separated)
        <input className={field} value={form.wantsText} onChange={(e) => setForm({ ...form, wantsText: e.target.value })} />
      </label>
      <label>
        Max price per unit ($)
        <input className={field} type="number" step="0.01" value={form.maxUnitPriceUsd} onChange={num("maxUnitPriceUsd")} />
      </label>
      <label>
        Min days left before code date
        <input className={field} type="number" min={1} value={form.minDaysLeft} onChange={num("minDaysLeft")} />
      </label>
      <label>
        Max pickup drive (min) · yours: {buyer.limits.driveMinutes}
        <input className={field} type="number" value={form.maxDriveMinutes} onChange={num("maxDriveMinutes")} />
      </label>
      <label>
        Pickup or delivery
        <select className={field} value={form.fulfillment} onChange={(e) => setForm({ ...form, fulfillment: e.target.value as "pickup" | "delivery" })}>
          <option value="pickup">Pickup</option>
          <option value="delivery" disabled>
            Delivery (coming later)
          </option>
        </select>
      </label>
      <label>
        Session budget (ℏ)
        <input className={field} type="number" value={form.budgetHbar} onChange={num("budgetHbar")} />
      </label>
      <label>
        Ask me before buying above (ℏ)
        <input className={field} type="number" value={form.approvalAboveHbar} onChange={num("approvalAboveHbar")} />
      </label>
      <div className="col-span-2 flex items-end md:col-span-4">
        <button className="rounded bg-black px-3 py-2 text-white disabled:opacity-50" disabled={saving}>
          {saving ? "Saving on Hedera..." : "Save limits"}
        </button>
      </div>
    </form>
  );
}

export default function BuyerPage() {
  const view = useMarket();
  const [note, setNote] = useState<string | null>(null);
  const [acting, setActing] = useState<number | null>(null);
  const [which, setWhich] = useState(0);

  async function decide(role: string, serial: number, approve: boolean) {
    setActing(serial);
    const res = await demoFetch("/api/buyer/approve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role, serial, approve }),
    });
    const data = await res.json();
    setActing(null);
    setNote(res.ok ? (approve ? `Bought lot #${serial}.` : `Rejected lot #${serial}.`) : `Lot #${serial}: ${data.error}`);
  }

  if (!view) return <main className="p-6 text-sm text-zinc-500">Loading...</main>;
  const buyer = view.buyers[Math.min(which, view.buyers.length - 1)];

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <nav className="mb-4 flex gap-2 text-sm">
        {view.buyers.map((b, i) => (
          <button
            key={b.role}
            className={`rounded px-3 py-1 ${b.role === buyer.role ? "bg-black text-white" : "border"}`}
            onClick={() => {
              setWhich(i);
              setNote(null);
            }}
          >
            {b.name}
            {b.pending.length > 0 ? ` (${b.pending.length} to approve)` : ""}
          </button>
        ))}
      </nav>
      <h1 className="text-2xl font-semibold">{buyer.name} buyer</h1>
      <p className="text-sm text-zinc-600">
        Your agent watches the order book and buys short-dated milk and eggs inside your limits. Account {buyer.accountId} · spent{" "}
        {buyer.spentHbar} of {buyer.limits.budgetHbar} ℏ this session{buyer.agentRunning ? " · agent is deciding..." : ""}
      </p>
      {note && <p className="mt-3 rounded bg-zinc-100 p-2 text-sm">{note}</p>}

      <section className="mt-6 rounded-lg border bg-white p-4">
        <h2 className="mb-3 text-lg font-semibold">Limits</h2>
        <LimitsForm key={buyer.limits.buyer + JSON.stringify(buyer.limits)} buyer={buyer} onSaved={setNote} />
      </section>

      {buyer.pending.length > 0 && (
        <section className="mt-6 rounded border border-amber-400 bg-amber-50 p-4">
          <h2 className="text-lg font-semibold">Waiting for your approval</h2>
          {buyer.pending.map((p) => (
            <div key={p.serial} className="mt-2 flex items-center justify-between gap-3 text-sm">
              <span>
                #{p.serial} {p.title}: {p.priceHbar} ℏ at {pct(p.markdown)}. <span className="text-zinc-600">{p.reason}</span>
              </span>
              <span className="flex shrink-0 gap-2">
                <button className="rounded bg-black px-3 py-1 text-white" disabled={acting !== null} onClick={() => decide(buyer.role, p.serial, true)}>
                  Approve
                </button>
                <button className="rounded border px-3 py-1" disabled={acting !== null} onClick={() => decide(buyer.role, p.serial, false)}>
                  Reject
                </button>
              </span>
            </div>
          ))}
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Purchases and pickup receipts</h2>
        {buyer.purchases.length === 0 ? (
          <p className="text-sm text-zinc-500">None yet this session.</p>
        ) : (
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {buyer.purchases.map((p) => (
              <Receipt key={p.serial} p={p} buyerName={buyer.name} />
            ))}
          </div>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Your agent&apos;s decisions</h2>
        <p className="text-xs text-zinc-500">
          Every decision is on the{" "}
          <a className="underline" href={view.topicUrl} target="_blank" rel="noreferrer">
            order-book topic
          </a>
          .
        </p>
        <div className="mt-2">
          <LogList rows={view.log.filter((l) => l.buyerName === buyer.name)} />
        </div>
      </section>
    </main>
  );
}
