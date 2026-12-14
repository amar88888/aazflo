// Satu takrif "barang return" untuk dashboard, P&L, laporan & page Pulangan.
//
// Kenapa perlu: Woo `nv-returned` disimpan dengan status "shipped" (bukan "cancelled"),
// jadi order yang dah dipulangkan dulu masih dikira sebagai jualan. Sejak 14 Dis 2026:
//   jualan = 0, kos barang = 0 (botol balik ke stok), kos hantar KEKAL dikira.
// "requested"/"approved" belum muktamad — masih jualan sampai barang betul-betul balik.
import { SGD_TO_MYR } from "@/lib/constants";

type ReturnFields = { deliveryStatus: string; returnStatus: string };

const RETURN_FINAL = ["returned", "refunded"];

export const isReturned = (o: ReturnFields) =>
  o.deliveryStatus === "returned" || RETURN_FINAL.includes(o.returnStatus);

// Versi Prisma `where` bagi isReturned / bukan isReturned — mesti sama maksud.
export const WHERE_RETURNED = {
  OR: [{ deliveryStatus: "returned" }, { returnStatus: { in: RETURN_FINAL } }],
};
export const WHERE_NOT_RETURNED = {
  deliveryStatus: { not: "returned" },
  returnStatus: { notIn: RETURN_FINAL },
};

// Nilai order dalam RM (kedai SG disimpan dalam SGD).
export const totalMyr = (o: { store: string; total: number }) =>
  /sg/i.test(o.store) ? o.total * SGD_TO_MYR : o.total;

// Kosongkan jualan & item order return (in-memory) supaya semua kiraan selepas ni betul
// sendiri. Kos hantar tak disentuh. Panggil SELEPAS tukar SGD→RM.
// Pulang jumlah jualan yang hilang + bilangan order return.
export function stripReturned<T extends ReturnFields & { total: number; platformFee: number; items: unknown[] }>(
  list: T[],
): { value: number; count: number } {
  let value = 0;
  let count = 0;
  for (const o of list) {
    if (!isReturned(o)) continue;
    value += o.total;
    count++;
    o.total = 0;
    o.platformFee = 0;
    o.items = [];
  }
  return { value, count };
}
