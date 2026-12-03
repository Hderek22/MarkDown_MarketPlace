"use client";

/**
 * Store-side pickup check. The buyer's receipt QR opens this page with ?tx=<settlement tx ID>
 * (any phone camera works). The page verifies payment on Hedera and lets staff hand the lot over.
 */
import { useEffect, useState } from "react";
import type { PickupCheck } from "@/lib/pickup";
import { demoFetch } from "../components/demo-fetch";

export default function PickupPage() {
  const [tx, setTx] = useState("");
  const [check, setCheck] = useState<PickupCheck | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify(id: string) {
    if (!id.trim()) return;
    setBusy(true);
    setCheck(null);
    const res = await fetch(`/api/pickup?tx=${encodeURIComponent(id.trim())}`);
    setCheck(await res.json());
    setBusy(false);
  }

  async function confirm() {
    if (!check) return;
    setBusy(true);
    const res = await demoFetch("/api/pickup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tx: check.txId }),
    });
    setCheck(await res.json());
    setBusy(false);
  }

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("tx") ?? "";
    // Reading the URL once on load; the effect only runs on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTx(id);
    if (id) verify(id);
  }, []);

  const justPickedUp = check?.ok && check.pickedUp;
  const paid = check && check.lot && !check.problems.some((p) => !p.startsWith("Already picked up"));

  return (
    <main className="mx-auto w-full max-w-xl p-6 font-sans">
      <h1 className="text-2xl font-semibold">Pickup check</h1>
      <p className="text-sm text-zinc-600">Scan the buyer&apos;s receipt QR, or paste the transaction ID from it.</p>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          verify(tx);
        }}
      >
        <input className="flex-1 rounded border px-2 py-1 font-mono text-sm" placeholder="0.0.123@1700000000.123456789" value={tx} onChange={(e) => setTx(e.target.value)} />
        <button className="rounded bg-black px-3 py-1 text-sm text-white" disabled={busy}>
          Verify
        </button>
      </form>

      {busy && !check && <p className="mt-4 text-sm text-zinc-500">Checking Hedera...</p>}

      {check && (
        <section className={`mt-6 rounded border-2 p-4 ${justPickedUp ? "border-blue-500 bg-blue-50" : check.ok ? "border-green-600 bg-green-50" : paid ? "border-amber-500 bg-amber-50" : "border-red-600 bg-red-50"}`}>
          <p className="text-xl font-semibold">
            {justPickedUp ? "Picked up: hand over the lot" : check.ok ? "Paid: OK to hand over" : paid ? "Paid, but do not hand over" : "Not verified"}
          </p>
          {check.lot && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-zinc-500">Lot</dt>
              <dd>
                #{check.lot.serial} {check.lot.title}
                {check.lot.codeDate && ` · code date ${check.lot.codeDate}`}
              </dd>
              <dt className="text-zinc-500">Buyer</dt>
              <dd>
                {check.buyer?.name} ({check.buyer?.accountId})
              </dd>
              <dt className="text-zinc-500">Paid</dt>
              <dd>
                {check.paidHbar} ℏ ({check.storeHbar} ℏ to store, {check.feeHbar} ℏ platform fee) at {check.paidAt?.slice(0, 16).replace("T", " ")} UTC
              </dd>
            </dl>
          )}
          {check.problems.length > 0 && (
            <ul className="mt-3 list-disc pl-5 text-sm">
              {check.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {check.hashscanUrl && (
            <a className="mt-3 inline-block text-sm underline" href={check.hashscanUrl} target="_blank" rel="noreferrer">
              View the payment on HashScan
            </a>
          )}
          {check.ok && !check.pickedUp && (
            <button className="mt-4 block w-full rounded bg-green-700 py-2 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={confirm}>
              {busy ? "Recording on Hedera..." : "Confirm pickup"}
            </button>
          )}
        </section>
      )}
    </main>
  );
}
