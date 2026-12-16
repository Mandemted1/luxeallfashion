import type { Brand } from "@/lib/brands";

// Product listing is designed around 4 images per product — capped here so
// the admin can't upload more than the storefront is meant to show.
export const MAX_PRODUCT_IMAGES = 4;

export interface AdminProductVariant {
  id: string;
  size: string;
  colorName: string;
  colorHex: string;
  sku: string;
  quantity: number;
  priceGhs: number;
}

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  brandName: string | null;
  brand: Brand;
  categoryId: string;
  description: string;
  material: string | null;
  images: string[];
  imageColors: Record<string, string>;
  isActive: boolean;
  isNewIn: boolean;
  variants: AdminProductVariant[];
  // Number of OrderItem rows referencing this product -- deleting a product
  // with order history would break those orders' records, so the admin only
  // allows a hard delete when this is 0 (otherwise Set Inactive is the way).
  orderCount: number;
}

export function productStockTotal(product: AdminProduct): number {
  return product.variants.reduce((sum, variant) => sum + variant.quantity, 0);
}

export function productPriceRangeGhs(product: AdminProduct): { min: number; max: number } {
  const prices = product.variants.map((variant) => variant.priceGhs);
  if (prices.length === 0) return { min: 0, max: 0 };
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// With several colours, each colour gets its own set of photos.
export const MAX_TOTAL_IMAGES = 20;

export const readImageColors = (value: unknown): Record<string, string> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, string>) : {};

// Why one more photo of this colour can't be added, or null if it can.
export function photoLimitError(images: string[], tags: Record<string, string>, color: string | null) {
  if (images.length >= MAX_TOTAL_IMAGES) return `A product can have up to ${MAX_TOTAL_IMAGES} photos.`;
  if (images.filter((url) => (tags[url] ?? null) === color).length >= MAX_PRODUCT_IMAGES) {
    return `Up to ${MAX_PRODUCT_IMAGES} photos ${color ? `for ${color}` : "here"}.`;
  }
  return null;
}
