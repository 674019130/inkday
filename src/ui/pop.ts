/* What every popover that lives in #win shares: where it sits, and what makes it go away. */
import { useEffect, useRef, type RefObject } from 'react';
import { $ } from './fx';

type Anchor = RefObject<HTMLElement | null>;

/** Puts `el` under `btn`, or above it when there is no room below, and points its origin at the button. */
export function placePop(el: HTMLElement, btn: HTMLElement, gap: number, wantLeft: (r: DOMRect) => number) {
  const win = $('#win');
  if (!win) return;
  const w = win.getBoundingClientRect(), r = btn.getBoundingClientRect();
  const left = Math.max(w.left + 12, Math.min(wantLeft(r), w.right - el.offsetWidth - 12));
  const below = r.bottom + gap + el.offsetHeight <= w.bottom - 12;
  const rawTop = below ? r.bottom - w.top + gap : r.top - w.top - gap - el.offsetHeight;
  el.style.left = `${left - w.left}px`;
  el.style.top = `${Math.max(12, Math.min(rawTop, w.height - el.offsetHeight - 12))}px`;
  el.style.setProperty('--ox', `${Math.min(el.offsetWidth - 16, Math.max(16, r.left + r.width / 2 - left))}px`);
  el.classList.toggle('flip', !below);
}

/** While open: takes the focus, and leaves on a press outside, a scroll of the page or a resize. */
export function useAway(open: boolean, pop: Anchor, anchor: Anchor, dismiss: () => void) {
  const latest = useRef(dismiss);
  useEffect(() => { latest.current = dismiss; });
  useEffect(() => {
    if (!open) return;
    $('#tip')?.classList.remove('on');
    pop.current?.focus({ preventScroll: true });
    const press = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && !pop.current?.contains(t) && !anchor.current?.contains(t)) latest.current();
    };
    const move = () => latest.current();
    const scroller = $('#scroller');
    document.addEventListener('pointerdown', press, true);
    scroller?.addEventListener('scroll', move, { passive: true });
    window.addEventListener('resize', move);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      scroller?.removeEventListener('scroll', move);
      window.removeEventListener('resize', move);
    };
  }, [open, pop, anchor]);
}

const FOCUS = 'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside a sheet. Every step is taken here: left to itself WebKit skips buttons and lands on
    the next text field, which is in the page underneath. */
export function useTrap(ref: Anchor) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = ref.current, at = document.activeElement as HTMLElement | null;
      if (e.key !== 'Tab' || !el) return;
      // a menu opened from the sheet lives beside it in #win and answers for itself
      if (at?.closest('.pop') && !el.contains(at)) return;
      e.preventDefault();
      e.stopPropagation();
      const xs = [...el.querySelectorAll<HTMLElement>(FOCUS)].filter(x => !x.matches(':disabled') && x.getClientRects().length);
      if (!xs.length) return;
      const i = at ? xs.indexOf(at) : -1;
      xs[i < 0 ? (e.shiftKey ? xs.length - 1 : 0) : (i + (e.shiftKey ? xs.length - 1 : 1)) % xs.length].focus();
    };
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, [ref]);
}
