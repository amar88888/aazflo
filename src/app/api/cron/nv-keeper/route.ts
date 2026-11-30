import { NextResponse } from "next/server";
import { sendTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

// 🔑 PENJAGA TOKEN NINJAVAN (30 Nov 2026) — semak snippet "EVIOR NinjaVan Token Keeper" setiap kedai.
// maxlimsg: wp-cron site tu MATI (event keeper tertunggak sejak 15 Okt) → token tak pernah refresh sendiri
// → mati setiap ~72 jam. Aazflo paksa refresh bila baki < FORCE_BELOW jam (token berputar — jangan
// paksa lebih kerap). Kedai lain cron sendiri jalan; Aazflo cuma jerit kalau token hampir/dah mati.
// Berjujukan + jeda (MAXLIM SERVER sekat request serentak).
const KEY = "v4m2p";
const UA = "Mozilla/5.0 (Aazflo nv-keeper)";
const FORCE_BELOW = 36; // jam
const ALERT_BELOW = 12; // jam
const SITES: { site: string; force: boolean }[] = [
  { site: "facelim.com", force: false },
  { site: "facelimsg.com", force: false },
  { site: "maxlim.shop", force: false },
  { site: "maxlimsg.com", force: true },
];

type Status = { keadaan?: string; luput?: string; ralat_token?: string; access_token?: string; log?: string[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function read(site: string, force = false): Promise<Status> {
  const r = await fetch(`https://${site}/?ev_nvk=${KEY}${force ? "&force=1" : ""}&t=${Date.now()}`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  const text = await r.text();
  try {
    return JSON.parse(text) as Status;
  } catch {
    throw new Error(`HTTP ${r.status} bukan JSON`);
  }
}

function hoursLeft(s: Status): number | null {
  const m = /\((-?[\d.]+)\s*jam\)/.exec(s.luput || "");
  return m ? parseFloat(m[1]) : null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!process.env.CRON_SECRET || url.searchParams.get("secret") !== process.env.CRON_SECRET) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const dry = url.searchParams.get("dry") === "1";
  const results: Record<string, unknown>[] = [];
  const alerts: string[] = [];

  for (const { site, force } of SITES) {
    try {
      let s = await read(site);
      let h = hoursLeft(s);
      let forced: string | null = null;
      if (force && !dry && s.access_token === "ADA" && h !== null && h < FORCE_BELOW) {
        await sleep(3000);
        await read(site, true);
        await sleep(8000);
        s = await read(site);
        const h2 = hoursLeft(s);
        forced = h2 !== null && h2 > (h ?? 0) ? `OK ${h?.toFixed(0)}→${h2.toFixed(0)} jam` : "GAGAL (luput tak bergerak)";
        if (forced.startsWith("GAGAL")) alerts.push(`• ${site}: paksa refresh GAGAL — baki ${h?.toFixed(0)} jam`);
        h = h2;
      }
      const dead = s.access_token !== "ADA" || (s.ralat_token && s.ralat_token !== "-");
      if (dead) alerts.push(`• ${site}: token MATI/ralat (${s.ralat_token || s.keadaan}) → Re-connect NinjaVan di wp-admin`);
      else if (h !== null && h < ALERT_BELOW) alerts.push(`• ${site}: token tinggal ${h.toFixed(0)} jam`);
      results.push({ site, keadaan: s.keadaan, luput: s.luput, jam: h, forced });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      alerts.push(`• ${site}: tak dapat semak (${msg})`);
      results.push({ site, error: msg });
    }
    await sleep(3000);
  }

  if (alerts.length && !dry) {
    await sendTelegram(`🔑 <b>Token NinjaVan perlu perhatian</b>\n${alerts.join("\n")}`).catch(() => {});
  }
  // ok:true walaupun ada amaran — amaran dah dihantar sendiri (elak Telegram "Jadual gagal" berganda).
  return NextResponse.json({ ok: true, sihat: alerts.length === 0, dry, results, alerts });
}
