import { db } from "@/lib/db";
import { orderFlags, type OrderFlag } from "@/lib/order-flags";
import { PLATFORMS, DATA_START, SGD_TO_MYR, giftCostOf, type Platform } from "@/lib/constants";
import { isReturned, stripReturned } from "@/lib/returns";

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
import { getPlatformFees } from "@/lib/settings";
import { subDays, addDays, subMonths, subYears, format } from "date-fns";
// Sempadan tarikh ikut MYT (server jalan UTC) — ganti startOfDay/endOfDay date-fns.
import {
  startOfDayMY as startOfDay,
  endOfDayMY as endOfDay,
  startOfMonthMY as startOfMonth,
  endOfMonthMY as endOfMonth,
  startOfYearMY as startOfYear,
  endOfYearMY as endOfYear,
  toMytWall,
} from "@/lib/myt";

const ACTIVE_STATUSES = ["pending", "printed", "shipped", "completed"];

// Bilangan hari dalam julat MYT. Jangan guna differenceInCalendarDays — server UTC,
// "Hari Ni" MYT (16:00Z semalam → 15:59Z hari ni) terkira 2 hari, target jadi 2x.
const mytDays = (to: Date, from: Date) => Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86_400_000));

export const DASHBOARD_PERIODS = [
  { key: "today", label: "Hari Ni" },
  { key: "yesterday", label: "Semalam" },
  { key: "7d", label: "7 Hari" },
  { key: "30d", label: "30 Hari" },
  { key: "month", label: "Bulan Ni" },
  { key: "year", label: "Tahun Ni" },
] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number]["key"];

export type DashRange = {
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  label: string;
  deltaLabel: string;
  gran: "hour" | "day" | "month";
};

export function resolvePeriodRange(period: DashboardPeriod, now: Date = new Date()): DashRange {
  switch (period) {
    case "today":
      return { from: startOfDay(now), to: endOfDay(now), prevFrom: startOfDay(subDays(now, 1)), prevTo: endOfDay(subDays(now, 1)), label: "Hari Ni", deltaLabel: "vs semalam", gran: "hour" };
    case "yesterday": {
      const y = subDays(now, 1);
      return { from: startOfDay(y), to: endOfDay(y), prevFrom: startOfDay(subDays(now, 2)), prevTo: endOfDay(subDays(now, 2)), label: "Semalam", deltaLabel: "vs kelmarin", gran: "hour" };
    }
    case "7d":
      return { from: startOfDay(subDays(now, 6)), to: endOfDay(now), prevFrom: startOfDay(subDays(now, 13)), prevTo: endOfDay(subDays(now, 7)), label: "7 Hari", deltaLabel: "vs 7 hari lepas", gran: "day" };
    case "month": {
      const s = startOfMonth(now);
      return { from: s, to: endOfDay(now), prevFrom: startOfMonth(subMonths(now, 1)), prevTo: endOfMonth(subMonths(now, 1)), label: "Bulan Ni", deltaLabel: "vs bulan lepas", gran: "day" };
    }
    case "year": {
      const s = startOfYear(now);
      return { from: s, to: endOfDay(now), prevFrom: startOfYear(subYears(now, 1)), prevTo: endOfYear(subYears(now, 1)), label: "Tahun Ni", deltaLabel: "vs tahun lepas", gran: "month" };
    }
    case "30d":
    default:
      return { from: startOfDay(subDays(now, 29)), to: endOfDay(now), prevFrom: startOfDay(subDays(now, 59)), prevTo: endOfDay(subDays(now, 30)), label: "30 Hari", deltaLabel: "vs 30 hari lepas", gran: "day" };
  }
}

