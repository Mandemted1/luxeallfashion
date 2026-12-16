"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import {
  addColorAndSizes,
  addProductImage,
  deleteProduct,
  removeProductImage,
  removeVariant,
  setCoverImage,
  setImageColor,
  toggleProductActive,
  toggleProductNewIn,
  updateProduct,
  updateVariant,
  updateVariantStock,
} from "@/app/(app)/products/actions";
import { ColorPhotos } from "@/components/color-photos";
import { FileUploadInput } from "@/components/file-upload-input";
import { PencilIcon, TrashIcon } from "@/components/icons";
import { PriceField } from "@/components/price-field";
import { SaveNotice } from "@/components/save-notice";
import { StockStepper } from "@/components/stock-stepper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ColorPicker, SizePicker } from "@/components/variant-pickers";
import { brandLabel, type Brand } from "@/lib/brands";
import { formatGhs } from "@/lib/currency";
import { MAX_PRODUCT_IMAGES, type AdminProduct, type AdminProductVariant } from "@/lib/products";
import { useSaveQueue, type SaveQueue } from "@/lib/use-save-queue";
import { COLOR_OPTIONS, colorHexFor, compareVariantSizes, isSizeless, nearestColorName } from "@/lib/variant-options";

const card = "rounded-xl border border-black/10 bg-white p-4 sm:p-5";
const label = "text-xs font-medium tracking-[0.1em] text-black/50 uppercase";

function StockCell({
  variant,
  onCommit,
}: {
  variant: AdminProductVariant;
  onCommit: (variantId: string, quantity: number, previous: number) => Promise<{ error?: string }>;
}) {
  const [value, setValue] = useState(String(variant.quantity));
  const [error, setError] = useState("");
  // Follow the real number when it changes underneath (a sale, a refresh).
  const [seen, setSeen] = useState(variant.quantity);
  if (seen !== variant.quantity) {
    setSeen(variant.quantity);
    setValue(String(variant.quantity));
  }

  async function commit() {
    // An emptied box means "never mind", not zero.
    if (value.trim() === "" || Number.isNaN(Number(value))) {
      setValue(String(variant.quantity));
      return;
    }
    const quantity = Math.max(0, Math.round(Number(value)));
    setValue(String(quantity));
    if (quantity === variant.quantity) return;
    setError("");
    try {
      const result = await onCommit(variant.id, quantity, variant.quantity);
      if (result.error) setError(result.error);
    } catch {
      setError("Couldn't save. Try again.");
      setValue(String(variant.quantity));
    }
  }

  return (
    <div className="flex flex-col items-end">
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        aria-label={`Stock for ${variant.size} ${variant.colorName}`}
        className="w-16 text-right"
      />
      {error && <p className="mt-1 max-w-40 text-right text-xs whitespace-normal text-red-600">{error}</p>}
    </div>
  );
}

