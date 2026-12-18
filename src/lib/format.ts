// Format ditulis TANGAN, bukan Intl/toLocale: data bahasa "ms-MY" di server (Node) dan di phone (Safari/Chrome)
// tak sama → teks berbeza → React error #418, page dilukis semula & tersentak (jumpa 18 Dis 2026).
const MY_OFF = 8 * 3600 * 1000; // sentiasa waktu Malaysia, tak kira zon server/phone
const BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"];
const two = (n: number) => String(n).padStart(2, "0");

const wall = (date: Date | string): Date | null => {
  const t = new Date(date).getTime();
  return Number.isNaN(t) ? null : new Date(t + MY_OFF);
};

export function formatRM(amount: number): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "RM —";
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  const neg = n < 0 && Number(`${int}.${dec}`) !== 0;
  return `${neg ? "-" : ""}RM ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
}

export function formatDate(date: Date | string): string {
  const d = wall(date);
  return d ? `${two(d.getUTCDate())} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "—";
}

export function formatTime(date: Date | string): string {
  const d = wall(date);
  return d ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : "—";
}

export function formatDateTime(date: Date | string): string {
  const d = wall(date);
  if (!d) return "—";
  const h = d.getUTCHours();
  return `${two(d.getUTCDate())} ${BULAN[d.getUTCMonth()]}, ${two(h % 12 || 12)}:${two(d.getUTCMinutes())} ${h < 12 ? "PG" : "PTG"}`;
}

export function formatPercent(value: number): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(1)}%`;
}
