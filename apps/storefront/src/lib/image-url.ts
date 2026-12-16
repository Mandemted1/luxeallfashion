const MEDIA_ORIGIN = "https://media.luxeallfashion.com/";
export const IMAGE_WIDTHS = [200, 400, 800, 1600];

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
