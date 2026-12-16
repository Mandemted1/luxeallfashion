"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CatalogToolbar } from "@/components/catalog-toolbar";
import { ProductGridLoadMore } from "@/components/product-grid-load-more";
import type { StorefrontCategory, StorefrontProduct } from "@/lib/catalog";
import {
  applyFiltersAndSort,
  getAvailableBrandNames,
  getAvailableColors,
  getAvailableSizes,
  type SortOption,
} from "@/lib/catalog-filters";
import { loadSnapshot, markHydrated, saveSnapshot } from "@/lib/catalog-memory";

interface CatalogProductsProps {
  products: StorefrontProduct[];
  categories?: StorefrontCategory[];
  initialCategoryId?: string;
}

export function CatalogProducts({
  products,
  categories = [],
  initialCategoryId,
}: CatalogProductsProps) {
  const key = `${usePathname()}?${useSearchParams()}`;
  const [saved] = useState(() => loadSnapshot(key));
  const [selectedSizes, setSelectedSizes] = useState(() => new Set(saved?.sizes));
  const [selectedColors, setSelectedColors] = useState(() => new Set(saved?.colors));
  const [selectedCategoryIds, setSelectedCategoryIds] = useState(
    () => new Set(saved?.categoryIds ?? (initialCategoryId ? [initialCategoryId] : [])),
  );
  const [selectedBrandNames, setSelectedBrandNames] = useState(() => new Set(saved?.brandNames));
  const [sort, setSort] = useState<SortOption>(saved?.sort ?? "newest");
  const [newInOnly, setNewInOnly] = useState(saved?.newInOnly ?? false);
  const [extraRows, setExtraRows] = useState(saved?.extraRows ?? 0);

  useEffect(() => {
    markHydrated();
    if (!saved) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
    return () => cancelAnimationFrame(frame);
  }, [saved]);

  // Called on any click in the listing, so the position is current when a
  // product is opened.
  function remember() {
    saveSnapshot({
      key,
      sizes: [...selectedSizes],
      colors: [...selectedColors],
      categoryIds: [...selectedCategoryIds],
      brandNames: [...selectedBrandNames],
      sort,
      newInOnly,
      extraRows,
      scrollY: window.scrollY,
    });
  }

  const availableSizes = useMemo(
    () => getAvailableSizes(products),
    [products],
  );
  const availableColors = useMemo(
    () => getAvailableColors(products),
    [products],
  );
  const availableBrandNames = useMemo(
    () => getAvailableBrandNames(products),
    [products],
  );

  const filteredSorted = useMemo(
    () =>
      applyFiltersAndSort(
        products,
        selectedSizes,
        selectedColors,
        selectedCategoryIds,
        selectedBrandNames,
        sort,
        newInOnly,
      ),
    [
      products,
      selectedSizes,
      selectedColors,
      selectedCategoryIds,
      selectedBrandNames,
      sort,
      newInOnly,
    ],
  );

  function toggleSize(size: string) {
    setSelectedSizes((current) => {
      const next = new Set(current);
      if (next.has(size)) next.delete(size);
      else next.add(size);
      return next;
    });
  }

  function toggleColor(color: string) {
    setSelectedColors((current) => {
      const next = new Set(current);
      if (next.has(color)) next.delete(color);
      else next.add(color);
      return next;
    });
  }

  function toggleCategory(categoryId: string) {
    setSelectedCategoryIds((current) => {
      const next = new Set(current);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  function toggleBrandName(brandName: string) {
    setSelectedBrandNames((current) => {
      const next = new Set(current);
      if (next.has(brandName)) next.delete(brandName);
      else next.add(brandName);
      return next;
    });
  }

  function clearFilters() {
    setSelectedSizes(new Set());
    setSelectedColors(new Set());
    setSelectedCategoryIds(new Set());
    setSelectedBrandNames(new Set());
    setNewInOnly(false);
  }

  return (
    <div onClickCapture={remember}>
      <CatalogToolbar
        sizes={availableSizes}
        colors={availableColors}
        categories={categories}
        brandNames={availableBrandNames}
        selectedSizes={selectedSizes}
        selectedColors={selectedColors}
        selectedCategoryIds={selectedCategoryIds}
        selectedBrandNames={selectedBrandNames}
        onToggleSize={toggleSize}
        onToggleColor={toggleColor}
        onToggleCategory={toggleCategory}
        onToggleBrandName={toggleBrandName}
        onClearFilters={clearFilters}
        resultCount={filteredSorted.length}
        sort={sort}
        onSortChange={setSort}
        newInOnly={newInOnly}
        onToggleNewIn={() => setNewInOnly((current) => !current)}
      />

      {filteredSorted.length === 0 ? (
        <p className="mt-14 text-center text-sm text-black/50">
          {products.length === 0
            ? "No products found."
            : "No products match the selected filters."}
        </p>
      ) : (
        <ProductGridLoadMore
          products={filteredSorted}
          extraRows={extraRows}
          onLoadMore={() => setExtraRows((n) => n + 4)}
        />
      )}
    </div>
  );
}