// Tarikh / bulan / tahun tertentu → Range custom.
export function resolveCustomRange(kind: "date" | "month" | "year", value: string, now: Date = new Date()): DashRange | null {
  if (kind === "date") {
    const d = new Date(`${value}T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const prev = subDays(d, 1);
    return { from: startOfDay(d), to: endOfDay(d), prevFrom: startOfDay(prev), prevTo: endOfDay(prev), label: format(d, "dd MMM yyyy"), deltaLabel: "vs sehari sebelum", gran: "hour" };
  }
  if (kind === "month") {
    const d = new Date(`${value}-01T00:00:00`);
    if (isNaN(d.getTime())) return null;
    const p = subMonths(d, 1);
    const to = Math.min(endOfMonth(d).getTime(), endOfDay(now).getTime());
    return { from: startOfMonth(d), to: new Date(to), prevFrom: startOfMonth(p), prevTo: endOfMonth(p), label: format(d, "MMMM yyyy"), deltaLabel: "vs bulan sebelum", gran: "day" };
  }
  const y = parseInt(value, 10);
  if (isNaN(y) || y < 2000 || y > 2100) return null;
  const d = new Date(y, 0, 1);
  const p = new Date(y - 1, 0, 1);
  const to = Math.min(endOfYear(d).getTime(), endOfDay(now).getTime());
  return { from: startOfYear(d), to: new Date(to), prevFrom: startOfYear(p), prevTo: endOfYear(p), label: String(y), deltaLabel: "vs tahun sebelum", gran: "month" };
}

function buildTrend<T extends { orderedAt: Date; total: number }>(orders: T[], profitFn: (o: T) => number, r: DashRange) {
  const map = new Map<string, { revenue: number; profit: number }>();
  if (r.gran === "hour") {
    for (let h = 0; h < 24; h++) map.set(`${String(h).padStart(2, "0")}:00`, { revenue: 0, profit: 0 });
  } else if (r.gran === "month") {
    for (let m = 0; m < 12; m++) map.set(format(new Date(r.from.getFullYear(), m, 1), "MMM"), { revenue: 0, profit: 0 });
  } else {
    const days = Math.min(mytDays(r.to, r.from), 92);
    for (let i = 0; i < days; i++) map.set(format(toMytWall(addDays(startOfDay(r.from), i)), "dd/MM"), { revenue: 0, profit: 0 });
  }
  // Label ikut MYT (shift +8 sebab server UTC)
  const keyOf = (dt: Date) => {
    const m = toMytWall(dt);
    return r.gran === "hour" ? format(m, "HH:00") : r.gran === "month" ? format(m, "MMM") : format(m, "dd/MM");
  };
  for (const o of orders) {
    const e = map.get(keyOf(o.orderedAt));
    if (e) {
      e.revenue += o.total;
      e.profit += profitFn(o);
    }
  }
  return Array.from(map.entries()).map(([date, v]) => ({ date, ...v }));
}

export type CompareRow = {
  label: string;
  kind: "rm" | "num" | "x" | "pct";
  cur: number | null;
  prev: number | null;
  costUp?: boolean; // kos: naik = buruk (merah)
  diff?: number | null;
  pct?: number | null;
};

export type DashboardData = {
  periodLabel: string;
  deltaLabel: string;
  prevLabel: string; // cth "semalam (masa sama)"
  compare: CompareRow[];
  revenuePrev: number; // nilai tempoh sebelum (masa sama) — untuk konteks bila % tak bermakna
  profitPrev: number;
  revenue: number;
  profit: number;
  orders: number;
  aov: number;
  marginPct: number;
  adsSpend: number;
  roas: number | null;
  // Pecahan untung: Sales − iklan = Nett Sales; − kos produk − shipping/fee − kos lain = Profit Bersih
  nettSales: number;
  cogsTotal: number;
  shipFeeTotal: number;
  otherExpenses: number;
  periodDays: number;
  revenueDeltaPct: number | null;
  profitDeltaPct: number | null;
  ordersDeltaPct: number | null;
  // Bayaran (ikut tempoh): online dah dibayar vs COD (kutip masa hantar)
  onlinePaid: { orders: number; revenue: number };
  cod: { orders: number; revenue: number };
  payUnknown: number; // order Woo lama yang belum ada data bayaran (sebelum sync)
  onlinePaidList: {
    id: string;
    platformOrderId: string;
    store: string;
    buyerName: string | null;
    total: number;
    method: string;
    paidAt: Date;
  }[];
  // Alert (keadaan semasa, bukan ikut tempoh)
  pendingAwb: number;
  returnsToHandle: number;
  lowStockCount: number;
  // Breakdown
  byPlatform: { platform: Platform; revenue: number; orders: number; profit: number }[];
  byStore: { store: string; label: string; revenue: number; orders: number; profit: number; adsSpend: number; netProfit: number }[];
  statusCounts: Record<string, number>;
  dailyTrend: { date: string; revenue: number; profit: number }[];
  bestSellers: { name: string; sku: string; quantity: number; revenue: number; profit: number }[];
  recentOrders: {
    id: string;
    platformOrderId: string;
    platform: string;
    buyerName: string | null;
    items: string;
    total: number;
    currency: string;
    status: string;
    deliveryStatus: string;
    payment: "online" | "cod" | null;
    orderedAt: Date;
    flags: OrderFlag[];
  }[];
};

// Online dah dibayar = bukan COD + Woo dah tanda tarikh bayar.
const isOnlinePaid = (o: { paymentMethod: string | null; paidAt: Date | null }) =>
  !!o.paymentMethod && o.paymentMethod !== "cod" && !!o.paidAt;

// Perisai double-count: buang baris order yang SAMA FIZIKAL tapi tersimpan 2 kali
// (order sama tertulis bawah dua `store` key berbeza — lihat getWooStores URL-dedup
// & cron dedupe-orders). Order kolision SAH antara kedai (cth MY #68685 vs SG #68685)
// TAK disatukan kerana buyerName / orderedAt / total berbeza. Ini jaring keselamatan
// supaya revenue & untung tepat walaupun DB belum dibersihkan.
function dedupeOrders<T extends { platform: string; platformOrderId: string; buyerName: string | null; orderedAt: Date }>(
  rows: T[],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const o of rows) {
    // Guna masa order (orderedAt) — bukan total — supaya tak bergantung pada penukaran
    // mata wang. Dua baris order fizikal yang sama ada orderedAt IDENTIK; kolision sah
    // MY vs SG ada orderedAt berbeza → selamat.
    const k = `${o.platform}|${o.platformOrderId}|${o.buyerName ?? ""}|${o.orderedAt.getTime()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(o);
  }
  return out;
}

export async function getDashboardData(r: DashRange): Promise<DashboardData> {
  const feeRates = await getPlatformFees();

  // Abaikan order sebelum kita start ads (DATA_START) — data lama tak dikira.
  const floor = r.from < DATA_START ? DATA_START : r.from;

  // Banding ADIL: kalau tempoh semasa belum habis (cth "Hari Ni" pukul 11 pagi), banding dengan
  // tempoh sebelum SAMPAI MASA YANG SAMA (semalam pukul 11 pagi) — bukan tempoh sebelum penuh.
  // Dulu pagi-pagi dashboard nampak "▼80% vs semalam" palsu sebab separuh hari lawan sehari penuh.
  const elapsed = Math.min(r.to.getTime(), Date.now()) - r.from.getTime();
  const prevCut = new Date(Math.max(r.prevFrom.getTime(), Math.min(r.prevTo.getTime(), r.prevFrom.getTime() + elapsed)));
  const partial = prevCut.getTime() < r.prevTo.getTime() - 60_000;
  // Tempoh sebelum pun tak boleh lepasi DATA_START (5 Okt 2026).
  const prevFloor = r.prevFrom < DATA_START ? DATA_START : r.prevFrom;
  const deltaLabel = partial ? `${r.deltaLabel} · masa sama` : r.deltaLabel;

  const [ordersRaw, prevOrdersRaw] = await Promise.all([
    db.order.findMany({
      where: { orderedAt: { gte: floor, lte: r.to }, status: { in: ACTIVE_STATUSES } },
      include: { items: { include: { product: true } } },
    }),
    db.order.findMany({
      where: { orderedAt: { gte: prevFloor, lte: prevCut }, status: { in: ACTIVE_STATUSES } },
      include: { items: { include: { product: true } } },
    }),
  ]);
  // Buang baris pendua (order sama tertulis 2 kali) SEBELUM kira apa-apa.
  const orders = dedupeOrders(ordersRaw);
  const prevOrders = dedupeOrders(prevOrdersRaw);
  toMyr(orders);
  toMyr(prevOrders);
  // Barang return: jualan & kos barang jadi 0, kos hantar kekal. `orders` untuk jumlah RM,
  // `sold` untuk bilangan (order return bukan jualan).
  const returned = stripReturned(orders);
  const prevReturned = stripReturned(prevOrders);
  const sold = orders.filter((o) => !isReturned(o));
  const prevSold = prevOrders.filter((o) => !isReturned(o));
  const feeOf = (o: { platform: string; platformFee: number; total: number }) =>
    o.platformFee > 0 ? o.platformFee : o.total * ((feeRates[o.platform as Platform] ?? 0) / 100);
  const cogsOf = (o: {
    store: string;
    orderedAt: Date;
    items: { quantity: number; sku: string | null; product: { cogsPerUnit: number; sku: string; wooSku: string | null } | null }[];
  }) =>
    o.items.reduce(
      (s, it) => s + ((it.product?.cogsPerUnit ?? 0) + giftCostOf(o, it.sku ?? it.product?.wooSku ?? it.product?.sku)) * it.quantity,
      0
    );
  const profitOf = (o: (typeof orders)[number]) => o.total - feeOf(o) - cogsOf(o) - (o.shippingFee || 0);

  const sumRev = (a: typeof orders) => a.reduce((s, o) => s + o.total, 0);
  const sumProfit = (a: typeof orders) => a.reduce((s, o) => s + profitOf(o), 0);
  // % hanya bila asas positif. Asas 0/rugi → null (UI tunjuk "dari rugi RMx", bukan 100% palsu).
  const delta = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

  const revenue = sumRev(orders);
  const orderCount = sold.length;
  const grossProfit = sumProfit(orders);

  // Tolak kos (iklan/tetap/lain) dalam tempoh → untung BERSIH sebenar
  const periodExpenses = await db.expense.findMany({ where: { date: { gte: floor, lte: r.to } } });
  const totalExpenses = periodExpenses.reduce((s, e) => s + e.amount, 0);
  const profit = grossProfit - totalExpenses;
  const adsSpend = periodExpenses.filter((e) => e.type === "ads").reduce((s, e) => s + e.amount, 0);
  const roas = adsSpend > 0 ? revenue / adsSpend : null;
  const cogsTotal = orders.reduce((s, o) => s + cogsOf(o), 0);
  const shipFeeTotal = orders.reduce((s, o) => s + feeOf(o) + (o.shippingFee || 0), 0);

  // Untung BERSIH tempoh SEBELUM (tolak iklan/kos juga) — supaya delta "vs semalam"
  // banding bersih-lawan-bersih, bukan bersih-lawan-kasar (dulu buat delta nampak merudum palsu).
  const prevExpenses = await db.expense.findMany({ where: { date: { gte: prevFloor, lte: r.prevTo } } });
  // Kos iklan disimpan 1 baris/hari → untuk banding "masa sama", ambil bahagian hari yang dah lepas
  // sahaja (cth semalam sampai 11 pagi = 11/24 dari iklan semalam).
  const fracOf = (e: { date: Date }) =>
    Math.max(0, Math.min(1, (prevCut.getTime() - startOfDay(e.date).getTime()) / 86_400_000));
  const prevTotalExpenses = prevExpenses.reduce((s, e) => s + e.amount * fracOf(e), 0);
  const prevAds = prevExpenses.filter((e) => e.type === "ads").reduce((s, e) => s + e.amount * fracOf(e), 0);
  const prevNetProfit = sumProfit(prevOrders) - prevTotalExpenses;

  // 📊 Bandingan AUTO semua sudut — server kira, dashboard papar (tiada kira manual).
  const prevRevenue = sumRev(prevOrders);
  const prevCogs = prevOrders.reduce((s, o) => s + cogsOf(o), 0);
  const prevShip = prevOrders.reduce((s, o) => s + feeOf(o) + (o.shippingFee || 0), 0);
  const prevCod = prevSold.filter((o) => o.paymentMethod === "cod");
  const curCod = sold.filter((o) => o.paymentMethod === "cod");
  const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
  const compareBase: CompareRow[] = [
    { label: "Sales", kind: "rm", cur: revenue, prev: prevRevenue },
    { label: "Bil. order", kind: "num", cur: sold.length, prev: prevSold.length },
    { label: "AOV", kind: "rm", cur: ratio(revenue, sold.length), prev: ratio(prevRevenue, prevSold.length) },
    { label: "Order COD", kind: "num", cur: curCod.length, prev: prevCod.length },
    { label: "Duit iklan", kind: "rm", cur: adsSpend, prev: prevAds, costUp: true },
    { label: "ROAS", kind: "x", cur: ratio(revenue, adsSpend), prev: ratio(prevRevenue, prevAds) },
    { label: "Kos iklan / order", kind: "rm", cur: ratio(adsSpend, sold.length), prev: ratio(prevAds, prevSold.length), costUp: true },
    { label: "Nett Sales", kind: "rm", cur: revenue - adsSpend, prev: prevRevenue - prevAds },
    { label: "Kos produk", kind: "rm", cur: cogsTotal, prev: prevCogs, costUp: true },
    { label: "Shipping & fee", kind: "rm", cur: shipFeeTotal, prev: prevShip, costUp: true },
    { label: "Return (dah tolak)", kind: "rm", cur: returned.value, prev: prevReturned.value, costUp: true },
    { label: "Kos lain", kind: "rm", cur: totalExpenses - adsSpend, prev: prevTotalExpenses - prevAds, costUp: true },
    { label: "Profit Bersih", kind: "rm", cur: profit, prev: prevNetProfit },
    { label: "Margin", kind: "pct", cur: revenue > 0 ? (profit / revenue) * 100 : null, prev: prevRevenue > 0 ? (prevNetProfit / prevRevenue) * 100 : null },
  ];
  const compare: CompareRow[] = compareBase.map((row) => {
    const { cur, prev } = row;
    const diff = cur != null && prev != null ? cur - prev : null;
    // % hanya bila asas positif & bukan nisbah (ROAS/margin guna beza mata, bukan %).
    const pct = row.kind !== "x" && row.kind !== "pct" && cur != null && prev != null && prev > 0 ? ((cur - prev) / prev) * 100 : null;
    return { ...row, diff, pct };
  });

  // Bayaran: online (duit dah masuk) vs COD (kutip masa hantar)
  const onlineOrders = sold.filter(isOnlinePaid);
  const codOrders = sold.filter((o) => o.paymentMethod === "cod");
  const payUnknown = sold.filter((o) => o.platform === "woocommerce" && !o.paymentMethod).length;
  const onlinePaidList = [...onlineOrders]
    .sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime())
    .slice(0, 10)
    .map((o) => ({
      id: o.id,
      platformOrderId: o.platformOrderId,
      store: o.store,
      buyerName: o.buyerName,
      total: o.total,
      method: o.paymentTitle || o.paymentMethod || "Online",
      paidAt: o.paidAt!,
    }));

  const byPlatform = PLATFORMS.map((platform) => {
    const po = orders.filter((o) => o.platform === platform);
    return {
      platform,
      revenue: po.reduce((s, o) => s + o.total, 0),
      orders: po.filter((o) => !isReturned(o)).length,
      profit: po.reduce((s, o) => s + profitOf(o), 0),
    };
  });

  // Pecahan ikut KEDAI (facelim / facelimsg / maxlim / maxlimsg) — semua platform "woocommerce"
  // jadi satu "Website", tapi user nak nampak tiap kedai berasingan.
  const STORE_LABELS: Record<string, string> = {
    facelim: "Facelim MY",
    facelimsg: "Facelim SG",
    maxlim: "Maxlim MY",
    maxlimsg: "Maxlim SG",
  };
  // Belanja iklan per kedai (dari Expense berlabel "Meta Ads (auto) [store]").
  const adsByStore = new Map<string, number>();
  for (const e of periodExpenses) {
    if (e.type !== "ads") continue;
    const m = /\[([a-z]+)\]/i.exec(e.label);
    if (m) adsByStore.set(m[1], (adsByStore.get(m[1]) ?? 0) + e.amount);
  }
  const storeMap = new Map<string, { revenue: number; orders: number; profit: number }>();
  for (const o of orders) {
    const k = o.store || "lain";
    const cur = storeMap.get(k) ?? { revenue: 0, orders: 0, profit: 0 };
    cur.revenue += o.total;
    if (!isReturned(o)) cur.orders += 1;
    cur.profit += profitOf(o); // untung KASAR (sblm iklan)
    storeMap.set(k, cur);
  }
  const byStore = Array.from(storeMap.entries())
    .map(([store, v]) => {
      const ads = adsByStore.get(store) ?? 0;
      return { store, label: STORE_LABELS[store] ?? store, ...v, adsSpend: ads, netProfit: v.profit - ads };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const dailyTrend = buildTrend(orders, profitOf, r);

  // Best sellers ikut UNTUNG (bukan sekadar revenue)
  const sellerMap = new Map<string, { name: string; sku: string; quantity: number; revenue: number; profit: number }>();
  for (const o of orders) {
    for (const it of o.items) {
      const key = it.sku ?? it.name;
      const cur = sellerMap.get(key) ?? { name: it.name, sku: it.sku ?? "-", quantity: 0, revenue: 0, profit: 0 };
      cur.quantity += it.quantity;
      cur.revenue += it.quantity * it.unitPrice;
      cur.profit += it.quantity * (it.unitPrice - (it.product?.cogsPerUnit ?? 0) - giftCostOf(o, it.sku ?? it.product?.wooSku ?? it.product?.sku));
      sellerMap.set(key, cur);
    }
  }
  const bestSellers = Array.from(sellerMap.values()).sort((a, b) => b.profit - a.profit).slice(0, 5);

  // Pipeline status (era-ads sahaja, dari DATA_START) + alert
  const statusGroup = await db.order.groupBy({
    by: ["status"],
    _count: true,
    where: { orderedAt: { gte: DATA_START } },
  });
  const statusCounts: Record<string, number> = {};
  for (const s of statusGroup) statusCounts[s.status] = s._count;

  const returnsToHandle = await db.order.count({
    where: { returnStatus: { in: ["requested", "approved", "returned"] }, orderedAt: { gte: DATA_START } },
  });
  const supplies = await db.supply.findMany({ select: { currentStock: true, reorderLevel: true } });
  const lowStockCount = supplies.filter((s) => s.currentStock <= s.reorderLevel).length;

  // JANGAN toMyr di sini — papar nilai asal order (S$ untuk SG, RM untuk MY).
  const recent = dedupeOrders(
    await db.order.findMany({ orderBy: { orderedAt: "desc" }, take: 20, include: { items: true } }),
  ).slice(0, 6);
  // Tanda Double? / pelanggan sama / AWB gagal — banding dgn order 2 hari sekitar.
  const flagPool = await db.order.findMany({
    where: { orderedAt: { gte: new Date(Date.now() - 3 * 86400_000) } },
    select: { id: true, store: true, platformOrderId: true, buyerPhone: true, status: true, orderedAt: true, awbError: true, trackingNo: true },
  });
  const flagMap = orderFlags(recent, flagPool);
  const recentOrders = recent.map((o) => ({
    id: o.id,
    platformOrderId: o.platformOrderId,
    platform: o.platform,
    buyerName: o.buyerName,
    items: o.items.map((it) => `${it.name} ×${it.quantity}`).join(", "),
    total: o.total,
    currency: /sg/i.test(o.store) ? "SGD" : "MYR",
    status: o.status,
    deliveryStatus: o.deliveryStatus,
    payment: o.paymentMethod === "cod" ? ("cod" as const) : isOnlinePaid(o) ? ("online" as const) : null,
    orderedAt: o.orderedAt,
    flags: flagMap.get(o.id) ?? [],
  }));

  return {
    periodLabel: r.label,
    deltaLabel,
    prevLabel: partial ? `${r.deltaLabel.replace(/^vs /, "")} (masa sama)` : r.deltaLabel.replace(/^vs /, ""),
    compare,
    revenuePrev: sumRev(prevOrders),
    profitPrev: prevNetProfit,
    revenue,
    profit,
    orders: orderCount,
    aov: orderCount > 0 ? revenue / orderCount : 0,
    marginPct: revenue > 0 ? (profit / revenue) * 100 : 0,
    adsSpend,
    roas,
    nettSales: revenue - adsSpend,
    cogsTotal,
    shipFeeTotal,
    otherExpenses: totalExpenses - adsSpend,
    periodDays: mytDays(r.to, floor),
    revenueDeltaPct: delta(revenue, sumRev(prevOrders)),
    profitDeltaPct: delta(profit, prevNetProfit),
    ordersDeltaPct: delta(orderCount, prevSold.length),
    onlinePaid: { orders: onlineOrders.length, revenue: sumRev(onlineOrders) },
    cod: { orders: codOrders.length, revenue: sumRev(codOrders) },
    payUnknown,
    onlinePaidList,
    pendingAwb: statusCounts.pending ?? 0,
    returnsToHandle,
    lowStockCount,
    byPlatform,
    byStore,
    statusCounts,
    dailyTrend,
    bestSellers,
    recentOrders,
  };
}

export type PnlData = {
  revenue: number;
  platformFees: number;
  cogs: number;
  shipping: number;
  adsSpend: number;
  fixedCosts: number;
  otherCosts: number;
  grossProfit: number;
  netProfit: number;
  marginPct: number;
  cogsUnmatchedItems: number;
  returnedCount: number; // order return (jualan dah ditolak dari revenue)
  returnedValue: number; // RM
};

export async function getPnlData(from: Date, to: Date): Promise<PnlData> {
  // Abaikan order sebelum kita start ads (DATA_START).
  const floor = from < DATA_START ? DATA_START : from;
  const orders = await db.order.findMany({
    where: { orderedAt: { gte: floor, lte: to }, status: { in: ACTIVE_STATUSES } },
    include: { items: { include: { product: true } } },
  });
  toMyr(orders);
  const returned = stripReturned(orders); // jualan return ditolak, kos hantar kekal

  const revenue = orders.reduce((s, o) => s + o.total, 0);
  // Fee sebenar dari platform kalau ada; kalau tiada (cth: import CSV), anggar guna fee % setting
  const feeRates = await getPlatformFees();
  const platformFees = orders.reduce(
    (s, o) => s + (o.platformFee > 0 ? o.platformFee : o.total * ((feeRates[o.platform as Platform] ?? 0) / 100)),
    0
  );

  let cogs = 0;
  let cogsUnmatchedItems = 0;
  for (const o of orders) {
    for (const it of o.items) {
      if (it.product) {
        cogs += (it.product.cogsPerUnit + giftCostOf(o, it.sku ?? it.product.wooSku ?? it.product.sku)) * it.quantity;
      } else {
        cogsUnmatchedItems++;
      }
    }
  }

  // Kos fulfilment sebenar (NinjaVan + COD + gateway) yang disimpan masa sync
  const shipping = orders.reduce((s, o) => s + (o.shippingFee || 0), 0);

  const expenses = await db.expense.findMany({ where: { date: { gte: from, lte: to } } });
  const adsSpend = expenses.filter((e) => e.type === "ads").reduce((s, e) => s + e.amount, 0);
  const fixedCosts = expenses.filter((e) => e.type === "fixed").reduce((s, e) => s + e.amount, 0);
  const otherCosts = expenses.filter((e) => e.type === "other").reduce((s, e) => s + e.amount, 0);

  const grossProfit = revenue - platformFees - cogs - shipping;
  const netProfit = grossProfit - adsSpend - fixedCosts - otherCosts;

  return {
    revenue,
    platformFees,
    cogs,
    shipping,
    adsSpend,
    fixedCosts,
    otherCosts,
    grossProfit,
    netProfit,
    marginPct: revenue > 0 ? (netProfit / revenue) * 100 : 0,
    cogsUnmatchedItems,
    returnedCount: returned.count,
    returnedValue: returned.value,
  };
}
