"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { tick, unlockTick } from "@/lib/tick";

const CELL = 52; // lebar satu hari (px) — mesti sama dengan w-[52px] di bawah
const IDLE_MS = 180; // skrol dikira berhenti
const HARI = ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"];
const BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"];

// Jalur hari yang boleh diskrol: hari di tengah = dipilih, bunyi "tik" setiap hari dilalui.
export function DayStrip({ start, today, day, on, onPick }: { start: string; today: string; day: string; on: boolean; onPick: (d: string) => void }) {
  const days = useMemo(() => {
    const out: string[] = [];
    for (let t = Date.parse(start); t <= Date.parse(today); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
    return out;
  }, [start, today]);
  const target = Math.max(0, days.indexOf(day));

  const box = useRef<HTMLDivElement>(null);
  const [mid, setMid] = useState(target);
  const midRef = useRef(target);
  const byUser = useRef(false); // skrol dari jari/tetikus, bukan dari kod
  const touching = useRef(false);
  const grabbedAt = useRef(target); // hari di tengah masa jari mula sentuh
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tarikh bertukar dari butang lain → bawa ke tengah (jangan lawan jari yang tengah skrol).
  useEffect(() => {
    if (byUser.current || !box.current) return;
    midRef.current = target;
    setMid(target);
    box.current.scrollLeft = target * CELL;
  }, [target]);

  useEffect(() => {
    const unlock = () => unlockTick();
    document.addEventListener("click", unlock);
    document.addEventListener("touchend", unlock, { passive: true });
    return () => {
      document.removeEventListener("click", unlock);
      document.removeEventListener("touchend", unlock);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function settle() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (touching.current || !byUser.current) return;
      byUser.current = false;
      const d = days[midRef.current];
      // Hanya bila hari betul-betul berubah — skrol page ke bawah dari atas jalur ni jangan tukar tarikh.
      if (d && midRef.current !== grabbedAt.current) onPick(d);
    }, IDLE_MS);
  }

  function onScroll() {
    if (!box.current) return;
    const i = Math.min(days.length - 1, Math.max(0, Math.round(box.current.scrollLeft / CELL)));
    if (i !== midRef.current) {
      midRef.current = i;
      setMid(i);
      if (byUser.current) tick();
    }
    if (byUser.current) settle();
  }

  const grab = () => {
    if (!byUser.current) grabbedAt.current = midRef.current;
    byUser.current = true;
  };

  return (
    <div className="relative w-full sm:w-[26rem]">
      <div
        ref={box}
        role="listbox"
        aria-label="Skrol tarikh"
        onScroll={onScroll}
        onWheel={() => {
          grab();
          settle();
        }}
        onTouchStart={() => {
          touching.current = true;
          grab();
        }}
        onTouchEnd={() => {
          touching.current = false;
          settle();
        }}
        onTouchCancel={() => {
          touching.current = false;
          settle();
        }}
        className="day-strip flex overflow-x-auto overscroll-x-contain rounded-xl border border-white/10 bg-white/5"
        style={{ paddingInline: `calc(50% - ${CELL / 2}px)` }}
      >
        {days.map((d, i) => {
          const dt = new Date(`${d}T00:00:00Z`);
          const isMid = i === mid;
          return (
            <button
              key={d}
              type="button"
              role="option"
              aria-selected={on && d === day}
              onClick={() => {
                byUser.current = false;
                tick();
                onPick(d);
              }}
              className={`flex h-14 w-[52px] shrink-0 snap-center flex-col items-center justify-center text-xs ${isMid ? "text-white" : "text-slate-500"}`}
            >
              <span>{d === today ? "Hari ni" : HARI[dt.getUTCDay()]}</span>
              <span className={`text-base font-semibold ${isMid ? "scale-110" : ""}`}>{dt.getUTCDate()}</span>
              <span className="text-[10px] leading-none">{BULAN[dt.getUTCMonth()]}</span>
            </button>
          );
        })}
      </div>
      {/* Bingkai di tengah = hari yang akan dipilih */}
      <div aria-hidden className={`pointer-events-none absolute inset-y-1 left-1/2 w-[52px] -translate-x-1/2 rounded-lg border ${on ? "border-red-500 bg-red-500/15" : "border-white/25"}`} />
    </div>
  );
}
