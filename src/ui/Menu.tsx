/* A button that opens a short list of actions: what a row can do, without a row of icons to decode. */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { L } from '../app/store';
import { Icon, Kbd, cx } from './bits';
import { $, OUT_MS, reduced } from './fx';
import type { IconName } from './icons';
import { placePop, useAway } from './pop';

export interface MenuItem { icon: IconName; label: string; kbd?: string; danger?: boolean; run: () => void }

export function MenuButton({ items, btnRef, className, onOpenChange }: {
  /** `null` draws a divider. */
  items: (MenuItem | null)[];
  btnRef: RefObject<HTMLButtonElement | null>;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [cur, setCur] = useState(-1);
  const acts = items.filter((x): x is MenuItem => x != null);
  const label = L('更多操作', 'More actions');

  useEffect(() => () => clearTimeout(timer.current), []);
  const dismiss = (restore = false) => {
    if (!open || closing) return;
    const end = () => { setClosing(false); setOpen(false); };
    onOpenChange?.(false);
    if (restore) btnRef.current?.focus({ preventScroll: true });
    if (reduced()) { end(); return; }
    setClosing(true);
    timer.current = setTimeout(end, OUT_MS);
  };
  const show = (first: boolean) => {
    clearTimeout(timer.current);
    setClosing(false);
    setCur(first ? 0 : -1);
    setOpen(true);
    onOpenChange?.(true);
  };
  const run = (x: MenuItem) => { dismiss(); x.run(); };

  useAway(open && !closing, popRef, btnRef, () => dismiss());
  useLayoutEffect(() => {
    const el = popRef.current, btn = btnRef.current;
    if (open && el && btn) placePop(el, btn, 6, r => r.right - el.offsetWidth + 4);
  }, [open, btnRef, acts.length]);

  const win = open ? $('#win') : null;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={cx(className, open && !closing && 'is-on')}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open && !closing}
        data-tip={open ? undefined : label}
        // a click made by Enter or Space has no pointer count, so the first action starts chosen
        onClick={e => { e.stopPropagation(); if (open && !closing) dismiss(true); else show(e.detail === 0); }}
      >
        <Icon n="more" />
      </button>
      {win && createPortal(
        <div
          ref={popRef}
          tabIndex={-1}
          role="menu"
          aria-label={label}
          className={cx('pop sel menu', closing && 'out')}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (e.metaKey || e.ctrlKey) return;
            e.stopPropagation();
            const n = acts.length;
            if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); dismiss(true); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setCur(i => (i + 1) % n); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setCur(i => (i <= 0 ? n : i) - 1); }
            else if (e.key === 'Home') { e.preventDefault(); setCur(0); }
            else if (e.key === 'End') { e.preventDefault(); setCur(n - 1); }
            else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (acts[cur]) run(acts[cur]); }
          }}
        >
          {items.map((x, i) => {
            if (!x) return <hr key={i} />;
            const at = acts.indexOf(x);
            return (
              <button key={i} type="button" role="menuitem" tabIndex={-1} className={cx('opt', at === cur && 'is-cur', x.danger && 'danger')}
                onPointerMove={() => { if (cur !== at) setCur(at); }} onClick={() => run(x)}>
                <Icon n={x.icon} className="opt-ic" /><b>{x.label}</b>{x.kbd && <Kbd k={x.kbd} />}
              </button>
            );
          })}
        </div>,
        win,
      )}
    </>
  );
}
