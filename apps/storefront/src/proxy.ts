import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ROOT_DOMAIN = "luxeallfashion.com";
const VISITOR_COOKIE = "visitor_id";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// Subdomain -> the brand catalog page it should show at its root ("/").
const BRAND_SUBDOMAINS: Record<string, string> = {
  ogluxemen: "/og-luxemen",
  chicstyle: "/chicstyle",
  kiddiespace: "/kiddies-space-gh",
};

// The reverse mapping, for redirecting the old path-based URLs once the
// brand subdomains exist — luxeallfashion.com/og-luxemen now belongs at
// ogluxemen.luxeallfashion.com instead.
const BRAND_PATHS: Record<string, string> = {
  "/og-luxemen": "ogluxemen",
  "/chicstyle": "chicstyle",
  "/kiddies-space-gh": "kiddiespace",
};

// Gives every browser that hits the storefront a stable, anonymous id —
// used only to count unique visitors on the admin dashboard, never tied
// to a name, email, or account. Runs ahead of every page so the cookie
// is already set by the time the page (and the client-side beacon that
// logs the visit) renders.
function withVisitorCookie(request: NextRequest, response: NextResponse): NextResponse {
  if (!request.cookies.get(VISITOR_COOKIE)) {
    response.cookies.set(VISITOR_COOKIE, crypto.randomUUID(), {
      maxAge: ONE_YEAR_SECONDS,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  }
  return response;
}

export function proxy(request: NextRequest) {
  const hostname = request.headers.get("host") || "";
  const { pathname } = request.nextUrl;

  const subdomain = hostname.endsWith(`.${ROOT_DOMAIN}`)
    ? hostname.slice(0, -(ROOT_DOMAIN.length + 1))
    : null;

  if (subdomain && subdomain in BRAND_SUBDOMAINS && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = BRAND_SUBDOMAINS[subdomain];
    return withVisitorCookie(request, NextResponse.rewrite(url));
  }

  const isApex = hostname === ROOT_DOMAIN || hostname === `www.${ROOT_DOMAIN}`;
  if (isApex && pathname in BRAND_PATHS) {
    const url = request.nextUrl.clone();
    url.hostname = `${BRAND_PATHS[pathname]}.${ROOT_DOMAIN}`;
    url.pathname = "/";
    return NextResponse.redirect(url, 308);
  }

  return withVisitorCookie(request, NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
