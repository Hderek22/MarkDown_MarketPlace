"use client";

import { useEffect, useState } from "react";
import type { MarketView } from "@/lib/market-view";

/** Poll the market view every 2 seconds. Reading it also moves the market (price drops, agents). */
export function useMarket(): MarketView | null {
  const [view, setView] = useState<MarketView | null>(null);
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch("/api/orderbook");
        if (res.ok && !stop) setView(await res.json());
      } catch {
        /* keep the last view */
      }
      if (!stop) timer = setTimeout(poll, 2000);
    };
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);
  return view;
}

export const pct = (m: number | null) => (m === null ? "expired" : m === 0 ? "full price" : `${Math.round(m * 100)}% off`);
export const usd = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `$${n.toFixed(2)}`);
export const hbar = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${n.toFixed(2)} ℏ`);
export const simTime = (iso: string) => iso.slice(5, 16).replace("T", " ");
