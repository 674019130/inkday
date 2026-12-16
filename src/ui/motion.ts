/* Changes that redraw the whole page crossfade instead of cutting over in one frame: moving to
   another page or day, and a day going from blank to its first thing and back. The page area is
   captured as one view-transition image; the sidebar and the rest of the window update at once. */
import { flushSync } from 'react-dom';
import { S, blankDay, onDeliver } from '../app/store';

const shape = () => `${S.ready}|${S.ui.nav}|${S.ready && S.ui.view === 'today' && blankDay(S.ui.day)}`;

export function pageMotion() {
  let last = shape();
  // between starting a transition and its redraw, other changes wait for that redraw, so the
  // "before" picture is not taken of the new page
  let pending = false;
  onDeliver(notify => {
    if (pending) { last = shape(); return; }
    const now = shape(), [wasReady, nav] = last.split('|');
    if (now === last) return notify();
    last = now;
    const root = document.documentElement;
    if (wasReady !== 'true' || !S.ready || !document.startViewTransition || root.classList.contains('vt-page')
      || matchMedia('(prefers-reduced-motion: reduce)').matches) return notify();
    const kind = nav === String(S.ui.nav) ? 'vt-fill' : S.ui.dir > 0 ? 'vt-next' : S.ui.dir < 0 ? 'vt-prev' : 'vt-view';
    root.classList.add('vt-page', kind);
    pending = true;
    const vt = document.startViewTransition(() => { pending = false; flushSync(notify); });
    void vt.finished.finally(() => root.classList.remove('vt-page', kind));
  });
}
