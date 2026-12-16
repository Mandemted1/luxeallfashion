"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { markOrderRefunded, saveOrderNote } from "@/app/(app)/orders/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { orderDisplayNumber, type AdminOrder } from "@/lib/orders";

export function PrintButton() {
  return (
    <Button variant="outline" onClick={() => window.print()} className="ml-auto">
      Print packing slip
    </Button>
  );
}

export function StaffNote({ orderId, note, canEdit }: { orderId: string; note: string; canEdit: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(note);
  const [saved, setSaved] = useState(note);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const result = await saveOrderNote(orderId, text);
      if (result.error) return setMessage(result.error);
      setSaved(text);
      setMessage("Saved");
      router.refresh();
    } catch {
      setMessage("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!canEdit && !note) return null;

  return (
    <div className="border border-black/10 bg-white p-6">
      <p className="text-xs font-medium uppercase tracking-[0.1em] text-black/50">Staff note</p>
      <Textarea
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setMessage("");
        }}
        readOnly={!canEdit}
        maxLength={1000}
        rows={3}
        placeholder="Only your team sees this"
        aria-label="Staff note"
        className="mt-3"
      />
      {canEdit && (
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={save} disabled={saving || text === saved}>
            {saving ? "Saving..." : "Save note"}
          </Button>
          <span role="status" className="text-xs text-black/50">{message}</span>
        </div>
      )}
    </div>
  );
}

export function RefundNotice({ orderId, amount, isOwner }: { orderId: string; amount: string; isOwner: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function markRefunded() {
    if (!window.confirm(`Have you already sent ${amount} back to the customer?`)) return;
    setSaving(true);
    try {
      const result = await markOrderRefunded(orderId);
      setError(result.error ?? "");
      if (!result.error) router.refresh();
    } catch {
      setError("Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p>Cancelling doesn&apos;t send money back. Refund {amount} to the customer yourself.</p>
      {isOwner && (
        <Button size="sm" variant="outline" onClick={markRefunded} disabled={saving}>
          {saving ? "Saving..." : "Mark as refunded"}
        </Button>
      )}
      {error && <p className="w-full text-red-700">{error}</p>}
    </div>
  );
}

// Only shows on paper: what to pick and where it goes. No prices.
export function PackingSlip({ order }: { order: AdminOrder }) {
  return (
    <div className="hidden text-black print:block">
      <p className="text-lg font-semibold">Luxe All Fashion</p>
      <h1 className="mt-1 text-2xl font-semibold">{orderDisplayNumber(order)}</h1>
      <p className="mt-4 font-medium">{order.customerName}</p>
      <p>{order.customerPhone}</p>
      <p>{[order.deliveryRegion, order.deliveryAddress].filter(Boolean).join(", ")}</p>
      <table className="mt-6 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-black">
            <th className="py-2">Item</th>
            <th>Size / Colour</th>
            <th>Qty</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, index) => (
            <tr key={index} className="border-b border-black/20">
              <td className="py-2">{item.productName}</td>
              <td>{[item.size, item.colorName].filter(Boolean).join(" · ")}</td>
              <td>{item.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
