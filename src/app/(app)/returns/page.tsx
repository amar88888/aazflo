import { db } from "@/lib/db";
import { PageHeader, Card, StatCard } from "@/components/ui";
import { formatRM, formatPercent } from "@/lib/format";
import { DATA_START } from "@/lib/constants";
import { WHERE_RETURNED, WHERE_NOT_RETURNED, totalMyr } from "@/lib/returns";
import { RecordReturnForm } from "./record-return-form";
import { ReturnsTable, type ReturnRow } from "./returns-table";
import { RotateCcw, XCircle, Coins, Percent } from "lucide-react";

export const dynamic = "force-dynamic";

const LIST_MAX = 300;

export default async function ReturnsPage() {
  // Hanya era-ads (dari DATA_START 5 Okt 2026) — order lama tak dikira.
  const era = { orderedAt: { gte: DATA_START } };
  const [orders, returnedAll, delivered, cancelCount, refund] = await Promise.all([
    db.order.findMany({
      where: {
        ...era,
        OR: [{ returnStatus: { not: "none" } }, { deliveryStatus: "returned" }, { status: "cancelled" }],
      },
      include: { items: true },
      orderBy: { orderedAt: "desc" },
      take: LIST_MAX, // had SENARAI sahaja — kad atas dikira berasingan tanpa had
    }),
    db.order.findMany({ where: { ...era, ...WHERE_RETURNED }, select: { store: true, total: true, paymentMethod: true } }),
    // Parcel yang sampai (penyebut kadar return). Order batal/belum bayar/dalam perjalanan tak masuk.
    db.order.findMany({ where: { ...era, status: "completed", ...WHERE_NOT_RETURNED }, select: { paymentMethod: true } }),
    db.order.count({ where: { ...era, status: "cancelled", ...WHERE_NOT_RETURNED } }),
    db.order.aggregate({ where: era, _sum: { refundAmount: true } }),
  ]);

  const rows: ReturnRow[] = orders.map((o) => {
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
      kind: isReturn ? "return" : "cancel",
      itemsSummary,
    };
  });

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
  const listTotal = returnCount + cancelCount;

  return (
    <div>
      <PageHeader
        title="Pulangan & Batal"
        subtitle="Order website dari 5 Okt 2026 — barang return, refund & order batal"
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Barang Return" value={String(returnCount)} sub={`Jualan hilang ${formatRM(returnValue)}`} icon={RotateCcw} tone="amber" />
        <StatCard label="Order Batal" value={String(cancelCount)} sub="Tak masuk kadar return" icon={XCircle} tone="violet" />
        <StatCard label="Jumlah Refund" value={formatRM(totalRefund)} icon={Coins} tone="cyan" accent="red" />
        <StatCard
          label="Kadar Return"
          value={formatPercent(rateOf(() => true))}
          sub={`COD ${formatPercent(rateOf(isCod))} · Online ${formatPercent(rateOf((o) => !isCod(o)))}`}
          icon={Percent}
          tone="emerald"
        />
      </div>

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
          {listTotal > rows.length && (
            <p className="mt-1 text-xs text-slate-500">
              Papar {rows.length} terbaru dari {listTotal}. Kad di atas kira semua.
            </p>
          )}
        </div>
        <div className="p-3">
          <ReturnsTable rows={rows} />
        </div>
      </Card>
    </div>
  );
}
