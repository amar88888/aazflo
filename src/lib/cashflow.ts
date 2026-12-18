import { db } from "@/lib/db";
import { DATA_START } from "@/lib/constants";
import { dedupeOrders } from "@/lib/order-data";

// ── Cashflow / Hunt COD ──
// Jejak duit sebenar merentas semua kedai guna deliveryStatus + status order:
//   MASUK   = dah dibayar online, atau COD yang dah delivered / completed
//   TRANSIT = COD yang belum dikutip (dalam perjalanan / belum pickup)
//   LOST    = barang dipulangkan / gagal hantar / refund
// Order batal tak dikira: tiada barang dipos & tiada duit hilang (kebanyakannya berhenti di page bayaran).

export type CashBucket = {
  masuk: number;
  masukN: number;
  transit: number;
  transitN: number;
  lost: number;
  lostN: number;
};

export type StoreCashflow = CashBucket & {
  store: string;
  currency: "RM" | "SGD";
  total: number; // masuk + transit (belum termasuk lost)
  collectRate: number; // % masuk daripada (masuk+transit+lost)
};

function blank(): CashBucket {
  return { masuk: 0, masukN: 0, transit: 0, transitN: 0, lost: 0, lostN: 0 };
}

function currencyFor(store: string): "RM" | "SGD" {
  return /sg/i.test(store) ? "SGD" : "RM";
}

export async function getCashflowData(from: Date, to: Date): Promise<StoreCashflow[]> {
  // Jangan kira order sebelum kita start ads — data lama diabaikan.
  const floor = from < DATA_START ? DATA_START : from;
  const orders = await db.order.findMany({
    where: { orderedAt: { gte: floor, lte: to } },
    select: { store: true, total: true, status: true, deliveryStatus: true, returnStatus: true, paymentMethod: true, paidAt: true, platform: true, platformOrderId: true, buyerName: true, orderedAt: true },
  });

  const byStore = new Map<string, CashBucket>();
  const add = (store: string, status: string, delivery: string, ret: string, total: number, prepaid: boolean) => {
    if (!byStore.has(store)) byStore.set(store, blank());
    const b = byStore.get(store)!;

    const isLost =
      ret === "returned" ||
      ret === "refunded" ||
      delivery === "returned" ||
      delivery === "failed";
    const isMasuk = prepaid || delivery === "delivered" || status === "completed";

    if (isLost) {
      b.lost += total;
      b.lostN++;
    } else if (isMasuk) {
      b.masuk += total;
      b.masukN++;
    } else {
      b.transit += total;
      b.transitN++;
    }
  };

  for (const o of dedupeOrders(orders)) {
    if (o.status === "unpaid" || o.status === "cancelled") continue; // bukan duit
    const prepaid = !!o.paymentMethod && o.paymentMethod !== "cod" && !!o.paidAt;
    add(o.store, o.status, o.deliveryStatus, o.returnStatus, o.total, prepaid);
  }

  const out: StoreCashflow[] = [];
  for (const [store, b] of byStore) {
    const denom = b.masuk + b.transit + b.lost;
    out.push({
      store,
      currency: currencyFor(store),
      ...b,
      total: b.masuk + b.transit,
      collectRate: denom > 0 ? (b.masuk / denom) * 100 : 0,
    });
  }
  // kedai dengan jualan terbesar dulu
  out.sort((a, b) => b.masuk + b.transit - (a.masuk + a.transit));
  return out;
}
