"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { createProduct } from "@/app/(app)/products/actions";
import { ColorPhotos } from "@/components/color-photos";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ColorPicker, SizePicker } from "@/components/variant-pickers";
import { brandFilters, type Brand } from "@/lib/brands";
import { colorHexFor, isSizeless } from "@/lib/variant-options";

const labelClass = "flex flex-col gap-1.5 text-xs font-medium tracking-[0.1em] text-black/50 uppercase";

const brands = brandFilters.map((filter) => filter.value).filter((value): value is Brand => value !== "all");

// The brands already used most in the shop.
const COMMON_BRANDS = ["Zara", "Reiss", "Mango", "Steve Madden", "Hackett", "Tommy Hilfiger", "Kurt Geiger", "River Island", "ALDO", "H&M", "Cole Haan"];

const toggle = (list: string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

type Section = "brand" | "colour" | "sizes" | "details";

function Row({
  title,
  value,
  placeholder,
  open,
  onToggle,
  children,
  done = "Done",
}: {
  done?: string;
  title: string;
  value: string;
  placeholder: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div data-row className="scroll-mb-24 border-b border-black/10">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 text-left text-sm">
        <span className="font-medium">{title}</span>
        <span className={`ml-auto truncate ${value ? "text-black" : "text-black/40"}`}>{value || placeholder}</span>
        <span aria-hidden className="w-3 text-center text-lg leading-none text-black/40">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="pb-4">
          {children}
          <Button
            type="button"
            variant="secondary"
            className="mt-4 h-11 w-full"
            onClick={(event) => {
              const row = event.currentTarget.closest("[data-row]");
              onToggle();
              // Keeps the closed line on screen, so the choice can be seen.
              requestAnimationFrame(() => row?.scrollIntoView({ block: "nearest" }));
            }}
          >
            {done}
          </Button>
        </div>
      )}
    </div>
  );
}

