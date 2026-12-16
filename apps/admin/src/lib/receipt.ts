import { formatGhs } from "@/lib/currency";
import { orderDisplayNumber, paymentMethodLabel, type AdminOrder } from "@/lib/orders";

// Plain text for a WhatsApp message, so there's no public receipt page to protect.
export function buildReceiptText(order: AdminOrder): string {
  const date = order.placedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return [
    "*Luxe All Fashion — Receipt*",
    `#${orderDisplayNumber(order)} · ${date}`,
    "",
    ...order.items.map(
      (item) =>
        `${item.quantity} x ${item.productName} (${item.size}, ${item.colorName}) — ${formatGhs(item.unitPriceGhs * item.quantity)}`,
    ),
    "",
    ...(order.discountGhs > 0 ? [`Discount: -${formatGhs(order.discountGhs)}`] : []),
    `*Total: ${formatGhs(order.totalGhs)}*`,
    `Paid${order.paymentMethod ? ` by ${paymentMethodLabel[order.paymentMethod].toLowerCase()}` : ""}`,
    "",
    "Thank you for shopping with us.",
  ].join("\n");
}
