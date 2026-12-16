import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-semibold">We couldn&apos;t find that page</h1>
        <p className="text-sm text-black/60">The item may have sold out or moved.</p>
        <Link href="/new-in" className="bg-black px-10 py-4 text-sm font-medium uppercase tracking-[0.15em] text-white">
          Shop new arrivals
        </Link>
      </div>
    </>
  );
}
