import type { Prisma } from "@luxe/database";
import { toPrismaBrand, type Brand } from "@/lib/brands";

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

// Quick lists of products that need work.
const VIEWS: Record<string, Prisma.ProductWhereInput> = {
  hidden: { isActive: false },
  soldout: { variants: { some: {}, every: { quantity: 0 } } },
  nodescription: { description: "" },
  noprice: { OR: [{ variants: { none: {} } }, { variants: { some: { priceGhs: 0 } } }] },
};

export const PAGE_SIZES = [50, 100, 200, 350];

export function pageSizeFrom(param: string | string[] | undefined, cookie: string | undefined): number {
  const chosen = Number(one(param) || cookie);
  return PAGE_SIZES.includes(chosen) ? chosen : PAGE_SIZES[0];
}

// Shared by the list and by Previous/Next on a product, so both walk the same set.
export function productWhere(params: Params): Prisma.ProductWhereInput {
  const view = one(params.view);
  const brand = one(params.brand);
  const category = one(params.category);
  const search = one(params.q).trim();

  const where: Prisma.ProductWhereInput = { deletedAt: null, ...(Object.hasOwn(VIEWS, view) ? VIEWS[view] : {}) };
  if (["og-luxemen", "chicstyle", "kiddies-space-gh"].includes(brand)) where.brand = toPrismaBrand(brand as Brand);
  if (category && category !== "all") where.categoryId = category;
  if (search) where.name = { contains: search, mode: "insensitive" };
  return where;
}

// The filters worth carrying from the list to a product and back.
export function listQuery(params: Params): string {
  const query = new URLSearchParams();
  for (const key of ["view", "brand", "category", "q", "layout", "per"]) if (one(params[key])) query.set(key, one(params[key]));
  return query.size ? `?${query}` : "";
}
