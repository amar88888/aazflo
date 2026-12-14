"use client";

import { useEffect, useState } from "react";

// Skrin bila app crash di browser. Punca biasa: app di phone masih versi lama lepas deploy,
// atau fail JS gagal dimuat (line lemah) → cuba muat semula SEKALI sendiri, lepas tu tunjuk butang.
const KEY = "aazflo_crash_reload_at";
const WINDOW_MS = 60_000;

export function CrashScreen({ error }: { error: Error & { digest?: string } }) {
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    console.error("[aazflo-crash]", error);
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(KEY) ?? 0);
      // Tak dapat simpan = tak boleh tahu dah reload ke belum → jangan auto-reload (elak gelung).
      if (Date.now() - last > WINDOW_MS) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
        return;
      }
    } catch {
      /* storan disekat */
    }
    setGaveUp(true);
  }, [error]);

  const box = { minHeight: "70vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, textAlign: "center", color: "#e6ecf7" } as const;

  if (!gaveUp) return <div style={box}>Memuat semula Aazflo…</div>;

  return (
    <div style={box}>
      <p style={{ fontSize: 20, fontWeight: 700 }}>Aazflo tersangkut sekejap</p>
      <p style={{ fontSize: 14, opacity: 0.8 }}>Data order &amp; untung selamat. Tekan butang untuk buka semula.</p>
      <button
        onClick={() => window.location.assign("/dashboard")}
        style={{ background: "#c92a34", color: "#fff", border: 0, borderRadius: 12, padding: "12px 22px", fontSize: 16, fontWeight: 600 }}
      >
        Buka semula
      </button>
      <p style={{ fontSize: 11, opacity: 0.55, maxWidth: 320, wordBreak: "break-word" }}>
        {error.name}: {error.message.slice(0, 180)}
        {error.digest ? ` (${error.digest})` : ""}
      </p>
    </div>
  );
}
