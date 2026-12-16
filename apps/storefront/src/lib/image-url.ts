const MEDIA_ORIGIN = "https://media.luxeallfashion.com/";
export const IMAGE_WIDTHS = [200, 400, 600, 800, 1200, 1600];

// Catalog images are full-size PNGs; this points at a resized WebP copy
// (app/api/img). Anything not from the media bucket is returned unchanged.
export function resizedSrc(src: string, width: number): string {
  if (!src.startsWith(MEDIA_ORIGIN)) return src;
  return `/api/img?p=${encodeURIComponent(src.slice(MEDIA_ORIGIN.length))}&w=${width}`;
}

export function srcSetFor(src: string): string | undefined {
  if (!src.startsWith(MEDIA_ORIGIN)) return undefined;
  return IMAGE_WIDTHS.map((w) => `${resizedSrc(src, w)} ${w}w`).join(", ");
}

// The product page's main photo. Both the gallery and the preload below must
// use this, or the browser fetches a different size and the head start is lost.
export const PRODUCT_PHOTO_SIZES = "(min-width: 1024px) 50vw, 90vw";

// Starts that download while the product page itself is still on its way.
export function preloadProductPhoto(src: string) {
  const srcSet = srcSetFor(src);
  if (!srcSet) return;
  const image = new Image();
  image.sizes = PRODUCT_PHOTO_SIZES;
  image.srcset = srcSet;
}
