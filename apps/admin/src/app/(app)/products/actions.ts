"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@luxe/database";
import { toPrismaBrand } from "@/lib/brands";
import {
  buildVariantsFromRow,
  isBrandKey,
  resolveCategoryForRow,
} from "@/lib/bulk-import-matcher";
import { requireAction, requireOwner, getSessionAdmin } from "@/lib/permissions";
import { MAX_PRODUCT_IMAGES, photoLimitError, readImageColors } from "@/lib/products";
import {
  addVariantCore,
  createProductCore,
  toggleProductActiveCore,
  type CreateProductInput,
} from "@/lib/products-core";
import { deleteR2Object, uploadR2Object } from "@/lib/r2";
import { safeRevalidatePath } from "@/lib/safe-revalidate";

const MIN_ACTIVE_PRICE_PESEWAS = 5000; // GH₵50.00

export interface BulkImportRowPayload {
  ref: string;
  name: string;
  brandName?: string;
  categoryHint?: string;
  color?: string;
  sizes?: string[];
  price?: string | number;
  description?: string;
  material?: string;
  isNewIn?: boolean;
  /** Keys matching files in FormData, e.g. ["img_0_0", "img_0_1"] */
  imageKeys: string[];
}

export interface BulkImportSummary {
  createdCount: number;
  needsReviewCount: number;
  results: {
    name: string;
    status: "created" | "skipped";
    slug?: string;
    categoryName?: string;
    needsCategoryReview?: boolean;
    error?: string;
  }[];
}

function hasCompleteProductDetails(input: {
  name?: string;
  description?: string;
  imageCount: number;
  sizes?: string[];
  variantCount: number;
}): boolean {
  const cleanName = (input.name ?? "").trim();
  const cleanDesc = (input.description ?? "").trim();
  const isGenericName =
    cleanName.length < 3 ||
    /^(item|kids\s+item|product|bag|top|dress|shoes?|ghc|ghs)(\s*\(ks_[^)]+\))?$/i.test(cleanName);

  const validSizes = (input.sizes ?? []).map((s) => String(s).trim()).filter(Boolean);

  return (
    input.imageCount > 0 &&
    !isGenericName &&
    cleanDesc.length >= 3 &&
    cleanDesc !== "No description yet." &&
    validSizes.length > 0 &&
    input.variantCount > 0
  );
}

export async function createProduct(
  input: CreateProductInput,
): Promise<{ error?: string; slug?: string }> {
  const guard = await requireAction("PRODUCTS_CREATE");
  if (guard.error) return guard;
  return createProductCore(input, { allowSameName: true });
}

// Trusted-internal only — see products-core.ts for why this is safe to
// export unguarded (it can never become a client-callable server action
// on its own, regardless of what imports it).
export { createProductCore as createProductInternal };

