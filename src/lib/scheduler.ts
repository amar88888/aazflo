// Jadual dalaman Aazflo — jalankan cron TERUS dalam server (tak bergantung routine cloud luar,
// yang disekat proxy). Setiap job panggil route /api/cron/* sendiri melalui localhost.
//
// Waktu ikut Malaysia (UTC+8):
//   • sync-ads-expense (hari ni + semalam) — setiap 15 minit (:10 :25 :40 :55)
//   • sync-woo + sync-stripe (backup webhook)  — setiap 3 jam :35
//   • auto-profit (scale performer / pause rugi selamat) — tiap 2 jam :06
//   • laporan pagi Telegram                     — 08:00 (sync dulu, lepas tu hantar)

import { sendTelegram } from "@/lib/telegram";

type Job = { name: string; due: (h: number, m: number) => boolean; paths: string[] };

const JOBS: Job[] = [
  // 20 Nov: tiap 15 min (dulu sejam) — dashboard lag RM31 dari Meta; untung & % mesti sentiasa terkini.
  { name: "iklan", due: (_h, m) => m % 15 === 10, paths: ["sync-ads-expense?days=2"] },
  // sync-woo tiap JAM (backup kalau webhook real-time terlepas) + stripe tiap 3 jam
  { name: "sync", due: (_h, m) => m === 35, paths: ["sync-woo"] },
  { name: "sync-stripe", due: (h, m) => h % 3 === 0 && m === 40, paths: ["sync-stripe?days=2"] },
  // Auto-profit tiap 2 JAM (dulu 4) — scale performer & potong rugi lebih kerap, kejar target
  { name: "auto-profit", due: (h, m) => h % 2 === 0 && m === 6, paths: ["auto-profit?dryrun=0"] },
  // Hidupkan ad menang Facelim MY tepat 00:01 MYT (sekali, date-guard dalam endpoint)
  { name: "facelim-my-on", due: (h, m) => h === 0 && m === 1, paths: ["facelim-my-on"] },
  // Resume ads yang ditutup malam 21 Okt (reset) — fresh start 22 Okt 00:01 (date-guard dalam endpoint)
  { name: "resume-ads", due: (h, m) => h === 0 && m === 1, paths: ["resume-ads"] },
  // Pengawal order (tersangkut / berganda / salah kedai) — tiap jam :20, 8 pagi–11 malam
  // Penjaga delivery iklan (adset aktif tapi 0 ad = silent death) — tiap jam :25
  // Confirm delivery pagi (9am) — hantar status walaupun semua elok
  { name: "delivery-pagi", due: (h, m) => h === 9 && m === 0, paths: ["delivery-watchdog?send=1&force=1"] },
  { name: "delivery-watchdog", due: (_h, m) => m === 25, paths: ["delivery-watchdog?send=1"] },
  // Penjaga billing — kesan akaun iklan tergantung (bank gagal potong → ads stop) tiap jam :40
  { name: "billing-watchdog", due: (_h, m) => m === 40, paths: ["billing-watchdog"] },
  // Penjaga belanja beku — kesan iklan tertiba stop deliver (payment tercekik) tiap jam :50, 10pg-10mlm
  { name: "spend-watch", due: (h, m) => h >= 10 && h <= 22 && m === 50, paths: ["spend-watch"] },
  // SG watchdog — selepas trim RM700, pantau CPP tengah hari & petang (elak tepu/mahal balik)
  // 15 Nov: tiap JAM 9pg-11mlm (dulu 2x sehari — 14 Nov SG bakar RM185 0 order tanpa siapa perasan).
  // Ada pengawal champion (IMG_6851 mesti ON) + cut 0-sale. Telegram biasa 12 & 4ptg je; lain alert bila masalah.
  { name: "sg-watch", due: (h, m) => h >= 9 && h <= 23 && m === 15, paths: ["sg-watch"] },
  // SG dayparting — hidup Isnin-Sabtu, rehat Ahad (hari clean yg sepi). Tiap hari 00:05 MYT.
  { name: "sg-dayparting", due: (h, m) => h === 0 && m === 5, paths: ["sg-dayparting"] },
  // MY budget tukar start hari baru (clean, bukan jump tengah hari) — target & tarikh dalam endpoint
  { name: "my-scaleup", due: (h, m) => h === 0 && m === 6, paths: ["my-scaleup"] },
  // Purge cache semua kedai 04:55 (cache baru siap sebelum subuh & ads bangun 06:00).
  // 24 Nov: dulu 04:30 → sync-woo 04:35 tarik ~1,200 order dari site cache sejuk → timeout 170s.
  // Kini LEPAS sync (04:35) & repair (04:45).
  { name: "purge-cache", due: (h, m) => h === 4 && m === 55, paths: ["purge-cache"] },
  // Semakan pra-iklan 05:20 (Amar minta 25 Nov): landing (cache baru, borang, pixel, harga, gambar, ayat larangan)
  // + pixel Meta 12 jam. Telegram ringkasan setiap pagi.
  { name: "preflight", due: (h, m) => h === 5 && m === 20, paths: ["preflight"] },
  // Repair harian 04:45 (waktu sunyi): kemas SQLite (WAL checkpoint, integrity, optimize)
  // + buang baris order berganda supaya dashboard stabil & tepat.
  { name: "repair-harian", due: (h, m) => h === 4 && m === 45, paths: ["maintenance", "dedupe-orders?apply=1"] },
  // Rehat malam DIHENTIKAN 26 Okt (owner setuju): data 6-21 Okt CPP malam cuma ~11% > siang (00-01 lebih murah),
  // jimat ~RM8/hari, tapi pause/resume buat iklan mati 5 jam pagi 25 Okt (Meta minta verified advertiser).
  // Wake kekal sbg pengaman — no-op kecuali ada flag *_malam_paused tertinggal.
  { name: "my-malam-bangun", due: (h, m) => (h === 6 && (m === 0 || m === 20)) || (h === 7 && m === 0), paths: ["my-malam?action=wake"] },
  // Laporan untung bersih sebenar vs target ke Telegram — user tak payah monitor sendiri
  { name: "untung-ping", due: (h, m) => (h === 12 || h === 16 || h === 21) && m === 30, paths: ["untung-ping"] },
  // 28 Nov: tiap 30 min (:20 & :50) — AWB gagal (token NinjaVan mati) mesti dikesan cepat.
  { name: "pengawal-order", due: (h, m) => h >= 8 && h <= 23 && (m === 20 || m === 50), paths: ["order-guard?send=1"] },
  // 30 Nov: penjaga token NinjaVan tiap 3 jam :12 — maxlimsg wp-cron mati, Aazflo paksa refresh bila <36 jam.
  { name: "nv-keeper", due: (h, m) => h % 3 === 0 && m === 12, paths: ["nv-keeper"] },
  {
    name: "laporan-pagi",
    due: (h, m) => h === 8 && m === 0,
    paths: ["sync-woo", "sync-ads-expense?days=2", "daily-report?pagi=1"],
  },
];

