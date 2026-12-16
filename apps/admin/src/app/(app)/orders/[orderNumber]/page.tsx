import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@luxe/database";
import { PackingSlip, PrintButton, RefundNotice, StaffNote } from "@/components/order-extras";
import { OrderStatusControl } from "@/components/order-status-control";
import { brandLabel } from "@/lib/brands";
import { formatGhs } from "@/lib/currency";
import {
  channelLabel,
  mapAdminOrder,
  paymentMethodLabel,
  orderBrands,
  orderDisplayNumber,
  orderSubtotalGhs,
  orderTotalGhs,
} from "@/lib/orders";
import { canDo, requirePageAccess } from "@/lib/permissions";
import { buildReceiptText } from "@/lib/receipt";
import { buildWhatsAppLink } from "@/lib/whatsapp";

// Without this, Next.js can serve a cached render of admin-mutated data.
export const dynamic = "force-dynamic";

async function findOrder(orderNumberParam: string) {
  const orderNumber = Number(orderNumberParam);
  if (!Number.isInteger(orderNumber)) return null;

  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      customer: true,
      deliveryRegion: true,
      items: { include: { product: true, variant: true } },
    },
  });
  return order ? mapAdminOrder(order) : null;
}

export async function generateMetadata(
  props: PageProps<"/orders/[orderNumber]">,
): Promise<Metadata> {
  const { orderNumber } = await props.params;
  const order = await findOrder(orderNumber);
  return {
    title: order
      ? `#${orderDisplayNumber(order)} | Orders | Luxe All Fashion Admin`
      : "Order | Luxe All Fashion Admin",
  };
}

