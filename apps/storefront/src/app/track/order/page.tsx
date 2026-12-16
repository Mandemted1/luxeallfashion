import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@luxe/database";
import { ProductImage } from "@/components/product-image";
import { SiteHeader } from "@/components/site-header";
import { CONTACT_WHATSAPP_LOCAL } from "@/lib/contact-info";
import { formatGhs } from "@/lib/currency";
import { formatOrderDate, ORDER_STATUS_LABELS, ORDER_STEPS, orderSummaryLabel } from "@/lib/order-status";
import { buildWhatsAppLink } from "@/lib/whatsapp";

export const metadata: Metadata = {
  title: "Your Order | Luxe All Fashion",
  // The link itself is the key to this page: keep it out of search and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TrackOrderPage(props: PageProps<"/track/order">) {
  const { token } = await props.searchParams;
  const order =
    typeof token === "string"
      ? await prisma.order.findUnique({
          where: { confirmationToken: token },
          include: {
            items: { include: { product: true, variant: true } },
            deliveryRegion: true,
            statusHistory: { orderBy: { createdAt: "asc" } },
          },
        })
      : null;

  if (!order) {
    return (
      <>
        <SiteHeader />
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="text-2xl font-semibold">We couldn&apos;t find that order</h1>
          <Link href="/track" className="text-sm underline underline-offset-4">
            Try your order number and email
          </Link>
        </div>
      </>
    );
  }

  const paid = order.paymentStatus === "PAID";
  const inProgress = paid && order.status !== "CANCELLED";
  const reached = ORDER_STEPS.findIndex((step) => step === order.status);
  const dateOf = (status: string) =>
    order.statusHistory.find((event) => event.status === status)?.createdAt;

  return (
    <>
      <SiteHeader />
      <div className="px-4 pt-28 pb-20 sm:pt-32">
        <div className="mx-auto max-w-lg">
          <p className="text-xs uppercase tracking-[0.15em] text-black/50">
            Order #LUX-{order.orderNumber} · {formatOrderDate(order.createdAt)}
          </p>
          <h1 className="mt-2 text-3xl font-semibold">
            {orderSummaryLabel(order.status, order.paymentStatus)}
          </h1>

          {inProgress && (
            <ol className="mt-8">
              {ORDER_STEPS.map((step, index) => {
                const done = index <= reached;
                const date = dateOf(step);
                return (
                  <li
                    key={step}
                    aria-current={index === reached ? "step" : undefined}
                    className="relative flex gap-4 pb-7 last:pb-0"
                  >
                    {index < ORDER_STEPS.length - 1 && (
                      <span
                        className={`absolute left-[5px] top-4 h-full w-px ${index < reached ? "bg-black" : "bg-black/15"}`}
                      />
                    )}
                    <span
                      className={`relative mt-1 h-[11px] w-[11px] shrink-0 rounded-full border ${done ? "border-black bg-black" : "border-black/25 bg-white"}`}
                    />
                    <span className={`text-sm ${done ? "font-medium text-black" : "text-black/40"}`}>
                      {ORDER_STATUS_LABELS[step]}
                      {done && date && (
                        <span className="block text-xs font-normal text-black/50">{formatOrderDate(date)}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {order.paymentStatus === "PENDING" && order.status !== "CANCELLED" && (
            <p className="mt-3 text-sm text-black/60">
              We haven&apos;t received payment for this order.{" "}
              <Link href={`/checkout/complete?token=${order.confirmationToken}`} className="underline underline-offset-4">
                Already paid? Check again
              </Link>
            </p>
          )}

          <div className="mt-10 border-t border-black/10">
            <ul className="divide-y divide-black/10">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-4 py-4 text-sm">
                  <div className="relative h-20 w-16 shrink-0 bg-stone-100">
                    {item.product.images[0] && (
                      <ProductImage src={item.product.images[0]} alt="" sizes="64px" className="object-contain p-1" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{item.product.name}</p>
                    <p className="mt-1 text-xs text-black/50">
                      Size {item.variant.size}
                      {item.variant.colorName !== "Default" && ` · ${item.variant.colorName}`} · Qty {item.quantity}
                    </p>
                  </div>
                  <p className="font-medium">{formatGhs(item.priceGhs * item.quantity)}</p>
                </li>
              ))}
            </ul>
            <dl className="border-t border-black/10 pt-4 text-sm">
              {order.discountGhs > 0 && (
                <div className="flex justify-between pb-2 text-black/60">
                  <dt>Discount</dt>
                  <dd>-{formatGhs(order.discountGhs)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatGhs(order.totalGhs)}</dd>
              </div>
              <div className="mt-3 flex justify-between text-black/60">
                <dt>Delivery region</dt>
                <dd>{order.deliveryRegion?.name ?? "Shop"}</dd>
              </div>
            </dl>
          </div>

          <a
            href={buildWhatsAppLink(CONTACT_WHATSAPP_LOCAL, `Hi, I have a question about order #LUX-${order.orderNumber}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 block border border-black py-4 text-center text-sm font-medium uppercase tracking-[0.15em] transition-colors hover:bg-black hover:text-white"
          >
            Ask About This Order
          </a>
        </div>
      </div>
    </>
  );
}
