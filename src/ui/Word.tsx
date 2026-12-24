/* A word inside a sentence that opens what can be changed about it. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx, Icon } from './bits';
import { $, $$, OUT_MS, reduced } from './fx';
import type { IconName } from './icons';
import { placePop, useAway } from './pop';

export function Word({ children, label, className, pop }: {
  children: ReactNode;
  /** What pressing the word lets you do, for those who only hear it. */
  label: string;
  className?: string;
  pop: (close: () => void) => ReactNode;
}) {
  const btn = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const close = (back = false) => {
    if (!open || closing) return;
    const done = () => {
      setClosing(false);
      setOpen(false);
      if (back) btn.current?.focus({ preventScroll: true });
    };
    if (reduced()) { done(); return; }
    setClosing(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(done, OUT_MS);
  };
  const show = () => { clearTimeout(timer.current); setClosing(false); setOpen(true); };

  const press = () => { if (open) close(true); else show(); };

  useEffect(() => () => clearTimeout(timer.current), []);
  useAway(open, box, btn, () => close());
  useLayoutEffect(() => {
    const el = box.current, at = btn.current;
    if (!open || !el || !at) return;
    const place = () => placePop(el, at, 8, r => r.left - 8);
    place();
    // what it holds can grow while it is open, and it may be standing above the word
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [open]);
  useEffect(() => { if (open) box.current?.querySelector('input')?.focus({ preventScroll: true }); }, [open]);

  const win = open ? $('#win') : null;
  return (
    <>
      {/* a real button is one unbreakable box, and the sentence could not run over its line */}
      <span ref={btn} role="button" tabIndex={0} className={cx('g-w', open && !closing && 'is-open', className)} aria-label={label} aria-haspopup="dialog" aria-expanded={open}
        onClick={press} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(); } }}>{children}</span>
      {win && createPortal(
        <div ref={box} tabIndex={-1} role="dialog" aria-label={label} className={cx('pop sel g-pop', closing && 'out')}
          onKeyDown={e => {
            // the page's own keys must not act underneath
            if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (e.key === 'Escape') { e.preventDefault(); close(true); } else if (step) {
              const all = $$('.opt', e.currentTarget), i = all.indexOf(document.activeElement as HTMLElement);
              if (!all.length) return;
              e.preventDefault();
              all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length].focus();
            }
          }}>
          {pop(() => close(true))}
        </div>,
        win,
      )}
    </>
  );
}

export function Opt({ icon, on, kbd, children, onPick }: { icon: IconName; on?: boolean; kbd?: string; children: ReactNode; onPick: () => void }) {
  return (
    <button type="button" className={cx('opt', on && 'is-sel')} aria-pressed={on} onClick={onPick}>
      <Icon n={icon} className="opt-ic" /><b>{children}</b>
      {on ? <Icon n="check" className="opt-chk" /> : kbd ? <kbd>{kbd}</kbd> : null}
    </button>
  );
}