export async function bulkImportProducts(
  formData: FormData,
): Promise<{ error?: string; summary?: BulkImportSummary }> {
  const guard = await requireAction("PRODUCTS_CREATE");
  if (guard.error) return { error: guard.error };

  const rawBrand = String(formData.get("brand") ?? "");
  if (!isBrandKey(rawBrand)) {
    return { error: "Select a valid store." };
  }

  const ghsRate = Math.max(0.01, Number(formData.get("ghsRate") ?? 20) || 20);
  const defaultStock = Math.max(0, Math.round(Number(formData.get("defaultStock") ?? 0) || 0));
  const activateConfident = formData.get("activateConfident") === "true";

  const rawRowsJson = String(formData.get("rows") ?? "[]");
  let rows: BulkImportRowPayload[] = [];
  try {
    const parsed = JSON.parse(rawRowsJson);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return { error: "No products found in the import payload." };
    }
    rows = parsed;
  } catch {
    return { error: "Invalid product batch payload." };
  }

  const prismaBrand = toPrismaBrand(rawBrand);
  const categories = await prisma.category.findMany({ where: { brand: prismaBrand } });
  const fallbackCategory =
    categories.find((c) => /uncategorized|other|general/i.test(c.name)) ?? categories[0];

  if (!fallbackCategory) {
    return { error: "Create at least one category for this store before bulk importing." };
  }

  const summary: BulkImportSummary = {
    createdCount: 0,
    needsReviewCount: 0,
    results: [],
  };

  for (const row of rows) {
    const matched = resolveCategoryForRow(row.categoryHint, row.name, categories);
    const chosenCategory = matched ?? fallbackCategory;
    const isConfident = Boolean(matched);

    const uploadedUrls: string[] = [];
    const keys = (row.imageKeys ?? []).slice(0, MAX_PRODUCT_IMAGES);
    for (let i = 0; i < keys.length; i++) {
      const entry = formData.get(keys[i]);
      if (!(entry instanceof File) || entry.size === 0) continue;

      const buf = Buffer.from(await entry.arrayBuffer());
      const contentType =
        entry.type && entry.type.startsWith("image/") ? entry.type : "image/png";
      const ext =
        contentType === "image/jpeg"
          ? ".jpg"
          : contentType === "image/webp"
            ? ".webp"
            : contentType === "image/avif"
              ? ".avif"
              : ".png";

      const safeRef = (row.ref || row.name || "item")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .slice(0, 50);
      const key = `products/${rawBrand}/${safeRef}-${i + 1}-${Date.now()}${ext}`;
      const publicUrl = await uploadR2Object(key, buf, contentType);
      uploadedUrls.push(publicUrl);
    }

    const variants = buildVariantsFromRow(
      {
        ref: row.ref,
        name: row.name,
        category: row.categoryHint,
        color: row.color,
        sizes: row.sizes,
        price: row.price,
        description: row.description,
        images: [],
      },
      { ghsRate, defaultStock },
    );

    const minVariantPriceGhs =
      variants.length > 0
        ? Math.min(...variants.map((v) => Number(v.priceGhs) || 0))
        : 0;
    const meetsPriceThreshold = minVariantPriceGhs >= MIN_ACTIVE_PRICE_PESEWAS;
    const hasFullDetails = hasCompleteProductDetails({
      name: row.name,
      description: row.description,
      imageCount: uploadedUrls.length,
      sizes: row.sizes,
      variantCount: variants.length,
    });

    const canActivate =
      isConfident && activateConfident && meetsPriceThreshold && hasFullDetails;

    if (!canActivate) {
      summary.needsReviewCount++;
    }

    const created = await createProductCore({
      name: row.name,
      brandName: row.brandName ?? "",
      brand: rawBrand,
      categoryId: chosenCategory.id,
      description: row.description ?? "",
      material: row.material ?? "",
      images: uploadedUrls,
      isNewIn: Boolean(row.isNewIn),
      // Never auto-activate when category wasn't matched, price < GH₵50, or details are incomplete
      isActive: canActivate,
      variants,
    });

    if (created.error) {
      summary.results.push({
        name: row.name || "(Unnamed)",
        status: "skipped",
        categoryName: chosenCategory.name,
        needsCategoryReview: !canActivate,
        error: created.error,
      });
    } else {
      summary.createdCount++;
      summary.results.push({
        name: row.name,
        status: "created",
        slug: created.slug,
        categoryName: chosenCategory.name,
        needsCategoryReview: !canActivate,
      });
    }
  }

  revalidatePath("/products");
  return { summary };
}

export async function updateProduct(
  productId: string,
  patch: {
    name?: string;
    brandName?: string;
    description?: string;
    material?: string;
    categoryId?: string;
  },
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) return { error: "Product not found." };

  const data: {
    name?: string;
    slug?: string;
    brandName?: string | null;
    description?: string;
    material?: string | null;
    categoryId?: string;
  } = {};

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) return { error: "Enter a product name." };
    data.name = name;
  }

  if (patch.brandName !== undefined) {
    data.brandName = patch.brandName.trim() || null;
  }

  if (patch.description !== undefined) {
    data.description = patch.description.trim() || "No description yet.";
  }

  if (patch.material !== undefined) {
    data.material = patch.material.trim() || null;
  }

  if (patch.categoryId !== undefined) {
    const category = await prisma.category.findUnique({ where: { id: patch.categoryId } });
    if (!category || category.brand !== product.brand) {
      return { error: "Select a valid category for this store." };
    }
    data.categoryId = patch.categoryId;
  }

  const updated = await prisma.product.update({ where: { id: productId }, data });

  revalidatePath("/products");
  revalidatePath(`/products/${updated.slug}`);
  return {};
}

