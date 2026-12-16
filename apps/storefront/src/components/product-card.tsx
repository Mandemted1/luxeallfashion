"use client";

import { photosFor } from "@/lib/photos";
import Link from "next/link";
import { ProductImage } from "@/components/product-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { QuickAddSheet } from "@/components/quick-add-sheet";
import { useCart } from "@/lib/cart-context";
import type { StorefrontProduct } from "@/lib/catalog";
import { formatGhs } from "@/lib/currency";
import { preloadProductPhoto } from "@/lib/image-url";
import { stockFor } from "@/lib/variant-stock";

const CONFIRM_DURATION_MS = 900;

export function ProductCard({ product }: { product: StorefrontProduct }) {
  const href = `/products/${product.slug}`;
  const { addItem } = useCart();
  // On intent only (pointer over or tap), so scrolling costs no extra data.
  const preload = () => preloadProductPhoto(product.images[0]);
  const [justAdded, setJustAdded] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const closePicker = useCallback(() => setPickerOpen(false), []);

  const soldOut = !Object.values(product.variantStock).some((quantity) => quantity > 0);
  // Only a product with one size and at most one colour has nothing to ask.
  const needsChoice = product.sizes.length > 1 || product.colors.length > 1;

  useEffect(() => {
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    };
  }, []);

  // Quantity adjustments happen on the Bag page, not here — this button
  // only ever adds one unit at a time. The "+" briefly crossfades to a
  // checkmark for feedback, inside a box that never changes size, so
  // tapping it never reflows the product name next to it.
  function addToBag(size: string, colorName?: string) {
    addItem({
      id: `${product.slug}-${size}-${colorName ?? "none"}`,
      slug: product.slug,
      name: product.name,
      priceGhs: product.priceGhs,
      imageSrc: photosFor(product, colorName)[0],
      size,
      colorName,
    }, stockFor(product.variantStock, size, colorName));
    closePicker();
    setJustAdded(true);
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => setJustAdded(false), CONFIRM_DURATION_MS);
  }

  function handleQuickAdd() {
    if (needsChoice) setPickerOpen(true);
    else addToBag(product.sizes[0], product.colors[0]?.name);
  }

  return (
    <div>
      <Link
        href={href}
        aria-label={product.name}
        onMouseEnter={preload}
        onClick={preload}
        className="group relative block aspect-[4/5] overflow-hidden bg-stone-200"
      >
        <ProductImage
          src={product.images[0]}
          alt={product.name}
          className="object-contain p-2 transition-transform duration-500 ease-out group-hover:scale-105 sm:p-4"
          sizes="(min-width: 1024px) 25vw, 50vw"
        />
      </Link>

      <div className="pt-4">
        <div className="flex items-start justify-between gap-3">
          <Link href={href} onMouseEnter={preload} onClick={preload} className="block min-w-0 flex-1 break-words hover:opacity-70">
            {product.brandName && (
              <span className="block text-sm font-semibold text-black">{product.brandName}</span>
            )}
            <span className={product.brandName ? "text-sm text-black/60" : "text-sm text-black"}>
              {product.name}
            </span>
          </Link>

          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={soldOut}
            aria-label={soldOut ? `${product.name} is sold out` : `Quick add ${product.name} to bag`}
            className="relative h-6 w-5 shrink-0 text-black hover:opacity-60 disabled:opacity-30 disabled:hover:opacity-30"
          >
            <span
              className={`absolute inset-0 flex items-center justify-center text-xl leading-none transition-opacity duration-200 ${
                justAdded ? "opacity-0" : "opacity-100"
              }`}
            >
              +
            </span>
            <span
              className={`absolute inset-0 flex items-center justify-center text-sm leading-none transition-opacity duration-200 ${
                justAdded ? "opacity-100" : "opacity-0"
              }`}
            >
              ✓
            </span>
          </button>
        </div>

        <p className="mt-1 text-sm font-semibold text-black">
          {formatGhs(product.priceGhs)}
        </p>

        {product.colors && product.colors.length > 0 && (
          <div className="mt-3 flex gap-1.5">
            {product.colors.map((color) => (
              <span
                key={color.name}
                title={color.name}
                className="h-3.5 w-3.5 rounded-full border border-black/10"
                style={{ backgroundColor: color.hex }}
              />
            ))}
          </div>
        )}
      </div>

      {pickerOpen && (
        <QuickAddSheet product={product} onAdd={addToBag} onClose={closePicker} />
      )}
    </div>
  );
}
