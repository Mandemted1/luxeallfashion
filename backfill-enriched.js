import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const dbRequire = createRequire(path.resolve("./packages/database/package.json"));
const { PrismaClient } = dbRequire("@prisma/client");

const PRODUCTS_PATH = path.resolve(
  process.env.PRODUCTS_PATH || "/Users/Ted/kiddies-sync/data/export/final/products.json"
);
const BRAND_ENUM = "KIDDIES_SPACE_GH";
const GIRLS_PARENT_ID = "f768f5b1-06d2-430f-9491-a381d7f08e0f";
const BOYS_PARENT_ID = "0c444b44-a5d5-47f1-86b7-ccb7a451c0b0";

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
      if (!process.env[key]) process.env[key] = val;
    }
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

await loadEnvFile(path.resolve("./packages/database/.env"));
await loadEnvFile(path.resolve("./apps/admin/.env"));

const prisma = new PrismaClient({ log: ["error"] });

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slugify(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function resolveCategoryId(categoryHint, productName, categoriesForBrand, fallbackId) {
  const hintNorm = normalize(categoryHint);
  const combinedNorm = normalize(`${categoryHint || ""} ${productName || ""}`);
  const preferredParentId = /\bboys?\b/.test(hintNorm)
    ? BOYS_PARENT_ID
    : /\bgirls?\b/.test(hintNorm)
      ? GIRLS_PARENT_ID
      : /\bboys?\b/.test(combinedNorm) && !/\bgirls?\b/.test(combinedNorm)
        ? BOYS_PARENT_ID
        : GIRLS_PARENT_ID;

  const byParent = (list) =>
    list.find((c) => c.parentId === preferredParentId) || list[0] || null;

  const bucketRules = [
    { test: /\bcombo\b/, slug: "combo-deal", name: "Combo deal" },
    { test: /\b(accessor(y|ies)|bag|bags|purse|hat|cap|bow|socks)\b/, slug: "accessories", name: "Accessories" },
    { test: /\b(dress(es)?|romper(s)?|playsuit(s)?)\b/, slug: "dresses-sets", name: "Dresses & Sets" },
    { test: /\b(footwear|shoe(s)?|ballet|flat(s)?|sneaker(s)?|trainer(s)?|boot(s)?|sandal(s)?|loafer(s)?)\b/, slug: "footwear", name: "Footwear" },
    { test: /\b(bottom(s)?|jean(s)?|trouser(s)?|pant(s)?|jogger(s)?|short(s)?|skirt(s)?|legging(s)?)\b/, slug: "bottoms", name: "Bottoms" },
    { test: /\b(top(s)?|tee(s)?|tshirt(s)?|jumper(s)?|sweater(s)?|sweatshirt(s)?|shirt(s)?|hoodie(s)?|blouse|cardigan)\b/, slug: "tops", name: "Tops" },
  ];

  for (const rule of bucketRules) {
    if (rule.test.test(combinedNorm)) {
      const matches = categoriesForBrand.filter(
        (c) => normalize(c.slug) === normalize(rule.slug) || normalize(c.name) === normalize(rule.name)
      );
      if (matches.length > 0) return byParent(matches).id;
    }
  }

  return (
    categoriesForBrand.find((c) => c.parentId === preferredParentId && c.slug === "tops")?.id ||
    preferredParentId ||
    fallbackId
  );
}

async function main() {
  const products = JSON.parse(await fs.readFile(PRODUCTS_PATH, "utf8"));
  const byRef = new Map(products.map((p) => [String(p.ref || "").toUpperCase(), p]));

  const categories = await prisma.category.findMany({
    where: { brand: BRAND_ENUM },
    select: { id: true, name: true, slug: true, parentId: true },
  });

  const fallbackId =
    categories.find((c) => c.parentId === GIRLS_PARENT_ID && c.slug === "tops")?.id ||
    categories[0]?.id;

  const candidates = await prisma.product.findMany({
    where: {
      brand: BRAND_ENUM,
      OR: [
        { name: { startsWith: "Item (" } },
        { name: { startsWith: "Kids Item" } },
      ],
    },
    select: { id: true, name: true, slug: true, categoryId: true },
  });

  console.log(`Found ${candidates.length} DB products with generic Item/Kids Item titles.`);

  let updated = 0;
  for (const row of candidates) {
    const refMatch = `${row.name} ${row.slug}`.match(/ks[_-]?\d+/i);
    if (!refMatch) continue;
    const refKey = refMatch[0].replace("-", "_").toUpperCase();
    const enriched = byRef.get(refKey);
    if (!enriched) continue;

    const cleanName = String(enriched.name || "").trim();
    if (!cleanName || /^kids item\b/i.test(cleanName) || /^item\s*\(/i.test(cleanName)) {
      continue;
    }

    const nextCategoryId = resolveCategoryId(
      enriched.category,
      cleanName,
      categories,
      fallbackId
    );
    const baseSlug = slugify(cleanName) || slugify(refKey);
    const nextSlug = `${baseSlug}-${slugify(refKey)}`;

    try {
      await prisma.product.update({
        where: { id: row.id },
        data: {
          name: cleanName,
          slug: nextSlug,
          description: (enriched.description || "").trim() || cleanName,
          categoryId: nextCategoryId,
        },
      });
      updated += 1;
      console.log(`[BACKFILL] ${refKey} -> "${cleanName}"`);
    } catch (err) {
      console.error(`[ERR] ${refKey}: ${err.message}`);
    }
  }

  console.log(`Backfill complete: updated ${updated}/${candidates.length} products.`);
}

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });