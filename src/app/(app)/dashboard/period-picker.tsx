"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthLabel, shiftMonth } from "@/lib/myt";
import { useBusy } from "@/components/nav-progress";
import { tick } from "@/lib/tick";
import { DayStrip } from "./day-strip";

export type Period = { kind: "p" | "date" | "month" | "year"; value: string };
type Preset = { key: string; label: string };

const DATE_WAIT_MS = 500; // iPhone tembak "change" setiap kali roda tarikh bergerak → tunggu dia berhenti

const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Butang tempoh + pilih tarikh. Butang bertukar warna SERTA-MERTA bila ditekan (optimistic),
// data menyusul. `today` & `start` = YYYY-MM-DD ikut MYT, dikira di server.
export function PeriodPicker({ active, presets, today, start }: { active: Period; presets: Preset[]; today: string; start: string }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  // Pilihan yang baru ditekan, dipapar sementara data belum sampai.
  const [want, setWant] = useState<Period | null>(null);
  const cur = want ?? active;
  useEffect(() => {
    if (!pending) setWant(null);
  }, [pending, active.kind, active.value]);
  useBusy(pending);

  function go(next: Period) {
    setWant(next);
    const same = next.kind === active.kind && next.value === active.value;
    begin(() => {
      if (same) router.refresh(); // tekan butang yang sama = ambil data terbaru
      else router.push(`/dashboard?${next.kind}=${next.value}`, { scroll: false });
    });
  }

  const mode: "date" | "month" = cur.kind === "month" || cur.value === "month" ? "month" : "date";
  // Tarikh yang dipapar: tarikh dipilih, atau hari ni/semalam ikut butang.
  const day = cur.kind === "date" ? cur.value : cur.value === "yesterday" ? shiftDay(today, -1) : today;
  const thisMonth = today.slice(0, 7);
  const month = cur.kind === "month" ? cur.value : thisMonth;

  // Nilai kotak tarikh semasa dipilih (sebelum dihantar)
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function commitDate(v: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDraft(null);
    if (v && v >= start && v <= today && v !== day) go({ kind: "date", value: v });
  }
  function onDate(v: string) {
    setDraft(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commitDate(v), DATE_WAIT_MS);
  }

  const months: string[] = [];
  for (let m = thisMonth; m >= start.slice(0, 7); m = shiftMonth(m, -1)) months.push(m);

  const canPrev = mode === "date" ? day > start : month > start.slice(0, 7);
  const canNext = mode === "date" ? day < today : month < thisMonth;
  function step(n: number) {
    tick();
    if (timer.current) clearTimeout(timer.current);
    setDraft(null);
    go(mode === "date" ? { kind: "date", value: shiftDay(day, n) } : { kind: "month", value: shiftMonth(month, n) });
  }

  const seg = (on: boolean) => `tap flex h-11 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium sm:h-9 ${on ? "tap-on" : "text-slate-300"}`;
  const arrow = "tap flex h-11 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 disabled:opacity-30 sm:h-9 sm:w-10";

  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
      <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/5 p-1 sm:flex sm:w-auto">
        {presets.map((p) => {
          const on = cur.kind === "p" && cur.value === p.key;
          return (
            <button key={p.key} type="button" aria-pressed={on} onClick={() => go({ kind: "p", value: p.key })} className={seg(on)}>
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="flex w-full items-center gap-1 sm:w-auto">
        <div className="flex shrink-0 gap-1 rounded-xl border border-white/10 bg-white/5 p-1 sm:p-0.5">
          <button type="button" aria-pressed={cur.kind === "date"} onClick={() => go({ kind: "date", value: day })} className={seg(cur.kind === "date").replace("h-11", "h-9").replace("px-3", "px-2.5")}>
            Tarikh
          </button>
          <button type="button" aria-pressed={cur.kind === "month"} onClick={() => go({ kind: "month", value: month })} className={seg(cur.kind === "month").replace("h-11", "h-9").replace("px-3", "px-2.5")}>
            Bulan
          </button>
        </div>
        <button type="button" aria-label="Sebelum" disabled={!canPrev} onClick={() => step(-1)} className={arrow}>
          <ChevronLeft size={20} />
        </button>
        {mode === "date" ? (
          <input
            type="date"
            aria-label="Pilih tarikh"
            value={draft ?? day}
            min={start}
            max={today}
            onChange={(e) => onDate(e.target.value)}
            onBlur={() => draft != null && commitDate(draft)}
            className="h-11 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-1 text-center text-sm text-white [&::-webkit-calendar-picker-indicator]:ml-0 sm:h-9 sm:w-40 sm:flex-none"
          />
        ) : (
          <select
            aria-label="Pilih bulan"
            value={month}
            onChange={(e) => go({ kind: "month", value: e.target.value })}
            className="h-11 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0d1220] px-2 text-center text-sm text-white sm:h-9 sm:w-40 sm:flex-none"
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        )}
        <button type="button" aria-label="Selepas" disabled={!canNext} onClick={() => step(1)} className={arrow}>
          <ChevronRight size={20} />
        </button>
      </div>

      {mode === "date" && (
        <DayStrip start={start} today={today} day={day} on={cur.kind === "date"} onPick={(d) => go({ kind: "date", value: d })} />
      )}
    </div>
  );
}
