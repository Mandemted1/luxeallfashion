import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/img"], disallow: ["/checkout", "/bag", "/account"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