export async function deleteProduct(productId: string): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_DELETE");
  if (guard.error) return guard;

  const orderCount = await prisma.orderItem.count({ where: { productId } });

  if (orderCount > 0) {
    // OrderItem.productId is a required FK — a real row delete would break
    // that order's history. Soft-delete instead: hidden everywhere (forced
    // inactive too) but the row itself stays so old orders keep resolving
    // exactly what was bought, images included.
    await prisma.product.update({
      where: { id: productId },
      data: { deletedAt: new Date(), isActive: false },
    });
    revalidatePath("/products");
    return {};
  }

  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  await prisma.product.delete({ where: { id: productId } }); // variants cascade automatically

  // Best-effort — an image URL that was never an R2 object (e.g. a seeded
  // /mock/products/... path) shouldn't block the product delete, which has
  // already committed at this point.
  await Promise.all(
    product.images.map((url) =>
      deleteR2Object(url).catch((error) => console.error("[R2 delete error]", error)),
    ),
  );

  revalidatePath("/products");
  return {};
}

export async function toggleProductActive(
  productId: string,
  isActive: boolean,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_TOGGLE_ACTIVE");
  if (guard.error) return guard;
  return toggleProductActiveCore(productId, isActive);
}

// Trusted-internal only — see products-core.ts.
export { toggleProductActiveCore as toggleProductActiveInternal };

export async function toggleProductNewIn(
  productId: string,
  isNewIn: boolean,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  await prisma.product.update({ where: { id: productId }, data: { isNewIn } });
  revalidatePath("/products");
  return {};
}

export async function bulkSetProductActive(
  productIds: string[],
  isActive: boolean,
): Promise<{ error?: string; skippedNames?: string[] }> {
  const guard = await requireAction("PRODUCTS_TOGGLE_ACTIVE");
  if (guard.error) return guard;

  if (productIds.length === 0) return {};

  if (!isActive) {
    await prisma.product.updateMany({ where: { id: { in: productIds } }, data: { isActive: false } });
    revalidatePath("/products");
    return {};
  }

  // Same rule as the single-product toggle: a product with no variants
  // has nothing to sell, so it's skipped rather than blocking the whole
  // batch — the admin still gets everything else activated at once.
  const variantCounts = await prisma.productVariant.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds } },
    _count: true,
  });
  const idsWithVariants = new Set(variantCounts.map((row) => row.productId));
  const activatableIds = productIds.filter((id) => idsWithVariants.has(id));
  const skippedIds = productIds.filter((id) => !idsWithVariants.has(id));

  if (activatableIds.length > 0) {
    await prisma.product.updateMany({
      where: { id: { in: activatableIds } },
      data: { isActive: true },
    });
  }

  let skippedNames: string[] | undefined;
  if (skippedIds.length > 0) {
    const skippedProducts = await prisma.product.findMany({
      where: { id: { in: skippedIds } },
      select: { name: true },
    });
    skippedNames = skippedProducts.map((p) => p.name);
  }

  revalidatePath("/products");
  return { skippedNames };
}

export async function updateVariantStock(
  variantId: string,
  quantity: number,
  previous: number,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_MANAGE_VARIANTS");
  if (guard.error) return guard;

  if (quantity < 0) return { error: "Stock can't be negative." };
  if (!Number.isFinite(quantity)) return { error: "Enter a number." };
  // Only saves if stock is still what the admin was looking at.
  const saved = await prisma.productVariant.updateMany({
    where: { id: variantId, quantity: previous },
    data: { quantity: Math.round(quantity) },
  });
  if (saved.count === 0) {
    revalidatePath("/products", "layout");
    return { error: "Stock changed since you opened this. Check the new number and try again." };
  }
  revalidatePath("/products");
  return {};
}

