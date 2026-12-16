"use client";

import { useState } from "react";
import { ProductGallery } from "@/components/product-gallery";
import { ProductInfoPanel } from "@/components/product-info-panel";
import type { StorefrontProduct } from "@/lib/catalog";
import { photosFor } from "@/lib/photos";
import { stockFor } from "@/lib/variant-stock";

// Holds the chosen colour, so the photos follow it.
export function ProductView({ product }: { product: StorefrontProduct }) {
  // Starts on a colour that can actually be bought.
  const [color, setColor] = useState(
    () =>
      (
        product.colors.find((option) => product.sizes.some((size) => stockFor(product.variantStock, size, option.name) > 0)) ??
        product.colors[0]
      )?.name,
  );

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
      {/* Remounts per colour so it starts on that colour's first photo. */}
      <ProductGallery key={color ?? ""} images={photosFor(product, color)} alt={product.name} />
      <div className="lg:max-w-md">
        <ProductInfoPanel
          product={product}
          description={product.description}
          sizeOptions={product.sizes}
          selectedColor={color}
          onSelectColor={setColor}
        />
      </div>
    </div>
  );
}
