import type { SortOption } from "@/lib/catalog-filters";

// A listing's filters, loaded rows and scroll position are kept on its
// browser history entry, so Back (button or swipe) returns to where the
// shopper was, while a fresh link to the same listing starts clean.
export interface CatalogSnapshot {
  key: string;
  sizes: string[];
  colors: string[];
  categoryIds: string[];
  brandNames: string[];
  sort: SortOption;
  newInOnly: boolean;
  extraRows: number;
  scrollY: number;
}

// The server can't see history, so the first (hydrating) render must not
// read it; only later client-side navigations do.
let hydrated = false;

export function markHydrated() {
  hydrated = true;
}

export function loadSnapshot(key: string): CatalogSnapshot | undefined {
  if (!hydrated) return undefined;
  const saved = window.history.state?.catalog as CatalogSnapshot | undefined;
  return saved?.key === key ? saved : undefined;
}

export function saveSnapshot(snapshot: CatalogSnapshot) {
  window.history.replaceState({ ...window.history.state, catalog: snapshot }, "");
}
