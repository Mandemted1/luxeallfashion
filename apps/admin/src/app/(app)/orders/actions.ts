"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@luxe/database";
import { sendOrderStatusEmail } from "@/lib/order-emails";
import {
  OutOfStockError,
  returnStockForCancelledOrder,
  takeStockForRestoredOrder,
} from "@/lib/order-stock";
import { mapAdminOrder, ORDERS_PAGE_SIZE, type AdminOrder } from "@/lib/orders";
import {
  allowedNextStatuses,
  fromPrismaOrderStatus,
  toPrismaOrderStatus,
  type OrderStatus,
} from "@/lib/order-status";
import { requireAction, requireOwner, requirePageAccess } from "@/lib/permissions";

// The orders page loads its first page server-side and calls this for more
// as the admin scrolls, instead of ever fetching every order ever placed
// in one query. Cursor-based on the last loaded order's id so pages stay
// stable even if new orders come in between loads. Filtering/search still
// happens client-side across whatever's been loaded so far, same as
// before this existed — this only bounds how much a single page load
// pulls, it doesn't (yet) push filters down to the query.
export async function loadMoreOrders(cursorOrderId: string): Promise<AdminOrder[]> {
  await requirePageAccess("ORDERS");

  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      deliveryRegion: true,
      items: { include: { product: true, variant: true } },
    },
    orderBy: { createdAt: "desc" },
    cursor: { id: cursorOrderId },
    skip: 1,
    take: ORDERS_PAGE_SIZE,
  });

  return orders.map(mapAdminOrder);
}

// Looks through every order, not only the ones already on screen.
export async function searchOrders(term: string): Promise<AdminOrder[]> {
  await requirePageAccess("ORDERS");

  const text = term.trim().slice(0, 100);
  if (text.length < 2) return [];
  const number = text.match(/^#?\s*(?:lux[-\s]?)?(\d{1,9})$/i)?.[1];
  const digits = text.replace(/\D/g, "");

  const found = await prisma.$queryRaw<{ id: string }[]>`
    select o.id from "Order" o left join "Customer" c on c.id = o."customerId"
    where strpos(lower(coalesce(o."contactName", c.name, '')), lower(${text})) > 0
       or o."orderNumber" = ${number ? Number(number) : -1}
       or (${digits.length >= 3} and strpos(regexp_replace(coalesce(o."contactPhone", c.phone, ''), '[^0-9]', '', 'g'), ${digits}) > 0)
    order by o."createdAt" desc limit 50`;

  const orders = await prisma.order.findMany({
    where: { id: { in: found.map((row) => row.id) } },
    include: {
      customer: true,
      deliveryRegion: true,
      items: { include: { product: true, variant: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return orders.map(mapAdminOrder);
}

export async function saveOrderNote(orderId: string, note: string): Promise<{ error?: string }> {
  const guard = await requireAction("ORDERS_UPDATE_STATUS");
  if (guard.error) return guard;

  const order = await prisma.order.update({
    where: { id: orderId },
    data: { adminNote: note.trim().slice(0, 1000) || null },
    select: { orderNumber: true },
  });
  revalidatePath(`/orders/${order.orderNumber}`);
  return {};
}

// Records that the money was sent back by hand. It doesn't move any money.
export async function markOrderRefunded(orderId: string): Promise<{ error?: string }> {
  const guard = await requireOwner();
  if (guard.error) return guard;

  const result = await prisma.order.updateMany({
    where: { id: orderId, status: "CANCELLED", paymentStatus: "PAID" },
    data: { paymentStatus: "REFUNDED" },
  });
  if (result.count === 0) return { error: "Only a cancelled, paid order can be marked refunded." };
  revalidatePath("/orders");
  return {};
}

// How long an admin has to undo a status change before the customer email
// actually goes out. Deliberately short — "catch an obvious misclick",
// not "freely reconsider later" — and comfortably inside a serverless
// function's default max duration, which `after()` below is bound by.
const UNDO_WINDOW_MS = 6000;

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
): Promise<{ error?: string; eventId?: string }> {
  const guard = await requireAction("ORDERS_UPDATE_STATUS");
  if (guard.error) return guard;

  const prismaStatus = toPrismaOrderStatus(status);

  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { customer: true, items: { include: { product: true } } },
  });

  // Authoritative check — the UI already only offers valid forward steps,
  // but this is what actually stops an order being pushed backward (or a
  // final status being changed at all), regardless of what the client
  // sends.
  const currentStatus = fromPrismaOrderStatus(order.status);
  if (!allowedNextStatuses(currentStatus, (order.channel ?? "WEBSITE") !== "WEBSITE").includes(status)) {
    return { error: `Can't change from ${currentStatus} to ${status}.` };
  }

  const cancelling = prismaStatus === "CANCELLED";
  if (!cancelling && order.paymentStatus !== "PAID") {
    return { error: "This order hasn't been paid for, so it can only be cancelled." };
  }

  const event = await prisma.$transaction(async (tx) => {
    // Matches nothing if someone else changed the order since it was read, so
    // stock can't be returned twice by two people cancelling at once.
    const claim = await tx.order.updateMany({
      where: { id: orderId, status: order.status, ...(cancelling ? {} : { paymentStatus: "PAID" }) },
      data: { status: prismaStatus },
    });
    if (claim.count === 0) return null;
    if (cancelling) await returnStockForCancelledOrder(tx, orderId);
    return tx.orderStatusEvent.create({ data: { orderId, status: prismaStatus } });
  });
  if (!event) return { error: "This order just changed. Refresh and try again." };

  // The DB write happens immediately — undoing within the window reverts
  // it, same as any other change, rather than this being "pending". Only
  // the customer email is actually delayed, since that's the part that
  // can't be taken back once it's sent. If undoOrderStatus deletes this
  // exact event before the window closes, the email is skipped entirely.
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, UNDO_WINDOW_MS));
    const stillPending = await prisma.orderStatusEvent.findUnique({ where: { id: event.id } });
    if (stillPending) {
      await sendOrderStatusEmail(order, prismaStatus);
    }
  });

  revalidatePath("/orders");
  return { eventId: event.id };
}

