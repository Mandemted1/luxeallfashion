"use client";

import { useId, useState } from "react";
import { uploadFile } from "@/lib/upload-file";

export function FileUploadInput({
  folder,
  accept = "image/*",
  label = "Upload",
  onUploaded,
  maxFiles = 1,
}: {
  folder: string;
  accept?: string;
  label?: string;
  onUploaded: (url: string) => void | Promise<unknown>;
  // Above 1, several files can be picked together.
  maxFiles?: number;
}) {
  const id = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");

  async function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const picked = Array.from(input.files ?? []);
    if (!picked.length) return;

    setUploading(true);
    setError("");
    const files = picked.slice(0, Math.max(1, maxFiles));
    let done = 0;
    try {
      // One after another, so each photo is saved before the next is added.
      for (const file of files) {
        setProgress(files.length > 1 ? `${done + 1} of ${files.length}` : "");
        await onUploaded(await uploadFile(file, folder));
        done += 1;
      }
      if (picked.length > files.length) {
        setError(`Only ${files.length} added, that's the limit.`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setError(files.length > 1 ? `${done} of ${files.length} uploaded. ${message}` : message);
    } finally {
      setUploading(false);
      setProgress("");
      input.value = "";
    }
  }

  return (
    <div>
      <label
        htmlFor={id}
        className={`inline-flex cursor-pointer items-center border border-black/15 bg-white px-3 py-1.5 text-xs font-medium uppercase tracking-[0.08em] text-black/70 transition-colors hover:border-black/40 hover:text-black ${
          uploading ? "pointer-events-none opacity-50" : ""
        }`}
      >
        {uploading ? `Uploading ${progress}...`.replace(" ...", "...") : label}
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={maxFiles > 1}
        disabled={uploading}
        onChange={handleChange}
        className="sr-only"
      />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