// Rekod larian terakhir setiap job (untuk /api/cron/jadual-status).
type RunLog = Record<string, { at: string; ok: boolean; errors: string[] }>;
export function jadualLog(): RunLog {
  const g = globalThis as { __aazfloJadualLog?: RunLog };
  return (g.__aazfloJadualLog ??= {});
}

function mytNow() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return { h: d.getUTCHours(), m: d.getUTCMinutes(), key: d.toISOString().slice(0, 16) };
}

async function hit(path: string, secret: string): Promise<string | null> {
  const port = process.env.PORT || "3000";
  const sep = path.includes("?") ? "&" : "?";
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/cron/${path}${sep}secret=${secret}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(170_000),
    });
    const body = await res.text();
    if (!res.ok || body.includes('"ok":false')) return `${path} → ${res.status} ${body.slice(0, 150)}`;
    return null;
  } catch (e) {
    return `${path} → ${e instanceof Error ? e.message : String(e)}`;
  }
}

async function runJob(job: Job, secret: string) {
  const errors: string[] = [];
  for (const p of job.paths) {
    const err = await hit(p, secret);
    // Stripe key mungkin belum di-set di server — log je, jangan spam Telegram.
    if (err && p.startsWith("sync-stripe")) console.log(`[jadual] (abai) ${err}`);
    else if (err) errors.push(err);
  }
  console.log(`[jadual] ${job.name}: ${errors.length ? "GAGAL " + errors.join(" | ") : "ok"}`);
  jadualLog()[job.name] = { at: new Date().toISOString(), ok: errors.length === 0, errors };
  if (errors.length) {
    await sendTelegram(`⚠️ <b>Jadual Aazflo gagal</b> (${job.name})\n${errors.join("\n").replace(/</g, "&lt;")}`).catch(
      () => {}
    );
  }
}

export function startScheduler() {
  const g = globalThis as { __aazfloJadual?: boolean };
  if (g.__aazfloJadual) return;
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.log("[jadual] CRON_SECRET tiada — jadual dalaman tak dimulakan");
    return;
  }
  g.__aazfloJadual = true;

  const done = new Set<string>();
  const running = new Set<string>();
  setInterval(() => {
    const { h, m, key } = mytNow();
    for (const job of JOBS) {
      const k = `${job.name}@${key}`;
      if (!job.due(h, m) || done.has(k) || running.has(job.name)) continue;
      done.add(k);
      running.add(job.name);
      runJob(job, secret).finally(() => running.delete(job.name));
    }
    if (done.size > 500) done.clear();
  }, 20_000);

  // Lepas deploy/restart: segarkan iklan sekali supaya dashboard terus tepat.
  setTimeout(() => runJob(JOBS[0], secret), 90_000);
  console.log("[jadual] jadual dalaman Aazflo bermula");
}
