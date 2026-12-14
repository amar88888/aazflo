"use client";

import { CrashScreen } from "@/components/crash-screen";

// Ganti root layout bila layout sendiri crash — wajib ada html & body.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="ms">
      <body style={{ background: "#05070f", margin: 0, fontFamily: "-apple-system, system-ui, sans-serif" }}>
        <CrashScreen error={error} />
      </body>
    </html>
  );
}
