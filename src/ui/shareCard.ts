/* The picture of a day, painted straight onto a canvas so the file, the clipboard and the preview are one and the
   same. A sheet of paper whose upper half is the sky: the photo goes out of focus as it comes down and becomes the
   paper, so there is no line between them. The same sky, far out of focus, is the room it hangs in. */
import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { cut, lay, type Piece } from '../core/sentence';
import type { St } from '../core/model';
import { DollShape, Wordmark } from './Brand';
import { Sticker, lean } from './Sticker';
import summerDay from '../assets/sky/summer-day.jpg';
import summerNight from '../assets/sky/summer-night.jpg';
import curtainDay from '../assets/sky/curtain-day.jpg';
import curtainDayClear from '../assets/sky/curtain-day-clear.jpg';
import rainNight from '../assets/sky/rain-night.jpg';
import rainNightClear from '../assets/sky/rain-night-clear.jpg';
import stormDay from '../assets/sky/storm-day.jpg';
import stormNight from '../assets/sky/storm-night.jpg';

export type SkyId = 'dawn' | 'day' | 'night' | 'breeze' | 'storm' | 'squall' | 'gale';
interface SkyDef {
  id: SkyId;
  zh: string;
  en: string;
  dark: boolean;
  /** Photo now, and the one it clears into once everything is done. */
  src?: [string, string];
  /** What part of the photo to keep in view, 0 to 1. */
  at: [number, number];
  /** Zoom beyond just covering. */
  zoom: number;
  /** Brings out what light there is in a photo too dark to hold its own at this size. */
  lift?: number;
  /** Where the doll hangs, 0 to 1 across the paper. */
  doll: number;
  /** The colours of its swatch. */
  dots: [string, string];
}

export const SKIES: readonly SkyDef[] = [
  { id: 'dawn', zh: '晨光', en: 'Dawn', dark: false, at: [0.5, 0.5], zoom: 1, doll: 0.76, dots: ['#a9d0ff', '#ffd3b0'] },
  { id: 'day', zh: '晴天', en: 'Clear day', dark: false, src: [summerDay, summerDay], at: [0.72, 0.04], zoom: 1.3, doll: 0.24, dots: ['#2f86ea', '#bfe3ff'] },
  { id: 'night', zh: '夏夜', en: 'Summer night', dark: true, src: [summerNight, summerNight], at: [0.7, 0.02], zoom: 1.2, doll: 0.24, dots: ['#171c4d', '#8d8cf0'] },
  { id: 'breeze', zh: '起风', en: 'A breeze', dark: false, src: [curtainDay, curtainDayClear], at: [0.78, 0.02], zoom: 1.12, doll: 0.24, dots: ['#8d8a96', '#efd3cd'] },
  { id: 'storm', zh: '雨夜', en: 'Rainy night', dark: true, src: [rainNight, rainNightClear], at: [0.72, 0.06], zoom: 1.15, lift: 0.42, doll: 0.24, dots: ['#0f2430', '#5f8a95'] },
  { id: 'squall', zh: '风暴', en: 'Storm', dark: false, src: [stormDay, stormDay], at: [0.46, 0], zoom: 1.3, doll: 0.76, dots: ['#7f8c93', '#e9c48c'] },
  { id: 'gale', zh: '风暴夜', en: 'Stormy night', dark: true, src: [stormNight, stormNight], at: [0.46, 0], zoom: 1.3, doll: 0.76, dots: ['#16222a', '#e08a2e'] },
];

export interface CardSpec {
  sky: SkyId;
  pieces: Piece[];
  date: string;
  weekday: string;
  mood: St;
}

export const CARD_W = 1080;
const CARD_H = 1440;
/** Paper inset and corner. */
const M = 84;
const R = 60;
const PAD = 72;
const HAN = 'Inkday Han';
const FONT = `"${HAN}", -apple-system, "SF Pro Display", "PingFang SC", system-ui, sans-serif`;

/** A canvas does not wait for faces to load (styles/base.css); it draws with whatever is there. */
const hanReady = () => Promise.allSettled([500, 600, 700].map((w) => document.fonts.load(`${w} 20px "${HAN}"`, '，')));

/* ---------- pictures ---------- */

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => no(new Error('Image failed to load'));
    im.src = src;
  });

