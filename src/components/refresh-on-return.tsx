"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const STALE_MS = 3 * 60_000;

// App dibuka semula dari latar (phone) → ambil data terbaru sendiri, tak perlu tekan apa-apa.
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt = 0;
    const on = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > STALE_MS) router.refresh();
    };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [router]);
  return null;
}
