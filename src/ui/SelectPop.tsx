/* Custom frosted-glass select dropdown replacing native <select> controls. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx, Icon } from './bits';
import { $, OUT_MS, reduced } from './fx';
import type { IconName } from './icons';
import { placePop, useAway } from './pop';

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
  idle,
}: {
  value: T;
  options: SelectOption<T>[];
  ariaLabel: string;
  onChange: (value: T) => void;
  className?: string;
  /** What the button reads while the first option, the unfiltered one, is chosen. */
  idle?: string;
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
    }, OUT_MS);
  };

  const openMenu = () => {
    clearTimeout(closeT.current);
    setClosing(false);
    setActiveIdx(Math.max(0, options.findIndex(o => o.value === value)));
    setOpen(true);
  };

  useEffect(() => () => clearTimeout(closeT.current), []);
  useAway(open, popRef, btnRef, () => dismiss());
  useLayoutEffect(() => {
    const el = popRef.current, btn = btnRef.current;
    if (!open || !el || !btn) return;
    el.style.minWidth = `${Math.max(148, Math.round(btn.getBoundingClientRect().width))}px`;
    placePop(el, btn, 6, r => r.left);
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
        {selected?.icon && !idle && <Icon n={selected.icon} className="sel-ic" />}
        <span className="sel-lbl">{idle && selected === options[0] ? idle : selected?.label ?? value}</span>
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
            // the page's own J K arrows and letters must not act underneath an open list
            if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
            if (e.key === 'Escape' || e.key === 'Tab') {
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