const photos = new Map<string, Promise<HTMLImageElement>>();
const photo = (src: string) => {
  let p = photos.get(src);
  if (!p) photos.set(src, (p = load(src)));
  return p;
};

/** An svg component as an image. An image has no page around it, so whatever css usually paints is written in. */
async function svgImage(el: ReactElement, px: number, paint: (svg: SVGSVGElement) => void): Promise<HTMLImageElement> {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(el));
  const svg = host.querySelector('svg')!.cloneNode(true) as SVGSVGElement;
  root.unmount();
  const box = svg.viewBox.baseVal;
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', String(px));
  svg.setAttribute('height', String((px * box.height) / box.width));
  paint(svg);
  return load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`);
}

const stickerImage = (id: string, dark: boolean) =>
  svgImage(createElement(Sticker, { id }), 256, (svg) => {
    svg.removeAttribute('style');
    // the die-cut edge reaches past the 32-unit drawing
    svg.setAttribute('viewBox', '-3 -3 38 38');
    const cut = svg.querySelector('.cut')!;
    cut.setAttribute('stroke-linecap', 'round');
    cut.setAttribute('stroke-linejoin', 'round');
    const white = dark ? '#f0f1f5' : '#fff';
    cut.querySelectorAll('*').forEach((e) => {
      e.setAttribute('fill', white);
      e.setAttribute('stroke', white);
      e.setAttribute('stroke-width', '6.5');
      e.setAttribute('opacity', '1');
    });
  });

const dollImage = (mood: St, dark: boolean) =>
  svgImage(createElement('svg', { viewBox: '-4 -4 72 72' }, createElement(DollShape)), 720, (svg) => {
    const [cloth, face] = dark ? ['#e3ebf8', '#1c2836'] : ['#fdfeff', '#33404a'];
    svg.querySelectorAll('.cloth, .head').forEach((e) => e.setAttribute('fill', cloth));
    const c = svg.querySelector('.cloth')!;
    c.setAttribute('stroke', cloth);
    c.setAttribute('stroke-width', '3');
    c.setAttribute('stroke-linejoin', 'round');
    svg.querySelectorAll('.face').forEach((f, i) => {
      if (i !== mood) return f.remove();
      f.setAttribute('fill', 'none');
      f.setAttribute('stroke', face);
      f.setAttribute('stroke-width', '2.1');
      f.setAttribute('stroke-linecap', 'round');
      f.querySelectorAll('circle').forEach((d) => {
        d.setAttribute('fill', face);
        d.setAttribute('stroke', 'none');
      });
    });
  });

const markImage = (color: string) => svgImage(createElement(Wordmark), 624, (svg) => svg.setAttribute('color', color));

const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d', { willReadFrequently: w * h < 300_000 })!;
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  return [c, x] as const;
};

/** Four neighbours and their cubic B-spline weights for every pixel of `to`, read from a row of `from`. */
function spline(from: number, to: number) {
  const at = new Int32Array(to * 4);
  const by = new Float32Array(to * 4);
  for (let i = 0; i < to; i++) {
    const p = ((i + 0.5) * from) / to - 0.5;
    const b = Math.floor(p);
    const t = p - b;
    const w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3];
    for (let k = 0; k < 4; k++) {
      at[i * 4 + k] = Math.min(from - 1, Math.max(0, b - 1 + k));
      by[i * 4 + k] = w[k] / 6;
    }
  }
  return [at, by] as const;
}

/** Gaussian-like blur of an opaque picture. Safari has no canvas filter, so this shrinks, runs three box passes and
    grows back by hand: WebKit's own enlarging works in whole colour steps and leaves a faint grid on a soft sky. */
function blurred(src: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  const f = Math.max(1, radius / 3);
  const [c, x] = sheet(src.width / f, src.height / f);
  x.drawImage(src, 0, 0, c.width, c.height);
  const { width: w, height: h } = c;
  const a = Float32Array.from(x.getImageData(0, 0, w, h).data);
  const tmp = new Float32Array(Math.max(w, h) * 3);
  const r = 2;
  const pass = (n: number, count: number, at: (i: number, line: number) => number) => {
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < n; i++) {
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          for (let k = -r; k <= r; k++) sum += a[at(Math.min(n - 1, Math.max(0, i + k)), line) + ch];
          tmp[i * 3 + ch] = sum / (2 * r + 1);
        }
      }
      for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++) a[at(i, line) + ch] = tmp[i * 3 + ch];
    }
  };
  for (let i = 0; i < 3; i++) {
    pass(w, h, (x0, y0) => (y0 * w + x0) * 4);
    pass(h, w, (y0, x0) => (y0 * w + x0) * 4);
  }

  const { width: W, height: H } = src;
  const [ax, bx] = spline(w, W);
  const [ay, by] = spline(h, H);
  const wide = new Float32Array(W * h * 3);
  for (let y0 = 0, o = 0; y0 < h; y0++)
    for (let i = 0; i < W; i++)
      for (let ch = 0; ch < 3; ch++, o++)
        for (let k = i * 4; k < i * 4 + 4; k++) wide[o] += a[(y0 * w + ax[k]) * 4 + ch] * bx[k];
  const [out, o] = sheet(W, H);
  const im = o.createImageData(W, H);
  for (let y0 = 0, q = 0; y0 < H; y0++)
    for (let i = 0; i < W; i++, q += 4) {
      // less than one step of noise, so the slow gradient has no edges to see
      const grain = Math.random() - 0.5;
      for (let ch = 0; ch < 3; ch++) {
        let v = grain;
        for (let k = y0 * 4; k < y0 * 4 + 4; k++) v += wide[(ay[k] * W + i) * 3 + ch] * by[k];
        im.data[q + ch] = v;
      }
      im.data[q + 3] = 255;
    }
  o.putImageData(im, 0, 0);
  return out;
}

type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;
const css = (c: Rgb, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;
function average(src: HTMLCanvasElement): Rgb {
  const [, x] = sheet(8, 8);
  x.drawImage(src, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data;
  const s: Rgb = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let ch = 0; ch < 3; ch++) s[ch] += d[i + ch] / 64;
  return s;
}

/** Morning, for people who keep the plain look: a low sun behind thin haze. */
function dawn(w: number, h: number, mood: St): HTMLCanvasElement {
  const [c, x] = sheet(w, h);
  const g = x.createLinearGradient(0, 0, 0, h);
  const stops: [number, string][] = mood === 2
    ? [[0, '#79b8ff'], [0.42, '#bfe0ff'], [0.72, '#ffe6cf'], [1, '#ffd9b8']]
    : [[0, '#a6cbf5'], [0.42, '#d5e3f3'], [0.72, '#fbe4d4'], [1, '#ffd8bd']];
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  const glow = (cx: number, cy: number, r: number, inner: string, mid: string) => {
    const q = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    q.addColorStop(0, inner);
    q.addColorStop(0.35, mid);
    q.addColorStop(1, 'rgb(255 255 255 / 0)');
    x.fillStyle = q;
    x.fillRect(0, 0, w, h);
  };
  glow(w * 0.3, h * 0.56, w * 0.62, 'rgb(255 214 150 / 0.95)', 'rgb(255 214 170 / 0.45)');
  glow(w * 0.95, h * 0.2, w * 0.5, 'rgb(255 255 255 / 0.6)', 'rgb(255 255 255 / 0.22)');
  const r = w * 0.085;
  const s = x.createRadialGradient(w * 0.3, h * 0.5, r * 0.2, w * 0.3, h * 0.5, r);
  s.addColorStop(0, '#fffdf4');
  s.addColorStop(0.86, '#fff3cf');
  s.addColorStop(1, 'rgb(255 236 190 / 0)');
  x.fillStyle = s;
  x.beginPath();
  x.arc(w * 0.3, h * 0.5, r, 0, 7);
  x.fill();
  return c;
}

/** The chosen sky, cropped to fill w × h. */
async function skyOf(def: SkyDef, mood: St, w: number, h: number): Promise<HTMLCanvasElement> {
  if (!def.src) return dawn(w, h, mood);
  const im = await photo(def.src[mood === 2 ? 1 : 0]);
  const [c, x] = sheet(w, h);
  const k = Math.max(w / im.naturalWidth, h / im.naturalHeight) * def.zoom;
  const [iw, ih] = [im.naturalWidth * k, im.naturalHeight * k];
  x.drawImage(im, (w - iw) * def.at[0], (h - ih) * def.at[1], iw, ih);
  if (def.lift) {
    x.globalCompositeOperation = 'color-dodge';
    x.fillStyle = `rgb(150 170 180 / ${def.lift})`;
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'source-over';
  }
  return c;
}

/** The top of a sheet of paper: the sky, going out of focus as it comes down until it is the paper, with the doll hung from
    its edge unless there is no `face` for it. `x` is already clipped to the sheet and scaled by `scale`. */
async function drawSky(
  x: CanvasRenderingContext2D,
  def: SkyDef,
  weather: St,
  face: St | null,
  at: { x: number; y: number; w: number; h: number },
  { paper, shade, scale }: { paper: Rgb; shade: Rgb; scale: number },
) {
  const { x: X, y: Y, w: W, h: skyH } = at;
  const sharp = await skyOf(def, weather, W * Math.min(scale, 2), skyH * Math.min(scale, 2));
  x.drawImage(sharp, X, Y, W, skyH);
  // three depths of blur, each taking over where the last one stops being enough
  const small = await skyOf(def, weather, W, skyH);
  for (const [r, from, to] of [[7, 0.34, 0.56], [20, 0.48, 0.7], [54, 0.6, 0.84]]) {
    const layer = blurred(small, r);
    const lx = layer.getContext('2d')!;
    const g = lx.createLinearGradient(0, skyH * from, 0, skyH * to);
    g.addColorStop(0, 'rgb(0 0 0 / 0)');
    g.addColorStop(1, '#000');
    lx.globalCompositeOperation = 'destination-in';
    lx.fillStyle = g;
    lx.fillRect(0, 0, layer.width, layer.height);
    x.drawImage(layer, X, Y, W, skyH);
  }
  const melt = x.createLinearGradient(0, Y + skyH * 0.44, 0, Y + skyH);
  // an eased ramp; a straight one shows its two ends
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    melt.addColorStop(t, css(paper, t * t * (3 - 2 * t)));
  }
  x.fillStyle = melt;
  x.fillRect(X, Y + skyH * 0.44, W, skyH * 0.56 + 1);

  if (face == null) return;
  const doll = await dollImage(face, def.dark);
  const size = 216;
  const cord = Math.min(118, skyH * 0.2);
  x.save();
  x.translate(X + W * def.doll, Y);
  x.rotate((def.doll > 0.5 ? 1 : -1) * 0.055);
  x.strokeStyle = def.dark ? 'rgb(226 234 250 / 0.75)' : 'rgb(255 255 255 / 0.92)';
  x.lineWidth = 3;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(0, -20);
  x.lineTo(0, cord + 26);
  x.stroke();
  x.shadowColor = css(shade, def.dark ? 0.5 : 0.34);
  x.shadowBlur = 34 * scale;
  x.shadowOffsetY = 16 * scale;
  // WebKit cuts a picture's shadow at the picture's own edge, so it gets room to fall in
  const air = 100;
  const [roomy, y] = sheet((size + 2 * air) * scale, (size + 2 * air) * scale);
  y.drawImage(doll, air * scale, air * scale, size * scale, size * scale);
  x.drawImage(roomy, -size / 2 - air, cord - air, size + 2 * air, size + 2 * air);
  x.restore();
}

const tones = (tone: Rgb, dark: boolean) => ({
  paper: dark ? mix(tone, [20, 24, 38], 0.72) : mix([255, 255, 255], tone, 0.035),
  shade: dark ? ([2, 4, 14] as Rgb) : mix(tone, [18, 34, 70], 0.72),
  ink: dark ? '#f4f6fb' : '#1f2126',
  grey: dark ? css(mix([244, 246, 251], tone, 0.42)) : css(mix([96, 101, 112], tone, 0.12)),
});

/** The head of a long paper, white where it ends: the bare sky, and the same sky far out of focus as the air it hangs in. */
export interface HeadArt { sky: string; air: string }
const heads = new Map<string, Promise<HeadArt>>();
/** With `doll`, it is painted in, for paper that has nothing on it that could move. */
export function headOf(sky: SkyId, w: number, h: number, doll = false): Promise<HeadArt> {
  const key = `${sky} ${doll}`;
  let f = heads.get(key);
  if (!f) {
    f = (async () => {
      const def = SKIES.find((s) => s.id === sky) ?? SKIES[0];
      const far = await skyOf(def, 2, 540, 360);
      // the same sheet as a day's card, made smaller, so its softness and its doll keep their proportions
      const W = CARD_W - 2 * M, H = (W * h) / w, scale = (w * 3) / W;
      const [c, x] = sheet(W * scale, H * scale);
      x.scale(scale, scale);
      await drawSky(x, def, 2, doll ? 2 : null, { x: 0, y: 0, w: W, h: H }, { paper: [255, 255, 255], shade: tones(average(far), false).shade, scale });
      const jpeg = (cv: HTMLCanvasElement) => cv.toDataURL('image/jpeg', 0.9);
      return { sky: jpeg(c), air: jpeg(blurred(far, 30)) };
    })();
    f.catch(() => heads.delete(key));
    heads.set(key, f);
  }
  return f;
}

/* ---------- words ---------- */

type Kind = 'ours' | 'mine' | 'sticker' | 'space';
/** `br` ends the line after it. */
interface Atom { s: string; w: number; kind: Kind; thing: number; hold: boolean; br?: boolean }
/** `inset`: a line that carries on the thing above it, set in by this much. `above`: extra room over it. */
interface Line { atoms: Atom[]; w: number; inset: number; above: number }
const tall = (lines: Line[], em: number) => lines.reduce((n, l) => n + em * LEAD + l.above, 0);

const CLUSTER = /\s+|[A-Za-z0-9'’._\-/:@%+~#&$¥€£]+|./gu;
const CLOSES = /^[、，。；：）》」！？,.;:!?)”’]/;
const OPENS = /[（《「(“]$/;
/** Ems a thing may take and still be kept on one line. */
const SHORT = 12;

function atomsOf(pieces: Piece[], x: CanvasRenderingContext2D, em: number): Atom[] {
  const out: Atom[] = [];
  let thing = -1;
  const rows = pieces.some((p) => 's' in p && p.br);
  const words = (s: string, kind: Kind, id: number, whole: boolean, glued: boolean) => {
    const parts = s.match(CLUSTER) ?? [];
    parts.forEach((c, i) => {
      const blank = !c.trim();
      const before = parts[i - 1] ?? '';
      // our own words come in short phrases; they part at punctuation and spaces, never inside
      const inside = kind === 'ours' ? /\S/.test(before) && !blank && !CLOSES.test(before) : whole;
      const hold = CLOSES.test(c) || (i === 0 ? glued : inside) || OPENS.test(out.at(-1)?.s ?? '');
      out.push({ s: c, w: x.measureText(c).width, kind: blank && kind !== 'mine' ? 'space' : kind, thing: id, hold });
    });
  };
  // what is under way is marked with the highlighter, so it need not be spelled out
  for (const { s, p } of lay(pieces.filter((q) => !('s' in q && q.note)))) {
    if ('s' in p) {
      // a line of its own needs no mark to end it
      const said = p.br || (rows && s.length === 1) ? s.replace(/[；;：:。.]$/, '') : s;
      if (said) words(said, 'ours', -1, true, false);
      const last = out.at(-1);
      if (p.br && last) last.br = true;
      continue;
    }
    thing++;
    if (s.startsWith(' ')) out.push({ s: ' ', w: x.measureText(' ').width, kind: 'space', thing: -1, hold: true });
    const short = x.measureText(p.thing.text).width < SHORT * em;
    // a lead like “别忘了” goes to the next line together with what it leads into
    const lead = out.at(-1);
    const led = short && lead?.kind === 'ours' && !lead.br && !CLOSES.test(lead.s);
    // struck through, a thing is one plain line behind its sun
    const [before, after] = p.struck ? ['', p.thing.text] : cut(p.thing);
    if (before) {
      words(before, 'mine', thing, short, led);
      out.push({ s: '', w: em * 0.14, kind: 'sticker', thing: -1, hold: true });
    }
    out.push({ s: '', w: em * 1.3, kind: 'sticker', thing, hold: before ? short : led });
    words(after, 'mine', thing, short, true);
  }
  return out;
}

function wrap(atoms: Atom[], max: number, em: number): Line[] {
  const rows = atoms.some((a) => a.br);
  const lines: Line[] = [];
  let cur: Line = { atoms: [], w: 0, inset: 0, above: 0 };
  const flush = (ended = false) => {
    while (cur.atoms.length && !cur.atoms.at(-1)!.s.trim() && cur.atoms.at(-1)!.kind !== 'sticker') cur.w -= cur.atoms.pop()!.w;
    if (cur.atoms.length) {
      // a lead starts a new group, so it stands further off than one thing from the next
      if (rows && lines.length && !cur.inset) cur.above = em * (cur.atoms[0].kind === 'ours' ? 0.62 : 0.16);
      lines.push(cur);
    }
    const inset = rows && !ended ? em * 1.3 : 0;
    cur = { atoms: [], w: inset, inset, above: 0 };
  };
  const put = (a: Atom) => {
    if (!cur.atoms.length && a.kind !== 'sticker' && !a.s.trim()) return;
    cur.atoms.push(a);
    cur.w += a.w;
  };
  for (let i = 0; i < atoms.length; ) {
    let j = i + 1;
    while (j < atoms.length && atoms[j].hold) j++;
    const group = atoms.slice(i, j);
    const w = group.reduce((n, a) => n + a.w, 0);
    if (cur.w + w > max && cur.atoms.length) flush();
    if (cur.w + w <= max) group.forEach(put);
    else for (const a of group) {
      if (cur.w + a.w > max && cur.atoms.length && !CLOSES.test(a.s)) flush();
      put(a);
    }
    if (atoms[j - 1].br) flush(true);
    i = j;
  }
  flush();
  return lines;
}

/** Never leaves a word or two alone on the last line. */
function settle(atoms: Atom[], max: number, em: number): Line[] {
  const base = wrap(atoms, max, em);
  if (atoms.some((a) => a.br) || base.length < 2 || base.at(-1)!.w > em * 3.2) return base;
  for (let w = max - em * 0.5; w > max * 0.72; w -= em * 0.5) {
    const next = wrap(atoms, w, em);
    if (next.length > base.length) break;
    if (next.at(-1)!.w > em * 3.2) return next;
  }
  return base;
}

/* ---------- the card ---------- */

/** Largest type whose block still leaves the sky its share; the list ends where reading would suffer. */
const SIZES = [76, 68, 60, 54, 48, 43, 39];
const LEAD = 1.52;
/** Least height the sky keeps above the date. */
const SKY_MIN = 430;

export async function drawCard(spec: CardSpec, scale: number): Promise<HTMLCanvasElement> {
  const def = SKIES.find((s) => s.id === spec.sky) ?? SKIES[0];
  const { dark } = def;
  await hanReady();
  const [, probe] = sheet(4, 4);
  const inner = CARD_W - 2 * (M + PAD);
  const head = 150;
  const foot = 150;
  let em = SIZES[0];
  let lines: Line[] = [];
  for (em of SIZES) {
    probe.font = `600 ${em}px ${FONT}`;
    lines = settle(atomsOf(spec.pieces, probe, em), inner, em);
    if (tall(lines, em) <= CARD_H - 2 * M - SKY_MIN - head - foot) break;
  }
  const block = tall(lines, em);
  const H = Math.max(CARD_H, Math.round(2 * M + SKY_MIN + head + block + foot));
  const paperH = H - 2 * M;
  const bottom = H - M;
  const textTop = bottom - foot - block;
  const dateY = textTop - 44;

  const [canvas, x] = sheet(CARD_W * scale, H * scale);
  x.scale(scale, scale);

  // the room: the same sky, far out of focus
  const room = await skyOf(def, spec.mood, CARD_W / 2, H / 2);
  const tone = average(room);
  const soft = blurred(room, 66);
  x.drawImage(soft, 0, 0, CARD_W, H);
  x.fillStyle = dark ? css(mix(tone, [6, 9, 24], 0.6), 0.12) : css([255, 255, 255], 0.14);
  x.fillRect(0, 0, CARD_W, H);

  // the paper and its shadow
  const { paper, shade, ink, grey } = tones(tone, dark);
  const W = CARD_W - 2 * M;
  const outline = () => {
    x.beginPath();
    x.roundRect(M, M, W, paperH, R);
  };
  for (const [dy, blur, a] of dark ? [[4, 10, 0.3], [24, 50, 0.32], [70, 130, 0.42]] : [[3, 8, 0.1], [20, 44, 0.16], [64, 120, 0.3]]) {
    x.save();
    x.shadowColor = css(shade, a);
    x.shadowBlur = blur * scale;
    x.shadowOffsetY = dy * scale;
    x.fillStyle = css(paper);
    outline();
    x.fill();
    x.restore();
  }

  x.save();
  outline();
  x.clip();
  await drawSky(x, def, spec.mood, spec.mood, { x: M, y: M, w: W, h: Math.round(dateY - M + 40) }, { paper, shade, scale });
  x.restore();

  // a hair of light along the top edge, where paper catches it
  x.save();
  outline();
  x.clip();
  const rim = x.createLinearGradient(0, M, 0, M + 220);
  rim.addColorStop(0, dark ? 'rgb(255 255 255 / 0.28)' : 'rgb(255 255 255 / 0.75)');
  rim.addColorStop(1, 'rgb(255 255 255 / 0)');
  x.strokeStyle = rim;
  x.lineWidth = 3;
  outline();
  x.stroke();
  x.restore();

  const left = M + PAD;
  x.textBaseline = 'alphabetic';
  x.fillStyle = ink;
  x.font = `700 92px ${FONT}`;
  x.fillText(spec.date, left - 3, dateY);
  const dw = x.measureText(spec.date).width;
  x.fillStyle = grey;
  x.font = `500 36px ${FONT}`;
  x.fillText(spec.weekday, left + dw + 20, dateY);

  const ids = new Set<string>();
  const things = spec.pieces.flatMap((p) => ('thing' in p ? [p] : []));
  const mixed = things.some((t) => t.struck);
  const iconAt = (i: number) => (things[i].struck ? 'done' : (things[i].thing.icon ?? 'default'));
  things.forEach((_, i) => ids.add(iconAt(i)));
  const art = new Map(await Promise.all([...ids].map(async (id) => [id, await stickerImage(id, dark)] as const)));

  x.font = `600 ${em}px ${FONT}`;
  let top = textTop;
  for (const line of lines) {
    top += line.above;
    const base = top + em * 1.1;
    // marks first, so letters sit on them
    let px = left + line.inset;
    const runs: Array<{ thing: number; x0: number; x1: number }> = [];
    for (const a of line.atoms) {
      if (a.kind === 'mine') {
        const last = runs.at(-1);
        if (last?.thing === a.thing) last.x1 = px + a.w;
        else runs.push({ thing: a.thing, x0: px, x1: px + a.w });
      }
      px += a.w;
    }
    for (const r of runs) {
      if (things[r.thing].thing.st !== 1) continue;
      x.fillStyle = dark ? 'rgb(255 205 92 / 0.34)' : 'rgb(255 205 82 / 0.62)';
      x.beginPath();
      x.roundRect(r.x0 - 4, base - em * 0.24, r.x1 - r.x0 + 8, em * 0.36, em * 0.1);
      x.fill();
    }
    px = left + line.inset;
    for (const a of line.atoms) {
      if (a.kind === 'sticker') {
        if (a.thing < 0) { px += a.w; continue; }
        const id = iconAt(a.thing);
        const s = em * 1.16;
        x.save();
        x.translate(px + em * 0.6, base - em * 0.36);
        x.rotate((lean(id) * Math.PI) / 180);
        x.shadowColor = dark ? 'rgb(0 0 0 / 0.4)' : 'rgb(20 26 40 / 0.24)';
        x.shadowBlur = em * 0.08 * scale;
        x.shadowOffsetY = em * 0.05 * scale;
        x.drawImage(art.get(id)!, -s / 2, -s / 2, s, s);
        x.restore();
      } else {
        const done = a.kind === 'mine' && mixed && things[a.thing].struck;
        x.fillStyle = a.kind === 'mine' && !done ? ink : grey;
        x.fillText(a.s, px, base);
      }
      px += a.w;
    }
    for (const r of runs) {
      if (!things[r.thing].struck) continue;
      x.fillStyle = grey;
      x.beginPath();
      x.roundRect(r.x0, base - em * 0.39, r.x1 - r.x0, em * 0.07, em * 0.035);
      x.fill();
    }
    top += em * LEAD;
  }

  const mark = await markImage(grey);
  x.globalAlpha = 0.85;
  x.drawImage(mark, left - 2, bottom - 82, 104, (104 * 100) / 312);
  x.globalAlpha = 1;
  return canvas;
}

export const pngOf = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Image failed to render'))), 'image/png'));
