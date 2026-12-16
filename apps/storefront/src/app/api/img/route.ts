import sharp from "sharp";
import type { NextRequest } from "next/server";
import { IMAGE_WIDTHS } from "@/lib/image-url";

// Resizes a media-bucket image once; the CDN then serves the cached copy.
// Only a path inside our own bucket is accepted, never a full URL.
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("p") ?? "";
  const width = Number(request.nextUrl.searchParams.get("w"));
  if (!/^[\w\-./]+$/.test(path) || path.includes("..") || !IMAGE_WIDTHS.includes(width)) {
    return new Response("Bad request", { status: 400 });
  }
  const origin = (process.env.R2_PUBLIC_URL ?? "https://media.luxeallfashion.com").replace(/\/$/, "");
  const source = await fetch(`${origin}/${path}`, { cache: "no-store" });
  if (!source.ok) return new Response("Not found", { status: 404 });

  // Link previews (WhatsApp and the like) are most reliable with JPEG.
  const jpeg = request.nextUrl.searchParams.get("f") === "jpg";
  const resized = sharp(Buffer.from(await source.arrayBuffer()))
    .rotate()
    .resize({ width, withoutEnlargement: true });
  const output = await (jpeg
    ? resized.flatten({ background: "#e7e5e4" }).jpeg({ quality: 80 })
    : resized.webp({ quality: 78 })
  ).toBuffer();

  return new Response(new Uint8Array(output), {
    headers: {
      "Content-Type": jpeg ? "image/jpeg" : "image/webp",
      // Uploaded files get unique names, so a cached copy never goes stale.
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}
