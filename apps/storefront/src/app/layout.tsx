import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { MiniBag } from "@/components/mini-bag";
import { MaintenanceScreen } from "@/components/maintenance-screen";
import { NewsletterPopup } from "@/components/newsletter-popup";
import { NewsletterSection } from "@/components/newsletter-section";
import { Reveal } from "@/components/reveal";
import { SiteFooter } from "@/components/site-footer";
import { VisitorBeacon } from "@/components/visitor-beacon";
import { CartProvider } from "@/lib/cart-context";
import { getHeroContent } from "@/lib/homepage-content";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: "Luxe All Fashion", images: ["/android-chrome-512x512.png"] },
  title: "Luxe Fashion | OG Luxemen | Chicstyle | Kiddies Space GH",
  description:
    "Premium, verified UK/US fashion: menswear, womenswear, and kidswear, delivered nationwide across Ghana.",
  manifest: "/site.webmanifest",
};

// Newsletter heading and footer social links read straight from the
// database — without this, Next.js would bake them in at build/first-render
// time and admin edits wouldn't show up until the next deploy. Same
// reasoning as checkout/page.tsx's delivery-region fetch.
export const dynamic = "force-dynamic";

const isMaintenanceMode = process.env.NEXT_PUBLIC_MAINTENANCE_MODE === "true";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  if (isMaintenanceMode) {
    return (
      <html
        lang="en"
        className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      >
        <body className="min-h-full bg-white text-black">
          <MaintenanceScreen />
        </body>
      </html>
    );
  }

  // Every page renders through here, so a database hiccup must not take down the
  // whole site. The page itself then shows the branded error screen if it needs to.
  const { newsletterHeading, popupEnabled, popupHeading, popupBody } =
    await getHeroContent().catch((error) => {
      console.error("Could not load homepage settings", error);
      return {
        newsletterHeading: "Join our newsletter",
        popupEnabled: false,
        popupHeading: "",
        popupBody: "",
      };
    });

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-white text-black">
        <VisitorBeacon />
        <CartProvider>
          <main className="flex-1">{children}</main>
          <Reveal>
            <NewsletterSection heading={newsletterHeading} />
          </Reveal>
          <SiteFooter />
          <MiniBag />
        </CartProvider>
        <NewsletterPopup enabled={popupEnabled} heading={popupHeading} body={popupBody} />
      </body>
    </html>
  );
}