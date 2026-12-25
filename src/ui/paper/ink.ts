/* What the paper needs before it can be shown: a picture for every thing, the photos kept with the notes, formulas, and the
   light each day was written under. */
import type { Lang, Task } from '../../core/model';
import { tokenize } from '../../core/inline';
import { moodOf, spoken, thingText, withStops, type Thing } from '../../core/sentence';
import { tidy, type PaperDay } from '../../core/stretch';
import { seenOn, type Weather } from '../../core/windows';
import { S, personOf } from '../../app/store';
import { lex } from '../../app/actions';
import { iconsFor } from '../../app/organize';
import { windows } from '../../app/windows';
import { attachment } from '../editor/attachment';
import { loadKatex } from '../math';
import { drop } from '../sky';
import { WIDE, type Ink, type Picture } from './Paper';

/** Each weather at noon and at midnight, thinned to a wash of water colour. Days when everything got done are lit by the sun
    instead, high or low. */
const LIGHT: Record<Weather, [string, string]> = { summer: ['#9fd8ff', '#bdbbff'], storm: ['#ffdcb0', '#c3cbe4'],
  shade: ['#ffe6bd', '#c2cde6'], lake: ['#c8e6de', '#b7d3d2'], snow: ['#dce2f6', '#b6c5ea'] };
const SUN: [string, string] = ['#ffeb9a', '#ffcfae'];
export const PAPER = '#fff';
export function lightOn(d: PaperDay): string {
  const all = [...d.top, ...d.rest].map((t) => t.task);
  const clear = moodOf(all) === 2;
  if (d.date > S.today && !clear) return PAPER;
  const [weather, night] = seenOn(windows(), d.date), [noon, late] = clear ? SUN : LIGHT[weather];
  return `color-mix(in oklab, ${noon}, ${late} ${Math.round(night * 100)}%)`;
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => ok(im);
  im.onerror = () => no(new Error(`Picture failed to load: ${src.slice(0, 80)}`));
  im.src = src;
});

/** Three times the size it can take on a page is as sharp as any printer asks for. */
const MOST = WIDE * 3;
const shots = new Map<string, Promise<Picture | null>>();
function shotOf(file: string): Promise<Picture | null> {
  const src = S.backend?.fileUrl(file) ?? '';
  let p = shots.get(src);
  if (!p) {
    p = loadImage(src).then((im) => {
      const k = Math.min(1, MOST / im.naturalWidth, MOST / im.naturalHeight);
      const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
      [cv.width, cv.height] = [Math.max(1, Math.round(im.naturalWidth * k)), Math.max(1, Math.round(im.naturalHeight * k))];
      c.fillStyle = '#fff';
      c.fillRect(0, 0, cv.width, cv.height);
      c.drawImage(im, 0, 0, cv.width, cv.height);
      const pic = { src: cv.toDataURL('image/jpeg', 0.86), w: im.naturalWidth / 2, h: im.naturalHeight / 2 };
      drop(cv);
      return pic;
    }).catch((e) => { console.warn('paper', e); return null; });
    shots.set(src, p);
  }
  return p;
}

const PICTURE = /\]\((\.\.\/attachments\/[a-f0-9-]+\.(?:png|jpe?g|gif|webp))\)/g;

const nameOf = (t: { v: string; id: string | null }) => personOf(t.id ?? t.v)?.name ?? t.v;

/** What was to be done on `days`, said the way a sentence says it, each with its picture. */
export async function thingsFor(days: PaperDay[], lang: Lang): Promise<Map<string, Thing[]>> {
  const names = lex();
  const flat = days.flatMap((d) => {
    const say = (t: Task) => thingText(tokenize(tidy(t.text), names, { today: d.date }), nameOf, spoken([t.text], lang));
    const of = (top: boolean) => ({ task, subs }: PaperDay['top'][number]) => ({ date: d.date, top, task, text: say(task) || subs.map(say).filter(Boolean).join(lang === 'zh' ? '、' : ', ') });
    return [...d.top.map(of(true)), ...d.rest.map(of(false))];
  });
  const picks = await iconsFor(flat.map((f) => f.text));
  const said = new Map<string, Thing[]>();
  flat.forEach(({ date, top, task, text }, i) => {
    const { icon, stops, at } = picks[i];
    said.set(date, [...(said.get(date) ?? []), { id: task.id, st: task.st, top, icon, ...withStops(text, stops, at) }]);
  });
  return said;
}

/** Everything written on `days`, ready to be set. What was looked up once is remembered, so asking again costs little. */
export async function inkFor(days: PaperDay[], lang: Lang): Promise<Ink> {
  const text = days.map((d) => `${d.notes}\n${d.extra.map((x) => x.body).join('\n')}`).join('\n');
  const files = [...new Set([...text.matchAll(PICTURE)].flatMap((m) => attachment(m[1]) ?? []))];
  const [said, pictures, katex] = await Promise.all([
    thingsFor(days, lang),
    Promise.all(files.map(async (f) => [f, await shotOf(f)] as const)),
    text.includes('$') ? loadKatex() : null,
    document.fonts.load('400 10px "Inkday Song"', '雨'), document.fonts.load('600 10px "Inkday Song"', '雨'),
    ...[400, 500, 600].map((w) => document.fonts.load(`${w} 10px "Inkday Han"`, '雨')),
  ]);
  const pic = new Map(pictures);
  return {
    lang, today: S.today, names: lex(), nameOf,
    things: (date) => said.get(date) ?? [],
    picture: (f) => pic.get(f) ?? undefined,
    // its own wrapper is styled by a sheet the printed pages do not carry
    tex: (src, display) => {
      try { return katex!.renderToString(src, { displayMode: display, throwOnError: false, output: 'mathml' }).replace(/^<span class="katex[^>]*>(?=<math)|(?<=<\/math>)<\/span>$/g, ''); }
      catch { return ''; }
    },
  };
}
