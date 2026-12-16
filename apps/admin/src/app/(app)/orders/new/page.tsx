import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RecordSaleForm } from "@/components/record-sale-form";
import { canDo, requirePageAccess } from "@/lib/permissions";

export const metadata: Metadata = {
  title: "Record a sale | Luxe All Fashion Admin",
};

export default async function RecordSalePage() {
  const admin = await requirePageAccess("ORDERS");
  if (!canDo(admin, "ORDERS_RECORD_SALE")) redirect("/orders");

  return (
    <div className="mx-auto max-w-xl">
      <Link href="/orders" className="text-xs font-medium uppercase tracking-[0.1em] text-black/50 hover:text-black">
        ← Back to Orders
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">Record a sale</h1>
      <p className="mt-1 text-sm text-black/50">For walk-in, WhatsApp and Instagram sales. Stock updates when you save.</p>
      <RecordSaleForm canChangePrice={admin.role === "OWNER"} />
    </div>
  );
}