export async function undoOrderStatus(
  orderId: string,
  eventId: string,
): Promise<{ error?: string }> {
  const guard = await requireAction("ORDERS_UNDO_STATUS");
  if (guard.error) return guard;

  // Only the single most recent event, and only within the window — the
  // UI only offers this for a few seconds right after a change, but this
  // is what actually enforces it regardless of what the client sends.
  const latestEvent = await prisma.orderStatusEvent.findFirst({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });
  if (!latestEvent || latestEvent.id !== eventId) {
    return { error: "This change can no longer be undone." };
  }
  if (Date.now() - latestEvent.createdAt.getTime() > UNDO_WINDOW_MS) {
    return { error: "This change can no longer be undone." };
  }

  // The status to revert to is derived from the order's own event
  // history here, never trusted as a client-supplied argument — the event
  // right before this one, or "Placed" (the schema default every order
  // starts at) if this was the order's first-ever status change.
  const priorEvent = await prisma.orderStatusEvent.findFirst({
    where: { orderId, createdAt: { lt: latestEvent.createdAt } },
    orderBy: { createdAt: "desc" },
  });
  const previousStatus = priorEvent ? priorEvent.status : toPrismaOrderStatus("Placed");

  try {
    await prisma.$transaction(async (tx) => {
      const claim = await tx.order.updateMany({
        where: { id: orderId, status: latestEvent.status },
        data: { status: previousStatus },
      });
      if (claim.count === 0) throw new Error("Order changed during undo");
      // Deleting it (rather than adding another event) is also the signal
      // the delayed email send in updateOrderStatus checks for — no event,
      // no email.
      await tx.orderStatusEvent.delete({ where: { id: eventId } });
      if (latestEvent.status === "CANCELLED") await takeStockForRestoredOrder(tx, orderId);
    });
  } catch (error) {
    return {
      error:
        error instanceof OutOfStockError
          ? "Can't undo: that stock has just been sold."
          : "This change can no longer be undone.",
    };
  }

  revalidatePath("/orders");
  return {};
}
