"use client";

import type { Brand as PrismaBrand } from "@luxe/database";
import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  getMobileNavCategories,
  type MobileNavCategoriesByBrand,
} from "@/app/mobile-nav-actions";
import { ChevronRightIcon, CloseIcon, SearchIcon } from "@/components/icons";
import { signOut, useSession } from "@/lib/auth-client";
import { openBag, useCart } from "@/lib/cart-context";
import { primaryNav } from "@/lib/nav";

const brandTabs: { key: PrismaBrand; short: string; label: string; href: string }[] = [
  { key: "OG_LUXEMEN", short: "Men", label: "OG Luxemen", href: "/og-luxemen" },
  { key: "CHICSTYLE", short: "Women", label: "Chicstyle", href: "/chicstyle" },
  { key: "KIDDIES_SPACE_GH", short: "Kids", label: "Kiddies Space GH", href: "/kiddies-space-gh" },
];

// SiteHeader isn't in a shared layout — it remounts on every full page
// navigation — so without a module-level cache, the mobile menu's
// category list would refetch from scratch (and briefly show nothing)
// every single time it's opened on a new page. This survives remounts
// for the life of the tab, the same way cart-context.tsx caches the cart
// outside React state; it only resets on a hard reload.
let cachedNavCategories: MobileNavCategoriesByBrand | null = null;
let navCategoriesPromise: Promise<MobileNavCategoriesByBrand> | null = null;

function loadNavCategories(): Promise<MobileNavCategoriesByBrand> {
  if (cachedNavCategories) return Promise.resolve(cachedNavCategories);
  navCategoriesPromise ??= getMobileNavCategories()
    .then((data) => {
      cachedNavCategories = data;
      return data;
    })
    .catch((error) => {
      // Forget the failure, so opening the menu again retries.
      navCategoriesPromise = null;
      throw error;
    });
  return navCategoriesPromise;
}

// Header starts transparent, overlaid on the hero. Once the hero scrolls
// out from under it, it switches to a solid white bar so nav text stays
// legible over whatever content is behind it.
const SCROLLED_THRESHOLD_OFFSET = 96;

function subscribeToScroll(callback: () => void) {
  window.addEventListener("scroll", callback, { passive: true });
  window.addEventListener("resize", callback);
  return () => {
    window.removeEventListener("scroll", callback);
    window.removeEventListener("resize", callback);
  };
}

function getIsScrolledPastHero() {
  return window.scrollY > window.innerHeight - SCROLLED_THRESHOLD_OFFSET;
}

function getServerSnapshot() {
  return false;
}

function useIsScrolledPastHero() {
  return useSyncExternalStore(
    subscribeToScroll,
    getIsScrolledPastHero,
    getServerSnapshot,
  );
}

const iconLinkClass =
  "text-[11px] font-medium uppercase tracking-[0.18em] hover:opacity-70 transition-opacity";

// The brand/category pages behind these links do real, uncached database
// work on every visit, so a tap can take a couple of seconds even when
// everything's working — with nothing else on screen to show for it,
// that reads as broken. This gives each link its own pending dot via
// Next's useLinkStatus (must live in a Link descendant, hence separate
// component), reserved space and a short fade-in delay so a fast
// navigation never flashes it.
function LinkPendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`ml-2 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-current transition-opacity delay-150 duration-200 ${
        pending ? "animate-pulse opacity-50" : "opacity-0"
      }`}
    />
  );
}

// -mx/px lets the pressed state bleed past the text without shifting it.
const menuRowClass =
  "-mx-2 flex items-center justify-between rounded px-2 py-3.5 text-[15px] transition-colors active:bg-stone-100";

const HEADER_HEIGHT = 64;
const BANNER_HEIGHT = 44;

interface SiteHeaderProps {
  // Only the homepage has a dark hero for the header to start transparent
  // over. Every other page defaults to the solid style from the start.
  transparentOverHero?: boolean;
  // A brand's promo strip — sits above the nav bar, full width, and pushes
  // the header (and everything positioned relative to it) down by its own
  // height rather than overlapping it.
  topBanner?: string | null;
}

export function SiteHeader({
  transparentOverHero = false,
  topBanner,
}: SiteHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, isPending: sessionPending } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeBrandTab, setActiveBrandTab] = useState<PrismaBrand>("OG_LUXEMEN");
  const [navCategories, setNavCategories] = useState<MobileNavCategoriesByBrand | null>(
    cachedNavCategories,
  );
  const { itemCount } = useCart();
  const scrolledPastHero = useIsScrolledPastHero();
  // An open menu always gets the solid bar, so the hero never shows through.
  const scrolled = !transparentOverHero || scrolledPastHero || menuOpen;
  const headerTop = topBanner ? BANNER_HEIGHT : 0;
  const overlayTop = HEADER_HEIGHT + headerTop;
  const activeTab = brandTabs.find((tab) => tab.key === activeBrandTab)!;

  // Lock body scroll while the mobile menu or search overlay is open.
  useEffect(() => {
    document.body.style.overflow = menuOpen || searchOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen, searchOpen]);

  // Close the mobile menu once a navigation actually lands, rather than
  // in each link's own onClick — closing it there unmounts the very
  // link mid-click and can race with (and cancel) the navigation it was
  // trying to make. This is syncing to the URL, an external source of
  // truth, not state derived from props/state React already has.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Close search with Escape.
  useEffect(() => {
    if (!searchOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSearchOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [searchOpen]);

  // Fetched eagerly on mount (not gated behind menuOpen) so the data is
  // usually already there by the time someone actually taps the
  // hamburger — a plain, cheap id/name/parentId list, cheap enough that
  // paying for it on every page beats a blank menu on first tap. Once
  // cachedNavCategories is warm this resolves instantly with no request.
  useEffect(() => {
    if (navCategories) return;
    let cancelled = false;
    loadNavCategories().then((data) => {
      if (!cancelled) setNavCategories(data);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [navCategories]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setSearchOpen(false);
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  async function handleSignOut() {
    await signOut();
    setMenuOpen(false);
    router.push("/");
    router.refresh();
  }

  return (
    <>
      {topBanner && (
        <div
          className="fixed inset-x-0 top-0 z-40 flex items-center justify-center bg-black px-4 text-center text-xs font-medium uppercase tracking-[0.08em] text-white sm:px-6 lg:px-10"
          style={{ height: BANNER_HEIGHT }}
        >
          {topBanner}
        </div>
      )}
      <header
        className={`fixed inset-x-0 z-30 transition-colors duration-300 ${
          scrolled ? "text-black" : "text-white"
        }`}
        style={{ top: headerTop }}
      >
      <div
        className={`flex items-center justify-between gap-4 px-4 py-4 backdrop-blur-[2px] transition-colors duration-300 sm:px-6 lg:px-10 ${
          scrolled
            ? `border-b border-black/10 ${menuOpen ? "bg-white" : "bg-white/95"}`
            : "bg-black/25"
        }`}
      >
        {/* Left: desktop nav / mobile menu toggle */}
        <div className="flex flex-1 items-center">
          <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
            {primaryNav.map((item) => (
              <Link key={item.href} href={item.href} className={`${iconLinkClass} whitespace-nowrap`}>
                {item.label}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={
              menuOpen
                ? "flex h-8 w-8 items-center justify-center text-black lg:hidden"
                : "flex h-8 w-8 flex-col items-start justify-center gap-[5px] lg:hidden"
            }
          >
            {menuOpen ? (
              <CloseIcon className="h-5 w-5" />
            ) : (
              <>
                <span className="h-px w-6 bg-current" />
                <span className="h-px w-6 bg-current" />
                <span className="h-px w-6 bg-current" />
              </>
            )}
          </button>
        </div>

        {/* Center: logo mark */}
        <Link
          href="/"
          className="flex shrink-0 flex-col items-center gap-1 text-center"
        >
          <span className="relative h-7 w-7">
            <Image
              src="/logo-mark.png"
              alt="Luxe All Fashion"
              fill
              sizes="28px"
              priority
              className={`object-contain transition-opacity duration-300 ${
                scrolled ? "opacity-0" : "opacity-100"
              }`}
            />
            <Image
              src="/logo-mark-dark.png"
              alt=""
              aria-hidden="true"
              fill
              sizes="28px"
              priority
              className={`object-contain transition-opacity duration-300 ${
                scrolled ? "opacity-100" : "opacity-0"
              }`}
            />
          </span>
          <span
            className={`hidden text-[9px] font-medium uppercase tracking-[0.15em] transition-colors duration-300 xl:block ${
              scrolled ? "text-black/70" : "text-white/80"
            }`}
          >
            OG Luxemen | Chicstyle | Kiddies Space GH
          </span>
        </Link>

        {/* Right: utility links */}
        <div className="flex flex-1 items-center justify-end gap-5">
          <Link
            href="/contact"
            className={`${iconLinkClass} hidden sm:inline`}
          >
            Contact
          </Link>
          <button
            type="button"
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((v) => !v)}
            className={iconLinkClass}
          >
            Search
          </button>
          <Link
            href="/account"
            aria-label="Account"
            className={`${iconLinkClass} hidden sm:inline`}
          >
            Account
          </Link>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openBag();
            }}
            aria-label={`Bag${itemCount > 0 ? `, ${itemCount} item${itemCount === 1 ? "" : "s"}` : ""}`}
            className={`${iconLinkClass} inline-flex items-center gap-1.5`}
          >
            Bag
            {itemCount > 0 && (
              <span
                className={`flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold normal-case tracking-normal ${
                  scrolled ? "bg-black text-white" : "bg-white text-black"
                }`}
              >
                {itemCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile full-screen nav */}
      {menuOpen && (
        <div
          className="menu-in fixed inset-x-0 bottom-0 z-20 overflow-y-auto overscroll-contain bg-white text-black lg:hidden"
          style={{ top: overlayTop }}
        >
          <div className="relative mx-5 grid grid-cols-3 border-b border-black/[0.07]">
            {brandTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveBrandTab(tab.key)}
                aria-pressed={activeBrandTab === tab.key}
                className={`py-4 text-xs font-semibold uppercase tracking-[0.18em] transition-colors duration-300 ${
                  activeBrandTab === tab.key ? "text-black" : "text-black/40"
                }`}
              >
                {tab.short}
              </button>
            ))}
            <span
              aria-hidden="true"
              className="absolute -bottom-px left-0 h-px w-1/3 bg-black transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${brandTabs.indexOf(activeTab) * 100}%)` }}
            />
          </div>

          <nav key={activeBrandTab} aria-label={activeTab.label} className="menu-in px-5">
            {/* First in the list and styled like every other row. */}
            <ul className="pt-2">
              <li className="border-b border-black/[0.07]">
                <Link href={activeTab.href} aria-label={`All in ${activeTab.label}`} className={menuRowClass}>
                  <span className="flex items-center">
                    All In
                    <LinkPendingDot />
                  </span>
                  <ChevronRightIcon className="h-3.5 w-3.5 text-black/30" />
                </Link>
              </li>
            </ul>

            {navCategories ? (
              // Two groups (Boys/Girls) sit side by side; a single list runs full width.
              <div className={navCategories[activeBrandTab].length > 1 ? "grid grid-cols-2 gap-x-5" : ""}>
                {navCategories[activeBrandTab].map((section, index) => (
                  <div key={section.heading ?? `standalone-${index}`} className={section.heading ? "" : "col-span-2"}>
                    {section.heading && (
                      <h3 className="pt-6 pb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-black/40">
                        {section.heading}
                      </h3>
                    )}
                    <ul>
                      {section.categories.map((category) => (
                        <li key={category.id} className="border-b border-black/[0.07]">
                          <Link
                            href={`${activeTab.href}?category=${category.id}`}
                            className={menuRowClass}
                          >
                            <span className="flex items-center">
                              {category.name}
                              <LinkPendingDot />
                            </span>
                            {!section.heading && <ChevronRightIcon className="h-3.5 w-3.5 text-black/30" />}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-5 py-6" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-4 w-1/3 animate-pulse rounded bg-black/10" />
                ))}
              </div>
            )}
          </nav>

          <div className="mt-8 bg-stone-50 px-5 pt-6 pb-10">
            <ul className="flex flex-col gap-4 text-[15px]">
              <li>
                <Link href="/new-in" className="flex items-center">
                  New In
                  <LinkPendingDot />
                </Link>
              </li>
              <li>
                <Link href="/track" className="flex items-center">
                  Track your order
                  <LinkPendingDot />
                </Link>
              </li>
              <li>
                <Link href="/contact" className="flex items-center">
                  Contact us
                  <LinkPendingDot />
                </Link>
              </li>
              <li>
                <Link href="/faqs" className="flex items-center">
                  Delivery &amp; FAQs
                  <LinkPendingDot />
                </Link>
              </li>
            </ul>

            {sessionPending ? (
              // Briefly true on every fresh page load — showing the
              // signed-out buttons here would flash at a signed-in customer.
              <div className="mt-6 h-12 animate-pulse rounded bg-black/10" aria-hidden="true" />
            ) : session?.user ? (
              <>
                <p className="mt-6 text-sm text-black/50">Hi, {session.user.name}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 text-center text-xs font-medium uppercase tracking-[0.12em]">
                  <Link href="/account" className="bg-black py-4 text-white">
                    My account
                  </Link>
                  <button type="button" onClick={handleSignOut} className="border border-black/20 bg-white py-4 uppercase">
                    Sign out
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 text-center text-xs font-medium uppercase tracking-[0.12em]">
                <Link href="/account" className="bg-black py-4 text-white">
                  Sign in
                </Link>
                <Link href="/account?mode=register" className="border border-black/20 bg-white py-4">
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search overlay: solid input panel over a blurred scrim of the
          page content, dropped down from directly below the header. */}
      {searchOpen && (
        <>
          <div
            className="fixed inset-x-0 bottom-0 z-40 bg-white/10 backdrop-blur-md"
            style={{ top: overlayTop }}
            onClick={() => setSearchOpen(false)}
          />
          <div
            className="fixed inset-x-0 z-50 border-b border-black/10 bg-white px-4 py-6 text-black sm:px-6 lg:px-10"
            style={{ top: overlayTop }}
          >
            <form
              onSubmit={handleSearchSubmit}
              className="ml-auto flex w-full max-w-sm items-end gap-6 border-b border-black pb-2"
            >
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Enter keyword"
                className="flex-1 bg-transparent text-xs uppercase tracking-[0.15em] text-black placeholder:text-black/50 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                aria-label="Search"
                className="shrink-0 hover:opacity-60"
              >
                <SearchIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="shrink-0 hover:opacity-60"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </form>
          </div>
        </>
      )}
      </header>
    </>
  );
}
