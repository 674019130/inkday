import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { S, useApp, type Pal } from '../app/store';
import { noteWindow, windows } from '../app/windows';
import { drop, flaresOf, keyOf, lately, outlookOf, viewOf, type Outlook, type View } from './sky';
import { reduced, wait } from './fx';
import { Rain } from './Rain';

export interface Sky { pal: Pal; night: number }

/* The photo follows the look on screen, not the setting: when the look changes as a scene
   (ui/scene.ts), the old sky must still be there while the old look is captured. */
let shown: Sky | null = null;
const watchers = new Set<() => void>();
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
export function showSky(sky: Sky) { shown = sky; watchers.forEach(f => f()); }
const FIRST: Sky = { pal: 'base', night: 0 };
export const useSky = () => useSyncExternalStore(watch, () => shown ?? FIRST);

/** The day the window looks out on: the one being read, or today from every other page. */
const dateOf = () => (S.ui.view === 'today' && !S.ui.rest ? S.ui.day : S.today);
function outlook({ pal, night }: Sky): Outlook | null {
  if (pal === 'base') return null;
  return outlookOf(S.vault.days[dateOf()], pal, night);
}
const allDone = (date: string) => {
  const d = S.vault.days[date], tasks = d ? [...d.first, ...d.second].filter(t => !t.forwarded) : [];
  return tasks.length > 0 && tasks.every(t => t.st === 2);
};

/** Paints a sky ahead of the switch to it, so the new look is never captured with an empty window. */
let ready: View | null = null;
export async function warmSky(sky: Sky) {
  const o = outlook(sky);
  if (o) ready = await viewOf(o);
}

/** How far down the page its veil keeps thickening: the last stop of .veil b in styles/shell.css. */
const veilH = () => Math.max(520, innerHeight * 0.6);

/** Moves the page's veil with the page. */
export function syncVeil(veil: HTMLElement | null = document.querySelector<HTMLElement>('.veil b')) {
  const y = document.getElementById('scroller')?.scrollTop ?? 0;
  if (veil) veil.style.translate = `0 ${-Math.min(veilH(), Math.max(0, y))}px`;
}

const EASE = 'cubic-bezier(0.2, 0, 0, 1)';
/** Lays a new picture over the ones there and clears them away once it is fully in. */
function lay(host: HTMLElement, cv: HTMLCanvasElement, ms: number) {
  const under = [...host.querySelectorAll('canvas')];
  const settle = () => under.forEach(c => { c.remove(); drop(c); });
  host.append(cv);
  if (!ms) return settle();
  cv.animate({ opacity: [0, 1] }, { duration: ms, easing: EASE }).finished.then(settle, settle);
}

/** The lights answer a moment after the hand does, so the eye has let go of the mark; painting waits as well, since a
    full picture takes a frame or two and would hold up what is moving on the page. */
const ANSWER_MS = 150;
/** Lights that have just come on flare and settle, from the left when it is all of them. */
async function flare(host: HTMLElement | null, o: Outlook, which: number[]) {
  const cvs = await flaresOf(o, which);
  if (!host) return cvs.forEach(drop);
  const step = Math.min(130, 640 / cvs.length);
  cvs.forEach((cv, i) => {
    host.append(cv);
    const gone = () => { cv.remove(); drop(cv); };
    cv.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' }, { opacity: 0 }], { duration: 1500, delay: i * step, fill: 'backwards' }).finished.then(gone, gone);
  });
}

/** Notes the view whenever today is written in, for the calendar of days. */
function useNoted({ pal, night }: Sky) {
  const { today, vault: { days: { [today]: d } } } = S;
  const words = d && (d.first.length || d.second.length || d.notes.trim()) ? JSON.stringify([d.first, d.second, d.notes]) : '';
  const was = useRef<string>(undefined);
  useEffect(() => {
    const written = was.current !== undefined && was.current !== words;
    was.current = words;
    if (pal !== 'base' && words && (written || !windows()[today])) noteWindow(today, [pal, night]);
  }, [words, pal, night, today]);
}

/** The weather fills the window. The upper part shows the photo itself; everywhere else the same view continues as a
    small copy blurred beforehand, so nothing is blurred live while it moves. */
export function Backdrop() {
  const s = useApp();
  const sky = useSky();
  const soft = useRef<HTMLDivElement>(null), sharp = useRef<HTMLDivElement>(null), glow = useRef<HTMLDivElement>(null);
  const before = useRef<{ o: Outlook | null; key: string; date: string; over: boolean }>(undefined);
  const now = outlook(sky), key = now ? keyOf(now) : '', date = dateOf(), over = allDone(date);
  useNoted(sky);
  const latest = useRef({ o: now, date });
  useLayoutEffect(() => { latest.current = { o: now, date }; });

  useLayoutEffect(() => {
    const { o, date } = latest.current;
    if (!o) return;
    let off = false;
    // only what came on in front of the reader flares, not what another day already had lit
    const was = before.current, fresh = was?.o && was.date === date && !reduced() ? lately(was.o, o) : [];
    const put = (v: View, ms: number) => {
      if (!soft.current || !sharp.current) return;
      lay(soft.current, v.soft, ms);
      lay(sharp.current, v.sharp, ms);
    };
    if (ready?.key === key) put(ready, 0);
    else {
      const first = !sharp.current?.firstChild;
      const draw = () => { if (!off) viewOf(o).then(v => { if (!off) put(v, first ? 320 : reduced() ? 0 : fresh.length ? 900 : 1400); }, e => console.warn('sky', e)); };
      if (!first && fresh.length) void wait(ANSWER_MS).then(() => { flare(glow.current, o, fresh).catch(() => undefined); draw(); });
      else draw();
    }
    ready = null;
    return () => { off = true; };
  }, [key]);

  // the lights go by the priorities; when the rest of the day is finished after them, they all answer once more
  useEffect(() => {
    const was = before.current, { o } = latest.current;
    before.current = { o, key, date, over };
    if (!over || !o || was?.date !== date || was.over || was.key !== key || reduced()) return;
    const t = setTimeout(() => flare(glow.current, o, o.lit.map((_, i) => i)).catch(() => undefined), ANSWER_MS + 200);
    return () => clearTimeout(t);
  }, [date, over, key]);

  if (!now) return null;
  const left = now.lit.length ? 1 - now.lit.reduce((a, b) => a + (b === 1 ? 1 : 0), 0) / now.lit.length : 1;
  const falls = (sky.pal === 'storm' || sky.pal === 'snow') && (s.ui.view === 'today' || s.ui.rest);
  return <>
    <div className="backdrop" aria-hidden>
      <div className="bd-soft" ref={soft} />
      <div className="bd-sharp" ref={sharp} />
      <div className="bd-flare" ref={glow} />
      {falls && <div className="bd-rain"><Rain key={sky.pal} amount={left} snow={sky.pal === 'snow'} /></div>}
    </div>
    <div className="veil" aria-hidden><i /><i><b ref={syncVeil} /></i></div>
  </>;
}
