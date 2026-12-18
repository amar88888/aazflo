import { db } from "@/lib/db";
import { DATA_START } from "@/lib/constants";
import { WHERE_RETURNED } from "@/lib/returns";
import { normPhone } from "@/lib/order-flags";

// Joy buyer = orang yang pernah tolak barang COD. Data 5 Okt–18 Dis 2026: lepas sekali return,
// 27/41 order COD seterusnya return lagi (66%) vs 19% pembeli biasa → sahkan dulu sebelum pos.
export type PastReturn = { id: string; at: number };

export async function getPastReturns(): Promise<Map<string, PastReturn[]>> {
  const rows = await db.order.findMany({
    where: { orderedAt: { gte: DATA_START }, ...WHERE_RETURNED },
    select: { platformOrderId: true, buyerPhone: true, orderedAt: true },
    orderBy: { orderedAt: "asc" },
  });
  const map = new Map<string, PastReturn[]>();
  for (const r of rows) {
    const ph = normPhone(r.buyerPhone);
    if (ph.length < 7) continue;
    map.set(ph, [...(map.get(ph) ?? []), { id: r.platformOrderId, at: r.orderedAt.getTime() }]);
  }
  return map;
}
