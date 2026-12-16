import { prisma } from "@luxe/database";
import { escapeHtml, renderOrderEmailHtml } from "@/lib/email-template";
import { getEmailBrand } from "@/lib/email-brand";
import { applyOrderEmailTokens, getPlacedEmailCopy } from "@/lib/order-email-templates";
import { ORDERS_EMAIL_FROM, resend, SHOP_NOTIFICATION_EMAIL } from "@/lib/resend";

// Called from both the Paystack webhook (source of truth, works even if
// the customer closes the tab before being redirected back) and the
// checkout/complete page (immediate confirmation on redirect). The two
// usually arrive at almost the same moment, so the order is "claimed" inside
// the transaction: only the caller that actually flips it to PAID touches
// stock and sends emails. Returns whether the order is paid.
// allOrNothing is for orders where no money changed hands: if the stock or the
// discount code has run out, nothing happens and false is returned.
class Unavailable extends Error {}

export async function markOrderPaid(
  orderId: string,
  amountPaid: number,
  { allOrNothing = false }: { allOrNothing?: boolean } = {},
): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { include: { product: true } }, customer: true, discountCode: true },
  });

  if (!order) return false;
  if (order.paymentStatus === "PAID") return true;
  if (order.paymentStatus === "REFUNDED") return false;

  // Both amounts are in pesewas. More than the total is fine (Paystack can add
  // its fees on top), less is left unpaid for a person to look at.
  if (!(amountPaid >= order.totalGhs)) {
    const issue = `Paystack reported ${(amountPaid / 100).toFixed(2)} GHS paid, less than the order total. Check before shipping.`;
    console.error(`LUX-${order.orderNumber}: ${issue}`);
    await prisma.order.update({ where: { id: order.id }, data: { fulfillmentIssue: issue } });
    return false;
  }

  // Stock and the discount code's usage limit are both checked again here,
  // atomically, rather than trusted from the check at checkout-start — two
  // customers can both pass that earlier check and both complete payment
  // for the same last unit or the same one-time code (the window between
  // "checked" and "paid" is the length of a whole Paystack checkout).
  // updateMany's where clause makes each decrement/increment conditional:
  // it only applies if doing so wouldn't go negative or over the limit.
  // Payment already succeeded either way, so the order is still marked
  // PAID regardless — anything that loses the race goes into
  // fulfillmentIssue for an admin to resolve by hand instead of silently
  // overselling or over-redeeming.
  const issues: string[] = [];

  const claimed = await prisma.$transaction(async (tx) => {
    // A second caller waits here for the first to commit, then matches nothing.
    const claim = await tx.order.updateMany({
      where: { id: order.id, paymentStatus: { in: ["PENDING", "FAILED"] } },
      data: { paymentStatus: "PAID" },
    });
    if (claim.count === 0) return "already-paid";

    // Read after the claim, so a cancellation made at the same moment is seen.
    const { status } = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { status: true },
    });
    if (status === "CANCELLED") {
      issues.push("Paid after this order was cancelled. No stock was taken: contact the customer.");
      await tx.order.update({ where: { id: order.id }, data: { fulfillmentIssue: issues[0] } });
      return "cancelled";
    }

    for (const item of order.items) {
      const result = await tx.productVariant.updateMany({
        where: { id: item.variantId, quantity: { gte: item.quantity } },
        data: { quantity: { decrement: item.quantity } },
      });
      if (result.count === 0) {
        issues.push(`${item.product.name}: not enough stock left for ${item.quantity}.`);
      }
    }

    if (order.discountCodeId && order.discountCode) {
      const result = await tx.discountCode.updateMany({
        where: {
          id: order.discountCodeId,
          ...(order.discountCode.usageLimit === null
            ? {}
            : { usageCount: { lt: order.discountCode.usageLimit } }),
        },
        data: { usageCount: { increment: 1 } },
      });
      if (result.count === 0) {
        issues.push(`Discount code ${order.discountCode.code} had already reached its usage limit.`);
      }
    }

    if (issues.length > 0) {
      if (allOrNothing) throw new Unavailable();
      await tx.order.update({
        where: { id: order.id },
        data: { fulfillmentIssue: issues.join(" ") },
      });
    }
    return "paid";
  }).catch((error) => {
    if (error instanceof Unavailable) return "unavailable" as const;
    throw error;
  });
  if (claimed === "unavailable") return false;
  if (claimed === "already-paid") return true;

  const items = order.items.map((item) => ({
    name: item.product.name,
    quantity: item.quantity,
    lineTotalGhs: item.priceGhs * item.quantity,
  }));

  const brand = await getEmailBrand();

  // A cancelled order only alerts the shop: "order confirmed" would be untrue.
  if (claimed === "paid") try {
    const copy = await getPlacedEmailCopy();
    const vars = { orderNumber: order.orderNumber, customerName: order.contactName ?? order.customer?.name ?? "there" };
    await resend.emails.send({
      from: ORDERS_EMAIL_FROM,
      to: order.customer?.email ?? "",
      subject: applyOrderEmailTokens(copy.subject, vars),
      html: renderOrderEmailHtml({
        heading: applyOrderEmailTokens(copy.heading, vars),
        introHtml: `<p>${escapeHtml(applyOrderEmailTokens(copy.bodyText, vars))}</p>`,
        items,
        totalGhs: order.totalGhs,
        cta: {
          text: "Track your order",
          href: `${process.env.BETTER_AUTH_URL}/track/order?token=${order.confirmationToken}`,
        },
        brand,
      }),
    });
  } catch {
    // Payment succeeded and stock is decremented regardless — a failed
    // confirmation email shouldn't undo any of that. Worth checking
    // Resend's dashboard if this keeps happening.
  }

  try {
    const issueHtml =
      issues.length > 0
        ? `<p style="color:#b91c1c"><strong>Needs attention:</strong> ${issues.map(escapeHtml).join(" ")}</p>`
        : "";
    await resend.emails.send({
      from: ORDERS_EMAIL_FROM,
      to: SHOP_NOTIFICATION_EMAIL,
      subject: issues.length > 0
        ? `[Needs attention] New order: LUX-${order.orderNumber}`
        : `New order: LUX-${order.orderNumber}`,
      html: renderOrderEmailHtml({
        heading: `New order — LUX-${order.orderNumber}`,
        introHtml: `<p>New order from <strong>${escapeHtml(order.contactName ?? order.customer?.name ?? "there")}</strong> (${escapeHtml(order.contactPhone ?? order.customer?.phone ?? "")}, ${escapeHtml(order.customer?.email ?? "")}).</p>${issueHtml}`,
        items,
        totalGhs: order.totalGhs,
        brand,
      }),
    });
  } catch {
    // Same best-effort reasoning as the customer email above.
  }
  return true;
}
