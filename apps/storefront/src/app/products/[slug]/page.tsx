import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ProductGrid } from "@/components/product-grid";
import { ProductView } from "@/components/product-view";
import { SiteHeader } from "@/components/site-header";
import { formatGhs } from "@/lib/currency";
import { resizedSrc } from "@/lib/image-url";
import { getProductBySlug, getRelatedProducts } from "@/lib/catalog";

export async function generateMetadata(
  props: PageProps<"/products/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Product | Luxe All Fashion" };

  const title = `${product.name} | Luxe All Fashion`;
  const description = `${formatGhs(product.priceGhs)} · Genuine UK/US fashion, delivered across Ghana.`;
  const image = resizedSrc(product.images[0], 800);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `/products/${slug}`,
      images: [image.startsWith("/api/img") ? `${image}&f=jpg` : image],
    },
  };
}

export default async function ProductPage(
  props: PageProps<"/products/[slug]">,
) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const relatedProducts = await getRelatedProducts(product.categoryId, slug);

  return (
    <>
      <SiteHeader />
      <div className="px-4 pt-28 pb-20 sm:px-6 sm:pt-32 lg:px-10">
        <BackButton />
        <ProductView key={product.slug} product={product} />

        {relatedProducts.length > 0 && (
          <section className="mt-24">
            <h2 className="text-2xl font-normal sm:text-3xl">
              Recommendations
            </h2>
            <ProductGrid products={relatedProducts} />
          </section>
        )}
      </div>
    </>
  );
}
