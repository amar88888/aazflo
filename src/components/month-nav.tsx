"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { monthLabel, shiftMonth } from "@/lib/myt";
import { tick, unlockTick } from "@/lib/tick";
import { useBusy } from "@/components/nav-progress";

// Barisan bulan: tekan terus bulan yang nak. `month`, `first`, `last` = YYYY-MM (MYT, dikira di server).
export function MonthNav({ path, month, first, last }: { path: string; month: string; first: string; last: string }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [want, setWant] = useState<string | null>(null); // warna bertukar serta-merta, data menyusul
  const cur = want ?? month;
  useEffect(() => {
    if (!pending) setWant(null);
  }, [pending, month]);
  useBusy(pending);

  const months: string[] = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) months.push(m);
  if (!months.includes(month)) {
    months.push(month); // bulan lama melalui pautan terus (cth Nov 2025)
    months.sort();
  }

  // Banyak bulan nanti → bawa bulan terpilih ke dalam pandangan (skrol barisan ni sahaja, bukan page).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (box.current && el) box.current.scrollLeft = el.offsetLeft - (box.current.clientWidth - el.offsetWidth) / 2;
  }, [month]);

  const year = last.slice(0, 4);
  return (
    <div ref={box} role="group" aria-label="Pilih bulan" className="day-strip relative flex w-full gap-1 overflow-x-auto overscroll-x-contain rounded-xl border border-white/10 bg-white/5 p-1 sm:w-auto sm:max-w-md">
      {months.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === cur}
          onClick={() => {
            unlockTick();
            tick();
            setWant(m);
            begin(() => (m === month ? router.refresh() : router.push(`${path}?month=${m}`, { scroll: false })));
          }}
          className={`tap flex h-11 min-w-20 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-4 text-sm font-medium sm:h-9 ${m === cur ? "tap-on" : "text-slate-300"}`}
        >
          {m.slice(0, 4) === year ? monthLabel(m).split(" ")[0] : monthLabel(m)}
        </button>
      ))}
    </div>
  );
}
