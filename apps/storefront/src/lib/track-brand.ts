import type { Brand } from "@luxe/database";

const ROOT_DOMAIN = "luxeallfashion.com";

const HOST_BRANDS: Record<string, Brand> = {
  ogluxemen: "OG_LUXEMEN",
  chicstyle: "CHICSTYLE",
  kiddiespace: "KIDDIES_SPACE_GH",
};

const PATH_BRANDS: [string, Brand][] = [
  ["/og-luxemen", "OG_LUXEMEN"],
  ["/chicstyle", "CHICSTYLE"],
  ["/kiddies-space-gh", "KIDDIES_SPACE_GH"],
];

// A subdomain visit to "/" internally rewrites to e.g. "/og-luxemen", but
// the browser's own address bar (and so request.headers.get("host")) still
// shows the subdomain — so host wins when present. Path prefix is the
// fallback for local dev, where there are no real subdomains.
export function brandFromHost(hostname: string): Brand | null {
  const subdomain = hostname.endsWith(`.${ROOT_DOMAIN}`)
    ? hostname.slice(0, -(ROOT_DOMAIN.length + 1))
    : null;
  return subdomain ? (HOST_BRANDS[subdomain] ?? null) : null;
}

export function brandFromPath(pathname: string): Brand | null {
  return PATH_BRANDS.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}
