// PENAMPAN NAVIGASI (18 Dis 2026) — sebab utama "tekan tarikh/butang, tersangkut".
// Next 15.5.20: bila data page (text/x-component) sampai berperingkat (line phone / server laju),
// navigasi kadang tak pernah siap walaupun semua data dah sampai. Diukur di prod: 2 dari 8 tekanan sangkut;
// di `next start` lokal: semua sangkut. Data dihantar sekali gus = sentiasa siap.
// Boleh dibuang bila Next dinaik taraf DAN ujian sama lulus tanpa fail ni.
if (typeof window !== "undefined" && !(window as { __rscBuffer?: boolean }).__rscBuffer) {
  (window as { __rscBuffer?: boolean }).__rscBuffer = true;
  const asal = window.fetch;
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const res = await asal(...args);
    if (!res.body || !res.headers.get("content-type")?.startsWith("text/x-component")) return res;
    const penuh = new Response(await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers: res.headers });
    // Next baca dua nilai ni untuk kesan redirect; Response baru tak membawanya.
    Object.defineProperty(penuh, "url", { value: res.url });
    Object.defineProperty(penuh, "redirected", { value: res.redirected });
    return penuh;
  };
}

export {};
