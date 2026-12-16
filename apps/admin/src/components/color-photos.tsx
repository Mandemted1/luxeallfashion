"use client";

import Image from "next/image";
import { FileUploadInput } from "@/components/file-upload-input";
import { TrashIcon } from "@/components/icons";
import { MAX_PRODUCT_IMAGES, MAX_TOTAL_IMAGES } from "@/lib/products";

// One set of photos per colour once there are two or more to choose between.
export function ColorPhotos({
  images,
  tags,
  colors,
  onUploaded,
  onRemove,
  onTag,
  onCover,
}: {
  images: string[];
  tags: Record<string, string>;
  colors: string[];
  onUploaded: (url: string, color: string | null) => void | Promise<unknown>;
  onRemove: (url: string) => void;
  onTag: (url: string, color: string | null) => void;
  onCover?: (url: string) => void;
}) {
  const split = colors.length > 1;
  const colorOf = (url: string) => (split && colors.includes(tags[url]) ? tags[url] : null);
  const general = images.filter((url) => !colorOf(url));
  const groups: (string | null)[] = split ? [...colors, ...(general.length ? [null] : [])] : [null];

  return (
    <div className="flex flex-col gap-4">
      {groups.map((color) => {
        const photos = images.filter((url) => colorOf(url) === color);
        const room = Math.min(MAX_PRODUCT_IMAGES - photos.length, MAX_TOTAL_IMAGES - images.length);
        return (
          <div key={color ?? ""} role="group" aria-label={`${color ?? "All colours"} photos`} className="flex flex-col gap-2">
            {split && <p className="text-sm font-medium">{color ?? "All colours"}</p>}
            <div className="flex flex-wrap items-start gap-3">
              {photos.map((url) => (
                <div key={url} className="w-24">
                  <div className="relative h-24 w-24">
                    <a href={url} target="_blank" rel="noopener noreferrer" aria-label="View photo" className="absolute inset-0 overflow-hidden rounded-lg border border-black/10">
                      <Image src={url} alt="" fill sizes="96px" className="object-cover" />
                    </a>
                    <button type="button" onClick={() => onRemove(url)} aria-label="Remove image" className="absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black text-white shadow hover:bg-red-600">
                      <TrashIcon className="h-3 w-3" />
                    </button>
                  </div>
                  {!onCover ? null : url === images[0] ? (
                    <p className="mt-1 text-center text-xs font-medium">Cover</p>
                  ) : (
                    <button type="button" onClick={() => onCover(url)} className="mt-1 w-full text-center text-xs text-black/50 underline hover:text-black">
                      Make cover
                    </button>
                  )}
                  {split && (
                    <select value={color ?? ""} onChange={(event) => onTag(url, event.target.value || null)} aria-label="Colour in this photo" className="mt-1 h-8 w-24 rounded-md border border-black/15 bg-white text-xs">
                      <option value="">All</option>
                      {colors.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
              {room > 0 && (
                <FileUploadInput folder="products" label="Add Photos" maxFiles={room} onUploaded={(url) => onUploaded(url, color)} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
