import type { MetadataRoute } from "next";
import { prisma } from "@luxe/database";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    select: { slug: true, updatedAt: true },
  });
  const pages = ["", "/new-in", "/og-luxemen", "/chicstyle", "/kiddies-space-gh", "/faqs", "/contact"];
  return [
    ...pages.map((path) => ({ url: `${SITE_URL}${path}` })),
    ...products.map((p) => ({ url: `${SITE_URL}/products/${p.slug}`, lastModified: p.updatedAt })),
  ];
}