export function NewProductForm({
  categories,
  onCreated,
  onDirtyChange,
}: {
  categories: { id: string; brand: Brand; name: string; parentId: string | null }[];
  onCreated: (slug: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState<Brand>(brands[0]);
  const [categoryId, setCategoryId] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [imageColors, setImageColors] = useState<Record<string, string>>({});
  const [price, setPrice] = useState("");
  const [colors, setColors] = useState<{ name: string; hex: string }[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  // Keyed by size and colour. Anything not typed over is 1, the usual stock.
  const [stock, setStock] = useState<Record<string, string>>({});
  const [description, setDescription] = useState("");
  const [brandName, setBrandName] = useState("");
  const [material, setMaterial] = useState("");
  const [isNewIn, setIsNewIn] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState<"" | "publish" | "draft">("");

  const [open, setOpen] = useState<Section | null>(null);
  const toggleSection = (section: Section) => setOpen((current) => (current === section ? null : section));

  const inStore = categories.filter((category) => category.brand === brand);
  const childrenOf = (id: string) => inStore.filter((category) => category.parentId === id);
  const categoryName = inStore.find((category) => category.id === categoryId)?.name ?? "";

  const sizeless = isSizeless(categoryName);
  // No colour picked means the item comes as it is; no size means one size.
  const chosenColors = colors.length ? colors : [{ name: "Assorted", hex: colorHexFor("Assorted") }];
  const chosenSizes = sizes.length ? sizes : sizeless ? ["One Size"] : [];
  const combos = chosenSizes.flatMap((size) =>
    chosenColors.map((color) => ({ size, color: color.name, hex: color.hex, key: `${size}|${color.name}` })),
  );

  async function save(publish: boolean) {
    const missing = !name.trim()
      ? "Enter a name."
      : !categoryId
        ? "Choose a category."
        : !(Number(price) > 0)
          ? "Enter a price."
          : !chosenSizes.length
            ? "Tap at least one size."
            : "";
    if (missing === "Tap at least one size.") setOpen("sizes");
    if (missing) return setError(missing);
    if (publish && !images.length && !window.confirm("Publish without a photo?")) return;

    setSubmitting(publish ? "publish" : "draft");
    setError("");
    try {
      const result = await createProduct({
        name,
        brandName,
        brand,
        categoryId,
        description,
        material,
        images,
        // Only colours that are still chosen.
        imageColors: Object.fromEntries(
          images.filter((url) => colors.some((color) => color.name === imageColors[url])).map((url) => [url, imageColors[url]]),
        ),
        isNewIn,
        isActive: publish,
        variants: combos.map(({ size, color, hex, key }) => ({
          size,
          colorName: color,
          colorHex: hex,
          priceGhs: Math.round(Number(price) * 100),
          quantity: Math.max(0, Math.round(Number(stock[key] ?? 1) || 0)),
        })),
      });
      if (result.error || !result.slug) {
        setError(result.error ?? "Couldn't create the product. Try again.");
        setSubmitting("");
        return;
      }
      onDirtyChange?.(false);
      onCreated(result.slug);
    } catch {
      setError("Couldn't save. Check your connection and try again.");
      setSubmitting("");
    }
  }

  return (
    <form
      onSubmit={(event: FormEvent) => event.preventDefault()}
      onChange={() => onDirtyChange?.(true)}
      className="flex flex-col gap-6"
    >
      <label className={labelClass}>
        Name
        <Input value={name} onChange={(event) => setName(event.target.value)} className="h-11" />
      </label>

      <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1" role="group" aria-label="Store">
        {brands.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={brand === b}
            onClick={() => {
              if (b === brand) return;
              setBrand(b);
              setCategoryId("");
              setSizes([]);
            }}
            className={`min-h-11 rounded-md px-1 text-xs ${brand === b ? "bg-white font-medium shadow-sm" : "text-black/50"}`}
          >
            {brandFilters.find((filter) => filter.value === b)?.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          Category
          <Select
            value={categoryId}
            onValueChange={(next) => {
              setCategoryId(next);
              onDirtyChange?.(true);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {inStore
                .filter((category) => !category.parentId)
                .map((category) =>
                  childrenOf(category.id).length === 0 ? (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ) : (
                    <SelectGroup key={category.id}>
                      <SelectLabel>{category.name}</SelectLabel>
                      {childrenOf(category.id).map((child) => (
                        <SelectItem key={child.id} value={child.id}>
                          {child.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ),
                )}
            </SelectContent>
          </Select>
          {inStore.length === 0 && (
            <span className="text-red-600 normal-case tracking-normal">This store has no categories yet, create one first.</span>
          )}
        </label>
      <label className={labelClass}>
        Price (GHS)
        <Input type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} className="h-11" />
      </label>

      </div>

      <div className="flex flex-col gap-2">
        <p className={labelClass}>Photos</p>
        <ColorPhotos
          images={images}
          tags={imageColors}
          colors={colors.map((color) => color.name)}
          onUploaded={(url, color) => {
            onDirtyChange?.(true);
            setImages((current) => [...current, url]);
            if (color) setImageColors((current) => ({ ...current, [url]: color }));
          }}
          onRemove={(url) => setImages((current) => current.filter((other) => other !== url))}
          onTag={(url, color) => setImageColors((current) => ({ ...current, [url]: color ?? "" }))}
        />
      </div>

      <div className="border-t border-black/10">
        <Row title="Colour" done={colors.length ? `Done · ${colors.length} ${colors.length === 1 ? "colour" : "colours"}` : "Done"} placeholder="Choose" value={colors.map((color) => color.name).join(", ")} open={open === "colour"} onToggle={() => toggleSection("colour")}>
        <ColorPicker
          selected={colors.map((color) => color.name)}
          onToggle={(name, hex) => {
            onDirtyChange?.(true);
            setColors((current) =>
              current.some((color) => color.name === name)
                ? current.filter((color) => color.name !== name)
                : [...current, { name, hex }],
            );
          }}
        />
        </Row>
        <Row
          title="Sizes"
          done={sizes.length ? `Done · ${sizes.length} ${sizes.length === 1 ? "size" : "sizes"}` : "Done"}
          placeholder={sizeless ? "Not needed" : "Choose"}
          value={sizes.length ? `${sizes.join(", ")} · ${combos.reduce((sum, { key }) => sum + Math.max(0, Number(stock[key] ?? 1) || 0), 0)} in stock` : ""}
          open={open === "sizes"}
          onToggle={() => toggleSection("sizes")}
        >
          <div className="flex flex-col gap-4">
        <SizePicker
          brand={brand}
          categoryName={categoryName}
          selected={sizes}
          onToggle={(size) => {
            onDirtyChange?.(true);
            setSizes((current) => toggle(current, size));
          }}
        />
      {combos.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className={labelClass}>How many of each</p>
          <ul className="divide-y divide-black/10 rounded-lg border border-black/10">
            {combos.map(({ size, color, key }) => (
              <li key={key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  {!colors.length ? size : sizeless && !sizes.length ? color : `${size} · ${color}`}
                </span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={stock[key] ?? "1"}
                  onChange={(event) => setStock((current) => ({ ...current, [key]: event.target.value }))}
                  aria-label={`Stock for ${size} ${color}`}
                  className="h-10 w-20 text-right"
                />
              </li>
            ))}
          </ul>
        </div>
      )}

          </div>
        </Row>
        <Row title="Brand" placeholder="Optional" value={brandName} open={open === "brand"} onToggle={() => toggleSection("brand")}>
        <div className="flex flex-wrap gap-2">
          {COMMON_BRANDS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={brandName === option}
              onClick={() => {
                onDirtyChange?.(true);
                setBrandName(brandName === option ? "" : option);
                setOpen(null);
              }}
              className={`min-h-11 rounded-lg border px-3 text-sm ${brandName === option ? "border-black bg-black text-white" : "border-black/15 bg-white hover:border-black/50"}`}
            >
              {option}
            </button>
          ))}
          <Input
            value={COMMON_BRANDS.includes(brandName) ? "" : brandName}
            onChange={(event) => setBrandName(event.target.value)}
            placeholder="Other brand"
            aria-label="Other brand"
            className="h-11 w-40"
          />
        </div>
        </Row>
        <Row title="Description and more" placeholder="Optional" value={description.trim() || material.trim() || (isNewIn ? "New In" : "")} open={open === "details"} onToggle={() => toggleSection("details")}>
          <div className="flex flex-col gap-4">
      <label className={labelClass}>
        Description (optional)
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
      </label>

          <label className={labelClass}>
            Material
            <Input value={material} onChange={(event) => setMaterial(event.target.value)} />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox checked={isNewIn} onCheckedChange={(checked) => setIsNewIn(checked === true)} />
            Show in New In
          </label>
          </div>
        </Row>
      </div>

      <div className="sticky bottom-0 -mx-4 -mb-4 border-t border-black/10 bg-white px-4 py-3">
        {error && (
          <p role="alert" className="mb-2 text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => save(false)} disabled={submitting !== ""} className="h-12">
            {submitting === "draft" ? "Saving..." : "Save draft"}
          </Button>
          <Button type="button" onClick={() => save(true)} disabled={submitting !== ""} className="h-12 flex-1 text-base">
            {submitting === "publish" ? "Publishing..." : "Publish"}
          </Button>
        </div>
      </div>
    </form>
  );
}
