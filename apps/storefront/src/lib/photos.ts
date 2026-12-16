import type { StorefrontProduct } from "@/lib/catalog";

// The chosen colour's own photos, else the ones not tied to any colour.
export function photosFor(product: Pick<StorefrontProduct, "images" | "imageColors" | "colors">, color?: string) {
  const own = product.images.filter((url) => color && product.imageColors[url] === color);
  if (own.length) return own;
  const names = new Set(product.colors.map((option) => option.name));
  const general = product.images.filter((url) => !names.has(product.imageColors[url]));
  return general.length ? general : product.images;
}
