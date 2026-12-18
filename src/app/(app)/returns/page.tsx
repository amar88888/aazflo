import { db } from "@/lib/db";
import { Badge, PageHeader, Card, StatCard } from "@/components/ui";
import { formatRM, formatPercent, formatDateTime } from "@/lib/format";
import { normPhone } from "@/lib/order-flags";
import { getPastReturns } from "@/lib/joy-buyer";
import { DATA_START } from "@/lib/constants";
import { WHERE_RETURNED, WHERE_NOT_RETURNED, totalMyr } from "@/lib/returns";
import { RecordReturnForm } from "./record-return-form";
import { ReturnsTable, type ReturnRow } from "./returns-table";
import { RotateCcw, XCircle, Coins, Percent } from "lucide-react";

export const dynamic = "force-dynamic";

type RiskRow = { id: string; orderNo: string; buyer: string; items: string; total: number; orderedAt: Date; canHold: boolean; past: string[] };

const LIST_MAX = 300;
const CLONE_UNTIL = new Date("2026-10-08T00:00:00+08:00");

export default async function ReturnsPage() {
  // Hanya era-ads (dari DATA_START 5 Okt 2026) — order lama tak dikira.
  const era = { orderedAt: { gte: DATA_START } };
  const [all, returnedAll, delivered, refund, waiting, pastReturns] = await Promise.all([
    // Semua (beratus sahaja) — jenis & bilangan dikira dari sini, senarai dihadkan LIST_MAX setiap jenis.
    db.order.findMany({
      where: {
        ...era,
        OR: [{ returnStatus: { not: "none" } }, { deliveryStatus: "returned" }, { status: "cancelled" }],
      },
      include: { items: true },
      orderBy: { orderedAt: "desc" },
    }),
    db.order.findMany({ where: { ...era, ...WHERE_RETURNED }, select: { store: true, total: true, paymentMethod: true } }),
    // Parcel yang sampai (penyebut kadar return). Order batal/belum bayar/dalam perjalanan tak masuk.
    db.order.findMany({ where: { ...era, status: "completed", ...WHERE_NOT_RETURNED }, select: { paymentMethod: true } }),
    db.order.aggregate({ where: era, _sum: { refundAmount: true } }),
    // COD yang belum sampai — untuk cari pembeli yang pernah return.
    db.order.findMany({
      where: { ...era, paymentMethod: "cod", status: { in: ["pending", "printed", "shipped"] }, deliveryStatus: { notIn: ["returned", "delivered"] } },
      include: { items: true },
      orderBy: { orderedAt: "desc" },
    }),
    getPastReturns(),
  ]);

  // 5–6 Okt: kedai SG diklon dari facelim.com, jadi order MY tersalin ke facelimsg (no. & masa sama) → buang salinan.
  const keyOf = (o: { platformOrderId: string; orderedAt: Date }) => `${o.platformOrderId}|${o.orderedAt.getTime()}`;
  const clones = new Set(
    (await db.order.findMany({ where: { store: "facelim", orderedAt: { gte: DATA_START, lt: CLONE_UNTIL } }, select: { platformOrderId: true, orderedAt: true } })).map(keyOf),
  );
  const orders = all.filter((o) => !(o.store === "facelimsg" && clones.has(keyOf(o))));

  const allRows: ReturnRow[] = orders.map((o) => {
    const isReturn = o.returnStatus !== "none" || o.deliveryStatus === "returned";
    const itemsSummary =
      o.items.length === 0
        ? "-"
        : o.items
            .slice(0, 2)
            .map((i) => `${i.quantity}× ${i.name}`)
            .join(", ") + (o.items.length > 2 ? ` +${o.items.length - 2}` : "");
    return {
      id: o.id,
      platformOrderId: o.platformOrderId,
      buyerName: o.buyerName,
      platform: o.platform,
      total: totalMyr(o),
      refundAmount: o.refundAmount,
      returnStatus: o.returnStatus,
      returnReason: o.returnReason,
      status: o.status,
      orderedAt: o.orderedAt.toISOString(),
      kind: isReturn ? "return" : o.paymentMethod && o.paymentMethod !== "cod" && !o.paidAt ? "unpaid" : "cancel",
      paid: !!o.paidAt,
      itemsSummary,
    };
  });

  const counts = { return: 0, unpaid: 0, cancel: 0 };
  for (const r of allRows) counts[r.kind]++;
  const seen = { return: 0, unpaid: 0, cancel: 0 };
  const rows = allRows.filter((r) => ++seen[r.kind] <= LIST_MAX);
  // Joy buyer: COD belum sampai dari nombor yang pernah return. Belum dipickup di atas (masih sempat tahan).
  const risky: RiskRow[] = waiting
    .map((o) => ({
      id: o.id,
      orderNo: o.platformOrderId,
      buyer: o.buyerName ?? "-",
      items: o.items.map((i) => `${i.quantity}× ${i.name}`).join(", "),
      total: totalMyr(o),
      orderedAt: o.orderedAt,
      canHold: o.status !== "shipped",
      past: (pastReturns.get(normPhone(o.buyerPhone)) ?? []).filter((r) => r.at < o.orderedAt.getTime()).map((r) => r.id),
    }))
    .filter((r) => r.past.length > 0)
    .sort((a, b) => Number(b.canHold) - Number(a.canHold));

  const returnCount = returnedAll.length;
  const returnValue = returnedAll.reduce((s, o) => s + totalMyr(o), 0);
  const totalRefund = refund._sum.refundAmount ?? 0;
  // Kadar = return ÷ (sampai + return), keseluruhan & ikut cara bayar.
  const rateOf = (pick: (o: { paymentMethod: string | null }) => boolean) => {
    const r = returnedAll.filter(pick).length;
    const n = r + delivered.filter(pick).length;
    return n > 0 ? (r / n) * 100 : 0;
  };
  const isCod = (o: { paymentMethod: string | null }) => o.paymentMethod === "cod";

  return (
    <div>
      <PageHeader
        title="Pulangan & Batal"
        subtitle="Order website dari 5 Okt 2026 — barang return, refund & order batal"
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Barang Return" value={String(returnCount)} sub={`Jualan hilang ${formatRM(returnValue)}`} icon={RotateCcw} tone="amber" />
        <StatCard label="Tak Jadi Bayar" value={String(counts.unpaid)} sub={`Barang tak dipos · Batal lain ${counts.cancel}`} icon={XCircle} tone="violet" />
        <StatCard label="Jumlah Refund" value={formatRM(totalRefund)} icon={Coins} tone="cyan" accent="red" />
        <StatCard
          label="Kadar Return"
          value={formatPercent(rateOf(() => true))}
          sub={`COD ${formatPercent(rateOf(isCod))} · Online ${formatPercent(rateOf((o) => !isCod(o)))}`}
          icon={Percent}
          tone="emerald"
        />
      </div>

      {risky.length > 0 && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-slate-700">⚠️ Pernah return, order COD lagi ({risky.length})</h2>
          <p className="mb-2 mt-1 text-xs text-slate-500">Telefon sama dengan order yang pernah dipulangkan. Sahkan dengan pelanggan dulu.</p>
          <ul className="divide-y divide-white/10">
            {risky.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800">#{r.orderNo} · {r.buyer}</p>
                  <p className="text-xs text-slate-500">{r.items} · {formatDateTime(r.orderedAt)}</p>
                  <p className="text-xs text-rose-300">Return lepas: {r.past.map((x) => `#${x}`).join(", ")}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-slate-700">{formatRM(r.total)}</p>
                  <Badge color={r.canHold ? "red" : "slate"}>{r.canHold ? "Boleh tahan" : "Dah keluar"}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-700">Rekod return baru</h2>
        <p className="mb-3 text-xs text-slate-500">
          Masukkan nombor order bila customer pulangkan barang. Sistem cari order tu & tandakan return.
        </p>
        <RecordReturnForm />
      </Card>

      <Card className="mt-6 !p-0">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-700">Senarai Pulangan & Batal</h2>
        </div>
        <div className="p-3">
          <ReturnsTable rows={rows} counts={counts} />
        </div>
      </Card>
    </div>
  );
}
