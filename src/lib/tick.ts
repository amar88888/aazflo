// Bunyi "tik" halus masa skrol tarikh. Phone dalam mod senyap = tak berbunyi.
let ctx: AudioContext | null = null;
let buf: AudioBuffer | null = null;
let last = 0;

// iPhone hanya benarkan bunyi selepas skrin disentuh → panggil ni dalam touchend/click.
export function unlockTick() {
  try {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient"; // jangan hentikan lagu yang tengah main
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  } catch {
    /* tiada sokongan audio */
  }
}

export function tick() {
  if (!ctx || ctx.state !== "running" || ctx.currentTime - last < 0.025) return;
  last = ctx.currentTime;
  if (!buf) {
    const n = Math.round(ctx.sampleRate * 0.012);
    buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.sin((2 * Math.PI * 1900 * i) / ctx.sampleRate) * Math.exp(-i / (n / 6));
  }
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = 0.18;
  src.buffer = buf;
  src.connect(gain).connect(ctx.destination);
  src.start();
}
