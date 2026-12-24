/* Ink into light. When a thing is done, a few grains lift off the pen line as it is drawn, start as
   ink and end as sun. A canvas the size of the words lives for about a second, then is gone. */

export interface Line { x: number; y: number; w: number }
export interface Grain { x: number; y: number; vx: number; vy: number; r: number; at: number; life: number; w: number }

/** How long the pen takes to cross the words, unless told otherwise: the .st-w transition in styles/organize.css. */
export const PEN_MS = 360;
const MAX = 44;

/** Grains along the lines, released as the pen passes. Wrapped lines are struck together, so each keeps its own time. */
export function grainsOn(lines: Line[], rnd: () => number = Math.random, pen = PEN_MS): Grain[] {
  const total = lines.reduce((n, l) => n + l.w, 0);
  if (!total) return [];
  const count = Math.min(MAX, Math.max(8, Math.round(total / 9)));
  return Array.from({ length: count }, (_, i) => {
    const p = (i + rnd()) / count;
    let d = p * total, k = 0;
    while (k < lines.length - 1 && d > lines[k].w) d -= lines[k++].w;
    const l = lines[k], at = Math.min(1, d / l.w);
    return {
      x: l.x + Math.min(d, l.w), y: l.y + (rnd() - 0.5) * 3,
      vx: 8 + rnd() * 34, vy: -(22 + rnd() * 44), r: 0.8 + rnd() ** 2 * 1.5,
      at: at * pen * 0.7, life: 700 + rnd() * 600, w: rnd() * 6.28,
    };
  });
}

export const rgb = (css: string): [number, number, number] => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = css;
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
};

/** A canvas over part of the window for as long as something is in the air there. Returns the way to end it early. */
export function stage([x0, y0, x1, y1]: readonly [number, number, number, number], ms: number, draw: (ctx: CanvasRenderingContext2D, t: number) => void): () => void {
  const W = x1 - x0, H = y1 - y0, dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  if (!ctx) return () => undefined;
  cv.className = 'dust';
  cv.setAttribute('aria-hidden', 'true');
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.cssText = `left:${x0}px;top:${y0}px;width:${W}px;height:${H}px`;
  document.body.append(cv);
  let raf = 0;
  const end = () => { cancelAnimationFrame(raf); clearTimeout(late); cv.remove(); };
  // frames stop while the window is hidden; the canvas still has to go
  const late = setTimeout(end, ms + 1500);
  const t0 = performance.now();
  const frame = (now: number) => {
    const t = now - t0;
    if (t >= ms) return end();
    ctx.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
    ctx.clearRect(x0, y0, W, H);
    draw(ctx, t);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return end;
}

/** Lets dust rise from the lines. `from` is the colour of the ink, `after` how long to hold it back. */
export function blow(lines: Line[], from: string, pen = PEN_MS, after = 0): () => void {
  const grains = grainsOn(lines, Math.random, pen);
  if (!grains.length) return () => undefined;
  const PAD = 24, RISE = 72, DRIFT = 56;
  const ink = rgb(from), sun = rgb(getComputedStyle(document.documentElement).getPropertyValue('--sun'));
  const box = [
    Math.min(...lines.map(l => l.x)) - PAD, Math.min(...lines.map(l => l.y)) - RISE,
    Math.max(...lines.map(l => l.x + l.w)) + DRIFT, Math.max(...lines.map(l => l.y)) + PAD,
  ] as const;
  return stage(box, after + Math.max(...grains.map(g => g.at + g.life)), (ctx, t) => {
    for (const g of grains) {
      const a = t - after - g.at;
      if (a < 0 || a > g.life) continue;
      const p = a / g.life, s = a / 1000, mix = Math.min(1, p * 1.7);
      // drag: grains leave quickly and hang at the end
      const go = s * (1 - p * 0.45);
      const x = g.x + g.vx * go + Math.sin(g.w + s * 5) * 2.4 * p, y = g.y + g.vy * go;
      ctx.globalAlpha = Math.min(1, p * 8) * (1 - p) ** 1.1 * 0.95;
      ctx.fillStyle = `rgb(${ink.map((v, k) => Math.round(v + (sun[k] - v) * mix)).join(' ')})`;
      ctx.beginPath();
      ctx.arc(x, y, g.r * (1 + p * 0.5), 0, 6.283);
      ctx.fill();
    }
  });
}
