/* Left alone for a while, the window puts its tools away and tells the day in one sentence under the open view. Anything
   the reader does brings everything back as it was: the pages stay mounted underneath, focus and scroll included. Only a
   day that was a list comes back as a sentence. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmtMonthDay, fmtWeekday } from '../core/dates';
import { S, L, emit, useApp } from '../app/store';
import { $$, reduced } from './fx';
import { cx } from './bits';
import { Stream } from './Stream';

const IDLE = Number(new URLSearchParams(location.search).get('idle')) * 1000 || 120_000;
/** How long to wait before asking again when it was not a good moment. */
const AGAIN = Math.min(IDLE, 15_000);
/** A hand resting on the mouse moves it by less than this. */
const STILL = 3;
/** Asked for by hand, the hand still has to leave the mouse. */
const SETTLE = 1200;
/** The pages fade back in: styles/rest.css. */
const BACK = 320;
/** The pages are gone from sight: styles/rest.css. */
const GONE = 1300;

/** Something is open on top that has to be dealt with first. */
const covered = () => !!S.ui.overlay || !!document.querySelector('.ink-lock, .ink-sheet');
/** Words somebody was in the middle of. Notes are saved as they are typed, so they can wait. */
const midway = () => !!S.ui.editing || !!document.querySelector('.pop')
  || $$<HTMLElement>('#page :is(.t-ed, textarea, input:not([type]), input[type="text"])').some(e => ('value' in e ? String(e.value) : e.textContent ?? '').trim() && e.contains(document.activeElement));

let settled = 0;
export function startRest() {
  if (S.ui.rest || covered()) return;
  settled = performance.now() + SETTLE;
  S.ui.rest = true;
  S.ui.peek = false;
  emit();
}
/** The day is a list only while somebody is working on it. */
function retell() {
  if (!S.ui.list) return;
  S.ui.list = false;
  emit();
}
function wake() {
  if (!S.ui.rest) return;
  S.ui.rest = false;
  emit();
}

function useIdle() {
  useEffect(() => {
    let last = performance.now(), x = -99, y = -99, t: ReturnType<typeof setTimeout>;
    const look = () => {
      const left = IDLE - (performance.now() - last);
      if (left > 0) return arm(left);
      if (S.settings.rest !== false && !covered() && !midway()) {
        if (document.hidden) retell();
        else { startRest(); settled = 0; }
      }
      arm(AGAIN);
    };
    const arm = (ms: number) => { clearTimeout(t); t = setTimeout(look, ms); };
    const busy = () => { last = performance.now(); wake(); };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) <= STILL) return;
      [x, y] = [e.clientX, e.clientY];
      last = performance.now();
      if (last > settled) wake();
    };
    const key = (e: KeyboardEvent) => {
      // the key that wakes the window does nothing else; keys meant for a sheet above it still arrive
      if (S.ui.rest && !covered()) { e.preventDefault(); e.stopImmediatePropagation(); }
      busy();
    };
    const seen = () => { if (!document.hidden) last = performance.now(); };
    const on = { capture: true, passive: true } as const;
    addEventListener('pointermove', move, on);
    addEventListener('pointerdown', busy, on);
    addEventListener('wheel', busy, on);
    addEventListener('touchstart', busy, on);
    addEventListener('keydown', key, true);
    addEventListener('focus', busy);
    document.addEventListener('visibilitychange', seen);
    arm(IDLE);
    return () => {
      clearTimeout(t);
      removeEventListener('pointermove', move, on);
      removeEventListener('pointerdown', busy, on);
      removeEventListener('wheel', busy, on);
      removeEventListener('touchstart', busy, on);
      removeEventListener('keydown', key, true);
      removeEventListener('focus', busy);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
}

/** Sets the sentence as large as the window has room for under the view, and higher up when there is a lot of it. */
function fit(el: HTMLElement) {
  const W = innerWidth, H = innerHeight, floor = H - Math.max(36, H * 0.07);
  const start = S.settings.pal === 'base' ? 0.36 : 0.48;
  let size = Math.min(42, Math.max(28, W * 0.0292)) * (el.querySelector('.stream.rows') ? 0.8 : 1);
  const set = () => { el.style.setProperty('--told', `${size}px`); return el.offsetHeight; };
  let h = set();
  while (size > 18 && H * 0.36 + h > floor) { size -= 1; h = set(); }
  el.style.top = `${Math.max(H * 0.1, Math.min(H * start, floor - h))}px`;
}

export function Rest() {
  const s = useApp();
  const { today, vault, ui: { rest: on, nav }, settings: { lang, pal, beside } } = s;
  const box = useRef<HTMLDivElement>(null);
  const [was, setWas] = useState(on), [leaving, setLeaving] = useState(false);
  useIdle();
  if (on !== was) { setWas(on); setLeaving(!on); }

  useEffect(() => {
    if (!leaving) return;
    const root = document.documentElement;
    root.dataset.waking = '';
    const done = () => { delete root.dataset.waking; setLeaving(false); };
    const t = setTimeout(done, reduced() ? 0 : BACK);
    return () => { clearTimeout(t); delete root.dataset.waking; };
  }, [leaving]);

  useEffect(() => {
    if (!on) return;
    const t = setTimeout(retell, GONE);
    return () => clearTimeout(t);
  }, [on]);

  // a reminder, the palette or a sheet can ask for a page while nobody is touching anything
  const at = useRef(nav);
  useEffect(() => { if (at.current !== nav) { at.current = nav; wake(); } }, [nav]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    fit(el);
    const again = () => fit(el);
    // where the pauses fall is worked out a moment later and can turn the sentence into lines
    const ro = new ResizeObserver(again);
    ro.observe(el);
    addEventListener('resize', again);
    return () => { ro.disconnect(); removeEventListener('resize', again); };
  }, [on, lang, pal]);

  if (!on && !leaving) return null;
  const d = vault.days[today], day = fmtMonthDay(today, lang), week = fmtWeekday(today, lang);
  const some = [...d?.first ?? [], ...d?.second ?? []].some(t => !t.forwarded);
  return (
    <div className={cx('rest', leaving && 'out', beside && 'beside')} aria-hidden="true">
      <div className="rest-in" ref={box} inert>
        <span>{L(`${day}，${week}`, `${week}, ${day}`)}</span>
        {some ? <Stream date={today} /> : <p className="stream">{L('今天最要紧的是什么？', 'What matters most today?')}</p>}
      </div>
    </div>
  );
}
