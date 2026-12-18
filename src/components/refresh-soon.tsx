"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Data yang dipapar lama; server tengah ambil yang baru → muat semula senyap selepas sekejap.
export function RefreshSoon({ ms = 8000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => router.refresh(), ms);
    return () => clearTimeout(t);
  }, [router, ms]);
  return null;
}
