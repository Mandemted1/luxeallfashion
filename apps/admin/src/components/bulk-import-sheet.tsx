"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileJson, FolderUp, Loader2 } from "lucide-react";
import { bulkImportProducts, type BulkImportSummary } from "@/app/(app)/products/actions";
import type { AdminCategoryItem } from "@/components/categories-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { brandFilters, toPrismaBrand, type Brand } from "@/lib/brands";
import { resolveCategoryForRow, type HarvestedProductRow } from "@/lib/bulk-import-matcher";

const STORE_OPTIONS = brandFilters.filter(
  (b): b is { value: Brand; label: string } => b.value !== "all",
);

// Keep each Server Action request small so large catalogs + image sets don't hit
// multipart/form-data truncation or serverless body limits.
const BATCH_SIZE = 15;
const MIN_ACTIVE_PRICE_GHS = 50;

type MixedHarvestedRow = HarvestedProductRow & {
  store?: string;
  targetBrand?: Brand;
};

type PayloadRow = {
  ref: string;
  name: string;
  brandName: string;
  categoryHint: string;
  color: string;
  sizes: string[];
  price: string | number;
  description: string;
  isNewIn: boolean;
  imageKeys: string[];
};

type PreparedBrandItem = {
  brand: Brand;
  payload: Omit<PayloadRow, "imageKeys">;
  files: File[];
};

function normalizeStem(filename: string): string {
  return filename
    .replace(/(\.[a-z0-9]{2,5})+$/i, "")
    .replace(/[-_](removebg-preview|removebg|no-?bg|cutout|cleaned)$/i, "")
    .toLowerCase();
}

function detectRowBrand(row: MixedHarvestedRow, fallbackBrand: Brand): Brand {
  const raw = `${row.targetBrand || ""} ${row.store || ""} ${row.category || ""} ${row.name || ""}`.toLowerCase();
  if (
    raw.includes("kiddies") ||
    /\b(baby\s*boys?|mini\s*boys?|boys?|baby\s*girls?|mini\s*girls?|girls?|kids?)\b/.test(raw)
  ) {
    return "kiddies-space-gh";
  }
  if (raw.includes("chicstyle") || /\b(dress|dresses|heels?|handbag|bag|skirt|blouse)\b/.test(raw)) {
    return "chicstyle";
  }
  if (raw.includes("og-luxemen") || raw.includes("og luxemen") || /\b(mens?|men's|suit|blazer)\b/.test(raw)) {
    return "og-luxemen";
  }
  return fallbackBrand;
}

function getRowMissingReasons(
  row: MixedHarvestedRow,
  matchedImageCount: number,
  hasMatchedCategory: boolean,
  multiplier: number,
): string[] {
  const reasons: string[] = [];

  const rawPrice = Number(row.price);
  const majorPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0;
  const computedGhs = majorPrice * multiplier;
  if (computedGhs < MIN_ACTIVE_PRICE_GHS) {
    reasons.push(`< GH₵${MIN_ACTIVE_PRICE_GHS}`);
  }

  if (matchedImageCount === 0) {
    reasons.push("No image");
  }

  const cleanName = String(row.name || "").trim();
  const isGenericName =
    cleanName.length < 3 ||
    /^(item|kids\s+item|product|bag|top|dress|shoes?|ghc|ghs)(\s*\(ks_[^)]+\))?$/i.test(cleanName);
  if (isGenericName) {
    reasons.push("Generic/missing name");
  }

  const cleanDesc = String(row.description || "").trim();
  if (cleanDesc.length < 3 || cleanDesc === "No description yet.") {
    reasons.push("No description");
  }

  const validSizes = Array.isArray(row.sizes)
    ? row.sizes.map((s) => String(s).trim()).filter(Boolean)
    : [];
  if (validSizes.length === 0) {
    reasons.push("No sizes");
  }

  if (!hasMatchedCategory) {
    reasons.push("No category");
  }

  return reasons;
}

