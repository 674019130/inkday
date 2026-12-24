/* What it feels like to finish a thing. The mark gives under the finger and springs back, the pen crosses the words in
   one stroke, short rays leave the mark as it turns into a sun, and ink lifts off the line. A sub-task answers
   quietly, a priority more warmly; several in a row build up, and a day that is all done answers as a whole.
   None of it holds up the next click, and doing or undoing the same thing again cuts it short. */
import { invoke } from '@tauri-apps/api/core';
import { S } from '../app/store';
import { blow, rgb, stage, type Line } from './dust';
import { $$, reduced, restart } from './fx';

const TAU = Math.PI * 2;
const still = () => typeof document === 'undefined' || reduced() || document.hidden;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const out = (p: number) => 1 - (1 - clamp(p)) ** 3;

/** A tap you can feel on a trackpad that has one. macOS leaves it out when haptic feedback is off in System Settings. */
export function tap(strong = false) {
  if (S.backend?.kind === 'tauri') void invoke('tap', { strong }).catch(() => undefined);
}

/* ---------- building up ---------- */
/** Things finished within this long of each other belong to one run. */
const RUN_MS = 6000;
let run = 0, last = -Infinity;
/** How many came just before this one, up to three. */
export function streak(now: number) {
  run = now - last < RUN_MS ? Math.min(3, run + 1) : 0;
  last = now;
  return run;
}

/* ---------- rays ---------- */
export interface Ray { a: number; from: number; to: number; w: number; dot: boolean }
/** Rays around a mark of radius `r`, a long stroke and a dot by turns. `force` 0 is a sub-task, 5 a whole day. */
export function raysAround(r: number, force: number, rnd: () => number = Math.random): Ray[] {
  const n = 2 * (5 + Math.min(4, force)), turn = rnd() * TAU, far = 1 + force * 0.09;
  return Array.from({ length: n }, (_, i) => {
    const dot = i % 2 === 1;
    return {
      a: turn + (i / n) * TAU + (rnd() - 0.5) * 0.14,
      from: r * (dot ? 1.15 : 1.3),
      to: r * (dot ? 1.75 : 2.15) * far * (0.94 + rnd() * 0.12),
      w: Math.max(dot ? 1.2 : 1.5, r * (dot ? 0.1 : 0.15)),
      dot,
    };
  });
}

const RAY_MS = 520;
interface Mark { x: number; y: number; r: number; force: number; at: number }
/** One ring that thins as it opens, then the rays: each leaves its tail behind, catches up with it and is gone. */
function shine(marks: Mark[], color?: string): () => void {
  if (!marks.length) return () => undefined;
  const css = getComputedStyle(document.documentElement);
  const sun = `rgb(${rgb(css.getPropertyValue('--sun')).join(' ')})`, ring = color || sun;
  const all = marks.map(m => ({ ...m, rays: raysAround(m.r, m.force) }));
  const reach = Math.max(...marks.map(m => m.r * (2.3 + m.force * 0.22))) + 4;
  const xs = marks.map(m => m.x), ys = marks.map(m => m.y);
  const box = [Math.min(...xs) - reach, Math.min(...ys) - reach, Math.max(...xs) + reach, Math.max(...ys) + reach] as const;
  return stage(box, Math.max(...marks.map(m => m.at)) + RAY_MS, (ctx, t) => {
    ctx.lineCap = 'round';
    for (const m of all) {
      const p = (t - m.at) / RAY_MS;
      if (p <= 0 || p >= 1) continue;
      const o = p / 0.55;
      if (o < 1) {
        const open = out(o), wide = m.r * 0.42 * (1 - open) + 0.4;
        ctx.globalAlpha = 0.6 * (1 - o);
        ctx.strokeStyle = ring;
        ctx.lineWidth = wide;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * (1.12 + 0.72 * open) + wide / 2, 0, TAU);
        ctx.stroke();
      }
      ctx.strokeStyle = ctx.fillStyle = sun;
      ctx.globalAlpha = 1 - clamp((p - 0.7) / 0.3) ** 2;
      for (const y of m.rays) {
        const head = y.from + (y.to - y.from) * out((p - (y.dot ? 0.1 : 0.04)) / 0.62), cos = Math.cos(y.a), sin = Math.sin(y.a);
        if (y.dot) {
          ctx.beginPath();
          ctx.arc(m.x + cos * head, m.y + sin * head, y.w * (1 - clamp((p - 0.35) / 0.65)), 0, TAU);
          ctx.fill();
          continue;
        }
        const tail = y.from + (y.to - y.from) * out((p - 0.26) / 0.7);
        ctx.lineWidth = y.w * (1 - 0.35 * p);
        ctx.beginPath();
        ctx.moveTo(m.x + cos * tail, m.y + sin * tail);
        ctx.lineTo(m.x + cos * head, m.y + sin * head);
        ctx.stroke();
      }
    }
  });
}

