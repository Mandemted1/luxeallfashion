"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-black/60">Your bag is safe. Please try again.</p>
      <button type="button" onClick={reset} className="bg-black px-10 py-4 text-sm font-medium uppercase tracking-[0.15em] text-white">
        Try again
      </button>
      <Link href="/" className="text-sm underline underline-offset-4">
        Go to the home page
      </Link>
    </div>
  );
}
