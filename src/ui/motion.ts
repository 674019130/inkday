/* Changes that redraw the whole page crossfade instead of cutting over in one frame: moving to
   another page or day, a day going from blank to its first thing and back, and a sentence giving
   way to a list because one of its things is being written in. The page area is
   captured as one view-transition image; the sidebar and the rest of the window update at once. */
import { flushSync } from 'react-dom';
import { S, asList, blankDay, onDeliver } from '../app/store';

const shape = () => `${S.ready}|${S.ui.nav}|${S.ready && S.ui.view === 'today' && `${blankDay(S.ui.day)} ${asList()}`}`;

let turning: ViewTransition | null = null;
/** Finishes the page turning over, if one is; true when it was. While it runs its pictures lie over the page and take every press. */
export function skipTurn() {
  turning?.skipTransition();
  return !!turning;
}

let bare = false;
/** For a redraw that moves its own things about (ui/move.ts). */
export function inPlace(redraw: () => void) {
  bare = true;
  try { redraw(); } finally { bare = false; }
}

export function pageMotion() {
  let last = shape();
  // between starting a transition and its redraw, other changes wait for that redraw, so the
  // "before" picture is not taken of the new page
  let pending = false;
  onDeliver(notify => {
    if (pending) { last = shape(); return; }
    if (bare) { last = shape(); return notify(); }
    const now = shape(), [wasReady, nav] = last.split('|');
    if (now === last) return notify();
    last = now;
    const root = document.documentElement;
    if (wasReady !== 'true' || !S.ready || S.ui.rest || !document.startViewTransition || root.classList.contains('vt-page')
      || matchMedia('(prefers-reduced-motion: reduce)').matches) return notify();
    const kind = nav === String(S.ui.nav) ? 'vt-fill' : S.ui.dir > 0 ? 'vt-next' : S.ui.dir < 0 ? 'vt-prev' : 'vt-view';
    // scrolled away, the date would come sailing in from above
    const top = kind === 'vt-view' || document.querySelector('.scroller')?.scrollTop ? '' : 'vt-top';
    root.classList.add('vt-page', kind, ...(top ? [top] : []));
    pending = true;
    const vt = document.startViewTransition(() => { pending = false; flushSync(notify); });
    turning = vt;
    void vt.finished.finally(() => { root.classList.remove('vt-page', kind, 'vt-top'); if (turning === vt) turning = null; });
  });
}
