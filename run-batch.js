import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const dbRequire = createRequire(path.resolve("./packages/database/package.json"));
const adminRequire = createRequire(path.resolve("./apps/admin/package.json"));

const { PrismaClient } = dbRequire("@prisma/client");
const { PutObjectCommand, S3Client } = adminRequire("@aws-sdk/client-s3");

const PRODUCTS_PATH = path.resolve(process.env.PRODUCTS_PATH || "./products.json");
const CLEANED_DIR = path.resolve(process.env.CLEANED_DIR || "./cleaned");
const PROGRESS_PATH = path.resolve(process.env.PROGRESS_PATH || "./batch-progress.json");

const DEFAULT_BATCH_SIZE = 100;
const MAX_PRODUCT_IMAGES = 4;
const GHS_RATE = Number(process.env.GHS_RATE || "1");
const DEFAULT_STOCK = Number(process.env.DEFAULT_STOCK || "1");
const MIN_ACTIVE_PRICE_PESEWAS = 5000; // GH₵50.00
const BRAND_ENUM = "KIDDIES_SPACE_GH";

const GIRLS_PARENT_ID = "f768f5b1-06d2-430f-9491-a381d7f08e0f";
const BOYS_PARENT_ID = "0c444b44-a5d5-47f1-86b7-ccb7a451c0b0";

const COLOR_PALETTE = [
  { name: "Black", hex: "#151515", rx: /\b(black|charcoal|jet|noir)\b/i },
  { name: "White", hex: "#F5F5F5", rx: /\b(white|ivory|cream|off-?white)\b/i },
  { name: "Brown", hex: "#6E472B", rx: /\b(brown|tan|camel|mocha|coffee|chocolate)\b/i },
  { name: "Blue", hex: "#2B5B84", rx: /\b(blue|navy|denim|indigo|sky|royal)\b/i },
  { name: "Pink", hex: "#F4A4B8", rx: /\b(pink|rose|blush|magenta)\b/i },
  { name: "Red", hex: "#C83232", rx: /\b(red|crimson|burgundy|wine|maroon)\b/i },
  { name: "Green", hex: "#2E6F40", rx: /\b(green|olive|emerald|sage|mint|khak[iy])\b/i },
  { name: "Yellow", hex: "#E5B82A", rx: /\b(yellow|gold|mustard|lemon)\b/i },
  { name: "Grey", hex: "#8A8F98", rx: /\b(grey|gray|ash|silver|heather)\b/i },
  { name: "Purple", hex: "#6B4C9A", rx: /\b(purple|lilac|lavender|plum|violet)\b/i },
  { name: "Orange", hex: "#E06D2B", rx: /\b(orange|peach|apricot|coral|rust)\b/i },
  { name: "Beige", hex: "#D8C7B2", rx: /\b(beige|nude|sand|oatmeal)\b/i },
];

async function loadEnvFile(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

await loadEnvFile(path.resolve("./packages/database/.env"));
await loadEnvFile(path.resolve("./apps/admin/.env"));

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  },
});

const prisma = new PrismaClient({
  log: ["error"],
});

