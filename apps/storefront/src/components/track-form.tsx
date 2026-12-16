"use client";

import { useActionState, useState } from "react";
import { findOrder } from "@/app/track/actions";

const inputClass = "w-full border border-black/20 px-4 py-3 text-base outline-none focus:border-black";

export function TrackForm() {
  const [state, formAction, pending] = useActionState(findOrder, {});
  // Controlled, so a wrong entry isn't wiped when the form is submitted.
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");

  return (
    <form action={formAction} className="mt-8 flex w-full flex-col gap-3">
      <input
        name="orderNumber"
        required
        value={orderNumber}
        onChange={(e) => setOrderNumber(e.target.value)}
        placeholder="Order number, e.g. LUX-12"
        aria-label="Order number"
        className={inputClass}
      />
      <input
        name="email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email used at checkout"
        aria-label="Email used at checkout"
        className={inputClass}
      />
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="bg-black py-4 text-sm font-medium uppercase tracking-[0.15em] text-white transition-colors hover:bg-stone-800 disabled:opacity-60"
      >
        {pending ? "Looking…" : "Track Order"}
      </button>
    </form>
  );
}
