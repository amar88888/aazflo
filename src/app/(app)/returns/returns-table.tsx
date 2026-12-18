"use client";

import { useState } from "react";
import { Badge } from "@/components/ui";
import { formatRM, formatDateTime } from "@/lib/format";
import {
  RETURN_STATUSES,
  RETURN_STATUS_LABELS,
  RETURN_STATUS_COLORS,
  type ReturnStatus,
} from "@/lib/constants";
import { updateReturnAction, markCancelAction, clearReturnAction } from "./actions";

export type ReturnKind = "return" | "unpaid" | "cancel";

const TABS: { key: ReturnKind; label: string; hint: string }[] = [
  { key: "return", label: "Return", hint: "Barang dah dipos, pembeli pulangkan." },
  { key: "unpaid", label: "Tak bayar", hint: "Pilih bayar online tapi berhenti di page bayaran. Barang tak dipos, tiada duit hilang." },
  { key: "cancel", label: "Batal", hint: "Order yang dibatalkan atas sebab lain." },
];

export type ReturnRow = {
  id: string;
  platformOrderId: string;
  buyerName: string | null;
  platform: string;
  total: number;
  refundAmount: number;
  returnStatus: string;
  returnReason: string | null;
  status: string;
  orderedAt: string;
  kind: ReturnKind;
  paid: boolean;
  itemsSummary: string;
};

export function ReturnsTable({ rows, counts }: { rows: ReturnRow[]; counts: Record<ReturnKind, number> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<ReturnKind>("return");

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white py-14 text-center">
        <p className="text-sm font-medium text-slate-700">Takde return atau order batal setakat ni 🎉</p>
        <p className="mt-1 text-xs text-slate-500">
          Order yang di-refund/batal akan muncul di sini. Boleh rekod manual guna borang di atas.
        </p>
      </div>
    );
  }

  const shown = rows.filter((r) => r.kind === tab);

  return (
    <div>
      <div className="mb-2 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/5 p-1 sm:max-w-md">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => {
              setTab(t.key);
              setOpenId(null);
            }}
            className={`tap flex h-11 items-center justify-center whitespace-nowrap rounded-lg px-2 text-xs font-medium sm:h-9 ${tab === t.key ? "tap-on" : "text-slate-300"}`}
          >
            {t.label} ({counts[t.key]})
          </button>
        ))}
      </div>
      <p className="px-1 pb-2 text-xs text-slate-500">
        {TABS.find((t) => t.key === tab)!.hint}
        {counts[tab] > shown.length && ` Papar ${shown.length} terbaru.`}
      </p>

      {shown.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Tiada rekod 🎉</p>}
      <ul className="divide-y divide-white/10">
        {shown.map((r) => {
          const open = openId === r.id;
          return (
            <li key={r.id} className="px-1 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-slate-800">
                    #{r.platformOrderId}
                    {r.kind === "return" && (
                      <Badge color={RETURN_STATUS_COLORS[r.returnStatus as ReturnStatus] ?? "slate"}>
                        {r.returnStatus === "none" ? "Dipulangkan" : (RETURN_STATUS_LABELS[r.returnStatus as ReturnStatus] ?? r.returnStatus)}
                      </Badge>
                    )}
                    {r.kind === "cancel" && r.paid && <Badge color="red">Dah bayar, semak</Badge>}
                  </p>
                  <p className="mt-0.5 break-words text-xs text-slate-400">{r.buyerName ?? "-"}</p>
                  <p className="text-xs text-slate-500">{r.itemsSummary}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-slate-700">{formatRM(r.total)}</p>
                  {r.refundAmount > 0 && <p className="text-xs font-semibold text-red-600">Refund {formatRM(r.refundAmount)}</p>}
                  <p className="text-xs text-slate-500">{formatDateTime(r.orderedAt)}</p>
                  {r.kind !== "unpaid" && (
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : r.id)}
                      className="tap mt-1 h-9 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600"
                    >
                      {open ? "Tutup" : "Urus"}
                    </button>
                  )}
                </div>
              </div>
              {open && (
                <div className="mt-3 rounded-lg bg-white/5 p-3">
                      {r.returnReason && (
                        <p className="mb-2 text-xs text-slate-500">
                          Sebab sekarang: <span className="font-medium text-slate-700">{r.returnReason}</span>
                        </p>
                      )}
                      <form action={updateReturnAction} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="orderId" value={r.id} />
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">Status Return</label>
                          <select
                            name="returnStatus"
                            defaultValue={r.returnStatus === "none" ? "requested" : r.returnStatus}
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          >
                            {RETURN_STATUSES.filter((s) => s !== "none").map((s) => (
                              <option key={s} value={s}>{RETURN_STATUS_LABELS[s]}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">Refund (RM)</label>
                          <input
                            type="number"
                            step="0.01"
                            name="refundAmount"
                            defaultValue={r.refundAmount || ""}
                            placeholder="0.00"
                            className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                        <div className="min-w-[180px] flex-1">
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">Sebab return</label>
                          <input
                            type="text"
                            name="returnReason"
                            defaultValue={r.returnReason ?? ""}
                            placeholder="Cth: Barang rosak / salah saiz"
                            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                        </div>
                        <button type="submit" className="btn-primary rounded-lg px-4 py-1.5 text-sm font-semibold">
                          Simpan
                        </button>
                      </form>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {r.kind !== "cancel" && r.status !== "cancelled" && (
                          <form action={markCancelAction}>
                            <input type="hidden" name="orderId" value={r.id} />
                            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
                              Tandakan Batal
                            </button>
                          </form>
                        )}
                        {r.kind === "return" && (
                          <form action={clearReturnAction}>
                            <input type="hidden" name="orderId" value={r.id} />
                            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100">
                              Buang tanda return
                            </button>
                          </form>
                        )}
                      </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
