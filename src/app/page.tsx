"use client";

import Link from "next/link";
import { Totals } from "./components/totals";
import { useMarket } from "./components/use-market";

const STEPS = [
  ["Scan", "The dairy manager scans short-dated milk and eggs. The store agent lists each lot as an NFT on Hedera."],
  ["Mark down", "Prices fall each store day: 25%, 50%, then 70% off on the last day. Nothing sells past its code date."],
  ["Decide", "Buyer agents watch the order book. Rules enforce each buyer's limits; Claude decides buy now or wait."],
  ["Settle", "One atomic Hedera transfer: buyer pays, store gets 97%, MarkDown Marketplace 3%, lot NFT to the buyer."],
  ["Pick up", "The buyer shows a QR receipt. The store verifies the payment on chain and hands over the lot."],
];

export default function Home() {
  const view = useMarket();
  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <section className="py-6">
        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight">
          Agents buy short-dated dairy before it becomes shrink.
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-600">
          A grocery store lists milk and eggs near their code date. Restaurants, large families and discount grocers set
          their limits once, and their agents buy, pay and settle on Hedera. Run as a nonprofit model, funded by a 3%
          platform fee the store pays out of each sale; buyers pay only the listed price.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          <Link href="/manager" className="rounded bg-zinc-900 px-4 py-2 text-white">
            Open the dairy manager
          </Link>
          <Link href="/buyer" className="rounded border bg-white px-4 py-2">
            See the buyers
          </Link>
          <Link href="/log" className="rounded border bg-white px-4 py-2">
            Agent log
          </Link>
        </div>
      </section>

      {view && <Totals view={view} />}

      <section className="mt-8 grid gap-3 md:grid-cols-5">
        {STEPS.map(([title, text], i) => (
          <div key={title} className="rounded-lg border bg-white p-4">
            <p className="text-xs font-semibold text-emerald-700">{i + 1}</p>
            <p className="font-semibold">{title}</p>
            <p className="mt-1 text-sm text-zinc-600">{text}</p>
          </div>
        ))}
      </section>

      {view && (
        <p className="mt-6 text-sm text-zinc-600">
          Everything is on Hedera testnet:{" "}
          <a className="underline" href={view.topicUrl} target="_blank" rel="noreferrer">
            order book and decisions (HCS topic)
          </a>
          ,{" "}
          <a className="underline" href={view.accounts.lotsUrl} target="_blank" rel="noreferrer">
            lot NFTs
          </a>
          ,{" "}
          <a className="underline" href={view.accounts.storeUrl} target="_blank" rel="noreferrer">
            store account
          </a>
          ,{" "}
          <a className="underline" href={view.accounts.marketUrl} target="_blank" rel="noreferrer">
            platform fee account
          </a>
          .
        </p>
      )}
    </main>
  );
}
