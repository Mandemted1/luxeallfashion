import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@luxe/database";
import { brandFromHost, brandFromPath } from "@/lib/track-brand";

const MAX_PATH_LENGTH = 300;

// Fire-and-forget page-view logging, called once per navigation by
// VisitorBeacon. Never throws back to the visitor — a tracking failure
// should never be visible on the storefront.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const path = typeof body?.path === "string" ? body.path.slice(0, MAX_PATH_LENGTH) : null;
    const visitorId = (await cookies()).get("visitor_id")?.value;

    if (path && visitorId) {
      const host = (await headers()).get("host") ?? "";
      const brand = brandFromHost(host) ?? brandFromPath(path);
      await prisma.pageView.create({ data: { visitorId, path, brand: brand ?? undefined } });
    }
  } catch {
    // Swallow — see comment above.
  }

  return new NextResponse(null, { status: 204 });
}