export default async function OrderDetailPage(
  props: PageProps<"/orders/[orderNumber]">,
) {
  const admin = await requirePageAccess("ORDERS");

  const { orderNumber } = await props.params;
  const order = await findOrder(orderNumber);

  if (!order) {
    notFound();
  }

  const brands = orderBrands(order);
  const whatsappMessage = `Hi ${order.customerName}, this is Luxe All Fashion regarding your order #${orderDisplayNumber(order)}.`;

  return (
    <>
    <PackingSlip order={order} />
    <div className="print:hidden">
      <Link
        href="/orders"
        className="text-xs font-medium uppercase tracking-[0.1em] text-black/50 hover:text-black"
      >
        ← Back to Orders
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">#{orderDisplayNumber(order)}</h1>
          <p className="mt-1 text-sm text-black/50">
            {brands.map(brandLabel).join(" + ")} · {order.placedAt.toLocaleString("en-GB")}
          </p>
        </div>
        <PrintButton />
        <OrderStatusControl
          orderId={order.id}
          status={order.status}
          paid={order.paymentStatus === "PAID"}
          recordedSale={order.channel !== "WEBSITE"}
        />
      </div>

      {order.fulfillmentIssue && (
        <div className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="font-medium uppercase tracking-[0.06em] text-xs">Needs attention</p>
          <p className="mt-1">{order.fulfillmentIssue}</p>
        </div>
      )}

      {order.status === "Cancelled" && order.paymentStatus === "PAID" && order.totalGhs > 0 && (
        <RefundNotice orderId={order.id} amount={formatGhs(order.totalGhs)} isOwner={admin.role === "OWNER"} />
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="border border-black/10 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full sm:min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/10 text-left text-xs font-medium uppercase tracking-[0.08em] text-black/50">
                    <th className="px-2 sm:px-5 py-3 font-medium">Product</th>
                    <th className="px-2 sm:px-5 py-3 font-medium max-sm:hidden">Store</th>
                    <th className="px-2 sm:px-5 py-3 font-medium">Size / Color</th>
                    <th className="px-2 sm:px-5 py-3 text-center font-medium">Qty</th>
                    <th className="px-2 sm:px-5 py-3 text-right font-medium">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item, index) => (
                    <tr
                      key={`${item.productName}-${index}`}
                      className="border-b border-black/5 last:border-b-0"
                    >
                      <td className="px-2 sm:px-5 py-4 font-medium">
                        <span className="flex items-center gap-3">
                          {item.productImage && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.productImage} alt="" className="h-16 w-12 shrink-0 bg-stone-100 object-cover" />
                          )}
                          {item.productName}
                        </span>
                      </td>
                      <td className="px-2 sm:px-5 py-4 text-black/60 max-sm:hidden">
                        {brandLabel(item.brand)}
                      </td>
                      <td className="px-2 sm:px-5 py-4 text-black/60">
                        {item.size}
                        {item.colorName ? ` · ${item.colorName}` : ""}
                      </td>
                      <td className="px-2 sm:px-5 py-4 text-center">{item.quantity}</td>
                      <td className="px-2 sm:px-5 py-4 text-right font-semibold">
                        {formatGhs(item.unitPriceGhs * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 border-t border-black/10 px-5 py-5 text-sm">
              <div className="flex justify-between">
                <span className="text-black/60">Subtotal</span>
                <span>{formatGhs(orderSubtotalGhs(order))}</span>
              </div>
              {order.discountGhs > 0 && (
                <div className="flex justify-between">
                  <span className="text-black/60">Discount</span>
                  <span>-{formatGhs(order.discountGhs)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-black/60">Shipping</span>
                <span>{formatGhs(order.shippingGhs)}</span>
              </div>
              <div className="flex justify-between border-t border-black/10 pt-2 text-base font-semibold">
                <span>Total</span>
                <span>{formatGhs(orderTotalGhs(order))}</span>
              </div>
              <div className="flex justify-between pt-2 text-xs uppercase tracking-[0.06em] text-black/50">
                <span>Payment</span>
                <span
                  className={
                    order.paymentStatus === "PAID"
                      ? "text-emerald-700"
                      : order.paymentStatus === "PENDING"
                        ? "text-amber-700"
                        : "text-red-700"
                  }
                >
                  {order.paymentStatus}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <StaffNote orderId={order.id} note={order.adminNote} canEdit={canDo(admin, "ORDERS_UPDATE_STATUS")} />
          <div className="border border-black/10 bg-white p-6">
            <p className="text-xs font-medium uppercase tracking-[0.1em] text-black/50">
              Customer
            </p>
            <p className="mt-3 text-sm font-medium">{order.customerName}</p>
            {order.customerPhone && <p className="mt-1 text-sm text-black/60">{order.customerPhone}</p>}
            {order.customerEmail && <p className="text-sm text-black/60">{order.customerEmail}</p>}
            {order.channel !== "WEBSITE" && (
              <p className="mt-2 text-xs text-black/50">
                {channelLabel[order.channel]} sale
                {order.paymentMethod ? `, paid by ${paymentMethodLabel[order.paymentMethod].toLowerCase()}` : ""}
                {order.recordedByName ? `. Recorded by ${order.recordedByName}.` : "."}
              </p>
            )}
            {order.paymentStatus === "PAID" && order.status !== "Cancelled" && (
              <a
                href={buildWhatsAppLink(order.customerPhone, buildReceiptText(order))}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 block bg-black py-3 text-center text-xs font-medium uppercase tracking-[0.1em] text-white transition-colors hover:bg-stone-800"
              >
                Send receipt on WhatsApp
              </a>
            )}
            {order.customerPhone && (
              <a
                href={buildWhatsAppLink(order.customerPhone, whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block border border-black/20 py-3 text-center text-xs font-medium uppercase tracking-[0.1em] transition-colors hover:border-black"
              >
                Message on WhatsApp
              </a>
            )}
          </div>

          <div className="border border-black/10 bg-white p-6">
            <p className="text-xs font-medium uppercase tracking-[0.1em] text-black/50">
              Delivery
            </p>
            <p className="mt-3 text-sm font-medium">
              {order.deliveryRegion || (order.deliveryAddress ? "To be delivered" : "Taken from the shop")}
            </p>
            <p className="mt-1 text-sm text-black/60">
              {order.deliveryAddress}
            </p>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
