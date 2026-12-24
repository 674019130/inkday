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
  /** Everything that mattered is done, and it was the kind of rain that lets up. */
  clear: boolean;
}

/* ---------- lamps ---------- */
const PLACE = { storm: 'storm', rain: 'rain', summer: 'sea' } as const;
const STOPS = [0, 0.4, 0.7, 1];
const MOST = 6;
/** Where the photo can be cut so that no lamp or reflection is split, by the number of stretches wanted. */
const CUTS: Record<SkyPal, number[][]> = {
  storm: [[], [0.725], [0.565, 0.725], [0.565, 0.725, 0.857], [0.495, 0.565, 0.725, 0.857], [0.495, 0.565, 0.672, 0.725, 0.857]],
  rain: [[], [0.647], [0.44, 0.647], [0.44, 0.647, 0.835], [0.237, 0.44, 0.647, 0.835], [0.237, 0.44, 0.531, 0.647, 0.835]],
  summer: [[], [0.61], [0.53, 0.695], [0.415, 0.61, 0.81], [0.415, 0.53, 0.61, 0.81], [0.415, 0.53, 0.61, 0.695, 0.81]],
};
/** By day the sea has no lamps, only light on the water, which can be cut anywhere. */
const even = (n: number) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
/** How bright the lamps of a place are before anything is done. The rainy city has its own in the photo itself, and the
    sea has the moon. */
const HOME: Record<SkyPal, number> = { storm: 0.34, rain: 0, summer: 0 };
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
  return { pal, night, lit, clear: pal === 'rain' && lit.length > 0 && lit.every(v => v === 1) };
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
  const place = PLACE[o.pal], [i, f] = momentOf(o.night), base = o.clear ? `${place}-clear` : place;
  const out: Layer[] = [];
  if (f < 1) out.push({ name: `${base}-${i}`, alpha: 1 });
  if (f > 0) out.push({ name: `${base}-${i + 1}`, alpha: f });
  if (o.clear || !levelsOf(o).some(Boolean)) return out;
  if (o.night < 1) out.push({ name: `${place}-lamps-day`, alpha: 1 - o.night, lamps: 'day' });
  if (o.night > 0) out.push({ name: `${place}-lamps-night`, alpha: o.night ** 0.7, lamps: 'night' });
  return out;
}

/** One stretch hands over to the next across this much of the width, each way. */
const SEAM = 0.012;
function stretches(ctx: CanvasRenderingContext2D, w: number, lit: number[], cuts: number[]) {
  const g = ctx.createLinearGradient(0, 0, w, 0), ink = (v: number) => `rgb(0 0 0 / ${v})`;
  g.addColorStop(0, ink(lit[0]));
  cuts.forEach((x, i) => { g.addColorStop(x - SEAM, ink(lit[i])); g.addColorStop(x + SEAM, ink(lit[i + 1])); });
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
    c.fillStyle = stretches(c, w, lit, l.lamps === 'day' && o.pal === 'summer' ? even(lit.length) : CUTS[o.pal][lit.length - 1]);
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

/** The light of those stretches alone, with its glow, each on a small canvas: for the moment they come on. */
export async function flaresOf(o: Outlook, which: number[]): Promise<HTMLCanvasElement[]> {
  const day = o.night < 0.2, name = `${PLACE[o.pal]}-lamps-${day ? 'day' : 'night'}`;
  const [lamps, glow] = await Promise.all([load(`${name}-small`), load(`${name}-soft`)]);
  const n = o.lit.length, cuts = day && o.pal === 'summer' ? even(n) : CUTS[o.pal][n - 1];
  return which.map(k => {
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
    [cv.width, cv.height] = [720, 480];
    c.globalCompositeOperation = 'lighter';
    for (const im of [lamps, glow, glow, glow]) c.drawImage(im, 0, 0, 720, 480);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = stretches(c, 720, o.lit.map((_, i) => (i === k ? 1 : 0)), cuts);
    c.fillRect(0, 0, 720, 480);
    return cv;
  });
}

/** Lets go of the small photos once nothing on screen is drawn from them. */
export function forgetSmall() { for (const k of loads.keys()) if (k.endsWith('-small')) loads.delete(k); }

/** Gives a canvas's memory back at once instead of whenever it is collected. */
export const drop = (cv: HTMLCanvasElement) => { cv.width = cv.height = 0; };

export interface View { key: string; sharp: HTMLCanvasElement; soft: HTMLCanvasElement }
export const keyOf = (o: Outlook) => `${o.pal} ${o.night} ${o.lit.join(',')}${o.clear ? ' clear' : ''}`;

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
