"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// Logs one page view per navigation (including client-side route changes,
// not just hard loads) to the admin's visitor stats. Renders nothing —
// mounted once in the root layout.
export function VisitorBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    // No `keepalive` here deliberately — combined with an AbortSignal,
    // keepalive requests are unreliable about honoring the abort in some
    // browsers, which defeats the point of the controller below. The
    // trade-off is a beacon fired a split second before a tab closes can
    // occasionally be lost, same as most pageview trackers.
    const controller = new AbortController();
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      signal: controller.signal,
    }).catch(() => {});
    // Cancels a still-in-flight beacon if this effect re-fires before it
    // lands — React's dev-mode double-invoke would otherwise log every
    // page view twice, and a very fast client-side navigation could too.
    return () => controller.abort();
  }, [pathname]);

  return null;
}
