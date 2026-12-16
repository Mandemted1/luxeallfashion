import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@luxe/database";
import { brandFromHost, brandFromPath } from "@/lib/track-brand";
import { isRateLimited } from "@/lib/rate-limit";

const MAX_PATH_LENGTH = 300;
// The id is always one the proxy made; anything else was typed in by hand.
const VISITOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Fire-and-forget page-view logging, called once per navigation by
// VisitorBeacon. Never throws back to the visitor — a tracking failure
// should never be visible on the storefront.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const path = typeof body?.path === "string" ? body.path.slice(0, MAX_PATH_LENGTH) : null;
    const visitorId = (await cookies()).get("visitor_id")?.value;

    const requestHeaders = await headers();
    const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    // Generous per address, because mobile networks put many shoppers behind one.
    const allowed =
      requestHeaders.get("sec-fetch-site") !== "cross-site" && !isRateLimited(`track:${ip}`, 120, 60_000);

    if (allowed && path?.startsWith("/") && visitorId && VISITOR_ID.test(visitorId)) {
      const host = requestHeaders.get("host") ?? "";
      const brand = brandFromHost(host) ?? brandFromPath(path);
      await prisma.pageView.create({ data: { visitorId, path, brand: brand ?? undefined } });
    }
  } catch {
    // Swallow — see comment above.
  }

  return new NextResponse(null, { status: 204 });
}
