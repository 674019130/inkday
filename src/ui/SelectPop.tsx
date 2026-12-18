/* Custom frosted-glass select dropdown replacing native <select> controls. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx, Icon } from './bits';
import { $, reduced } from './fx';
import type { IconName } from './icons';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export function SelectField<T extends string>({
  value,
  options,
  ariaLabel,
  onChange,
  className,
}: {
  value: T;
  options: SelectOption<T>[];
  ariaLabel: string;
  onChange: (value: T) => void;
  className?: string;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [activeIdx, setActiveIdx] = useState(() => Math.max(0, options.findIndex(o => o.value === value)));
  const closeT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const selected = options.find(o => o.value === value) ?? options[0];

  const dismiss = (restoreFocus = false) => {
    if (!open || closing) return;
    if (reduced()) {
      setOpen(false);
      if (restoreFocus) btnRef.current?.focus({ preventScroll: true });
      return;
    }
    setClosing(true);
    clearTimeout(closeT.current);
    closeT.current = setTimeout(() => {
      setClosing(false);
      setOpen(false);
      if (restoreFocus) btnRef.current?.focus({ preventScroll: true });
    }, 120);
  };

  const openMenu = () => {
    clearTimeout(closeT.current);
    setClosing(false);
    setActiveIdx(Math.max(0, options.findIndex(o => o.value === value)));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    $('#tip')?.classList.remove('on');
    popRef.current?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      dismiss(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      dismiss(false);
    };
    const scroller = $('#scroller');
    document.addEventListener('pointerdown', onPointerDown, true);
    scroller?.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      clearTimeout(closeT.current);
      document.removeEventListener('pointerdown', onPointerDown, true);
      scroller?.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = popRef.current, btn = btnRef.current, win = $('#win');
    if (!el || !btn || !win) return;
    const w = win.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    el.style.minWidth = `${Math.max(148, Math.round(r.width))}px`;
    const left = Math.max(w.left + 12, Math.min(r.left, w.right - el.offsetWidth - 12));
    const below = r.bottom + 6 + el.offsetHeight <= w.bottom - 12;
    const rawTop = below ? r.bottom - w.top + 6 : r.top - w.top - 6 - el.offsetHeight;
    const top = Math.max(12, Math.min(rawTop, w.height - el.offsetHeight - 12));
    el.style.left = `${left - w.left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--ox', `${Math.min(el.offsetWidth - 16, Math.max(16, r.left + r.width / 2 - left))}px`);
    el.classList.toggle('flip', !below);
  }, [open, options.length]);

  useEffect(() => {
    if (!open || !popRef.current) return;
    const item = popRef.current.querySelectorAll<HTMLElement>('.opt')[activeIdx];
    item?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx]);

  const choose = (opt: SelectOption<T>, restoreFocus = false) => {
    onChange(opt.value);
    dismiss(restoreFocus);
  };

  const win = open ? $('#win') : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cx('sel-btn', open && 'is-open', className)}
        onClick={() => (open ? dismiss(true) : openMenu())}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        {selected?.icon && <Icon n={selected.icon} className="sel-ic" />}
        <span className="sel-lbl">{selected?.label ?? value}</span>
        <Icon n="chevron-down" className="sel-chev" />
      </button>
      {open && win && createPortal(
        <div
          ref={popRef}
          tabIndex={-1}
          role="listbox"
          aria-label={ariaLabel}
          className={cx('pop sel', closing && 'out')}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              dismiss(true);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx(i => (i + 1) % options.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx(i => (i - 1 + options.length) % options.length);
            } else if (e.key === 'Home') {
              e.preventDefault();
              setActiveIdx(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              setActiveIdx(options.length - 1);
            } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const opt = options[activeIdx];
              if (opt) choose(opt, true);
            }
          }}
        >
          {options.map((opt, idx) => {
            const isSel = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSel}
                className={cx('opt', isSel && 'is-sel', idx === activeIdx && 'is-cur')}
                onPointerMove={() => { if (activeIdx !== idx) setActiveIdx(idx); }}
                onClick={() => choose(opt, false)}
              >
                {opt.icon && <Icon n={opt.icon} className="opt-ic" />}
                <b>{opt.label}</b>
                {isSel && <Icon n="check" className="opt-chk" />}
              </button>
            );
          })}
        </div>,
        win,
      )}
    </>
  );
}
