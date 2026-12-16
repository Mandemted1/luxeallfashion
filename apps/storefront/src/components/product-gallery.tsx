"use client";

import { PRODUCT_PHOTO_SIZES } from "@/lib/image-url";
import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { ProductImage } from "@/components/product-image";
import { resizedSrc } from "@/lib/image-url";

interface ProductGalleryProps {
  images: string[];
  alt: string;
}

export function ProductGallery({ images, alt }: ProductGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const track = useRef<HTMLDivElement>(null);

  function show(index: number) {
    const el = track.current;
    el?.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  }

  useEffect(() => {
    if (!viewerOpen) return;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setViewerOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [viewerOpen]);

  return (
    <div className="flex flex-row-reverse gap-3 sm:flex-row">
      {images.length > 1 && (
        <div className="flex w-16 shrink-0 flex-col gap-3 sm:w-20">
          {images.map((image, index) => (
            <button
              key={image + index}
              type="button"
              onClick={() => show(index)}
              aria-label={`Show image ${index + 1} of ${alt}`}
              aria-current={index === activeIndex}
              className={`relative aspect-[4/5] overflow-hidden bg-stone-200 transition-opacity ${
                index === activeIndex ? "opacity-100 ring-1 ring-black" : "opacity-70 hover:opacity-100"
              }`}
            >
              <ProductImage src={image} alt="" sizes="80px" className="object-contain p-1" />
            </button>
          ))}
        </div>
      )}

      {/* Swipeable: each image is one snap point. */}
      <div
        ref={track}
        onScroll={(event) => {
          const el = event.currentTarget;
          setActiveIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex min-w-0 flex-1 snap-x snap-mandatory self-start overflow-x-auto [scrollbar-width:none]"
      >
        {images.map((image, index) => (
          <button
            key={image + index}
            type="button"
            onClick={() => {
              setZoomed(false);
              setViewerOpen(true);
            }}
            aria-label={`Zoom image ${index + 1} of ${alt}`}
            className="relative aspect-[4/5] w-full shrink-0 snap-center cursor-zoom-in overflow-hidden bg-stone-200"
          >
            <ProductImage
              src={image}
              alt={alt}
              priority={index === 0}
              sizes={PRODUCT_PHOTO_SIZES}
              className="object-contain p-4 sm:p-10"
            />
          </button>
        ))}
      </div>

      {viewerOpen && (
        <div role="dialog" aria-modal="true" aria-label={`${alt}, enlarged`} className="fixed inset-0 z-50 bg-stone-200">
          <div className="h-full w-full overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resizedSrc(images[activeIndex], 1600)}
              alt={alt}
              onClick={() => setZoomed((z) => !z)}
              className={zoomed ? "w-[250%] max-w-none cursor-zoom-out" : "h-full w-full cursor-zoom-in object-contain"}
            />
          </div>
          <button type="button" onClick={() => setViewerOpen(false)} aria-label="Close" className="absolute right-4 top-4 bg-white p-3">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
