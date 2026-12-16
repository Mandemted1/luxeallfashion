export function MaintenanceScreen() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center text-black">
      <div className="max-w-md space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-black/50">
          Luxe Fashion · Storefront Update
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          We’re currently updating &amp; rebuilding our catalog
        </h1>
        <p className="text-sm leading-relaxed text-black/65">
          We’re adding new arrivals, refining product details, and checking color swatches across
          OG Luxemen, Chicstyle, and Kiddies Space GH. Ordering is temporarily paused while we
          finish up and will reopen on{" "}
          <span className="font-semibold text-black">Tuesday, December 22</span>.
        </p>
      </div>
    </main>
  );
}