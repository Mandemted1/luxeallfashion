"use client";

import { ProductGrid } from "@/components/product-grid";
import type { StorefrontProduct } from "@/lib/catalog";
import { useIsDesktop } from "@/lib/use-is-desktop";

// Matches ProductGrid's own breakpoint: 2 columns below lg, 4 at lg+.
const MOBILE_COLUMNS = 2;
const DESKTOP_COLUMNS = 4;
const INITIAL_ROWS = 3;

interface ProductGridLoadMoreProps {
  products: StorefrontProduct[];
  // Rows revealed beyond the first INITIAL_ROWS. Held by the parent so it
  // survives going to a product and back.
  extraRows: number;
  onLoadMore: () => void;
}

export function ProductGridLoadMore({ products, extraRows, onLoadMore }: ProductGridLoadMoreProps) {
  // Count rows, not items, so "Load More" always lands on a row boundary.
  const columns = useIsDesktop() ? DESKTOP_COLUMNS : MOBILE_COLUMNS;
  const visibleCount = Math.min((INITIAL_ROWS + extraRows) * columns, products.length);

  return (
    <>
      <ProductGrid products={products.slice(0, visibleCount)} />
      {visibleCount < products.length && (
        <div className="mt-14 flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            className="border border-black px-10 py-3 text-xs font-medium uppercase tracking-[0.2em] transition-colors hover:bg-black hover:text-white"
          >
            Load More
          </button>
        </div>
      )}
    </>
  );
}