export async function updateVariant(
  variantId: string,
  patch: {
    size?: string;
    colorName?: string;
    colorHex?: string;
    priceGhs?: number;
  },
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_MANAGE_VARIANTS");
  if (guard.error) return guard;

  const variant = await prisma.productVariant.findUnique({ where: { id: variantId } });
  if (!variant) return { error: "Variant not found." };

  const data: { size?: string; colorName?: string; colorHex?: string; priceGhs?: number } = {};

  const nextSize = patch.size !== undefined ? patch.size.trim() : variant.size;
  const nextColorName =
    patch.colorName !== undefined ? patch.colorName.trim() || "Default" : variant.colorName;

  if (patch.size !== undefined || patch.colorName !== undefined) {
    if (!nextSize) return { error: "Enter a size." };
    if (nextSize !== variant.size || nextColorName !== variant.colorName) {
      const existing = await prisma.productVariant.findUnique({
        where: {
          productId_size_colorName: {
            productId: variant.productId,
            size: nextSize,
            colorName: nextColorName,
          },
        },
      });
      if (existing && existing.id !== variantId) {
        return { error: "A variant with this size and color already exists." };
      }
    }
    data.size = nextSize;
    data.colorName = nextColorName;
  }

  if (patch.colorHex !== undefined) {
    data.colorHex = patch.colorHex.trim() || "#151515";
  }

  if (patch.priceGhs !== undefined && Math.round(patch.priceGhs) !== variant.priceGhs) {
    const owner = await requireOwner();
    if (owner.error) return { error: "Only the owner can change prices." };
    if (!patch.priceGhs || patch.priceGhs <= 0) return { error: "Enter a valid price." };
    data.priceGhs = Math.round(patch.priceGhs);
  }

  const updated = await prisma.productVariant.update({ where: { id: variantId }, data });
  const product = await prisma.product.findUniqueOrThrow({ where: { id: updated.productId } });

  // A renamed colour keeps its photos, unless another size still uses the old name.
  if (updated.colorName !== variant.colorName) {
    const stillUsed = await prisma.productVariant.count({
      where: { productId: product.id, colorName: variant.colorName },
    });
    if (!stillUsed) {
      const tags = readImageColors(product.imageColors);
      for (const url of Object.keys(tags)) if (tags[url] === variant.colorName) tags[url] = updated.colorName;
      await prisma.product.update({ where: { id: product.id }, data: { imageColors: tags } });
    }
  }

  revalidatePath(`/products/${product.slug}`);
  return {};
}

export async function removeVariant(variantId: string): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_MANAGE_VARIANTS");
  if (guard.error) return guard;

  const orderItemCount = await prisma.orderItem.count({ where: { variantId } });
  if (orderItemCount > 0) {
    return { error: "Can't delete: this variant has been ordered. Set its stock to 0 instead." };
  }

  const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
  const product = await prisma.product.findUniqueOrThrow({ where: { id: variant.productId } });

  await prisma.productVariant.delete({ where: { id: variantId } });

  safeRevalidatePath(`/products/${product.slug}`);
  return {};
}

export { addVariantCore as addVariantInternal };

// Only the owner changes prices.
export async function setProductPrice(productId: string, priceGhs: number): Promise<{ error?: string }> {
  const guard = await requireOwner();
  if (guard.error) return guard;
  if (!(priceGhs > 0)) return { error: "Enter a valid price." };

  await prisma.productVariant.updateMany({ where: { productId }, data: { priceGhs: Math.round(priceGhs) } });
  revalidatePath("/products");
  return {};
}

