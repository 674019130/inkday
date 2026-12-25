/* The view outside. Each place comes apart into four moments between noon and midnight, and the light its lamps give by
   day and by night (design/bench/motion/src/lights.py). Here the moment is put together again, with as many lamps lit as
   things done, and painted once into a canvas: a still picture costs nothing to keep on screen, and going from one to
   the next is a single fade. No place is ever dark, which looks deserted: somebody is always home, and what is done
   brings more of them back. */
import type { Pal } from '../app/store';
import type { Day, Task } from '../core/model';

const FILES = import.meta.glob<string>(['../assets/sky/*-[0-3]*.jpg', '../assets/sky/*-lamps-*.jpg'], { eager: true, query: '?url', import: 'default' });
const urlOf = (name: string) => FILES[`../assets/sky/${name}.jpg`];

export type SkyPal = Exclude<Pal, 'base'>;
export interface Outlook {
  pal: SkyPal;
  /** 0 noon – 1 midnight. */
  night: number;
  /** How bright each stretch of lamps is, from the left; none when there is nothing to do. */
  lit: number[];
}

/* ---------- lamps ---------- */
const PLACE: Record<SkyPal, string> = { storm: 'storm', summer: 'sea', shade: 'shade', lake: 'lake', snow: 'snow' };
const STOPS = [0, 0.4, 0.7, 1];
const MOST = 6;
/** Where the photo can be cut so that no lamp or reflection is split, by the number of stretches wanted. */
const CUTS: Record<SkyPal, number[][]> = {
  storm: [[], [0.725], [0.565, 0.725], [0.565, 0.725, 0.857], [0.495, 0.565, 0.725, 0.857], [0.495, 0.565, 0.672, 0.725, 0.857]],
  summer: [[], [0.61], [0.53, 0.695], [0.415, 0.61, 0.81], [0.415, 0.53, 0.61, 0.81], [0.415, 0.53, 0.61, 0.695, 0.81]],
  shade: [[], [0.6], [0.48, 0.7], [0.42, 0.58, 0.76], [0.38, 0.52, 0.66, 0.8], [0.34, 0.46, 0.58, 0.7, 0.82]],
  lake: [[], [0.45], [0.29, 0.45], [0.16, 0.29, 0.45], [0.16, 0.29, 0.45, 0.65], [0.16, 0.29, 0.45, 0.65, 0.84]],
  snow: [[], [0.65], [0.5815, 0.65], [0.5815, 0.65, 0.735], [0.5435, 0.5815, 0.65, 0.735], [0.5435, 0.5815, 0.65, 0.679, 0.735]],
};
/** By day the sea has no lamps, only light on the water, which can be cut anywhere. */
const even = (n: number) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
/** How bright the lamps of a place are before anything is done. The sea and the lake have the moon. */
const HOME: Record<SkyPal, number> = { storm: 0.34, summer: 0, shade: 0.5, lake: 0, snow: 0.3 };
/** A lamp for something in hand is warming up. */
const WARM = 0.35;

/** Finished things light the shore from the left, one stretch each. */
export function lampsOf(tasks: Pick<Task, 'st' | 'forwarded'>[]): number[] {
  const live = tasks.filter(t => !t.forwarded);
  if (!live.length) return [];
  const n = Math.min(live.length, MOST);
  const done = live.filter(t => t.st === 2).length, doing = live.some(t => t.st === 1);
  const upTo = ((done + (doing ? WARM : 0)) / live.length) * n;
  return Array.from({ length: n }, (_, i) => Math.round(Math.min(1, Math.max(0, upTo - i)) * 100) / 100);
}

export function outlookOf(day: Day | undefined, pal: SkyPal, night: number): Outlook {
  const first = day?.first.filter(t => !t.forwarded) ?? [];
  const lit = lampsOf(first.length ? first : day?.second ?? []);
  return { pal, night, lit };
}

