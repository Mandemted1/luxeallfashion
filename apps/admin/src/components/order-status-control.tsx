"use client";

import { useRouter } from "next/navigation";
import { updateOrderStatus } from "@/app/(app)/orders/actions";
import { OrderStatusSelect } from "@/components/order-status-select";
import type { OrderStatus } from "@/lib/order-status";

export function OrderStatusControl({
  orderId,
  status,
  paid,
  recordedSale,
}: {
  orderId: string;
  status: OrderStatus;
  paid: boolean;
  recordedSale?: boolean;
}) {
  const router = useRouter();
  async function handleConfirm(next: OrderStatus) {
    const result = await updateOrderStatus(orderId, next);
    // The status shown comes from the server, so an Undo shows up too.
    router.refresh();
    return result;
  }

  return (
    <div className="flex items-center gap-3">
      <OrderStatusSelect orderId={orderId} status={status} paid={paid} recordedSale={recordedSale} onConfirm={handleConfirm} />
    </div>
  );
}
