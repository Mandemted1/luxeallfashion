import Link from "next/link";
import { prisma } from "@luxe/database";
import { formatGhs } from "@/lib/currency";
import { formatOrderDate, orderSummaryLabel } from "@/lib/order-status";

// Only ever pass the id of the signed-in, email-verified user.
export async function OrderHistory({ userId }: { userId: string }) {
  const orders = await prisma.order.findMany({
    // Abandoned checkouts aren't orders as far as the customer is concerned.
    where: { customer: { authUserId: userId }, paymentStatus: { in: ["PAID", "REFUNDED"] } },
    include: { items: { include: { product: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return (
    <section className="mx-auto mt-12 max-w-lg">
      <h2 className="text-xs font-medium uppercase tracking-[0.15em]">Your orders</h2>
      {orders.length === 0 ? (
        <p className="mt-4 text-sm text-black/60">
          You haven&apos;t placed an order yet.{" "}
          <Link href="/new-in" className="underline underline-offset-4">
            Start shopping
          </Link>
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-black/10 border-y border-black/10">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/track/order?token=${order.confirmationToken}`}
                className="flex items-start justify-between gap-4 py-4 text-sm hover:opacity-70"
              >
                <span className="min-w-0">
                  <span className="block font-medium">
                    #LUX-{order.orderNumber} · {orderSummaryLabel(order.status, order.paymentStatus)}
                  </span>
                  <span className="mt-1 block truncate text-black/50">
                    {order.items.map((item) => item.product.name).join(", ")}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium">{formatGhs(order.totalGhs)}</span>
                  <span className="mt-1 block text-black/50">{formatOrderDate(order.createdAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
