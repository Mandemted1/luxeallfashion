import fs from "node:fs";
import path from "node:path";
import { prisma } from "@luxe/database";
import { toPrismaBrand, type Brand } from "../src/lib/brands";
import {
  buildVariantsFromRow,
  isBrandKey,
  resolveCategoryForRow,
  type CategoryCandidate,
  type HarvestedProductRow,
} from "../src/lib/bulk-import-matcher";
import { MAX_PRODUCT_IMAGES } from "../src/lib/products";
import { createProductCore } from "../src/lib/products-core";
import { uploadR2Object } from "../src/lib/r2";

type BrandMode = Brand | "auto";

type RawImportRow = HarvestedProductRow & {
  store?: string;
  brand?: string;
};

interface ParsedArgs {
  packageDir: string | undefined;
  brandMode: BrandMode;
  rate: number;
  stock: number;
  fallbackCategoryId: string | undefined;
}

interface NormalizedVariant {
  size: string;
  colorName: string;
  colorHex: string;
  quantity: number;
  priceGhs: number;
}

function parseBrandOverride(raw: string | undefined): Brand | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (isBrandKey(normalized)) return normalized;
  if (normalized === "kiddies-space" || normalized === "kiddies") return "kiddies-space-gh";
  if (normalized === "og-luxe" || normalized === "luxemen") return "og-luxemen";
  if (normalized === "chic-style") return "chicstyle";
  return undefined;
}

function detectBrandFromRow(row: RawImportRow, fallback: Brand = "kiddies-space-gh"): Brand {
  const explicit = parseBrandOverride(row.store) ?? parseBrandOverride(row.brand);
  if (explicit) return explicit;

  const haystack =
    `${row.category ?? ""} ${row.name ?? ""} ${row.description ?? ""}`.toLowerCase();

  if (
    /\b(baby\s*boys?|mini\s*boys?|boys?|baby\s*girls?|mini\s*girls?|girls?|kids?|kiddies|junior|infant|toddler)\b/.test(
      haystack,
    )
  ) {
    return "kiddies-space-gh";
  }

  if (
    /\b(women|womens|woman's|ladies|heel|heels|stiletto|ballerinas?|flats?|bag|bags|handbag|crossbody|tote|shoulder\s*bag|clutch|pouch|dress|dresses|skirt|blouse|bikini|lingerie)\b/.test(
      haystack,
    )
  ) {
    return "chicstyle";
  }

  if (/\b(mens?|men's|suit|blazer|tuxedo|cufflinks)\b/.test(haystack)) {
    return "og-luxemen";
  }

  return fallback;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  let brandMode: BrandMode = "auto";
  let rate = 20;
  let stock = 0;
  let fallbackCategoryId: string | undefined;

  for (const arg of argv) {
    if (arg.startsWith("--brand=")) {
      const val = arg.slice("--brand=".length).trim().toLowerCase();
      if (val === "auto") {
        brandMode = "auto";
      } else {
        const parsedBrand = parseBrandOverride(val);
        if (parsedBrand) brandMode = parsedBrand;
      }
    } else if (arg.startsWith("--rate=")) {
      const parsed = Number(arg.slice("--rate=".length));
      if (Number.isFinite(parsed) && parsed > 0) {
        rate = parsed;
      }
    } else if (arg.startsWith("--stock=")) {
      const parsed = Number(arg.slice("--stock=".length));
      if (Number.isFinite(parsed) && parsed >= 0) {
        stock = Math.round(parsed);
      }
    } else if (arg.startsWith("--fallback-category=")) {
      const trimmed = arg.slice("--fallback-category=".length).trim();
      fallbackCategoryId = trimmed.length > 0 ? trimmed : undefined;
    } else if (!arg.startsWith("--")) {
      positional.push(arg);
    }
  }

  return {
    packageDir: positional[0],
    brandMode,
    rate,
    stock,
    fallbackCategoryId,
  };
}

function normalizeStem(filename: string): string {
  return filename
    .replace(/(\.[a-z0-9]{2,5})+$/i, "")
    .replace(/[-_](removebg-preview|removebg|no-?bg|cutout|cleaned)$/i, "")
    .toLowerCase();
}

function collectImageFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const collected: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectImageFiles(fullPath));
    } else if (/\.(jpe?g|png|webp|avif|gif)$/i.test(entry.name)) {
      collected.push(fullPath);
    }
  }
  return collected;
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".avif") return "image/avif";
  if (ext === ".gif") return "image/gif";
  return "image/png";
}

