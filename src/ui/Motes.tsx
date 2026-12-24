/* Dust in the light. Nothing is drawn between the sidebar and the page; these few specks in the gap are
   all that shows where one ends. Each one is a soft dot moved by two CSS animations
   (drift and glint) of unrelated lengths, so the compositor runs them and no script does. */
import type { CSSProperties } from 'react';

const rnd = (seed: number) => { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export interface Mote { x: number; y: number; size: number; o: number; dx: number; dy: number; t: number; g: number; d: number }

/** The gutter between the sidebar's counts and the page's words, from the sidebar's end. Dust stays inside it. */
export const GUTTER = [-14, 62] as const;

/** A fixed scatter, the same every time. Every fifth speck is out of focus: large and faint. */
export const scatter = (n: number): Mote[] => Array.from({ length: n }, (_, i) => {
  const r = (k: number) => rnd(i * 9 + k), far = i % 5 === 2;
  const size = far ? 12 + Math.round(r(3) * 10) : Math.round((3 + r(3) * 3) * 10) / 10;
  const [lo, hi] = [GUTTER[0], GUTTER[1] - size];
  const from = lo + r(0) * (hi - lo), to = lo + r(1) * (hi - lo);
  return {
    x: Math.round(from), y: Math.round((i + 0.3 + r(2) * 0.7) / n * 1000) / 10, size,
    o: far ? 0.2 + r(4) * 0.12 : 0.5 + r(4) * 0.4,
    dx: Math.round(to - from), dy: -Math.round(22 + r(6) * 48),
    t: 24 + Math.round(r(7) * 26), g: 5 + Math.round(r(8) * 8), d: -Math.round(r(4) * 50),
  };
});

const MOTES = scatter(16);

export const Motes = () => (
  <div className="motes" aria-hidden>
    {MOTES.map((m, i) => (
      <i key={i} style={{ '--x': `${m.x}px`, '--y': `${m.y}%`, '--s': `${m.size}px`, '--o': m.o.toFixed(2), '--dx': `${m.dx}px`, '--dy': `${m.dy}px`, '--t': `${m.t}s`, '--g': `${m.g}s`, '--d': `${m.d}s` } as CSSProperties} />
    ))}
  </div>
);
