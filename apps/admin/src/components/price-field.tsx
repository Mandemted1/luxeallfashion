"use client";

import { useState } from "react";
import { setProductPrice } from "@/app/(app)/products/actions";
import { formatGhs } from "@/lib/currency";
import type { SaveQueue } from "@/lib/use-save-queue";

// One price for every size and colour, which is how most products are sold.
export function PriceField({
  productId,
  name,
  prices,
  canEdit,
  save,
  onSaved,
}: {
  productId: string;
  name: string;
  prices: number[];
  canEdit: boolean;
  save: SaveQueue["save"];
  onSaved: () => void;
}) {
  const same = prices.length > 0 && prices.every((price) => price === prices[0]);
  const current = same && prices[0] > 0 ? String(prices[0] / 100) : "";
  const [value, setValue] = useState(current);
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setValue(current);
  }

  const range = prices.length && !same ? `${formatGhs(Math.min(...prices))} – ${formatGhs(Math.max(...prices))}` : "";
  if (!canEdit) return <span className="text-lg font-semibold">{range || (current ? formatGhs(prices[0]) : "No price")}</span>;

  function commit() {
    const price = Math.round(Number(value) * 100);
    if (value === current || !(price > 0)) return setValue(current);
    if (range && !window.confirm(`Sizes have different prices (${range}). Set them all to GH₵${value}?`)) return setValue("");
    save(async () => {
      const result = await setProductPrice(productId, price);
      if (!result.error) onSaved();
      return result;
    });
  }

  return (
    <label className="inline-flex items-center gap-2">
      <span className="text-sm text-black/50">GH₵</span>
      <input
        inputMode="decimal"
        value={value}
        placeholder={range ? "Mixed" : "0"}
        aria-label={`Price of ${name}`}
        disabled={!prices.length}
        onChange={(event) => setValue(event.target.value.replace(/[^0-9.]/g, ""))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="h-11 w-28 rounded-lg border border-black/15 bg-white px-3 text-lg font-semibold outline-none focus:border-black disabled:opacity-40"
      />
    </label>
  );
}
