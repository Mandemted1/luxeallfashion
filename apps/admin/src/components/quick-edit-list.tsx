"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toggleProductActive } from "@/app/(app)/products/actions";
import { PriceField } from "@/components/price-field";
import { SaveNotice } from "@/components/save-notice";
import { StockStepper } from "@/components/stock-stepper";
import type { AdminProduct } from "@/lib/products";
import { useSaveQueue } from "@/lib/use-save-queue";
import { compareVariantSizes } from "@/lib/variant-options";

// Price, stock and visibility for many products without opening any of them.
export function QuickEditList({ products, isOwner, query }: { products: AdminProduct[]; isOwner: boolean; query: string }) {
  const router = useRouter();
  const { save, saving, notice } = useSaveQueue();
  const refresh = () => router.refresh();

  return (
    <ul className="mt-6 flex flex-col divide-y divide-black/10 rounded-xl bg-white ring-1 ring-foreground/8">
      {products.map((product) => (
        <li key={product.id} id={`p-${product.slug}`} aria-label={product.name} className="scroll-mt-4 flex flex-col gap-3 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative h-16 w-13 shrink-0 overflow-hidden rounded-md bg-stone-100">
              {product.images[0] && <Image src={product.images[0]} alt="" fill sizes="56px" className="object-cover" />}
            </div>
            <Link href={`/products/${product.slug}${query}`} className="min-w-40 flex-1 text-sm font-medium hover:underline">
              {product.name}
            </Link>
            <PriceField productId={product.id} name={product.name} prices={product.variants.map((v) => v.priceGhs)} canEdit={isOwner} save={save} onSaved={refresh} />
            <button
              type="button"
              aria-pressed={product.isActive}
              onClick={() => {
                if (!product.isActive && product.variants.some((v) => v.priceGhs <= 0)) return window.alert("Add a price before publishing.");
                if (!product.isActive && !product.images.length && !window.confirm("This product has no photo. Publish it anyway?")) return;
                save(async () => {
                  const result = await toggleProductActive(product.id, !product.isActive);
                  refresh();
                  return result;
                });
              }}
              className={`h-10 w-24 rounded-lg text-sm font-medium ${product.isActive ? "bg-emerald-600 text-white" : "border border-black/20 text-black/60"}`}
            >
              {product.isActive ? "Live" : "Hidden"}
            </button>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {[...product.variants]
              .sort((a, b) => a.colorName.localeCompare(b.colorName) || compareVariantSizes(a.size, b.size))
              .map((variant) => (
                <div key={variant.id} className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5 text-xs text-black/60">
                    <span className="h-3 w-3 rounded-full border border-black/15" style={{ backgroundColor: variant.colorHex }} />
                    {variant.colorName} · {variant.size}
                  </span>
                  <StockStepper variantId={variant.id} quantity={variant.quantity} label={`${product.name} ${variant.size} ${variant.colorName}`} save={save} onSaved={refresh} />
                </div>
              ))}
          </div>
        </li>
      ))}
      <SaveNotice saving={saving} notice={notice} />
    </ul>
  );
}
