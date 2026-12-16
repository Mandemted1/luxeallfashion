import type { Prisma } from "@luxe/database";

// Stock is only taken when an order is paid. If payment couldn't take all of it
// (fulfillmentIssue is set), there's no record of what was taken, so nothing is
// moved automatically: guessing would invent stock that doesn't exist.
// Both functions must run in the same transaction as the status change, after
// the order row has been updated (that update is what locks out a payment
// arriving at the same moment).

const CHECK_BY_HAND = " Cancelled: stock was not returned automatically, check it by hand.";

export class OutOfStockError extends Error {}

async function paidOrder(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: true },
  });
  return order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED" ? order : null;
}

// A use was counted when the order was paid, unless the code had already run out.
async function moveDiscountUse(
  tx: Prisma.TransactionClient,
  order: { discountCodeId: string | null; fulfillmentIssue: string | null },
  by: 1 | -1,
) {
  if (!order.discountCodeId || order.fulfillmentIssue?.includes("usage limit")) return;
  await tx.discountCode.updateMany({
    where: { id: order.discountCodeId, ...(by < 0 ? { usageCount: { gt: 0 } } : {}) },
    data: { usageCount: { increment: by } },
  });
}

export async function returnStockForCancelledOrder(tx: Prisma.TransactionClient, orderId: string) {
  const order = await paidOrder(tx, orderId);
  if (!order) return;
  await moveDiscountUse(tx, order, -1);

  if (order.fulfillmentIssue) {
    await tx.order.update({
      where: { id: orderId },
      data: { fulfillmentIssue: order.fulfillmentIssue + CHECK_BY_HAND },
    });
    return;
  }

  for (const item of order.items) {
    await tx.productVariant.update({
      where: { id: item.variantId },
      data: { quantity: { increment: item.quantity } },
    });
  }
}

// Undoing a cancellation takes back exactly what cancelling returned.
export async function takeStockForRestoredOrder(tx: Prisma.TransactionClient, orderId: string) {
  const order = await paidOrder(tx, orderId);
  if (!order) return;
  await moveDiscountUse(tx, order, 1);

  if (order.fulfillmentIssue) {
    await tx.order.update({
      where: { id: orderId },
      data: { fulfillmentIssue: order.fulfillmentIssue.replace(CHECK_BY_HAND, "") },
    });
    return;
  }

  for (const item of order.items) {
    const result = await tx.productVariant.updateMany({
      where: { id: item.variantId, quantity: { gte: item.quantity } },
      data: { quantity: { decrement: item.quantity } },
    });
    // Throwing rolls the whole undo back.
    if (result.count === 0) throw new OutOfStockError();
  }
}