function VariantRow({
  variant,
  onCommitStock,
  onUpdate,
  onRemove,
  canPrice,
}: {
  canPrice: boolean;
  variant: AdminProductVariant;
  onCommitStock: (variantId: string, quantity: number, previous: number) => Promise<{ error?: string }>;
  onUpdate: (
    variantId: string,
    patch: { size: string; colorName: string; colorHex: string; priceGhs: number },
  ) => Promise<{ error?: string }>;
  onRemove: (variantId: string) => Promise<{ error?: string }>;
}) {
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useState(variant.size);
  const [colorName, setColorName] = useState(variant.colorName);
  const [colorHex, setColorHex] = useState(variant.colorHex);
  const [priceCedis, setPriceCedis] = useState(String(variant.priceGhs / 100));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  function startEdit() {
    setSize(variant.size);
    setColorName(variant.colorName);
    setColorHex(variant.colorHex);
    setPriceCedis(String(variant.priceGhs / 100));
    setError("");
    setEditing(true);
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const result = await onUpdate(variant.id, {
        size,
        colorName,
        colorHex,
        priceGhs: Math.round(Number(priceCedis) * 100),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setEditing(false);
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    const result = await onRemove(variant.id);
    if (result.error) {
      setDeleteError(result.error);
      setConfirmingDelete(false);
      return;
    }
  }

  if (editing) {
    return (
      <TableRow className="bg-stone-50">
        <TableCell>
          <div className="flex items-center gap-2">
            <Input
              type="text"
              value={size}
              onChange={(event) => setSize(event.target.value)}
              placeholder="Size"
              className="w-16"
            />
            <select
              value={colorName}
              onChange={(event) => {
                setColorName(event.target.value);
                setColorHex(colorHexFor(event.target.value));
              }}
              aria-label="Colour"
              className="h-9 rounded-md border border-black/15 bg-white px-2 text-sm"
            >
              {/* Older colour names stay selectable until changed */}
              {!COLOR_OPTIONS.some(([name]) => name === variant.colorName) && (
                <option value={variant.colorName}>{variant.colorName}</option>
              )}
              {COLOR_OPTIONS.map(([name]) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <input
              type="color"
              value={colorHex}
              onChange={(event) => {
                setColorHex(event.target.value);
                setColorName(nearestColorName(event.target.value));
              }}
              aria-label="Pick a shade"
              className="h-9 w-10 rounded-md border border-black/15 bg-white p-1"
            />
          </div>
          {error && <p className="mt-1 text-xs whitespace-normal text-red-600">{error}</p>}
        </TableCell>
        <TableCell className="text-black/50 max-sm:hidden">{variant.sku}</TableCell>
        <TableCell className="text-right">
          <Input
            type="number"
            min={0}
            step="0.01"
            disabled={!canPrice}
            value={priceCedis}
            onChange={(event) => setPriceCedis(event.target.value)}
            aria-label="Price (GHS)"
            className="w-20 text-right"
          />
        </TableCell>
        <TableCell className="text-right">
          <StockCell variant={variant} onCommit={onCommitStock} />
        </TableCell>
        <TableCell className="text-right">
          <div className="flex justify-end gap-2 max-sm:flex-col">
            <Button size="xs" onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </Button>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-3 shrink-0 rounded-full border border-black/10"
            style={{ backgroundColor: variant.colorHex }}
          />
          {variant.size} · {variant.colorName}
        </div>
      </TableCell>
      <TableCell className="text-black/50 max-sm:hidden">{variant.sku}</TableCell>
      <TableCell className="text-right">{formatGhs(variant.priceGhs)}</TableCell>
      <TableCell className="text-right">
        <StockCell variant={variant} onCommit={onCommitStock} />
      </TableCell>
      <TableCell className="text-right">
        <div className="flex items-center justify-end gap-1">
          {confirmingDelete ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={handleDelete}
              onBlur={() => setConfirmingDelete(false)}
              className="text-red-600 hover:text-red-700"
            >
              Confirm?
            </Button>
          ) : (
            <>
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={startEdit}
                aria-label={`Edit ${variant.size} ${variant.colorName}`}
                className="text-black/40 hover:text-black"
              >
                <PencilIcon />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => {
                  setDeleteError("");
                  setConfirmingDelete(true);
                }}
                aria-label={`Delete ${variant.size} ${variant.colorName}`}
                className="text-black/40 hover:text-red-600"
              >
                <TrashIcon />
              </Button>
            </>
          )}
        </div>
        {deleteError && <p className="mt-1 text-right text-xs text-red-600">{deleteError}</p>}
      </TableCell>
    </TableRow>
  );
}

function AddColorForm({
  product,
  categoryName,
  isOwner,
  save,
  onAdded,
}: {
  product: AdminProduct;
  categoryName: string;
  isOwner: boolean;
  save: SaveQueue["save"];
  onAdded: () => void;
}) {
  const usual = product.variants[0]?.priceGhs;
  const existingSizes = [...new Set(product.variants.map((variant) => variant.size))];
  const [open, setOpen] = useState(false);
  const [sizes, setSizes] = useState<string[]>(existingSizes);
  const [color, setColor] = useState("");
  const [shadeHex, setShadeHex] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [priceCedis, setPriceCedis] = useState(usual ? String(usual / 100) : "");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function close() {
    setOpen(false);
    setColor("");
    setShadeHex("");
    setPhotos([]);
    setSizes(existingSizes);
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const chosen = sizes.length ? sizes : isSizeless(categoryName) ? ["One Size"] : [];
    if (!color) return setError("Tap a colour.");
    if (!chosen.length) return setError("Tap a size.");
    setSubmitting(true);
    setError("");
    let failed = "";
    const ok = await save(async () => {
      const result = await addColorAndSizes({
        productId: product.id,
        colorName: color,
        colorHex: shadeHex || colorHexFor(color),
        sizes: chosen,
        quantity: Number(quantity),
        priceGhs: Math.round(Number(priceCedis) * 100),
        photos,
      });
      failed = result.error ?? "";
      if (!failed) onAdded();
      return result;
    });
    setSubmitting(false);
    if (ok) close();
    else setError(failed || "Couldn't save. Try again.");
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setOpen(true)}>
        + Add a colour or size
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 rounded-lg border border-black/15 bg-stone-50 p-4">
      <div className="flex flex-col gap-2">
        <p className={label}>Colour</p>
        <ColorPicker
          selected={color ? [color] : []}
          onToggle={(next, hex) => {
            // Functional, because a replaced shade calls this twice in a row.
            setColor((current) => (current === next ? "" : next));
            setShadeHex(hex);
          }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <p className={label}>Photos of this colour (optional)</p>
        <div className="flex flex-wrap items-center gap-3">
          {photos.map((url) => (
            <button key={url} type="button" aria-label="Remove this photo" onClick={() => setPhotos((list) => list.filter((item) => item !== url))} className="relative h-20 w-20 overflow-hidden rounded-lg border border-black/10">
              <Image src={url} alt="" fill sizes="80px" className="object-cover" />
              <span className="absolute inset-x-0 bottom-0 bg-black/70 text-xs text-white">Remove</span>
            </button>
          ))}
          {photos.length < MAX_PRODUCT_IMAGES && (
            <FileUploadInput folder="products" label="Add Photos" maxFiles={MAX_PRODUCT_IMAGES - photos.length} onUploaded={(url) => setPhotos((list) => [...list, url])} />
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className={label}>Sizes</p>
        <SizePicker brand={product.brand as Brand} categoryName={categoryName} selected={sizes} onToggle={(size) => setSizes((list) => (list.includes(size) ? list.filter((item) => item !== size) : [...list, size]))} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-black/50">
          Stock for each
          <Input type="number" inputMode="numeric" min={0} value={quantity} onChange={(event) => setQuantity(event.target.value)} className="h-11 w-24 bg-white" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-black/50">
          Price (GHS)
          <Input type="number" inputMode="decimal" min={0} step="0.01" disabled={!isOwner && Boolean(usual)} value={priceCedis} onChange={(event) => setPriceCedis(event.target.value)} className="h-11 w-28 bg-white" />
        </label>
        <Button type="submit" disabled={submitting} className="h-11">
          {submitting ? "Adding..." : "Add"}
        </Button>
        <Button type="button" variant="ghost" onClick={close} className="h-11">
          Cancel
        </Button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}

export function ProductDetailContent({
  product,
  categories,
  isOwner,
  listHref,
  previousHref,
  nextHref,
  position,
  total,
}: {
  product: AdminProduct;
  categories: { id: string; name: string; parentId: string | null }[];
  isOwner: boolean;
  listHref: string;
  previousHref: string | null;
  nextHref: string | null;
  position: number;
  total: number;
}) {
  const router = useRouter();
  const { save, settle, saving, notice } = useSaveQueue();
  const refresh = () => router.refresh();

  const description0 = product.description === "No description yet." ? "" : product.description;
  const [name, setName] = useState(product.name);
  const [brandName, setBrandName] = useState(product.brandName ?? "");
  const [description, setDescription] = useState(description0);
  const [material, setMaterial] = useState(product.material ?? "");
  const [leaving, setLeaving] = useState(false);

  // Runs one change, then reloads what's on screen.
  const run = (action: () => Promise<{ error?: string } | void>) =>
    save(async () => {
      const result = await action();
      refresh();
      return result;
    });

  // Text saves when you leave the box.
  function saveText(patch: { name?: string; brandName?: string; description?: string; material?: string }, changed: boolean) {
    if (changed) run(() => updateProduct(product.id, patch));
  }

  const variants = product.variants;
  const colors = [...new Set(variants.map((variant) => variant.colorName))];
  const sizes = [...new Set(variants.map((variant) => variant.size))].sort(compareVariantSizes);
  const prices = variants.map((variant) => variant.priceGhs);
  const categoryName = categories.find((c) => c.id === product.categoryId)?.name ?? "";
  const units = variants.reduce((sum, variant) => sum + variant.quantity, 0);

  async function setLive(live: boolean) {
    if (live === product.isActive) return true;
    if (live && prices.some((price) => price <= 0)) {
      window.alert("Add a price before publishing.");
      return false;
    }
    if (live && !product.images.length && !window.confirm("This product has no photo. Publish it anyway?")) return false;
    return run(() => toggleProductActive(product.id, live));
  }

  async function finish() {
    setLeaving(true);
    // Lets anything typed a moment ago finish saving first.
    if ((await settle()) && (await setLive(true))) router.push(nextHref ?? listHref);
    else setLeaving(false);
  }

  async function go(href: string | null) {
    if (!href) return;
    setLeaving(true);
    if (await settle()) router.push(href);
    else setLeaving(false);
  }

  async function removeImage(url: string) {
    if (window.confirm("Delete this photo? This can't be undone.")) run(() => removeProductImage(product.id, url));
  }

  async function remove() {
    if (!window.confirm(`Delete "${product.name}"? This can't be undone.`)) return;
    if (await save(() => deleteProduct(product.id))) router.push(listHref);
  }

  const arrow = "flex h-10 w-10 items-center justify-center rounded-lg border border-black/15 bg-white hover:border-black";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={listHref} className={`${label} hover:text-black`}>
          ← Back to Products
        </Link>
        <div className="flex items-center gap-2 text-sm text-black/50">
          {previousHref ? (
            <Link href={previousHref} aria-label="Previous product" className={arrow}><ChevronLeft className="size-4" /></Link>
          ) : (
            <span className={`${arrow} opacity-30`}><ChevronLeft className="size-4" /></span>
          )}
          <span>{position.toLocaleString()} of {total.toLocaleString()}</span>
          {nextHref ? (
            <Link href={nextHref} aria-label="Next product" className={arrow}><ChevronRight className="size-4" /></Link>
          ) : (
            <span className={`${arrow} opacity-30`}><ChevronRight className="size-4" /></span>
          )}
        </div>
      </div>

      <section className={card}>
        <div className="flex gap-4">
          <div className="relative h-28 w-22 shrink-0 overflow-hidden rounded-lg bg-stone-100">
            {product.images[0] ? (
              <Image src={product.images[0]} alt="" fill sizes="96px" className="object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-black/25"><ImageOff className="size-6" /></div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => {
                if (!name.trim()) return setName(product.name);
                saveText({ name }, name !== product.name);
              }}
              aria-label="Product name"
              className="w-full rounded-md border border-black/10 bg-white px-2 py-1.5 text-xl font-semibold outline-none focus:border-black"
            />
            <p className="mt-1.5 text-sm text-black/50">
              {brandLabel(product.brand)} · {categoryName} · {units} in stock
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-black/15 p-0.5" role="group" aria-label="Visibility">
                {[false, true].map((live) => (
                  <button
                    key={String(live)}
                    type="button"
                    aria-pressed={product.isActive === live}
                    onClick={() => setLive(live)}
                    className={`h-9 rounded-md px-4 text-sm font-medium ${product.isActive === live ? (live ? "bg-emerald-600 text-white" : "bg-black text-white") : "text-black/60"}`}
                  >
                    {live ? "Live" : "Hidden"}
                  </button>
                ))}
              </div>
              {product.isActive && (
                <a href={`https://www.luxeallfashion.com/products/${product.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">
                  View in shop ↗
                </a>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={product.isNewIn} onChange={() => run(() => toggleProductNewIn(product.id, !product.isNewIn))} className="h-4 w-4 accent-black" />
                Show in New In
              </label>
            </div>
          </div>
        </div>
      </section>

      <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <p className={label}>Price</p>
        <div className="flex items-center gap-3">
          <PriceField productId={product.id} name={product.name} prices={prices} canEdit={isOwner} save={save} onSaved={refresh} />
          <span className="text-sm text-black/50">{isOwner ? "for every size" : "set by the owner"}</span>
        </div>
      </section>

      <section className={`${card} flex flex-col gap-4`}>
        <p className={label}>Stock</p>
        {variants.length === 0 && (
          <p className="text-sm text-amber-800">No sizes yet. Add one before this product can be sold.</p>
        )}
        {colors.map((color) => (
          <div key={color} role="group" aria-label={`${color} stock`} className="flex flex-col gap-2 border-b border-black/5 pb-3 last:border-b-0">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="h-3.5 w-3.5 rounded-full border border-black/15" style={{ backgroundColor: variants.find((v) => v.colorName === color)?.colorHex }} />
              {color}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-3">
              {sizes.map((size) => {
                const variant = variants.find((v) => v.colorName === color && v.size === size);
                return (
                  <div key={size} className="flex flex-col items-center gap-1">
                    <span className="text-xs text-black/50">{size}</span>
                    {variant ? (
                      <StockStepper variantId={variant.id} quantity={variant.quantity} label={`${size} ${color}`} save={save} onSaved={refresh} />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          run(() =>
                            addColorAndSizes({
                              productId: product.id,
                              colorName: color,
                              colorHex: variants.find((v) => v.colorName === color)!.colorHex,
                              sizes: [size],
                              quantity: 1,
                              priceGhs: prices[0],
                              photos: [],
                            }),
                          )
                        }
                        className="h-10 w-28 rounded-lg border border-dashed border-black/20 text-sm text-black/40 hover:border-black hover:text-black"
                      >
                        + add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <AddColorForm key={`${variants.length}-${prices[0]}`} product={product} categoryName={categoryName} isOwner={isOwner} save={save} onAdded={refresh} />
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <p className={label}>Photos</p>
        <ColorPhotos
          images={product.images}
          tags={product.imageColors}
          colors={colors}
          onUploaded={(url, color) => run(() => addProductImage(product.id, url, color))}
          onRemove={removeImage}
          onTag={(url, color) => run(() => setImageColor(product.id, url, color))}
          onCover={(url) => run(() => setCoverImage(product.id, url))}
        />
      </section>

      <details className={card}>
        <summary className={`${label} cursor-pointer`}>Description, brand, category</summary>
        <div className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className={label}>Description</span>
            <Textarea value={description} rows={3} placeholder="No description yet" onChange={(event) => setDescription(event.target.value)} onBlur={() => saveText({ description }, description !== description0)} />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className={label}>Brand</span>
              <Input value={brandName} placeholder="ZARA, Reiss..." onChange={(event) => setBrandName(event.target.value)} onBlur={() => saveText({ brandName }, brandName !== (product.brandName ?? ""))} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={label}>Material</span>
              <Input value={material} placeholder="100% Cotton" onChange={(event) => setMaterial(event.target.value)} onBlur={() => saveText({ material }, material !== (product.material ?? ""))} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={label}>Category</span>
              <select value={product.categoryId} onChange={(event) => run(() => updateProduct(product.id, { categoryId: event.target.value }))} className="h-9 rounded-md border border-black/15 bg-white px-2 text-sm">
                {categories.map((category) => {
                  const parent = categories.find((c) => c.id === category.parentId);
                  return (
                    <option key={category.id} value={category.id}>
                      {parent ? `${parent.name} › ` : ""}
                      {category.name}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
        </div>
      </details>

      {variants.length > 0 && (
        <details className={card}>
          <summary className={`${label} cursor-pointer`}>Rename or remove sizes and colours</summary>
          <div className="mt-3 overflow-x-auto">
            <Table className="sm:min-w-[480px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Size / Colour</TableHead>
                  <TableHead className="max-sm:hidden">SKU</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {variants.map((variant) => (
                  <VariantRow
                    key={variant.id}
                    variant={variant}
                    canPrice={isOwner}
                    onCommitStock={async (id, quantity, previous) => {
                      const result = await updateVariantStock(id, quantity, previous);
                      refresh();
                      return result;
                    }}
                    onUpdate={async (id, patch) => {
                      const result = await updateVariant(id, patch);
                      if (!result.error) refresh();
                      return result;
                    }}
                    onRemove={async (id) => {
                      const result = await removeVariant(id);
                      if (!result.error) refresh();
                      return result;
                    }}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      )}

      <Button variant="destructive" onClick={remove} className="self-start">
        Delete product
      </Button>

      <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-2 border-t border-black/10 bg-white/95 px-1 py-3 backdrop-blur">
        {/* Waits for anything just typed to save before moving on. */}
        <Button variant="outline" className="h-12 px-3 sm:px-5" disabled={!previousHref || leaving} onClick={() => go(previousHref)}>
          ← Previous
        </Button>
        <Button variant="outline" className="h-12 px-3 sm:px-5" disabled={!nextHref || leaving} onClick={() => go(nextHref)}>
          Next →
        </Button>
        {!product.isActive && (
          <Button className="ml-auto h-12 px-4 sm:px-6" onClick={finish} disabled={leaving || !variants.length}>
            {leaving ? "Saving..." : nextHref ? "Publish and next" : "Publish"}
          </Button>
        )}
      </div>

      <SaveNotice saving={saving} notice={notice} />
    </div>
  );
}
