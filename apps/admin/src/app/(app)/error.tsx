"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-black/60">
        Check your connection and try again. If you just saved something, look before saving it a second time.
      </p>
      <Button onClick={reset}>Try again</Button>
      <Link href="/orders" className="text-sm underline underline-offset-4">
        Go to Orders
      </Link>
    </div>
  );
}