function extractRows(rawData: unknown): RawImportRow[] {
  if (Array.isArray(rawData)) {
    return rawData as RawImportRow[];
  }
  if (
    typeof rawData === "object" &&
    rawData !== null &&
    "rows" in rawData &&
    Array.isArray((rawData as { rows?: unknown }).rows)
  ) {
    return (rawData as { rows: RawImportRow[] }).rows;
  }
  return [];
}

function normalizeDraftVariants(
  rawVariants: ReturnType<typeof buildVariantsFromRow>,
  defaultStock: number,
): NormalizedVariant[] {
  const safeQty =
    Number.isFinite(defaultStock) && defaultStock >= 0 ? Math.round(defaultStock) : 0;

  const list =
    Array.isArray(rawVariants) && rawVariants.length > 0
      ? rawVariants
      : [
          {
            size: "One Size",
            colorName: "Assorted",
            colorHex: "#151515",
            quantity: safeQty,
            priceGhs: 100,
          },
        ];

  const seen = new Set<string>();
  const normalized: NormalizedVariant[] = [];

  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    const baseSize = (v.size || "").trim() || "One Size";
    const baseColor = (v.colorName || "").trim() || "Assorted";
    const priceGhs =
      typeof v.priceGhs === "number" && Number.isFinite(v.priceGhs) && v.priceGhs > 0
        ? Math.round(v.priceGhs)
        : 100;
    const quantity =
      typeof v.quantity === "number" && Number.isFinite(v.quantity) && v.quantity >= 0
        ? Math.round(v.quantity)
        : safeQty;
    const colorHex = (v.colorHex || "").trim() || "#151515";

    let colorName = baseColor;
    let key = `${baseSize.toLowerCase()}-${colorName.toLowerCase()}`;
    if (seen.has(key)) {
      colorName = `${baseColor} ${i + 1}`;
      key = `${baseSize.toLowerCase()}-${colorName.toLowerCase()}`;
    }
    seen.add(key);

    normalized.push({
      size: baseSize,
      colorName,
      colorHex,
      quantity,
      priceGhs,
    });
  }

  return normalized;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isConnectionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  return (
    code === "P1017" ||
    code === "P1001" ||
    /server has closed the connection|can't reach database server|connection terminated|econnreset|etimedout/i.test(
      msg,
    )
  );
}

async function reconnectPrisma(): Promise<void> {
  try {
    await prisma.$disconnect();
  } catch {
    // ignore disconnect error on dead socket
  }
  await sleep(600);
  await prisma.$connect();
}

async function withDbRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (!isConnectionError(err) || attempt > retries) {
        throw err;
      }
      console.log(`  [DB RETRY ${attempt}/${retries}] Reconnecting to database...`);
      await reconnectPrisma();
    }
  }
}

function buildCandidateCategories(
  matchedCategory: CategoryCandidate | null,
  storeCategories: CategoryCandidate[],
  fallbackCategoryId: string | undefined,
): CategoryCandidate[] {
  const preferredFallback =
    (fallbackCategoryId
      ? storeCategories.find((c) => c.id === fallbackCategoryId)
      : undefined) ??
    storeCategories.find((c) => /accessories|other|general|uncategorized/i.test(c.name)) ??
    storeCategories[0];

  return [
    ...(matchedCategory ? [matchedCategory] : []),
    ...(preferredFallback ? [preferredFallback] : []),
    ...storeCategories,
  ].filter((cat, idx, arr) => arr.findIndex((item) => item.id === cat.id) === idx);
}