// Adds a colour or more sizes in one go, with its photos.
export async function addColorAndSizes(input: {
  productId: string;
  colorName: string;
  colorHex: string;
  sizes: string[];
  quantity: number;
  priceGhs: number;
  photos: string[];
}): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_MANAGE_VARIANTS");
  if (guard.error) return guard;
  if (input.photos.length) {
    const photoGuard = await requireAction("PRODUCTS_EDIT");
    if (photoGuard.error) return photoGuard;
  }

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: input.productId },
    include: { variants: true },
  });
  const colorName = input.colorName.trim() || "Default";
  const sizes = [...new Set(input.sizes.map((size) => size.trim()).filter(Boolean))];
  const fresh = sizes.filter(
    (size) => !product.variants.some((v) => v.size === size && v.colorName === colorName),
  );
  if (!sizes.length) return { error: "Tap at least one size." };
  if (!fresh.length && !input.photos.length) return { error: "Those sizes are already there." };

  // Staff add at the price the owner already set.
  const admin = await getSessionAdmin();
  const usual = product.variants[0]?.priceGhs;
  const price = admin?.role === "OWNER" || !usual ? Math.round(input.priceGhs) : usual;
  if (fresh.length && !(price > 0)) return { error: "Enter a valid price." };

  const tags = readImageColors(product.imageColors);
  const images = [...product.images];
  if (input.photos.length) {
    // Photos added before there was a second colour belong to the first one.
    const colors = [...new Set(product.variants.map((v) => v.colorName))];
    if (colors.length === 1 && colors[0] !== colorName) for (const url of images) tags[url] ??= colors[0];
    const splitting = colors.some((name) => name !== colorName);
    for (const url of input.photos) {
      const tag = splitting ? colorName : null;
      const limit = photoLimitError(images, tags, tag);
      if (limit) return { error: limit };
      images.push(url);
      if (tag) tags[url] = tag;
    }
  }

  await prisma.$transaction([
    prisma.productVariant.createMany({
      data: fresh.map((size) => ({
        productId: product.id,
        size,
        colorName,
        colorHex: input.colorHex || "#151515",
        sku: `${product.slug}-${size}-${colorName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        quantity: Math.max(0, Math.round(input.quantity)),
        priceGhs: price,
      })),
    }),
    prisma.product.update({ where: { id: product.id }, data: { images, imageColors: tags } }),
  ]);
  revalidatePath("/products");
  revalidatePath(`/products/${product.slug}`);
  return {};
}

// The first photo is the one shown in the shop's product lists.
export async function setCoverImage(productId: string, url: string): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  if (!product.images.includes(url)) return { error: "That photo is no longer there." };
  await prisma.product.update({
    where: { id: productId },
    data: { images: [url, ...product.images.filter((image) => image !== url)] },
  });
  revalidatePath(`/products/${product.slug}`);
  return {};
}

export async function addProductImage(
  productId: string,
  url: string,
  color: string | null = null,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  const tags = readImageColors(product.imageColors);
  const limit = photoLimitError(product.images, tags, color);
  if (limit) return { error: limit };
  await prisma.product.update({
    where: { id: productId },
    data: { images: [...product.images, url], imageColors: color ? { ...tags, [url]: color } : tags },
  });
  revalidatePath(`/products/${product.slug}`);
  return {};
}

export async function setImageColor(
  productId: string,
  url: string,
  color: string | null,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  if (!product.images.includes(url)) return { error: "That photo is no longer there." };
  const tags = readImageColors(product.imageColors);
  delete tags[url];
  const limit = photoLimitError(product.images.filter((image) => image !== url), tags, color);
  if (limit) return { error: limit };
  if (color) tags[url] = color;
  await prisma.product.update({ where: { id: productId }, data: { imageColors: tags } });
  revalidatePath(`/products/${product.slug}`);
  return {};
}

export async function removeProductImage(
  productId: string,
  url: string,
): Promise<{ error?: string }> {
  const guard = await requireAction("PRODUCTS_EDIT");
  if (guard.error) return guard;

  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  await prisma.product.update({
    where: { id: productId },
    data: {
      images: product.images.filter((image) => image !== url),
      imageColors: Object.fromEntries(Object.entries(readImageColors(product.imageColors)).filter(([image]) => image !== url)),
    },
  });
  // Best-effort — if this fails (e.g. the file was never an R2 object,
  // like the seeded /mock/products/... paths), the DB update above still
  // stands, no need to surface an error for that.
  try {
    await deleteR2Object(url);
  } catch (error) {
    console.error("[R2 delete error]", error);
  }
  revalidatePath(`/products/${product.slug}`);
  return {};
}