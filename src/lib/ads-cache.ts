import { fetchCreativePerformance, fetchInsights, type MetaCreativePerf, type MetaDatePreset, type MetaInsightRow } from "@/lib/integrations/meta-ads";
import { dayKeyMY } from "@/lib/myt";

// Meta ambil 6–7 saat setiap kali page Ads dibuka (diukur 18 Dis 2026). Simpan jawapan terakhir dalam memori:
// < 3 min = guna terus; lebih lama (hari yang sama) = papar dulu + ambil yang baru di belakang (`stale`).
export type AdsView = { campaigns: MetaInsightRow[]; creatives: MetaCreativePerf[] };
type Entry = AdsView & { at: number };

const FRESH_MS = 3 * 60_000;
const g = globalThis as unknown as { __adsView?: Map<string, Entry>; __adsRun?: Map<string, Promise<Entry>> };
const store = (g.__adsView ??= new Map());
const running = (g.__adsRun ??= new Map());

function refresh(range: MetaDatePreset): Promise<Entry> {
  const now = running.get(range);
  if (now) return now;
  const run = Promise.all([fetchInsights({ level: "campaign", datePreset: range }), fetchCreativePerformance({ datePreset: range })])
    .then(([campaigns, creatives]) => {
      const entry = { campaigns, creatives, at: Date.now() };
      store.set(range, entry);
      return entry;
    })
    .finally(() => running.delete(range));
  running.set(range, run);
  return run;
}

export async function getAdsView(range: MetaDatePreset): Promise<Entry & { stale: boolean }> {
  const hit = store.get(range);
  if (hit) {
    if (Date.now() - hit.at < FRESH_MS) return { ...hit, stale: false };
    if (dayKeyMY(new Date(hit.at)) === dayKeyMY(new Date())) {
      refresh(range).catch(() => {}); // gagal = kekal data lama, cuba lagi pada bukaan seterusnya
      return { ...hit, stale: true };
    }
  }
  return { ...(await refresh(range)), stale: false };
}
