"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/icons";
import type { StorefrontProduct } from "@/lib/catalog";
import { formatGhs } from "@/lib/currency";
import { stockFor } from "@/lib/variant-stock";

// Opened by a product card's "+" when there's a size or colour to choose,
// so nothing goes into the bag that the customer didn't pick.
export function QuickAddSheet({
  product,
  onAdd,
  onClose,
}: {
  product: StorefrontProduct;
  onAdd: (size: string, colorName?: string) => void;
  onClose: () => void;
}) {
  const hasStock = (colorName?: string) =>
    product.sizes.some((size) => stockFor(product.variantStock, size, colorName) > 0);

  const [color, setColor] = useState(
    () => (product.colors.find((c) => hasStock(c.name)) ?? product.colors[0])?.name,
  );
  const [size, setSize] = useState("");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  function chooseColor(next: string) {
    setColor(next);
    if (size && stockFor(product.variantStock, size, next) <= 0) setSize("");
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:px-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Choose options for ${product.name}`}
        className="relative max-h-[80svh] w-full overflow-y-auto bg-white p-6 text-black sm:max-w-md"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium">{product.name}</p>
            <p className="mt-1 text-sm font-semibold">{formatGhs(product.priceGhs)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="hover:opacity-60">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {product.colors.length > 0 && (
          <>
            <p className="mt-6 text-xs font-medium uppercase tracking-[0.1em]">
              Colour: {color}
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              {product.colors.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  aria-label={c.name}
                  aria-pressed={color === c.name}
                  disabled={!hasStock(c.name)}
                  onClick={() => chooseColor(c.name)}
                  className={`h-8 w-8 rounded-full border disabled:opacity-25 ${
                    color === c.name ? "border-black ring-2 ring-black ring-offset-2" : "border-black/10"
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </>
        )}

        <p className="mt-6 text-xs font-medium uppercase tracking-[0.1em]">Size</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {product.sizes.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={size === s}
              disabled={stockFor(product.variantStock, s, color) <= 0}
              onClick={() => setSize(s)}
              className={`min-w-12 border px-4 py-3 text-sm disabled:text-black/25 disabled:line-through ${
                size === s ? "border-black bg-black text-white" : "border-black/20"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {size && stockFor(product.variantStock, size, color) <= 2 && (
          <p className="mt-3 text-xs font-medium text-red-600">
            Only {stockFor(product.variantStock, size, color)} left
          </p>
        )}

        <button
          type="button"
          disabled={!size}
          onClick={() => onAdd(size, color)}
          className="mt-6 w-full bg-black py-4 text-sm font-medium uppercase tracking-[0.15em] text-white disabled:opacity-40"
        >
          {size ? "Add To Bag" : "Select a size"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
