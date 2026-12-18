/* Wind for the sky band. One slow gust curve drives both the vine's sag and each charm's swing, so
   they move together instead of on separate loops. Runs on animation frames, which stop while the
   window is hidden; reduced motion and [data-still] keep everything at rest. */
import { useEffect, type RefObject } from 'react';

/** The wire's quadratic curve in the sky band's 100×230 box: start, control and end heights. */
export const WIRE = [34, 74, 26] as const;
export const wirePath = (sag = 0) => `M0 ${WIRE[0]}Q50 ${WIRE[1] + sag} 100 ${WIRE[2]}`;
export const wireY = (x: number) => { const t = x / 100; return (1 - t) ** 2 * WIRE[0] + 2 * (1 - t) * t * WIRE[1] + t * t * WIRE[2]; };
/** How far the wire at `x` (0–100) moves when its control point moves by one unit. */
export const wireGive = (x: number) => { const t = x / 100; return 2 * (1 - t) * t; };

/** Wind strength 0–1 at `t` seconds: two slow waves that never line up, so calm spells and gusts
    come and go without a visible loop. */
export const gust = (t: number) => Math.max(0, Math.min(1, 0.5 + 0.32 * Math.sin(t * 0.23) + 0.22 * Math.sin(t * 0.61 + 1.7)));

/** The charm `i`'s angle in degrees: leaning with the wind, swinging more as it picks up. */
export const swayAt = (t: number, i: number, g = gust(t)) =>
  g * 6 + (1.5 + 6 * g) * Math.sin(t * (1.7 - i * 0.18) + i * 1.9) + 0.7 * g * Math.sin(t * 5.1 + i * 2.3);

/** Lift of the wire's control point (negative is up) at `t` seconds. */
export const sagAt = (t: number, g = gust(t)) => -g * 7 * (0.75 + 0.25 * Math.sin(t * 0.9));

/** `scene` is whatever decides whether the band is drawn; the wind restarts when it changes. */
export function useWind(sky: RefObject<HTMLElement | null>, line: RefObject<SVGPathElement | null>, scene: string) {
  useEffect(() => {
    const el = sky.current, path = line.current;
    if (!el || !path || el.closest('[data-still]')) return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    const rest = () => {
      path.setAttribute('d', wirePath(0));
      el.style.setProperty('--dv', '0');
      el.querySelectorAll<HTMLElement>('.charm').forEach(c => c.style.setProperty('--sway', '0'));
    };
    const frame = (now: number) => {
      if (mq.matches) { raf = 0; rest(); return; }
      const t = now / 1000, g = gust(t), sag = sagAt(t, g);
      path.setAttribute('d', wirePath(sag));
      el.style.setProperty('--dv', (sag / 2.3).toFixed(3));
      el.querySelectorAll<HTMLElement>('.charm').forEach((c, i) => c.style.setProperty('--sway', swayAt(t, i, g).toFixed(2)));
      raf = requestAnimationFrame(frame);
    };
    const onMotion = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (mq.matches) rest();
      else raf = requestAnimationFrame(frame);
    };
    mq.addEventListener('change', onMotion);
    if (!mq.matches) raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); mq.removeEventListener('change', onMotion); };
  }, [sky, line, scene]);
}
