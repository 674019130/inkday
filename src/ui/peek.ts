/* The window keeps quiet until it is wanted. The sidebar waits past the left edge and slides over the page when the
   pointer or the keyboard goes there, and a page may keep things back until the pointer moves ([data-awake]). */
import { useEffect } from 'react';
import { S, emit, saveSettings } from '../app/store';

/** Close enough to the edge to be asking for the sidebar, and how long before that is not just passing by. */
const EDGE = 8, DWELL = 60;
/** Below the traffic lights, which are reached along the same edge. */
const TOP = 52;
/** Where the pointer has left the sidebar, and how long it may be gone before the sidebar follows. */
const AWAY = 268, LINGER = 160, OUTSIDE = 420;

const show = (on: boolean) => { if (!!S.ui.peek !== on) { S.ui.peek = on; emit(); } };

/** Keeps the sidebar open for good, or lets it go. */
export function pin() {
  S.ui.sidebar = !S.ui.sidebar;
  S.ui.peek = false;
  saveSettings({ side: S.ui.sidebar });
}

export function usePeek() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined, want: boolean | null = null;
    const plan = (on: boolean | null, ms: number) => {
      if (on === want) return;
      want = on;
      clearTimeout(t);
      if (on !== null) t = setTimeout(() => { want = null; show(on); }, ms);
    };
    const bar = () => document.getElementById('sidebar');
    const held = () => !!bar()?.querySelector(':focus-visible');
    const move = (e: PointerEvent) => {
      if (S.ui.sidebar || S.ui.rest || e.pointerType === 'touch') return plan(null, 0);
      if (S.ui.peek) plan(e.clientX > AWAY && !held() ? false : null, LINGER);
      else plan(e.clientX <= EDGE && e.clientY > TOP && !e.buttons && !S.ui.overlay ? true : null, DWELL);
    };
    const out = () => plan(S.ui.peek && !held() ? false : null, OUTSIDE);
    const focus = (e: FocusEvent) => {
      if (S.ui.sidebar) return;
      const inside = !!bar()?.contains(e.target as Node);
      if (inside && (e.target as Element).matches(':focus-visible')) show(true);
      else if (!inside && S.ui.peek) plan(false, LINGER);
    };
    document.addEventListener('pointermove', move);
    document.documentElement.addEventListener('pointerleave', out);
    document.addEventListener('focusin', focus);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', out);
      document.removeEventListener('focusin', focus);
    };
  }, []);
}

const AWAKE = 2500;
export function useAwake() {
  useEffect(() => {
    const root = document.documentElement;
    let t: ReturnType<typeof setTimeout> | undefined, x = -1, y = -1;
    const move = (e: PointerEvent) => {
      // the page moving under a still pointer also reports a move
      if (e.clientX === x && e.clientY === y) return;
      [x, y] = [e.clientX, e.clientY];
      if (!('awake' in root.dataset)) root.dataset.awake = '';
      clearTimeout(t);
      t = setTimeout(() => { delete root.dataset.awake; }, AWAKE);
    };
    document.addEventListener('pointermove', move);
    return () => { clearTimeout(t); document.removeEventListener('pointermove', move); };
  }, []);
}
