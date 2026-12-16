import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@luxe/database";
import { ProductDetailContent } from "@/components/product-detail-content";
import { getProductDetail } from "../get-product-detail";
import { requirePageAccess } from "@/lib/permissions";
import { listQuery, pageSizeFrom, productWhere } from "@/lib/product-filters";

// Without this, Next.js can serve a cached render of admin-mutated data.
export const dynamic = "force-dynamic";

export async function generateMetadata(
  props: PageProps<"/products/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const product = await prisma.product.findUnique({ where: { slug } });
  return {
    title: product && !product.deletedAt
      ? `${product.name} | Products | Luxe All Fashion Admin`
      : "Product | Luxe All Fashion Admin",
  };
}

export default async function ProductDetailPage(props: PageProps<"/products/[slug]">) {
  const admin = await requirePageAccess("PRODUCTS");

  const [{ slug }, params] = await Promise.all([props.params, props.searchParams]);
  const detail = await getProductDetail(slug);

  if (!detail) {
    notFound();
  }

  // Previous and Next walk the list this product was opened from, newest first.
  const where = productWhere(params);
  const current = await prisma.product.findUniqueOrThrow({
    where: { slug },
    select: { id: true, createdAt: true },
  });
  const newer = { OR: [{ createdAt: { gt: current.createdAt } }, { createdAt: current.createdAt, id: { gt: current.id } }] };
  const older = { OR: [{ createdAt: { lt: current.createdAt } }, { createdAt: current.createdAt, id: { lt: current.id } }] };
  const [previous, next, before, total] = await Promise.all([
    prisma.product.findFirst({ where: { AND: [where, newer] }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { slug: true } }),
    prisma.product.findFirst({ where: { AND: [where, older] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { slug: true } }),
    prisma.product.count({ where: { AND: [where, newer] } }),
    prisma.product.count({ where }),
  ]);
  const query = listQuery(params);
  // Back goes to the page of the list this product is on, scrolled to it.
  const pageSize = pageSizeFrom(params.per, (await cookies()).get("products_per_page")?.value);
  const back = new URLSearchParams(query);
  const page = Math.floor(before / pageSize) + 1;
  if (page > 1) back.set("page", String(page));

  return (
    <ProductDetailContent
      key={detail.item.id}
      product={detail.item}
      categories={detail.categories}
      isOwner={admin.role === "OWNER"}
      listHref={`/products${back.size ? `?${back}` : ""}#p-${slug}`}
      previousHref={previous ? `/products/${previous.slug}${query}` : null}
      nextHref={next ? `/products/${next.slug}${query}` : null}
      position={Math.min(before + 1, total)}
      total={total}
    />
  );
}
