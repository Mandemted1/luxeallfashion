import { SiteHeader } from "@/components/site-header";

export function CatalogSkeleton() {
  return (
    <>
      <SiteHeader />
      <div className="min-h-screen animate-pulse px-4 pt-28 sm:px-6 sm:pt-32 lg:px-10" aria-label="Loading">
        <div className="h-10 w-48 bg-stone-200" />
        <div className="mt-20 grid grid-cols-2 gap-x-3 gap-y-10 lg:grid-cols-4 lg:gap-x-6">
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <div className="aspect-[4/5] bg-stone-200" />
              <div className="mt-4 h-4 w-3/4 bg-stone-200" />
              <div className="mt-2 h-4 w-1/3 bg-stone-200" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function ProductSkeleton() {
  return (
    <>
      <SiteHeader />
      <div className="grid min-h-screen animate-pulse grid-cols-1 content-start gap-10 px-4 pt-28 sm:px-6 sm:pt-32 lg:grid-cols-2 lg:px-10" aria-label="Loading">
        <div className="aspect-[4/5] bg-stone-200" />
        <div>
          <div className="h-8 w-2/3 bg-stone-200" />
          <div className="mt-4 h-5 w-1/4 bg-stone-200" />
          <div className="mt-10 h-12 bg-stone-200" />
        </div>
      </div>
    </>
  );
}
