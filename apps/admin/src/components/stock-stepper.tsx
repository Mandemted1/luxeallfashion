"use client";

import { useEffect, useRef, useState } from "react";
import { updateVariantStock } from "@/app/(app)/products/actions";
import type { SaveQueue } from "@/lib/use-save-queue";

export function StockStepper({
  variantId,
  quantity,
  label,
  save,
  onSaved,
}: {
  variantId: string;
  quantity: number;
  label: string;
  save: SaveQueue["save"];
  onSaved: () => void;
}) {
  const [value, setValue] = useState(String(quantity));
  // Follow the real number when it changes underneath (a sale, a refresh).
  const [seen, setSeen] = useState(quantity);
  if (seen !== quantity) {
    setSeen(quantity);
    setValue(String(quantity));
  }
  const saved = useRef(quantity);
  const wanted = useRef(quantity);
  useEffect(() => {
    saved.current = quantity;
    wanted.current = quantity;
  }, [quantity]);

  function commit(next: number) {
    const target = Math.max(0, Math.round(next));
    setValue(String(target));
    wanted.current = target;
    save(async () => {
      // Several quick taps become one save.
      const latest = wanted.current;
      if (latest === saved.current) return { skipped: true };
      const result = await updateVariantStock(variantId, latest, saved.current);
      if (!result.error) saved.current = latest;
      else setValue(String(saved.current));
      onSaved();
      return result;
    });
  }

  const button = "flex h-10 w-9 shrink-0 items-center justify-center text-lg text-black/60 hover:bg-stone-100 disabled:opacity-30";
  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border border-black/15 bg-white">
      <button type="button" className={button} aria-label={`Less ${label}`} disabled={Number(value) <= 0} onClick={() => commit(Number(value) - 1)}>
        −
      </button>
      <input
        inputMode="numeric"
        value={value}
        aria-label={`Stock for ${label}`}
        onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
        onBlur={() => (value === "" ? setValue(String(saved.current)) : commit(Number(value)))}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className={`h-10 w-10 text-center text-sm outline-none focus:bg-stone-50 ${value === "0" ? "text-red-600" : ""}`}
      />
      <button type="button" className={button} aria-label={`More ${label}`} onClick={() => commit(Number(value) + 1)}>
        +
      </button>
    </div>
  );
}
