import { prisma, type OrderStatus as PrismaOrderStatus } from "@luxe/database";
import { escapeHtml, renderOrderEmailHtml } from "@/lib/email-template";
import { getEmailBrand } from "@/lib/email-brand";
import { applyOrderEmailTokens, DEFAULT_ORDER_EMAIL_COPY } from "@/lib/order-email-templates";
import { ORDERS_EMAIL_FROM, resend } from "@/lib/resend";

const STOREFRONT_URL = process.env.STOREFRONT_URL ?? "https://luxeallfashion.com";

interface OrderForEmail {
  orderNumber: number;
  totalGhs: number;
  contactName: string | null;
  confirmationToken: string | null;
  customer: { name: string; email: string } | null;
  items: { quantity: number; priceGhs: number; product: { name: string } }[];
}

// Only ever called for PROCESSING/OUT_FOR_DELIVERY/DELIVERED/CANCELLED —
// updateOrderStatus's allowedNextStatuses never offers PLACED as a
// transition target (it's the schema default, set once at order
// creation). PLACED's own confirmation email is sent from
// apps/storefront/src/lib/order-fulfillment.ts instead, reading the same
// OrderEmailTemplate table via its own small copy of order-email-templates.ts.
//
// Best-effort: a failed email shouldn't undo or block the status change
// itself, which has already been committed by the time this runs.
export async function sendOrderStatusEmail(
  order: OrderForEmail,
  status: PrismaOrderStatus,
): Promise<void> {
  const email = order.customer?.email;
  if (status === "PLACED" || !email) return;

  const [override, brand] = await Promise.all([
    prisma.orderEmailTemplate.findUnique({ where: { status } }),
    getEmailBrand(),
  ]);
  const copy = override ?? DEFAULT_ORDER_EMAIL_COPY[status];
  const vars = { orderNumber: order.orderNumber, customerName: order.contactName ?? order.customer?.name ?? "there" };

  try {
    await resend.emails.send({
      from: ORDERS_EMAIL_FROM,
      to: email,
      subject: applyOrderEmailTokens(copy.subject, vars),
      html: renderOrderEmailHtml({
        heading: applyOrderEmailTokens(copy.heading, vars),
        introHtml: `<p>${escapeHtml(applyOrderEmailTokens(copy.bodyText, vars))}</p>`,
        items: order.items.map((item) => ({
          name: item.product.name,
          quantity: item.quantity,
          lineTotalGhs: item.priceGhs * item.quantity,
        })),
        totalGhs: order.totalGhs,
        cta: order.confirmationToken
          ? { text: "Track your order", href: `${STOREFRONT_URL}/track/order?token=${order.confirmationToken}` }
          : undefined,
        brand,
      }),
    });
  } catch {
    // Worth checking Resend's dashboard if this keeps happening.
  }
}