/** Which two of the four moments `night` lies between, and how far along. */
export function momentOf(night: number): [number, number] {
  const n = Math.min(1, Math.max(0, night));
  const i = Math.min(STOPS.length - 2, STOPS.filter(s => s <= n).length - 1);
  return [i, (n - STOPS[i]) / (STOPS[i + 1] - STOPS[i])];
}

/* ---------- painting ---------- */
type Size = '' | '-soft' | '-small';
const loads = new Map<string, Promise<HTMLImageElement>>();
function load(name: string) {
  let p = loads.get(name);
  if (!p) {
    const im = new Image();
    im.src = urlOf(name);
    p = im.decode().then(() => im);
    p.catch(() => loads.delete(name));
    loads.set(name, p);
  }
  return p;
}

interface Layer { name: string; alpha: number; lamps?: 'day' | 'night' }
const levelsOf = (o: Outlook) => (o.lit.length ? o.lit : [0]).map(v => HOME[o.pal] + (1 - HOME[o.pal]) * v);
function layersOf(o: Outlook): Layer[] {
  const place = PLACE[o.pal], [i, f] = momentOf(o.night);
  const out: Layer[] = [];
  if (f < 1) out.push({ name: `${place}-${i}`, alpha: 1 });
  if (f > 0) out.push({ name: `${place}-${i + 1}`, alpha: f });
  if (!levelsOf(o).some(Boolean)) return out;
  if (o.night < 1) out.push({ name: `${place}-lamps-day`, alpha: 1 - o.night, lamps: 'day' });
  if (o.night > 0) out.push({ name: `${place}-lamps-night`, alpha: o.night ** 0.7, lamps: 'night' });
  return out;
}

/** One stretch hands over to the next across this much of the width, each way. Light lying on a wall has no gap to cut it
    in, so it takes far longer; two of the persimmons hang close together. */
const SEAM: Record<SkyPal, number> = { storm: 0.012, summer: 0.012, shade: 0.055, lake: 0.035, snow: 0.008 };
/** Eased, since a straight ramp shows its two ends as lines. */
const EASED = [[0, 0], [0.25, 0.156], [0.5, 0.5], [0.75, 0.844], [1, 1]];
function stretches(ctx: CanvasRenderingContext2D, w: number, lit: number[], cuts: number[], seam: number) {
  const g = ctx.createLinearGradient(0, 0, w, 0), ink = (v: number) => `rgb(0 0 0 / ${v})`;
  g.addColorStop(0, ink(lit[0]));
  cuts.forEach((x, i) => EASED.forEach(([at, k]) => g.addColorStop(x + (2 * at - 1) * seam, ink(lit[i] + (lit[i + 1] - lit[i]) * k))));
  g.addColorStop(1, ink(lit[lit.length - 1]));
  return g;
}

