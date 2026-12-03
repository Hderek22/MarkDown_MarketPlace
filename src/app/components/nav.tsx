"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/manager", label: "Dairy manager" },
  { href: "/buyer", label: "Buyers" },
  { href: "/log", label: "Agent log" },
  { href: "/pickup", label: "Pickup check" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
        <Link href="/" className="font-semibold tracking-tight">
          MarkDown <span className="text-emerald-700">Marketplace</span>
        </Link>
        <nav className="flex flex-wrap gap-1 text-sm">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded px-2 py-1 ${path.startsWith(l.href) ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <span className="ml-auto flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs text-zinc-600">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Hedera testnet
        </span>
      </div>
    </header>
  );
}
