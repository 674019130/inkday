import { useEffect, useRef } from 'react';

/* Canvas rain: three depth layers. Far drops are short, thin, dim and slow; near drops are long, brighter and fast,
   so the eye reads parallax instead of a flat sheet of stripes. Each streak fades from tail to head (motion blur). */
type Layer = { n: number; v: readonly [number, number]; len: readonly [number, number]; w: number; a: readonly [number, number] };
type Drop = { x: number; y: number; v: number; len: number; w: number; a: number; k: number; L: Layer };
/** `n` drops to every AREA square pixels. */
const AREA = 280_000;
const RAIN: readonly Layer[] = [
  { n: 90, v: [380, 480], len: [8, 13], w: 0.6, a: [0.16, 0.26] },
  { n: 46, v: [620, 760], len: [16, 24], w: 0.9, a: [0.26, 0.38] },
  { n: 12, v: [980, 1180], len: [30, 44], w: 1.3, a: [0.3, 0.44] },
];
/** Snow in the same three depths. `len` is how far across a flake is; the near ones are out of focus. */
const SNOW: readonly Layer[] = [
  { n: 80, v: [16, 26], len: [2, 3.2], w: 0, a: [0.4, 0.65] },
  { n: 34, v: [32, 48], len: [4, 6], w: 0, a: [0.45, 0.75] },
  { n: 7, v: [62, 84], len: [11, 18], w: 0, a: [0.16, 0.3] },
];
function flake(): HTMLCanvasElement {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  cv.width = cv.height = 48;
  const g = c.createRadialGradient(24, 24, 0, 24, 24, 24);
  [[0, 1], [0.35, 0.85], [0.7, 0.28], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgb(255 255 255 / ${a})`));
  c.fillStyle = g;
  c.fillRect(0, 0, 48, 48);
  return cv;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** `amount` of what could be falling. The kind is fixed for as long as it is on screen. */
export function Rain({ amount, snow = false }: { amount: number; snow?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const amt = useRef(amount);
  const wakeRef = useRef<() => void>(undefined);
  useEffect(() => { amt.current = amount; wakeRef.current?.(); }, [amount]);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    let W = 0, H = 0, raf = 0, last = 0, on = true;
    const drops: Drop[] = [], layers = snow ? SNOW : RAIN, dot = snow ? flake() : null;
    /** Follows `amount` slowly for snow: a flake takes long to fall, and would be seen to vanish. */
    let shown = amt.current;
    const seed = (d: Partial<Drop>, L: Drop['L'], top: boolean): Drop => Object.assign(d, { L,
      x: rnd(-40, W + 80), y: top ? rnd(-H * 0.4, -10) : rnd(-H * 0.2, H),
      v: rnd(L.v[0], L.v[1]), len: rnd(L.len[0], L.len[1]), w: L.w, a: rnd(L.a[0], L.a[1]), k: Math.random(),
    }) as Drop;
    const size = () => {
      const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const more = Math.min(3, (W * H) / AREA);
      layers.forEach(L => {
        const had = drops.filter(d => d.L === L), want = Math.round(L.n * more);
        for (let i = had.length; i < want; i++) drops.push(seed({}, L, false));
        had.slice(want).forEach(d => drops.splice(drops.indexOf(d), 1));
      });
    };
    const drawSnow = (t: number, dt: number, im: HTMLCanvasElement) => {
      ctx.clearRect(0, 0, W, H);
      shown = dt ? shown + Math.sign(amt.current - shown) * Math.min(Math.abs(amt.current - shown), dt / 2.4) : amt.current;
      const wind = -0.42 + Math.sin(t / 7300) * 0.2;
      for (const d of drops) {
        d.y += d.v * dt;
        d.x += (wind + Math.sin(t / 1700 + d.k * 40) * 0.3) * d.v * dt;
        if (d.y > H + d.len) seed(d, d.L, true);
        if (d.x < -40) d.x += W + 80;
        const a = Math.min(1, (shown - d.k) * 8);
        if (a <= 0) continue;
        ctx.globalAlpha = d.a * a;
        ctx.drawImage(im, d.x - d.len / 2, d.y - d.len / 2, d.len, d.len);
      }
      ctx.globalAlpha = 1;
    };
    const draw = (t: number, dt: number) => {
      if (dot) return drawSnow(t, dt, dot);
      ctx.clearRect(0, 0, W, H);
      const ang = 0.2 + Math.sin(t / 5200) * 0.035, sx = -Math.sin(ang), sy = Math.cos(ang);
      shown = amt.current;
      ctx.lineCap = 'round';
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.x += sx * d.v * dt; d.y += sy * d.v * dt;
        if (d.y - d.len > H || d.x < -60) seed(d, d.L, true);
        if (d.k >= shown) continue;
        const tx = d.x - sx * d.len, ty = d.y - sy * d.len;
        const g = ctx.createLinearGradient(tx, ty, d.x, d.y);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, `rgba(255,255,255,${d.a})`);
        ctx.strokeStyle = g; ctx.lineWidth = d.w;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(d.x, d.y); ctx.stroke();
      }
    };
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    let still = mq.matches;
    const loop = (t: number) => {
      // what a frame costs is mostly the window being put together again, so half as many while someone works elsewhere
      if (last && t - last < 30 && !document.hasFocus()) { raf = requestAnimationFrame(loop); return; }
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      draw(t, dt);
      raf = on && !still && Math.max(amt.current, shown) > 0.001 ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => { if (!raf && on && !still && amt.current > 0.001) { last = 0; raf = requestAnimationFrame(loop); } };
    const onMotion = () => {
      still = mq.matches;
      if (still) { cancelAnimationFrame(raf); raf = 0; draw(0, 0); }
      else wake();
      wakeRef.current = still ? () => draw(0, 0) : wake;
    };
    mq.addEventListener('change', onMotion);
    size();
    if (still) draw(0, 0); else wake();
    const ro = new ResizeObserver(() => { size(); if (still) draw(0, 0); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting && !document.hidden; wake(); });
    io.observe(cv);
    const vis = () => { on = !document.hidden; wake(); };
    document.addEventListener('visibilitychange', vis);
    wakeRef.current = still ? () => draw(0, 0) : wake;
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); wakeRef.current = undefined; document.removeEventListener('visibilitychange', vis); mq.removeEventListener('change', onMotion); };
  }, [snow]);
  return <canvas ref={ref} className="rain" aria-hidden />;
}