async function main(): Promise<void> {
  const { packageDir, brandMode, rate, stock, fallbackCategoryId } = parseArgs(process.argv.slice(2));

  if (!packageDir) {
    console.error(
      "Usage: npx tsx scripts/bulk-import.ts <import-package-dir> [--brand=auto|kiddies-space-gh|og-luxemen|chicstyle] [--rate=20] [--stock=0] [--fallback-category=<id>]",
    );
    process.exit(1);
  }

  const resolvedPkg = path.resolve(packageDir);
  const jsonPath = path.join(resolvedPkg, "products.json");

  if (!fs.existsSync(jsonPath)) {
    console.error(`products.json not found at ${jsonPath}`);
    process.exit(1);
  }

  const rawData: unknown = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const rows = extractRows(rawData);
  const allImages = collectImageFiles(path.join(resolvedPkg, "images"));
  const allCategories: CategoryCandidate[] = await withDbRetry(() => prisma.category.findMany());

  let created = 0;
  let skipped = 0;
  let needsReview = 0;

  for (const row of rows) {
    const targetBrand: Brand =
      brandMode === "auto" ? detectBrandFromRow(row, "kiddies-space-gh") : brandMode;
    const prismaBrand = toPrismaBrand(targetBrand);
    const storeCategories = allCategories.filter((category) => category.brand === prismaBrand);

    if (storeCategories.length === 0) {
      console.log(`[SKIP] ${row.name} (${targetBrand}): No categories found for this store.`);
      skipped++;
      continue;
    }

    const matchedCategory = resolveCategoryForRow(row.category, row.name, storeCategories);
    if (!matchedCategory) {
      needsReview++;
    }

    const candidateCategories = buildCandidateCategories(
      matchedCategory,
      storeCategories,
      fallbackCategoryId,
    );

    const refLower = (row.ref ?? "").toLowerCase();
    const matchedFiles = refLower
      ? allImages
          .filter((filePath) => normalizeStem(path.basename(filePath)).startsWith(`${refLower}_`))
          .slice(0, MAX_PRODUCT_IMAGES)
      : [];

    const uploadedUrls: string[] = [];
    for (let i = 0; i < matchedFiles.length; i++) {
      const filePath = matchedFiles[i];
      const buffer = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase() || ".png";
      const contentType = getContentType(filePath);
      const safeRef = (row.ref || row.name || "item")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .slice(0, 50);
      const r2Key = `products/${targetBrand}/${safeRef}-${i + 1}-${Date.now()}${ext}`;
      const uploadedUrl = await uploadR2Object(r2Key, buffer, contentType);
      uploadedUrls.push(uploadedUrl);
    }

    const rawVariants = buildVariantsFromRow(row, {
      ghsRate: rate,
      defaultStock: stock,
      defaultColorHex: "#151515",
    });
    const variants = normalizeDraftVariants(rawVariants, stock);

    const baseName = row.name.trim();
    let lastError = "Failed to create product";
    let usedCategoryName = candidateCategories[0].name;
    let succeeded = false;

    for (const candidate of candidateCategories) {
      const result = await withDbRetry(() =>
        createProductCore({
          name: baseName,
          brandName: row.brand ?? "",
          brand: targetBrand,
          categoryId: candidate.id,
          description: row.description ?? "",
          material: "",
          images: uploadedUrls,
          isNewIn: false,
          isActive: false,
          variants,
        }),
      );

      if (!result.error) {
        succeeded = true;
        usedCategoryName = candidate.name;
        break;
      }

      lastError = result.error;

      if (/already exists|unique/i.test(result.error)) {
        break;
      }
    }

    if (succeeded) {
      console.log(
        `[OK] ${baseName} -> ${targetBrand} | cat=${usedCategoryName} (${uploadedUrls.length} imgs) [DRAFT]`,
      );
      created++;
    } else {
      console.log(`[SKIP] ${baseName} (${targetBrand}): ${lastError}`);
      skipped++;
    }

    await sleep(120);
  }

  console.log(
    `\nDone. Created: ${created}, Skipped: ${skipped}, Flagged for category review: ${needsReview}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });