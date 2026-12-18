// SATU pintu masuk untuk order yang nak dikira untung. Dashboard, P&L, laporan Telegram semua guna ni.
// Dulu dashboard & P&L ada salinan sendiri → jawapan lain untuk bulan sama (Okt 2026 beza RM121).
import { db } from "@/lib/db";
import { DATA_START, SGD_TO_MYR } from "@/lib/constants";
import { isReturned } from "@/lib/returns";

export const ACTIVE_STATUSES = ["pending", "printed", "shipped", "completed"];

// Abaikan apa-apa (order & kos) sebelum kita start ads.
export const eraStart = (d: Date) => (d < DATA_START ? DATA_START : d);

// Order kedai SG dalam SGD — tukar total & harga item ke RM (in-memory) sebelum kira.
// shippingFee SG dah dalam RM (RM17/RM25), jadi tak ditukar.
function toMyr<T extends { store: string; total: number; items?: { unitPrice: number }[] }>(list: T[]): T[] {
  for (const o of list) {
    if (/sg/i.test(o.store)) {
      o.total *= SGD_TO_MYR;
      for (const it of o.items ?? []) it.unitPrice *= SGD_TO_MYR;
    }
  }
  return list;
}

// Perisai double-count: buang baris order yang SAMA FIZIKAL tapi tersimpan 2 kali (dua `store` key berbeza).
// Guna masa order, bukan total: dua baris order fizikal yang sama ada orderedAt IDENTIK; kolision nombor
// yang sah antara kedai (cth MY #68685 vs SG #68685) ada orderedAt berbeza → selamat.
export function dedupeOrders<T extends { platform: string; platformOrderId: string; buyerName: string | null; orderedAt: Date }>(
  rows: T[],
): T[] {
  const seen = new Set<string>();
  return rows.filter((o) => {
    const k = `${o.platform}|${o.platformOrderId}|${o.buyerName ?? ""}|${o.orderedAt.getTime()}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

// Order jualan dalam tempoh: tiada pendua, harga dah dalam RM, setiap item ada produk (modal) bila SKU dikenali.
export async function loadSales(from: Date, to: Date) {
  const [rows, products] = await Promise.all([
    db.order.findMany({
      where: { orderedAt: { gte: eraStart(from), lte: to }, status: { in: ACTIVE_STATUSES } },
      include: { items: { include: { product: true } } },
    }),
    db.product.findMany(),
  ]);
  // Item lama (Okt 2026) disimpan sebelum produk didaftar → productId kosong, modal terkira RM0. Padan ikut SKU.
  const bySku = new Map(products.flatMap((p) => [p.sku, p.wooSku].filter(Boolean).map((s) => [s as string, p] as const)));
  const orders = toMyr(dedupeOrders(rows));
  for (const o of orders) for (const it of o.items) if (!it.product && it.sku) it.product = bySku.get(it.sku) ?? null;
  return orders;
}

// ── Return yang BELUM berlaku ──
// Barang COD ambil masa 1–3 minggu untuk balik, jadi untung tempoh terkini sentiasa nampak terlebih
// (18 Dis 2026: Dis ada 1 return vs Nov 103). Kadar diambil dari COD yang dah cukup umur.
const SETTLED_DAYS = 21;

export async function codReturnRate(now = new Date()): Promise<number | null> {
  const rows = await db.order.findMany({
    where: {
      orderedAt: { gte: DATA_START, lt: new Date(now.getTime() - SETTLED_DAYS * 86_400_000) },
      status: { in: ACTIVE_STATUSES },
      paymentMethod: "cod",
    },
    select: { store: true, total: true, deliveryStatus: true, returnStatus: true },
  });
  toMyr(rows);
  const all = rows.reduce((s, o) => s + o.total, 0);
  return rows.length >= 50 && all > 0 ? rows.filter(isReturned).reduce((s, o) => s + o.total, 0) / all : null;
}

type CodOrder = { paymentMethod: string | null; status: string; total: number; deliveryStatus: string; returnStatus: string };

// Anggaran untung yang akan hilang. Panggil SEBELUM stripReturned (ia kosongkan total order return).
export function pendingReturnLoss<T extends CodOrder>(orders: T[], rate: number | null, cogsOf: (o: T) => number): number {
  if (!rate) return 0;
  const sum = (list: T[], f: (o: T) => number) => list.reduce((s, o) => s + f(o), 0);
  const cod = orders.filter((o) => o.paymentMethod === "cod");
  const open = cod.filter((o) => !isReturned(o) && o.deliveryStatus !== "delivered" && o.status !== "completed");
  const openSales = sum(open, (o) => o.total);
  const more = Math.min(openSales, Math.max(0, rate * sum(cod, (o) => o.total) - sum(cod.filter(isReturned), (o) => o.total)));
  // Jualan hilang, tapi botol balik ke stok. Kos hantar tetap hangus (dah pun ditolak).
  return openSales > 0 ? more * (1 - sum(open, cogsOf) / openSales) : 0;
}
