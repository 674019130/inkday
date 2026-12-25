/* The segmented control: a track, and a chip that slides under the chosen word. */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { cx } from './bits';

export interface SegItem { label: string; node?: ReactNode; tip?: string; kbd?: string }

export function Seg({ items, value, onPick, label, icons, keepFocus, disabled }: {
  items: (string | SegItem)[];
  value: number;
  onPick: (i: number) => void;
  label?: string;
  /** Square buttons that hold an icon instead of words. */
  icons?: boolean;
  /** A press leaves the focus where it is, for a control beside a field being typed in. */
  keepFocus?: boolean;
  disabled?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLElement>(null);
  const sync = () => {
    const b = host.current?.querySelector<HTMLElement>('.is-on'), th = thumb.current;
    if (!b || !th) return;
    th.style.setProperty('--tw', `${b.offsetWidth}px`);
    th.style.translate = `${b.offsetLeft}px ${b.offsetTop}px`;
  };
  useLayoutEffect(sync);
  useLayoutEffect(() => {
    // first placement and any reflow jump; only a choice slides
    const jump = () => {
      const th = thumb.current;
      if (!th) return;
      th.classList.add('is-still');
      sync();
      void th.offsetWidth;
      th.classList.remove('is-still');
    };
    jump();
    const el = host.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let first = true;
    const ro = new ResizeObserver(() => { if (first) first = false; else jump(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { void document.fonts?.ready.then(sync); }, []);
  return (
    <div className={cx('seg', !icons && 'text')} role="group" aria-label={label} ref={host}>
      {items.map((it, i) => {
        const x = typeof it === 'string' ? { label: it } : it;
        const on = i === value;
        return (
          <button key={i} type="button" disabled={disabled} aria-pressed={on} aria-label={x.node ? x.label : undefined} className={cx(on && 'is-on')} data-tip={x.tip} data-kbd={x.kbd}
            onMouseDown={keepFocus ? e => e.preventDefault() : undefined} onClick={() => onPick(i)}>
            {x.node ?? x.label}
          </button>
        );
      })}
      <i className="thumb" ref={thumb} />
    </div>
  );
}
