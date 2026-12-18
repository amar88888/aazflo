"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

// Maklum balas SERTA-MERTA bila tekan pautan/tarikh: garis merah di atas + kandungan lama malap
// sampai data baru siap. Tanpa ni skrin nampak "sangkut" sebab Next kekalkan page lama masa menunggu.
const EVT = "aazflo:busy";
const MAX_MS = 15_000; // jaring keselamatan — jangan malap selamanya kalau navigasi dibatalkan

// Untuk navigasi melalui kod (router.push dalam useTransition).
export function useBusy(busy: boolean) {
  useEffect(() => {
    if (!busy) return;
    window.dispatchEvent(new CustomEvent(EVT, { detail: 1 }));
    return () => {
      window.dispatchEvent(new CustomEvent(EVT, { detail: -1 }));
    };
  }, [busy]);
}

function Bar() {
  const url = `${usePathname()}?${useSearchParams()}`;
  const [link, setLink] = useState(false); // pautan <Link> ditekan, tunggu URL bertukar
  const [jobs, setJobs] = useState(0); // navigasi kod yang sedang jalan

  useEffect(() => {
    const onBusy = (e: Event) => setJobs((n) => Math.max(0, n + (e as CustomEvent<number>).detail));
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return;
      if (a.pathname + a.search === location.pathname + location.search) return;
      setLink(true);
    };
    window.addEventListener(EVT, onBusy);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener(EVT, onBusy);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  useEffect(() => setLink(false), [url]);
  useEffect(() => {
    if (!link) return;
    const t = setTimeout(() => setLink(false), MAX_MS);
    return () => clearTimeout(t);
  }, [link]);

  const busy = link || jobs > 0;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-busy", busy);
  }, [busy]);

  return busy ? <div className="nav-progress" role="progressbar" aria-label="Memuat" /> : null;
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
