import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Nothing should ever show the admin inside a frame: a page that did could
  // trick a signed-in owner into clicking things (clickjacking).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Same reasoning as the storefront's next.config.ts: Vercel's image
  // optimizer has a shared monthly quota across both apps on this account,
  // and admin's own product-image previews were contributing to it too.
  // Serving R2 images as-is here keeps that quota free for what actually
  // needs it, and admin doesn't need responsive/format-converted images
  // for internal use anyway.
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
};

export default nextConfig;