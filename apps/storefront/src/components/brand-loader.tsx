import { SiteHeader } from "@/components/site-header";

// Text and CSS only, so it appears at once: nothing to download.
export function BrandLoader({ label }: { label: string }) {
  return (
    <>
      <SiteHeader />
      <div role="status" aria-label={`Loading ${label}`} className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        {/* Sized here so an out-of-date stylesheet can't hide the line. */}
        <style>{`
          .loader-line { position: relative; width: 6rem; height: 1px; overflow: hidden; background: rgba(0,0,0,.1) }
          .loader-line::after { content: ""; position: absolute; top: 0; bottom: 0; width: 40%; background: #000 }
          @media (prefers-reduced-motion: no-preference) {
            .loader-line::after { animation: loader-line 900ms ease-in-out infinite }
            @keyframes loader-line { from { left: -40% } to { left: 100% } }
          }
        `}</style>
        <p className="text-sm font-medium uppercase tracking-[0.3em] text-black">{label}</p>
        <div aria-hidden="true" className="loader-line" />
      </div>
    </>
  );
}
