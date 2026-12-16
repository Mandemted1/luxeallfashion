"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { recordSale, searchSaleProducts, type RecordSaleInput, type SaleProduct } from "@/app/(app)/orders/new/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatGhs } from "@/lib/currency";

type Variant = SaleProduct["variants"][number];

interface Line {
  variantId: string;
  name: string;
  detail: string;
  image: string | null;
  listPrice: number;
  price: string; // cedis, as typed
  quantity: number;
  max: number;
}

const label = "text-xs font-medium uppercase tracking-[0.1em] text-black/50";

function Choice<T extends string>({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: T | "";
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className={label}>{title}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(key)}
            className={`min-h-11 flex-1 rounded-lg border px-3 text-sm ${value === key ? "border-black bg-black text-white" : "border-black/15 bg-white"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function RecordSaleForm({ canChangePrice }: { canChangePrice: boolean }) {
  const router = useRouter();
  const [clientRef] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SaleProduct[] | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [channel, setChannel] = useState<RecordSaleInput["channel"] | "">("");
  const [method, setMethod] = useState<RecordSaleInput["paymentMethod"] | "">("");
  const [fulfilment, setFulfilment] = useState<"taken" | "deliver">("taken");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [soldOn, setSoldOn] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let stale = false;
    const timeout = setTimeout(async () => {
      try {
        const found = await searchSaleProducts(term);
        if (stale) return;
        setResults(found);
        setSearchFailed(false);
      } catch {
        if (!stale) setSearchFailed(true);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timeout);
    };
  }, [term]);

  // Warn before leaving with items still unsaved.
  useEffect(() => {
    if (!lines.length || saving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [lines.length, saving]);

  function add(product: SaleProduct, variant: Variant) {
    setError("");
    setLines((current) => {
      if (current.some((line) => line.variantId === variant.id)) {
        return current.map((line) =>
          line.variantId === variant.id ? { ...line, quantity: Math.min(line.max, line.quantity + 1) } : line,
        );
      }
      return [
        ...current,
        {
          variantId: variant.id,
          name: product.name,
          detail: `${variant.size} · ${variant.colorName}`,
          image: product.image,
          listPrice: variant.priceGhs,
          price: String(variant.priceGhs / 100),
          quantity: 1,
          max: variant.quantity,
        },
      ];
    });
    setQuery("");
    setResults(null);
  }

  const update = (id: string, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.variantId === id ? { ...line, ...patch } : line)));
  const pesewas = (line: Line) => Math.round(Number(line.price) * 100);
  const total = lines.reduce((sum, line) => sum + (pesewas(line) || 0) * line.quantity, 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!lines.length) return setError("Add at least one item.");
    if (lines.some((line) => line.price.trim() === "")) return setError("Every item needs a price.");
    if (!channel) return setError("Choose where it was sold.");
    if (!method) return setError("Choose how they paid.");
    setSaving(true);
    setError("");
    try {
      const result = await recordSale({
        clientRef,
        channel,
        paymentMethod: method,
        items: lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity, priceGhs: pesewas(line) })),
        name,
        phone,
        delivery: fulfilment === "deliver" ? { address } : null,
        soldOn,
      });
      if (result.orderNumber === undefined) {
        setError(result.error ?? "Couldn't save the sale.");
        setSaving(false);
        return;
      }
      router.push(`/orders/${result.orderNumber}`);
    } catch {
      setError("No connection. Tap Save again, it won't be recorded twice.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-6 pb-10">
      <div>
        <label className={label} htmlFor="sale-search">
          Find the item
        </label>
        <Input
          id="sale-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
          placeholder="Type the product name"
          autoComplete="off"
          className="mt-2 h-11"
        />
        {searchFailed && <p className="mt-2 text-sm text-red-600">Search failed. Check your connection.</p>}
        {term.length >= 2 && !searchFailed && results === null && <p className="mt-2 text-sm text-black/50">Searching...</p>}
        {term.length >= 2 && results?.length === 0 && <p className="mt-2 text-sm text-black/50">No product by that name.</p>}
        {term.length >= 2 && !!results?.length && (
          <ul className="mt-2 max-h-96 divide-y divide-black/10 overflow-y-auto rounded-lg border border-black/10 bg-white">
            {results.map((product) => (
              <li key={product.id} className="flex gap-3 p-3">
                <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded bg-stone-100">
                  {product.image && <Image src={product.image} alt="" fill sizes="64px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{product.name}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {product.variants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={variant.quantity === 0}
                        onClick={() => add(product, variant)}
                        className="min-h-11 rounded-lg border border-black/15 px-3 text-left text-xs hover:border-black disabled:opacity-40"
                      >
                        <span className="block font-medium">
                          {variant.size} · {variant.colorName}
                        </span>
                        <span className="text-black/50">
                          {formatGhs(variant.priceGhs)} · {variant.quantity === 0 ? "sold out" : `${variant.quantity} left`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="divide-y divide-black/10 rounded-lg border border-black/10 bg-white">
          {lines.map((line) => (
            <li key={line.variantId} className="flex gap-3 p-3">
              <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded bg-stone-100">
                {line.image && <Image src={line.image} alt="" fill sizes="64px" className="object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{line.name}</p>
                <p className="text-xs text-black/50">{line.detail}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <div className="flex items-center rounded-lg border border-black/15">
                    <button type="button" aria-label="One less" disabled={line.quantity <= 1} onClick={() => update(line.variantId, { quantity: line.quantity - 1 })} className="h-11 w-11 disabled:opacity-30">
                      −
                    </button>
                    <span className="w-6 text-center text-sm">{line.quantity}</span>
                    <button type="button" aria-label="One more" disabled={line.quantity >= line.max} onClick={() => update(line.variantId, { quantity: line.quantity + 1 })} className="h-11 w-11 disabled:opacity-30">
                      +
                    </button>
                  </div>
                  {canChangePrice ? (
                    <label className="flex items-center gap-2 text-sm">
                      ₵
                      <Input type="number" inputMode="decimal" min={0} step="0.01" value={line.price} onChange={(event) => update(line.variantId, { price: event.target.value })} aria-label={`Price of ${line.name}`} className="h-11 w-24" />
                    </label>
                  ) : (
                    <span className="text-sm">{formatGhs(line.listPrice)}</span>
                  )}
                  <button type="button" onClick={() => setLines((current) => current.filter((other) => other.variantId !== line.variantId))} className="ml-auto min-h-11 text-xs text-black/50 underline">
                    Remove
                  </button>
                </div>
                {canChangePrice && pesewas(line) !== line.listPrice && (
                  <p className="mt-1 text-xs text-amber-700">Usual price {formatGhs(line.listPrice)}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Choice title="Where was it sold?" value={channel} onChange={(next) => { setChannel(next); setError(""); }} options={[["WALK_IN", "Walk-in"], ["WHATSAPP", "WhatsApp"], ["INSTAGRAM", "Instagram"]]} />
      <Choice title="How did they pay?" value={method} onChange={(next) => { setMethod(next); setError(""); }} options={[["CASH", "Cash"], ["MOBILE_MONEY", "Mobile money"], ["BANK_TRANSFER", "Bank"]]} />
      <Choice title="Where is it now?" value={fulfilment} onChange={setFulfilment} options={[["taken", "Taken now"], ["deliver", "To be delivered"]]} />

      <div className="flex flex-col gap-3">
        <p className={label}>Customer {fulfilment === "taken" && "(optional)"}</p>
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Customer name" className="h-11" />
        <Input type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Phone, e.g. 024 000 0000" aria-label="Customer phone" className="h-11" />
        {fulfilment === "deliver" && (
          <Input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Delivery address or landmark" aria-label="Delivery address" className="h-11" />
        )}
      </div>

      <label className="flex flex-col gap-2">
        <span className={label}>Date sold (only for past sales from your book)</span>
        <Input type="date" value={soldOn} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setSoldOn(event.target.value)} className="h-11" />
      </label>

      <div className="flex items-center justify-between border-t border-black/10 pt-4 text-lg font-semibold">
        <span>Total</span>
        <span>{formatGhs(total)}</span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <Button type="submit" disabled={saving} className="h-12 text-base">
        {saving ? "Saving..." : "Save sale"}
      </Button>
    </form>
  );
}
