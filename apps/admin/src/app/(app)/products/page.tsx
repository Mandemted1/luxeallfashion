import { readImageColors } from "@/lib/products";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { prisma } from "@luxe/database";
import { ProductsContent } from "@/components/products-content";
import { fromPrismaBrand } from "@/lib/brands";
import { PAGE_SIZES, pageSizeFrom, productWhere } from "@/lib/product-filters";
import { requirePageAccess } from "@/lib/permissions";
import type { AdminProduct } from "@/lib/products";

export const metadata: Metadata = {
  title: "Products | Luxe All Fashion Admin",
};

// Without this, Next.js can serve a cached render of admin-mutated data.
export const dynamic = "force-dynamic";


export default async function ProductsPage(props: PageProps<"/products">) {
  const admin = await requirePageAccess("PRODUCTS");

  const searchParams = await props.searchParams;
  const pageParam = typeof searchParams.page === "string" ? Number(searchParams.page) : 1;
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  // The last choice is kept in a cookie, so it holds after leaving the page.
  const pageSize = pageSizeFrom(searchParams.per, (await cookies()).get("products_per_page")?.value);

  const where = productWhere(searchParams);

  const [products, totalCount, categories] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { variants: true, _count: { select: { orderItems: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize,
      skip: (page - 1) * pageSize,
    }),
    prisma.product.count({ where }),
    prisma.category.findMany({ orderBy: [{ brand: "asc" }, { name: "asc" }] }),
  ]);

  const items: AdminProduct[] = products.map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    brandName: product.brandName,
    brand: fromPrismaBrand(product.brand),
    categoryId: product.categoryId,
    description: product.description,
    material: product.material,
    images: product.images,
    imageColors: readImageColors(product.imageColors),
    isActive: product.isActive,
    isNewIn: product.isNewIn,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      size: variant.size,
      colorName: variant.colorName,
      colorHex: variant.colorHex,
      sku: variant.sku,
      quantity: variant.quantity,
      priceGhs: variant.priceGhs,
    })),
    orderCount: product._count.orderItems,
  }));

  const categoryItems = categories.map((category) => ({
    id: category.id,
    brand: fromPrismaBrand(category.brand),
    name: category.name,
    slug: category.slug,
    parentId: category.parentId,
  }));

  return (
    <ProductsContent
      products={items}
      categories={categoryItems}
      totalCount={totalCount}
      page={page}
      pageSize={pageSize}
      pageSizes={PAGE_SIZES}
      isOwner={admin.role === "OWNER"}
    />
  );
}