interface BulkImportSheetProps {
  categories: AdminCategoryItem[];
  defaultBrand?: Brand;
  onCompleted?: () => void;
}

export function BulkImportSheet({
  categories,
  defaultBrand = "kiddies-space-gh",
  onCompleted,
}: BulkImportSheetProps) {
  const [defaultStore, setDefaultStore] = useState<Brand>(defaultBrand);
  const [ghsRate, setGhsRate] = useState("1");
  const [defaultStock, setDefaultStock] = useState("0");
  const [activateConfident, setActivateConfident] = useState(false);
  const [rows, setRows] = useState<MixedHarvestedRow[]>([]);
  const [rowBrandOverrides, setRowBrandOverrides] = useState<Record<number, Brand>>({});
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [parseError, setParseError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [summary, setSummary] = useState<BulkImportSummary | null>(null);

  useEffect(() => {
    setRowBrandOverrides({});
  }, [rows, defaultStore]);

  const numericRate = Math.max(0.01, Number(ghsRate) || 1);

  const preview = useMemo(() => {
    return rows.map((row, idx) => {
      const resolvedBrand = rowBrandOverrides[idx] ?? detectRowBrand(row, defaultStore);
      const targetPrismaBrand = toPrismaBrand(resolvedBrand) as AdminCategoryItem["brand"];
      const brandCategories = categories.filter((c) => c.brand === targetPrismaBrand);
      const matched = resolveCategoryForRow(row.category, row.name, brandCategories);
      const refLower = (row.ref || "").toLowerCase();
      const matchedImages = refLower
        ? imageFiles.filter((f) => normalizeStem(f.name).startsWith(refLower + "_")).slice(0, 4)
        : [];

      const rawPrice = Number(row.price);
      const estimatedGhs =
        Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice * numericRate : 0;

      const blockReasons = getRowMissingReasons(
        row,
        matchedImages.length,
        Boolean(matched),
        numericRate,
      );

      return {
        idx,
        row,
        resolvedBrand,
        matchedCategory: matched,
        needsReview: blockReasons.length > 0,
        blockReasons,
        estimatedGhs,
        matchedImages,
      };
    });
  }, [rows, categories, defaultStore, rowBrandOverrides, imageFiles, numericRate]);

  const readyToActivateCount = useMemo(
    () => preview.filter((p) => !p.needsReview).length,
    [preview],
  );

  async function handleJsonSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setParseError("");
    setSummary(null);
    setProgressText("");
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list: MixedHarvestedRow[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.rows)
          ? parsed.rows
          : [];
      if (list.length === 0) {
        setParseError("No product rows found in that JSON file.");
        setRows([]);
        return;
      }
      setRows(list);
    } catch {
      setParseError("Could not parse JSON file.");
      setRows([]);
    }
  }

  function handleImagesSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setSummary(null);
    setProgressText("");
    const files = Array.from(e.target.files ?? []).filter(
      (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name),
    );
    setImageFiles(files);
  }

  async function handleImport() {
    if (rows.length === 0) {
      setSubmitError("Select a products.json file first.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    setSummary(null);
    setProgressText("");

    try {
      const grouped = new Map<Brand, PreparedBrandItem[]>();

      for (const item of preview) {
        const list = grouped.get(item.resolvedBrand) ?? [];
        list.push({
          brand: item.resolvedBrand,
          files: item.matchedImages,
          payload: {
            ref: item.row.ref || "",
            name: item.row.name || "",
            brandName: item.row.brand || "",
            categoryHint: item.row.category || "",
            color: item.row.color || "",
            sizes: item.row.sizes || [],
            price: item.row.price ?? "",
            description: item.row.description || "",
            isNewIn: false,
          },
        });
        grouped.set(item.resolvedBrand, list);
      }

      const batches: { brand: Brand; items: PreparedBrandItem[] }[] = [];
      for (const [brandKey, items] of grouped.entries()) {
        for (let i = 0; i < items.length; i += BATCH_SIZE) {
          batches.push({
            brand: brandKey,
            items: items.slice(i, i + BATCH_SIZE),
          });
        }
      }

      const combinedSummary: BulkImportSummary = {
        createdCount: 0,
        needsReviewCount: 0,
        results: [],
      };

      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        const batch = batches[bIdx];
        setProgressText(
          `Uploading batch ${bIdx + 1} of ${batches.length} (${batch.items.length} products)...`,
        );

        const fd = new FormData();
        fd.set("brand", batch.brand);
        fd.set("ghsRate", ghsRate);
        fd.set("defaultStock", defaultStock);
        fd.set("activateConfident", String(activateConfident));

        const payloads: PayloadRow[] = [];
        batch.items.forEach((entry, pIdx) => {
          const imageKeys: string[] = [];
          entry.files.forEach((file, imgIdx) => {
            const key = `img_${pIdx}_${imgIdx}`;
            fd.append(key, file, file.name);
            imageKeys.push(key);
          });
          payloads.push({
            ...entry.payload,
            imageKeys,
          });
        });

        fd.set("rows", JSON.stringify(payloads));

        const res = await bulkImportProducts(fd);
        if (res.error) {
          if (combinedSummary.results.length > 0) {
            setSummary(combinedSummary);
          }
          setSubmitError(
            `Stopped at batch ${bIdx + 1} of ${batches.length}: ${res.error}`,
          );
          return;
        }

        if (res.summary) {
          combinedSummary.createdCount += res.summary.createdCount;
          combinedSummary.needsReviewCount += res.summary.needsReviewCount;
          combinedSummary.results.push(...res.summary.results);
        }
      }

      setProgressText("");
      setSummary(combinedSummary);
      onCompleted?.();
    } catch {
      if (summary) {
        setSummary(summary);
      }
      setSubmitError("Bulk import failed unexpectedly. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-4 space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-black/80">Default Store (Fallback)</label>
          <Select value={defaultStore} onValueChange={(v) => setDefaultStore(v as Brand)}>
            <SelectTrigger className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STORE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[11px] text-black/45">
            Mixed batches auto-detect stores where clear; override per row below.
          </p>
        </div>

        <div>
          <label htmlFor="ghs-rate" className="block text-xs font-medium text-black/80">
            Price Multiplier to GHS
          </label>
          <Input
            id="ghs-rate"
            type="number"
            step="0.01"
            min="0.01"
            value={ghsRate}
            onChange={(e) => setGhsRate(e.target.value)}
            className="mt-1.5"
          />
          <p className="mt-1 text-[11px] text-black/45">
            Converts source currency (e.g. GBP) to GHS before storing in pesewas.
          </p>
        </div>

        <div>
          <label htmlFor="default-stock" className="block text-xs font-medium text-black/80">
            Default Variant Stock
          </label>
          <Input
            id="default-stock"
            type="number"
            min="0"
            value={defaultStock}
            onChange={(e) => setDefaultStock(e.target.value)}
            className="mt-1.5"
          />
        </div>

        <div className="flex items-end pb-1">
          <label className="flex items-center gap-2 text-xs text-black/70">
            <Checkbox
              checked={activateConfident}
              onCheckedChange={(checked) => setActivateConfident(Boolean(checked))}
            />
            Activate complete products (≥ GH₵{MIN_ACTIVE_PRICE_GHS} &amp; full details)
          </label>
        </div>
      </div>

      <p className="rounded-lg bg-stone-50 p-3 text-xs text-black/60 ring-1 ring-foreground/8">
        Products priced under <strong>GH₵{MIN_ACTIVE_PRICE_GHS}</strong> or missing full details
        (images, clean title, description, sizes, or matched category) automatically stay{" "}
        <strong>Inactive</strong> so you can review and price them before publishing. Large imports
        run automatically in batches of {BATCH_SIZE} products.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-dashed border-black/15 p-4">
          <label
            htmlFor="bulk-json"
            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-black/80"
          >
            <FileJson className="size-4" />
            1. Select <code>products.json</code>
          </label>
          <Input
            id="bulk-json"
            type="file"
            accept=".json,application/json"
            onChange={handleJsonSelect}
            className="mt-2"
          />
          {rows.length > 0 && (
            <p className="mt-2 text-xs font-medium text-emerald-700">
              Loaded {rows.length} product(s) · {readyToActivateCount} eligible to activate
            </p>
          )}
          {parseError && <p className="mt-2 text-xs text-red-600">{parseError}</p>}
        </div>

        <div className="rounded-xl border border-dashed border-black/15 p-4">
          <label
            htmlFor="bulk-images"
            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-black/80"
          >
            <FolderUp className="size-4" />
            2. Select Cleaned Images
          </label>
          <Input
            id="bulk-images"
            type="file"
            accept="image/*"
            multiple
            onChange={handleImagesSelect}
            className="mt-2"
          />
          <p className="mt-2 text-xs text-black/50">
            {imageFiles.length} image file(s) selected (matched by <code>&lt;ref&gt;_&lt;n&gt;</code>,
            up to 4 per product).
          </p>
        </div>
      </div>

      {preview.length > 0 && (
        <div className="max-h-64 overflow-y-auto rounded-xl ring-1 ring-foreground/10">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-stone-50 text-black/55">
              <tr>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Store</th>
                <th className="px-3 py-2">Price</th>
                <th className="px-3 py-2">Imgs</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {preview.map(
                ({
                  idx,
                  row,
                  resolvedBrand,
                  matchedCategory,
                  needsReview,
                  blockReasons,
                  estimatedGhs,
                  matchedImages,
                }) => (
                  <tr key={row.ref || idx}>
                    <td className="px-3 py-2 font-medium">{row.name}</td>
                    <td className="px-3 py-2">
                      <Select
                        value={resolvedBrand}
                        onValueChange={(v) =>
                          setRowBrandOverrides((prev) => ({ ...prev, [idx]: v as Brand }))
                        }
                      >
                        <SelectTrigger className="h-7 w-[145px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STORE_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-3 py-2 text-black/70">
                      GH₵{estimatedGhs.toFixed(0)}
                    </td>
                    <td className="px-3 py-2 text-black/60">{matchedImages.length}</td>
                    <td className="px-3 py-2">
                      {needsReview ? (
                        <Badge
                          variant="outline"
                          className="border-amber-300 bg-amber-50 text-amber-800"
                          title={blockReasons.join(" · ")}
                        >
                          Inactive ({blockReasons[0]})
                        </Badge>
                      ) : (
                        <Badge variant="secondary">{matchedCategory?.name}</Badge>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}

      {progressText && (
        <p className="text-xs font-medium text-black/70">{progressText}</p>
      )}

      {submitError && <p className="text-xs text-red-600">{submitError}</p>}

      {summary && (
        <div className="space-y-2 rounded-xl bg-stone-50 p-4 text-xs ring-1 ring-foreground/10">
          <div className="flex items-center gap-2 font-semibold text-black">
            <CheckCircle2 className="size-4 text-emerald-600" />
            Imported {summary.createdCount} of {summary.results.length} product(s)
            {summary.needsReviewCount > 0 && (
              <span className="inline-flex items-center gap-1 font-normal text-amber-700">
                <AlertTriangle className="size-3.5" />
                {summary.needsReviewCount} kept inactive for review
              </span>
            )}
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
            {summary.results.map((r, i) => (
              <div key={i} className="flex items-center justify-between gap-2 py-0.5">
                <span className="truncate">{r.name}</span>
                {r.status === "created" ? (
                  <span className="text-emerald-700">
                    {r.categoryName}
                    {r.needsCategoryReview ? " · review" : ""}
                  </span>
                ) : (
                  <span className="text-red-600">Skipped: {r.error}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={handleImport} disabled={submitting || rows.length === 0}>
          {submitting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
          {submitting
            ? "Uploading & Creating..."
            : `Import ${rows.length || ""} Product(s)`}
        </Button>
      </div>
    </div>
  );
}