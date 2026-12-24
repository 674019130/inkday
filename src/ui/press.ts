/* A press counts for what it began on. Two things could take it away before the button came up: a line that closes as it
   loses the caret moves the page from under the pointer, and a page turning over (ui/motion.ts) covers everything while
   it runs. Either way the click went nowhere and had to be made twice. */
import { skipTurn } from './motion';

/** Moved further than this, it was a drag. */
const NEAR = 4;
const pressable = (n: EventTarget | null) => (n instanceof Element ? n.closest<HTMLElement>('button:enabled, summary, a, [role="button"]') : null);

export function keepPresses() {
  let from: { el: HTMLElement | null; covered: boolean; x: number; y: number; landed: boolean } | null = null;
  addEventListener('pointerdown', e => {
    if (e.button || e.ctrlKey || !e.isPrimary) { from = null; return; }
    const covered = skipTurn();
    from = { el: covered ? null : pressable(e.target), covered, x: e.clientX, y: e.clientY, landed: false };
  }, true);
  addEventListener('pointercancel', () => { from = null; }, true);
  addEventListener('click', e => { if (from?.el?.contains(e.target as Node)) from.landed = true; }, true);
  addEventListener('pointerup', e => {
    const p = from;
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > NEAR) return;
    // the click, if there is one, comes right after this
    setTimeout(() => {
      if (from === p) from = null;
      if (p.landed) return;
      const el = p.covered ? pressable(document.elementFromPoint(p.x, p.y)) : p.el;
      if (el?.isConnected) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: p.x, clientY: p.y, altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
    });
  }, true);
}