/* ---------- the mark ---------- */
const markOf = (el: Element, force: number, at = 0): Mark => {
  // its middle stays put while it springs, its outline does not, so the size is the one it was laid out with
  const b = el.getBoundingClientRect(), r = (parseFloat(getComputedStyle(el).width) || b.width) / 2;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, r, force, at };
};
const isSticker = (el: Element): el is SVGElement => el.classList.contains('sticker');
const SOFT = 'cubic-bezier(0.3, 0, 0.3, 1)', QUICK = 'cubic-bezier(0.1, 0.7, 0.3, 1)';

/** The drawing that has just taken the old one's place. It would otherwise wait its turn, as on a page opening. */
function spring(el: SVGElement, sun: boolean) {
  el.getAnimations().forEach(a => a.cancel());
  const lean = parseFloat(el.style.rotate) || 0, at = (d: number) => `${lean + d}deg`;
  el.animate(sun ? [
    { scale: 0.6, rotate: at(-48), easing: QUICK },
    { scale: 1.32, rotate: at(14), offset: 0.32, easing: SOFT },
    { scale: 0.92, rotate: at(-5), offset: 0.58, easing: SOFT },
    { scale: 1.05, rotate: at(2), offset: 0.79, easing: SOFT },
    { scale: 1, rotate: at(0) },
  ] : [
    { scale: 0.7, easing: QUICK }, { scale: 1.08, offset: 0.5, easing: SOFT }, { scale: 1 },
  ], { duration: sun ? 640 : 320 });
}

/** A checkbox that has just been ticked. Under the pointer it stays bright until the pointer has left. */
function press(box: Element) {
  restart(box, 'bursting', 640);
  box.classList.add('fresh');
  box.addEventListener('pointerleave', () => box.classList.remove('fresh'), { once: true });
}

/** Answers for one mark on its own: a box in a list, a note or a shelf, or a star. */
export function pop(el: Element | null | undefined, force = 1) {
  if (!el || typeof document === 'undefined') return;
  tap();
  if (el.matches('.box')) press(el);
  if (!still()) shine([markOf(el, force, 60)], getComputedStyle(el).getPropertyValue('--box-on'));
}

/* ---------- the words ---------- */
const PEN = { least: 240, most: 520, perPx: 0.32 };
/** Sets the pen's pace for the words of a thing about to be struck through, so that it crosses them one after another
    without lifting, faster the more there is to cross. Has to be read off the page before it changes. */
function pace(item: HTMLElement): number {
  const words = $$('.st-w', item), widths = words.map(w => [...w.getClientRects()].reduce((n, r) => n + r.width, 0));
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const ms = Math.min(PEN.most, Math.max(PEN.least, 160 + total * PEN.perPx));
  let before = 0;
  words.forEach((w, i) => {
    w.style.transition = `background-size ${Math.round((ms * widths[i]) / total)}ms ${i === words.length - 1 ? 'cubic-bezier(0.2, 0.6, 0.3, 1)' : 'linear'} ${Math.round((ms * before) / total)}ms`;
    before += widths[i];
  });
  return ms;
}

/** Taken back, the line goes at once. */
function lift(item: HTMLElement) {
  $$('.st-w', item).forEach(w => { w.style.transition = 'background-size 180ms cubic-bezier(0.2, 0, 0, 1)'; });
  return 180;
}

const linesOf = (els: Element[], at: number): Line[] =>
  els.flatMap(e => [...e.getClientRects()]).filter(r => r.width > 1).map(r => ({ x: r.left, y: r.top + r.height * at, w: r.width }));

/* ---------- all together ---------- */
const flying = new Map<string, (() => void)[]>();
const ground = (id: string) => { flying.get(id)?.forEach(end => end()); flying.delete(id); };
const shownAs = (id: string) => $$(`#page [data-id="${CSS.escape(id)}"]`);

/** Call before a task changes, and what comes back once it has. `glad` is false for whatever is taken back: the mark
    only settles. */
export function ready(id: string, glad: boolean) {
  if (typeof document === 'undefined') return () => undefined;
  ground(id);
  const items = still() ? [] : shownAs(id).filter(e => e.matches('.st-it'));
  const pen = new Map(items.map(e => [e, glad ? pace(e) : lift(e)] as const));
  return ({ force = 1, after = 0, whole = false } = {}) => {
    const found = shownAs(id), boxes = $$(`[data-id="${CSS.escape(id)}"] > .box`);
    const stickerOf = (e: Element) => $$<SVGElement>(':scope > .st-glue > .sticker', e)[0];
    if (!glad) {
      boxes.forEach(b => { b.classList.remove('bursting', 'fresh'); restart(b, 'undo', 420); });
      if (!still()) found.forEach(e => { const s = stickerOf(e); if (s) spring(s, false); });
      return;
    }
    if (!found.length && !boxes.length) return;
    tap(whole);
    const go = () => {
      boxes.forEach(press);
      if (still()) return;
      const ends: (() => void)[] = [], ink = getComputedStyle(document.documentElement).getPropertyValue('--ink-2');
      for (const el of found) {
        const sticker = stickerOf(el), box = $$(':scope > .box', el)[0], mark = sticker ?? box;
        if (!mark) continue;
        if (sticker) spring(sticker, true);
        ends.push(shine([markOf(mark, force, 70)], sticker ? undefined : getComputedStyle(mark).getPropertyValue('--box-on')));
        if (sticker) ends.push(blow(linesOf($$('.st-w', el), 0.54), ink, pen.get(el)));
      }
      if (whole) ends.push(...chorus(id));
      flying.set(id, ends);
      setTimeout(() => { if (flying.get(id) === ends) flying.delete(id); }, 2600);
    };
    if (after) setTimeout(go, after); else go();
  };
}

const HOP_MS = 520;
/** Everything that mattered is done: each sun on the page hops in turn and throws light as it lands, and then the last
    words come. */
function chorus(id: string): (() => void)[] {
  const marks = $$('#page .tasks > .task > .box, #page .stream .sticker').filter(e => {
    const { top, bottom } = e.getBoundingClientRect();
    return e.closest('.st-2') && bottom > 0 && top < innerHeight;
  });
  const START = 320, STEP = Math.min(80, 480 / marks.length);
  const lit = marks.map((el, i) => {
    const at = START + i * STEP, big = isSticker(el);
    const m = markOf(el, el.closest(`[data-id="${CSS.escape(id)}"]`) ? 4 : 2, at + HOP_MS * 0.54);
    el.animate([
      { translate: '0 0', scale: 1, easing: QUICK },
      { translate: big ? '0 -0.26em' : '0 -5px', scale: 1.16, offset: 0.36, easing: SOFT },
      { translate: big ? '0 0.04em' : '0 1px', scale: 0.95, offset: 0.68, easing: SOFT },
      { translate: '0 0', scale: 1 },
    ], { duration: HOP_MS, delay: at, composite: 'accumulate' });
    return m;
  });
  const ends = [shine(lit)];
  const words = $$('#page .st-clear')[0], after = START + marks.length * STEP;
  if (words) {
    words.animate([{ opacity: 0, translate: '0 0.3em' }, { opacity: 1, translate: '0 0' }], { duration: 560, delay: after, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
    ends.push(blow(linesOf([words], 0.6), getComputedStyle(words).color, undefined, after + 160));
  }
  return ends;
}
