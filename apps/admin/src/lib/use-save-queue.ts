"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Result = { error?: string; skipped?: boolean } | void;

// Screens that save as you go run every save through here: one at a time, in
// order, with one place that says how it went.
export function useSaveQueue() {
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<{ text: string; ok: boolean; id: number } | null>(null);

  const save = useCallback((job: () => Promise<Result>) => {
    setPending((count) => count + 1);
    chain.current = chain.current.then(async () => {
      try {
        const result = (await job()) ?? {};
        if (!result.skipped) setNotice({ text: result.error ?? "Saved", ok: !result.error, id: Date.now() });
        return !result.error;
      } catch {
        setNotice({ text: "Couldn't save. Check your connection and try again.", ok: false, id: Date.now() });
        return false;
      } finally {
        setPending((count) => count - 1);
      }
    });
    return chain.current;
  }, []);

  // Resolves to false if the last save failed.
  const settle = useCallback(() => chain.current, []);

  useEffect(() => {
    if (!notice?.ok) return;
    const timeout = setTimeout(() => setNotice(null), 2000);
    return () => clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  return { save, settle, saving: pending > 0, notice };
}

export type SaveQueue = ReturnType<typeof useSaveQueue>;