function slugify(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titleCase(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (/^\d+[ymd]?$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

const SYNONYMS = {
  footwear: [
    "footwear",
    "shoes",
    "shoe",
    "ballet",
    "flats",
    "flat",
    "loafers",
    "trainers",
    "sneakers",
    "boots",
    "boot",
    "sandals",
    "sandal",
    "slippers",
  ],
  dresses: ["dresses", "dress", "rompers", "romper", "playsuits", "playsuit", "gown", "frock"],
  sets: ["sets", "set", "co-ords", "coord", "coords", "tracksuits", "tracksuit", "outfit"],
  tops: [
    "tops",
    "top",
    "jumpers",
    "jumper",
    "sweaters",
    "sweater",
    "sweatshirts",
    "sweatshirt",
    "shirts",
    "shirt",
    "tshirts",
    "tshirt",
    "hoodies",
    "hoodie",
    "blouse",
    "cardigan",
  ],
  bottoms: [
    "bottoms",
    "bottom",
    "jeans",
    "trousers",
    "pants",
    "joggers",
    "shorts",
    "skirts",
    "skirt",
    "leggings",
  ],
  outerwear: ["outerwear", "coats", "coat", "jackets", "jacket", "puffers", "puffer", "blazer"],
  accessories: [
    "accessories",
    "accessory",
    "bag",
    "bags",
    "handbag",
    "purse",
    "clutch",
    "hat",
    "hats",
    "cap",
    "caps",
    "bow",
    "bows",
    "socks",
    "sock",
    "headband",
    "belt",
  ],
};

function detectGenderParentId(hint, name) {
  const hintNorm = normalize(hint);
  const combinedNorm = normalize(`${hint || ""} ${name || ""}`);

  if (/\b(girls?|baby girls?|mini girls?)\b/.test(hintNorm)) return GIRLS_PARENT_ID;
  if (/\b(boys?|baby boys?|mini boys?)\b/.test(hintNorm)) return BOYS_PARENT_ID;

  const hasGirls = /\b(girls?|baby girls?|mini girls?)\b/.test(combinedNorm);
  const hasBoys = /\b(boys?|baby boys?|mini boys?)\b/.test(combinedNorm);

  if (hasGirls && !hasBoys) return GIRLS_PARENT_ID;
  if (hasBoys && !hasGirls) return BOYS_PARENT_ID;

  // Girls-leaning item cues when category hint isn't boys
  if (
    /\b(dress|dresses|romper|rompers|playsuit|ballet|floral|rhinestone|pearl|plush|cat|unicorn|bow)\b/.test(
      combinedNorm
    )
  ) {
    return GIRLS_PARENT_ID;
  }

  return GIRLS_PARENT_ID;
}

function resolveCategoryForRow(hint, productName, categoriesForBrand) {
  if (!categoriesForBrand || categoriesForBrand.length === 0) return null;

  const hintNorm = normalize(hint);
  const rawNorm = normalize(`${hint || ""} ${productName || ""}`);
  const preferredParentId = detectGenderParentId(hint, productName);

  const byParent = (list) => {
    if (!preferredParentId || list.length <= 1) return list[0] || null;
    return list.find((c) => c.parentId === preferredParentId) || list[0];
  };

  // Match explicit bucket names first (Accessories, Bottoms, Dresses & Sets, Footwear, Tops, Combo deal)
  const bucketRules = [
    { key: "combo", test: /\bcombo\b/, slug: "combo-deal", name: "Combo deal" },
    { key: "accessories", test: /\b(accessor(y|ies)|bag|bags|purse|hat|cap|bow|socks)\b/, slug: "accessories", name: "Accessories" },
    { key: "dresses", test: /\b(dress(es)?|romper(s)?|playsuit(s)?)\b/, slug: "dresses-sets", name: "Dresses & Sets" },
    { key: "footwear", test: /\b(footwear|shoe(s)?|ballet|flat(s)?|sneaker(s)?|trainer(s)?|boot(s)?|sandal(s)?)\b/, slug: "footwear", name: "Footwear" },
    { key: "bottoms", test: /\b(bottom(s)?|jean(s)?|trouser(s)?|pant(s)?|jogger(s)?|short(s)?|skirt(s)?|legging(s)?)\b/, slug: "bottoms", name: "Bottoms" },
    { key: "tops", test: /\b(top(s)?|jumper(s)?|sweater(s)?|sweatshirt(s)?|shirt(s)?|hoodie(s)?|blouse|cardigan)\b/, slug: "tops", name: "Tops" },
  ];

  for (const rule of bucketRules) {
    if (rule.test.test(rawNorm)) {
      const candidates = categoriesForBrand.filter(
        (c) => normalize(c.slug) === normalize(rule.slug) || normalize(c.name) === normalize(rule.name)
      );
      if (candidates.length > 0) {
        return byParent(candidates);
      }
    }
  }

  for (const words of Object.values(SYNONYMS)) {
    if (!words.some((w) => new RegExp(`\\b${w}\\b`).test(rawNorm))) continue;
    const matchingCats = categoriesForBrand.filter((cat) => {
      const target = `${normalize(cat.name)} ${normalize(cat.slug)}`;
      return words.some((w) => new RegExp(`\\b${w}\\b`).test(target));
    });
    if (matchingCats.length > 0) {
      return byParent(matchingCats);
    }
  }

  // Fallback to parent gender category (Girls or Boys)
  const parentCat = categoriesForBrand.find((c) => c.id === preferredParentId);
  return parentCat || categoriesForBrand[0] || null;
}

function buildCleanProductName(product, resolvedCategory) {
  const rawName = String(product.name || "");
  // Strip emojis, non-ASCII symbols, hashtags, URLs, and dates/parentheses boilerplate
  let cleaned = rawName
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[@#][\w.-]+/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/[^a-zA-Z0-9\s&-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Remove common social caption filler phrases
  const fillerPatterns = [
    /\b(available|in stock|restocked|new arrival|new arrivals|shop now|link in bio|dm to order|order now|price|ghs|ghc)\b/gi,
    /\b(the cutest bag you ll see today|the cutest you ll see today|comes with a chain strap|comes with strap|kids item)\b/gi,
    /\b(so cute|super cute|love this|must have|grab yours)\b/gi,
  ];
  for (const rx of fillerPatterns) {
    cleaned = cleaned.replace(rx, " ");
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();

  const words = cleaned.split(/\s+/).filter((w) => w.length > 1);
  const isTooGeneric =
    words.length === 0 ||
    words.length > 7 ||
    /^(item|product|kids|boys|girls|mini|bag|top|dress|shoes?)$/i.test(cleaned);

  const colorClean = String(product.color || "")
    .replace(/[^a-zA-Z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let nounFallback = "Item";
  if (resolvedCategory) {
    const catSlug = normalize(resolvedCategory.slug);
    if (catSlug.includes("accessories")) nounFallback = "Bag";
    else if (catSlug.includes("footwear")) nounFallback = "Shoes";
    else if (catSlug.includes("dresses")) nounFallback = "Dress Set";
    else if (catSlug.includes("bottoms")) nounFallback = "Bottoms";
    else if (catSlug.includes("tops")) nounFallback = "Top";
    else if (catSlug.includes("combo")) nounFallback = "Combo Set";
  }

  if (!isTooGeneric) {
    const formatted = titleCase(words.slice(0, 6).join(" "));
    if (
      colorClean &&
      !normalize(formatted).includes(normalize(colorClean)) &&
      formatted.split(" ").length <= 4
    ) {
      return `${titleCase(colorClean)} ${formatted}`;
    }
    return formatted;
  }

  if (colorClean) {
    return `${titleCase(colorClean)} ${nounFallback}`;
  }

  return `${nounFallback} (${product.ref})`;
}

function resolveVariantColor(row) {
  const explicitName = String(row.color || "").trim();
  const explicitHex = String(row.colorHex || "").trim();
  const combinedText = `${explicitName} ${row.name || ""} ${row.description || ""} ${row.category || ""}`;

  const detected = COLOR_PALETTE.find((c) => c.rx.test(combinedText));

  if (explicitName && !/^(assorted|default|multi|multicolor|mixed)$/i.test(explicitName)) {
    const exact = COLOR_PALETTE.find(
      (c) => c.name.toLowerCase() === explicitName.toLowerCase(),
    );
    return {
      colorName: exact ? exact.name : explicitName,
      colorHex: explicitHex || exact?.hex || detected?.hex || "#151515",
    };
  }

  if (detected) {
    return {
      colorName: detected.name,
      colorHex: explicitHex || detected.hex,
    };
  }

  return {
    colorName: explicitName || "Assorted",
    colorHex: explicitHex || "#151515",
  };
}

function buildVariantsFromRow(row, slug) {
  const rawPrice = Number(row.price);
  const majorAmount = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 1;
  const priceGhs = Math.max(100, Math.round(majorAmount * GHS_RATE * 100));
  const { colorName, colorHex } = resolveVariantColor(row);
  const sizes = (Array.isArray(row.sizes) && row.sizes.length > 0 ? row.sizes : ["One Size"]).slice(0, 12);

  return sizes.map((size) => {
    const cleanSize = String(size).trim() || "One Size";
    const sku = `${slug}-${cleanSize}-${colorName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return {
      size: cleanSize,
      colorName,
      colorHex,
      sku,
      quantity: Math.max(0, Math.round(DEFAULT_STOCK)),
      priceGhs,
    };
  });
}

async function uploadImageToR2(img) {
  const body = await fs.readFile(img.fullPath);
  const hash = crypto.createHash("sha256").update(body).digest("hex").slice(0, 16);
  const key = `products/${hash}.png`;

  await r2.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: body,
      ContentType: "image/png",
    })
  );

  const baseUrl = (process.env.R2_PUBLIC_URL || "https://media.luxeallfashion.com").replace(/\/+$/, "");
  return `${baseUrl}/${key}`;
}

async function loadJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT" && fallback !== undefined) {
      return fallback;
    }
    throw err;
  }
}

async function saveJson(filePath, data) {
  const tempPath = `${filePath}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, filePath);
}

async function indexCleanedImages(cleanedDir) {
  const entries = await fs.readdir(cleanedDir, { withFileTypes: true });
  const byRef = new Map();

  const pattern = /^(KS_[^_]+)_(\d+)\.png$/i;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = entry.name.match(pattern);
    if (!match) continue;

    const [, ref, idxStr] = match;
    const idx = Number(idxStr);
    const list = byRef.get(ref) ?? [];
    list.push({
      index: idx,
      fileName: entry.name,
      fullPath: path.join(cleanedDir, entry.name),
    });
    byRef.set(ref, list);
  }

  for (const list of byRef.values()) {
    list.sort((a, b) => a.index - b.index);
  }

  return byRef;
}

async function ensureUniqueSlug(baseName, ref) {
  const base = slugify(baseName) || slugify(ref);
  const existing = await prisma.product.findUnique({ where: { slug: base } });
  if (!existing) return base;

  const withRef = `${base}-${slugify(ref)}`;
  const existingWithRef = await prisma.product.findUnique({ where: { slug: withRef } });
  if (!existingWithRef) return withRef;

  return `${withRef}-${Date.now()}`;
}

function hasCompleteDetails(name, description, imageCount, sizes, variants) {
  const cleanName = String(name || "").trim();
  const cleanDesc = String(description || "").trim();
  const isGeneric =
    cleanName.length < 3 ||
    /^(item|kids\s+item|product|bag|top|dress|shoes?|ghc|ghs)(\s*\(ks_[^)]+\))?$/i.test(cleanName);
  const hasSizes = Array.isArray(sizes) && sizes.map((s) => String(s).trim()).filter(Boolean).length > 0;

  return (
    imageCount > 0 &&
    !isGeneric &&
    cleanDesc.length >= 3 &&
    cleanDesc !== "No description yet." &&
    hasSizes &&
    variants.length > 0
  );
}

async function processAndUploadProduct(product, images, categoriesForBrand, fallbackCategoryId) {
  const matchedCategory = resolveCategoryForRow(product.category, product.name, categoriesForBrand);
  const categoryId = matchedCategory ? matchedCategory.id : fallbackCategoryId;
  if (!categoryId) {
    throw new Error(`No categories exist in DB for brand ${BRAND_ENUM}`);
  }

  const name = buildCleanProductName(product, matchedCategory);
  const slug = await ensureUniqueSlug(name, product.ref);

  const selectedImages = images.slice(0, MAX_PRODUCT_IMAGES);
  const uploadedUrls = [];
  for (const img of selectedImages) {
    const url = await uploadImageToR2(img);
    uploadedUrls.push(url);
  }

  const variants = buildVariantsFromRow(product, slug);
  const minPricePesewas =
    variants.length > 0 ? Math.min(...variants.map((v) => Number(v.priceGhs) || 0)) : 0;
  const meetsPriceThreshold = minPricePesewas >= MIN_ACTIVE_PRICE_PESEWAS;
  const isComplete = hasCompleteDetails(
    name,
    product.description,
    uploadedUrls.length,
    product.sizes,
    variants,
  );

  // Stays false during batch import until reviewed; explicit guard prevents accidental activation
  const isActive = false && meetsPriceThreshold && isComplete;

  await prisma.product.create({
    data: {
      name,
      slug,
      brandName: (product.brand || "Kiddies Space GH").trim() || null,
      description: (product.description || "").trim() || name,
      material: null,
      brand: BRAND_ENUM,
      categoryId,
      images: uploadedUrls,
      isNewIn: true,
      isActive,
      variants: variants.length > 0 ? { create: variants } : undefined,
    },
  });

  return { uploadedUrls, name, categoryName: matchedCategory?.name || "Girls" };
}

async function main() {
  if (!process.env.R2_BUCKET_NAME || !process.env.R2_ACCESS_KEY_ID || !process.env.DATABASE_URL) {
    throw new Error("Missing R2 or DATABASE_URL environment variables.");
  }

  const argSize = Number(process.argv[2]);
  const batchSize = Number.isFinite(argSize) && argSize > 0 ? argSize : DEFAULT_BATCH_SIZE;

  const products = await loadJson(PRODUCTS_PATH);
  if (!Array.isArray(products)) {
    throw new Error("products.json must contain a top-level array of products.");
  }

  const categoriesForBrand = await prisma.category.findMany({
    where: { brand: BRAND_ENUM },
    select: { id: true, name: true, slug: true, parentId: true, brand: true },
  });

  const fallbackCategory =
    categoriesForBrand.find((c) => c.parentId === GIRLS_PARENT_ID && c.slug === "accessories") ||
    categoriesForBrand.find((c) => c.id === GIRLS_PARENT_ID) ||
    categoriesForBrand[0] ||
    null;

  const progress = await loadJson(PROGRESS_PATH, {
    completedRefs: [],
    failedRefs: {},
    lastUpdated: null,
  });

  const completedSet = new Set(progress.completedRefs);
  const imageIndex = await indexCleanedImages(CLEANED_DIR);

  const pendingProducts = products.filter((item) => item?.ref && !completedSet.has(item.ref));
  const batch = pendingProducts.slice(0, batchSize);

  console.log(
    `Total products: ${products.length} | Already completed: ${completedSet.size} | Remaining: ${pendingProducts.length} | Running batch: ${batch.length}`
  );

  if (batch.length === 0) {
    console.log("All products in products.json have already been processed.");
    return;
  }

  let succeededInBatch = 0;

  for (const product of batch) {
    const ref = product.ref;
    const images = imageIndex.get(ref) ?? [];

    try {
      const result = await processAndUploadProduct(
        product,
        images,
        categoriesForBrand,
        fallbackCategory?.id
      );

      completedSet.add(ref);
      delete progress.failedRefs[ref];
      progress.completedRefs = Array.from(completedSet);
      progress.lastUpdated = new Date().toISOString();

      await saveJson(PROGRESS_PATH, progress);

      succeededInBatch += 1;
      console.log(
        `[OK] ${ref} -> "${result.name}" (${result.categoryName}, ${result.uploadedUrls.length} img) [${completedSet.size}/${products.length}]`
      );
    } catch (err) {
      progress.failedRefs[ref] = {
        error: err.message,
        at: new Date().toISOString(),
      };
      progress.lastUpdated = new Date().toISOString();
      await saveJson(PROGRESS_PATH, progress);
      console.error(`[FAIL] ${ref}: ${err.message}`);
    }
  }

  console.log(
    `Batch finished: ${succeededInBatch}/${batch.length} succeeded. Run again to continue from the next unprocessed item.`
  );
}

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });