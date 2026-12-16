"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getBagStock } from "@/app/bag/actions";
import { CloseIcon } from "@/components/icons";
import { ProductImage } from "@/components/product-image";
import { closeBag, openBag, useBagOpen, useCart } from "@/lib/cart-context";
import { formatGhs } from "@/lib/currency";

// Closing by hand also drops the ?bag=open left by an old /bag link.
function dismiss() {
  closeBag();
  if (window.location.search.includes("bag=open")) {
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }
}

// The bag: slides in from the right, from the header or after adding an item.
// It stays mounted so it can animate both in and out.
export function MiniBag() {
  const open = useBagOpen();
  const { items, itemCount, removeItem, setQuantity } = useCart();
  const [stock, setStock] = useState<Record<string, number>>({});
  const pathname = usePathname();
  const itemIds = items.map((item) => item.id).join(",");

  // Closes on navigation; /bag redirects here with ?bag=open.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("bag") === "open") openBag();
    return closeBag;
  }, [pathname]);

  // The cart is only a cookie, so check real stock whenever the panel opens:
  // trim quantities that no longer fit and flag anything sold out.
  useEffect(() => {
    if (!open || items.length === 0) return;
    let cancelled = false;
    getBagStock(items).then((result) => {
      if (cancelled) return;
      setStock(result);
      for (const item of items) {
        const available = result[item.id] ?? 0;
        if (available > 0 && item.quantity > available) setQuantity(item.id, available);
      }
    }).catch(() => {
      // Offline: keep the bag as it is. Checkout checks stock again.
    });
    return () => {
      cancelled = true;
    };
    // Re-checking on every quantity tap would loop with the trim above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemIds]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const isSoldOut = (id: string) => stock[id] === 0;
  const hasSoldOut = items.some((item) => isSoldOut(item.id));
  const subtotalGhs = items.reduce(
    (sum, item) => sum + (isSoldOut(item.id) ? 0 : item.priceGhs * item.quantity),
    0,
  );

  return (
    <div
      inert={!open}
      className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${open ? "visible" : "invisible"}`}
    >
      <div
        aria-hidden="true"
        onClick={dismiss}
        className={`absolute inset-0 bg-black/30 transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your bag"
        className={`absolute inset-y-0 right-0 flex w-full flex-col bg-white text-black transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:w-[420px] ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-black/[0.07] px-6">
          <h2 className="text-xs font-medium uppercase tracking-[0.2em]">
            Shopping bag <span className="text-black/40">({itemCount})</span>
          </h2>
          <button type="button" onClick={dismiss} aria-label="Close bag" className="-mr-2 p-2 hover:opacity-60">
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <ul className="flex-1 overflow-y-auto overscroll-contain px-6">
          {items.length === 0 && (
            <li className="py-16 text-center text-sm text-black/40">Your bag is empty.</li>
          )}
          {/* Newest first, so what was just added is at the top. */}
          {[...items].reverse().map((item) => (
            <li key={item.id} className="flex gap-5 border-b border-black/[0.07] py-6 last:border-b-0">
              <Link href={`/products/${item.slug}`} onClick={dismiss} className="relative aspect-[4/5] w-28 shrink-0 self-start bg-stone-100">
                <ProductImage src={item.imageSrc} alt={item.name} sizes="112px" className="object-contain p-1.5" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="break-words text-xs uppercase leading-relaxed tracking-[0.08em]">{item.name}</p>
                <p className="mt-1.5 text-sm font-medium">{formatGhs(item.priceGhs)}</p>
                <p className="mt-2 text-xs text-black/50">
                  Size {item.size}
                  {item.colorName ? ` · ${item.colorName}` : ""}
                </p>
                <div className="mt-auto flex items-center justify-between pt-3">
                  {isSoldOut(item.id) ? (
                    <p className="text-xs font-medium text-red-600">Sold out</p>
                  ) : (
                    <div className="flex items-center border border-black/10 text-sm">
                      <button type="button" onClick={() => setQuantity(item.id, item.quantity - 1)} aria-label="Decrease quantity" className="h-8 w-8">
                        −
                      </button>
                      <span className="w-6 text-center text-xs">{item.quantity}</span>
                      <button type="button" onClick={() => setQuantity(item.id, item.quantity + 1)} disabled={item.quantity >= (stock[item.id] ?? item.quantity)} aria-label="Increase quantity" className="h-8 w-8 disabled:opacity-25">
                        +
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.name} from bag`}
                    className="text-[11px] uppercase tracking-[0.1em] text-black/40 underline underline-offset-4 hover:text-black"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="shrink-0 border-t border-black/[0.07] px-6 pt-5 pb-6">
          <div className="flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-[0.15em] text-black/50">Subtotal</span>
            <span className="text-base font-medium">{formatGhs(subtotalGhs)}</span>
          </div>
          {items.length === 0 ? (
            <Link href="/new-in" onClick={dismiss} className="mt-4 block bg-black py-4 text-center text-xs font-medium uppercase tracking-[0.2em] text-white">
              Shop new arrivals
            </Link>
          ) : hasSoldOut ? (
            <>
              <button type="button" disabled className="mt-4 w-full bg-black py-4 text-xs font-medium uppercase tracking-[0.2em] text-white opacity-40">
                Checkout
              </button>
              <p className="mt-2 text-center text-xs text-red-600">Remove sold-out items to continue.</p>
            </>
          ) : (
            <Link href="/checkout" onClick={dismiss} className="mt-4 block bg-black py-4 text-center text-xs font-medium uppercase tracking-[0.2em] text-white transition-colors hover:bg-stone-800">
              Checkout
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