/** Draws the view into `ctx`, filling the box given. */
export async function paint(ctx: CanvasRenderingContext2D, o: Outlook, size: Size, box: readonly [number, number, number, number], stale = () => false) {
  const layers = layersOf(o);
  const ims = await Promise.all(layers.map(l => load(l.name + size)));
  if (stale()) return;
  const [x, y, w, h] = box;
  layers.forEach((l, k) => {
    ctx.globalAlpha = l.alpha;
    if (!l.lamps) { ctx.drawImage(ims[k], x, y, w, h); return; }
    const some = document.createElement('canvas'), c = some.getContext('2d')!;
    [some.width, some.height] = [Math.ceil(w), Math.ceil(h)];
    c.drawImage(ims[k], 0, 0, w, h);
    c.globalCompositeOperation = 'destination-in';
    const lit = levelsOf(o);
    c.fillStyle = stretches(c, w, lit, l.lamps === 'day' && o.pal === 'summer' ? even(lit.length) : CUTS[o.pal][lit.length - 1], SEAM[o.pal]);
    c.fillRect(0, 0, some.width, some.height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(some, x, y, w, h);
    ctx.globalCompositeOperation = 'source-over';
    drop(some);
  });
  ctx.globalAlpha = 1;
}

/** The view as one small window: drawn at twice its largest size, showing the part of the photo where things happen. */
export const PANE = { w: 288, h: 212, crop: [-0.432 * 288, -0.037 * 288, 1.72 * 288, (1.72 * 288 * 2) / 3] } as const;

/** Which stretches have come on since `was`, by number. When that was the last of them, the whole place answers. */
export function lately(was: Outlook, now: Outlook): number[] {
  if (was.pal !== now.pal || was.lit.length !== now.lit.length) return [];
  const all = now.lit.every(v => v === 1) && !was.lit.every(v => v === 1);
  return now.lit.flatMap((v, i) => (all || (v === 1 && was.lit[i] < 1) ? [i] : []));
}

/** How much glow a light gives off as it comes on. A whole wall of light needs far less than a row of bulbs. */
const FLASH: Record<SkyPal, number> = { storm: 3, summer: 3, shade: 0, lake: 3, snow: 1.6 };

/** `cv` far out of focus, by making it small and large again in steps. */
function haze(cv: HTMLCanvasElement): HTMLCanvasElement[] {
  const sizes = [[180, 120], [45, 30], [90, 60], [240, 160]];
  let from = cv;
  return sizes.map(([w, h]) => {
    const to = document.createElement('canvas'), c = to.getContext('2d')!;
    [to.width, to.height] = [w, h];
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, 0, 0, w, h);
    return from = to;
  });
}

/** The light of those stretches alone, with its glow, each on a small canvas: for the moment they come on. The glow is
    made from what was cut out, so it spreads past the cut instead of ending there. */
export async function flaresOf(o: Outlook, which: number[]): Promise<HTMLCanvasElement[]> {
  const day = o.night < 0.2, lamps = await load(`${PLACE[o.pal]}-lamps-${day ? 'day' : 'night'}-small`);
  const n = o.lit.length, cuts = day && o.pal === 'summer' ? even(n) : CUTS[o.pal][n - 1];
  return which.map(k => {
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
    [cv.width, cv.height] = [720, 480];
    c.drawImage(lamps, 0, 0, 720, 480);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = stretches(c, 720, o.lit.map((_, i) => (i === k ? 1 : 0)), cuts, SEAM[o.pal]);
    c.fillRect(0, 0, 720, 480);
    const far = haze(cv);
    c.globalCompositeOperation = 'lighter';
    for (let left = FLASH[o.pal]; left > 0; left--) {
      c.globalAlpha = Math.min(1, left);
      c.drawImage(far[far.length - 1], 0, 0, 720, 480);
    }
    far.forEach(drop);
    return cv;
  });
}

/** Lets go of the small photos once nothing on screen is drawn from them. */
export function forgetSmall() { for (const k of loads.keys()) if (k.endsWith('-small')) loads.delete(k); }

/** Gives a canvas's memory back at once instead of whenever it is collected. */
export const drop = (cv: HTMLCanvasElement) => { cv.width = cv.height = 0; };

export interface View { key: string; sharp: HTMLCanvasElement; soft: HTMLCanvasElement }
export const keyOf = (o: Outlook) => `${o.pal} ${o.night} ${o.lit.join(',')}`;

export async function viewOf(o: Outlook): Promise<View> {
  const make = async (size: Size, w: number, h: number) => {
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = [w, h];
    await paint(cv.getContext('2d', { alpha: false })!, o, size, [0, 0, w, h]);
    return cv;
  };
  const [sharp, soft] = await Promise.all([make('', 2400, 1600), make('-soft', 384, 256)]);
  // decoded photos are large, and the next picture seldom needs more than the ones just used
  const used = new Set(layersOf(o).flatMap(l => [l.name, l.name + '-soft']));
  for (const k of loads.keys()) if (!k.endsWith('-small') && !used.has(k)) loads.delete(k);
  return { key: keyOf(o), sharp, soft };
}
