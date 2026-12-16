"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

// Returns to a list with the filters it was left with, at the row just opened.
export function BackToList({ href, row, children }: { href: "/orders"; row: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        const left = sessionStorage.getItem(`list:${href}`);
        router.push(`${href}${left ? `?${left}` : ""}#${row}`);
      }}
      className="text-xs font-medium uppercase tracking-[0.1em] text-black/50 hover:text-black"
    >
      {children}
    </Link>
  );
}
