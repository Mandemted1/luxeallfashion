import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { TrackForm } from "@/components/track-form";

export const metadata: Metadata = {
  title: "Track Your Order | Luxe All Fashion",
};

export default function TrackPage() {
  return (
    <>
      <SiteHeader />
      <div className="px-4 pt-28 pb-20 sm:pt-32">
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <h1 className="text-2xl font-semibold">Track Your Order</h1>
          <p className="mt-2 text-sm text-black/60">
            Your order number is in your confirmation email.
          </p>
          <TrackForm />
          <Link href="/account" className="mt-6 text-sm underline underline-offset-4">
            Have an account? Sign in to see all your orders
          </Link>
        </div>
      </div>
    </>
  );
}
