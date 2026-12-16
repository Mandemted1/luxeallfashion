import type { SaveQueue } from "@/lib/use-save-queue";

export function SaveNotice({ saving, notice }: Pick<SaveQueue, "saving" | "notice">) {
  const text = saving ? "Saving..." : notice?.text;
  const color = saving ? "bg-black" : notice?.ok ? "bg-emerald-700" : "bg-red-700";
  return (
    <p role="status" className={text ? `fixed right-4 bottom-20 z-50 max-w-xs rounded-lg px-4 py-3 text-sm text-white shadow-lg ${color}` : "sr-only"}>
      {text}
    </p>
  );
}
