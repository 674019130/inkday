/* How the paper behaves in the air. It hangs from above the window, so everything it does turns about its upper edge. Only
   transforms move, and each move can be cut short by the next. */
import { reduced } from '../fx';

const step = (n: number, at: (t: number) => Keyframe) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
const turn = (y: number, z = 0, x = 0) => ({ transform: `translateY(${y.toFixed(2)}px) rotateX(${x.toFixed(3)}deg) rotateZ(${z.toFixed(3)}deg)` });
const still = (el: HTMLElement) => el.getAnimations().forEach((a) => a.cancel());
const settled = (a: Animation) => a.finished.then(() => undefined, () => undefined);

let whole: ReturnType<typeof setTimeout> | undefined;
const untrim = (el: HTMLElement) => { clearTimeout(whole); el.style.maxHeight = el.style.overflow = ''; };
/** A year is too long to be pulled out of a window in one go, so only what can be seen of it moves: the rest is let go of
    below the window's edge. Says how far up its lower end has to travel to be gone. */
function trim(el: HTMLElement, view: HTMLElement): number {
  const k = el.getBoundingClientRect().width / el.offsetWidth || 1, up = view.scrollTop / k, end = up + (view.clientHeight * 1.1) / k;
  untrim(el);
  const most = Math.min(el.offsetHeight, end);
  if (el.offsetHeight > end) Object.assign(el.style, { maxHeight: `${end}px`, overflow: 'hidden' });
  el.style.transformOrigin = `50% ${up}px`;
  if (el.parentElement) el.parentElement.style.perspectiveOrigin = `50% ${up + (view.clientHeight * 0.42) / k}px`;
  return most - up + 80;
}

const FALL_S = 1.5;
/** Falls in on a spring, and swings a little until it has lost its speed. */
export function fall(el: HTMLElement, view: HTMLElement) {
  still(el);
  if (reduced()) { untrim(el); return void el.animate([{ opacity: 0 }, { opacity: 1 }], 160); }
  const far = trim(el, view);
  // underdamped: how far it still has to go, and how it swings on the way
  const w = 9.5, z = 0.76, wd = w * Math.sqrt(1 - z * z);
  el.animate(step(75, (p) => {
    const t = p * FALL_S, left = Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t)), fade = 1 - p ** 6;
    return turn(-far * left, 1.7 * Math.exp(-2.3 * t) * Math.sin(5.4 * t) * fade, -16 * Math.exp(-3.1 * t) * Math.cos(5.2 * t) * fade);
  }), { duration: FALL_S * 1000 });
  // its end is below the window by now
  whole = setTimeout(untrim, 620, el);
}

/** Drawn up out of the window, and kept there. */
export function rise(el: HTMLElement, view: HTMLElement) {
  if (reduced()) return settled(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }));
  const from = getComputedStyle(el).transform, far = trim(el, view);
  still(el);
  return settled(el.animate([{ transform: from === 'none' ? turn(0).transform : from }, turn(-far, -1.2, -10)], { duration: 280, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)', fill: 'forwards' }));
}

/** Let go of: it dips, catches the wind and is gone. */
export function fly(el: HTMLElement, view: HTMLElement) {
  if (reduced()) return rise(el, view);
  const far = trim(el, view);
  still(el);
  return settled(el.animate([
    { ...turn(0), easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
    { ...turn(14, -0.6, 3), offset: 0.24, easing: 'cubic-bezier(0.55, 0, 0.85, 0.5)' },
    { transform: `translate(9%, ${(-far * 1.08).toFixed(1)}px) rotateX(-26deg) rotateZ(7deg)` },
  ], { duration: 760, fill: 'forwards' }));
}

/** Twirls round on its thread; `swap` puts the other face on while it is edge on. */
export async function twirl(el: HTMLElement, swap: () => void) {
  if (reduced()) { swap(); return; }
  await settled(el.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: 170, easing: 'cubic-bezier(0.5, 0, 1, 0.7)', fill: 'forwards' }));
  swap();
  still(el);
  const S = 0.72;
  el.animate(step(36, (p) => ({ transform: `rotateY(${(-90 * Math.exp(-8.5 * p * S) * Math.cos(8 * p * S) * (1 - p ** 6)).toFixed(3)}deg)` })), { duration: S * 1000 });
}

/** The pictures go on one after another, once the paper has come down. */
export function stick(el: HTMLElement) {
  if (reduced()) return;
  const all = [...el.querySelectorAll<SVGElement>('.lf-g .sticker')].slice(0, 80), seen = all.findIndex((s) => s.getBoundingClientRect().top > innerHeight);
  all.slice(0, seen < 0 ? undefined : seen).forEach((s, i) => s.animate(
    [{ opacity: 0, scale: 1.9 }, { opacity: getComputedStyle(s).opacity, scale: 0.9, offset: 0.55 }, { scale: 1 }],
    { duration: 340, delay: 330 + Math.min(i * 32, 860), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
  ));
}

/* ---------- the days making room ---------- */

interface Spot { top: number; notes: HTMLElement[] }
const near = (r: DOMRect) => r.bottom > -60 && r.top < innerHeight + 60;

/** Changes what the days hold: those in sight glide to where they end up, notes that come fade in, and notes that go fade out
    where they were. The first day in sight stays put under the reader's eyes. */
export function regroup(el: HTMLElement, view: HTMLElement, change: () => void) {
  const daysOf = () => [...el.querySelectorAll<HTMLElement>('[data-day]')];
  const seen = new Map<string, Spot>();
  for (const d of daysOf()) {
    const r = d.getBoundingClientRect();
    if (near(r)) seen.set(d.dataset.day!, { top: r.top, notes: [...d.querySelectorAll<HTMLElement>('.lf-x')] });
    else if (seen.size) break;
  }
  const ghosts = reduced() ? [] : [...seen.values()].flatMap((s) => s.notes).map((n) => ({ copy: n.cloneNode(true) as HTMLElement, r: n.getBoundingClientRect() }));
  change();
  const now = daysOf().filter((d) => seen.has(d.dataset.day!));
  const held = now.find((d) => seen.get(d.dataset.day!)!.top >= 0) ?? now[0];
  if (held && view.scrollTop > 0) view.scrollTop += held.getBoundingClientRect().top - seen.get(held.dataset.day!)!.top;
  if (reduced()) return;
  const o = el.getBoundingClientRect(), k = o.width / el.offsetWidth;
  for (const d of now) {
    const by = (seen.get(d.dataset.day!)!.top - d.getBoundingClientRect().top) / k;
    if (by) d.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 440, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
  if (!ghosts.length) for (const d of now) d.querySelectorAll<HTMLElement>('.lf-x').forEach((n) => n.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 110, easing: 'ease-out', fill: 'backwards' }));
  else if (!now.some((d) => d.querySelector('.lf-x'))) {
    for (const { copy, r } of ghosts) {
      copy.style.cssText += `;position:absolute;z-index:1;left:${(r.left - o.left) / k}px;top:${(r.top - o.top) / k}px;width:${r.width / k}px;margin:0;`;
      copy.setAttribute('aria-hidden', 'true');
      el.append(copy);
      copy.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' }).finished.then(() => copy.remove(), () => copy.remove());
    }
  }
}
