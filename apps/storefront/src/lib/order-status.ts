import type { OrderStatus, PaymentStatus } from "@luxe/database";

export const ORDER_STEPS = ["PLACED", "PROCESSING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "Order placed",
  PROCESSING: "Processing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

// What a customer should read first: money problems outrank delivery progress.
export function orderSummaryLabel(status: OrderStatus, paymentStatus: PaymentStatus): string {
  if (paymentStatus === "REFUNDED") return "Refunded";
  if (status === "CANCELLED") return ORDER_STATUS_LABELS.CANCELLED;
  if (paymentStatus !== "PAID") return "Awaiting payment";
  return ORDER_STATUS_LABELS[status];
}

export function formatOrderDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Accra",
  });
}
