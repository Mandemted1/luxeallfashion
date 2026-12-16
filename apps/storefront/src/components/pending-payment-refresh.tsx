"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Mobile money approvals can land a little after the customer is redirected,
// so re-check every 5 seconds for 2 minutes.
export function PendingPaymentRefresh() {
  const router = useRouter();

  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      router.refresh();
      if (++tries >= 24) clearInterval(timer);
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
