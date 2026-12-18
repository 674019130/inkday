/* Custom frosted-glass calendar popover replacing native <input type="date">. */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { addDays, dayNum, mondayOf, monthDayKey } from '../core/dates';
import { S, L } from '../app/store';
import { cx, Icon } from './bits';
import { $, reduced } from './fx';

const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WD_ZH = ['一', '二', '三', '四', '五', '六', '日'];
const WD_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function parseYm(k: string) {
  return { y: Number(k.slice(0, 4)), m: Number(k.slice(5, 7)) };
}

function hasOpenTasks(k: string) {
  const d = S.vault.days[k];
  if (!d) return false;
  return d.first.some(t => !t.forwarded && t.st !== 2) || d.second.some(t => !t.forwarded && t.st !== 2);
}

export function DatePop({
  value,
  anchor,
  align = 'end',
  onPick,
  onClose,
}: {
  value: string;
  anchor: RefObject<HTMLElement | null>;
  align?: 'start' | 'end';
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const [ym, setYm] = useState(() => parseYm(value));
  const [cursor, setCursor] = useState(value);
  const [keyNav, setKeyNav] = useState(false);
  const [closing, setClosing] = useState(false);
  const closeT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const dismiss = (after?: () => void) => {
    if (closing) return;
    if (reduced()) {
      onClose();
      after?.();
      return;
    }
    setClosing(true);
    clearTimeout(closeT.current);
    closeT.current = setTimeout(() => {
      onClose();
      after?.();
    }, 120);
  };

  useEffect(() => {
    $('#tip')?.classList.remove('on');
    popRef.current?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popRef.current?.contains(target) || anchor.current?.contains(target)) return;
      dismiss();
    };
    const onScrollOrResize = () => dismiss();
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
  }, []);

  useLayoutEffect(() => {
    const el = popRef.current, btn = anchor.current, win = $('#win');
    if (!el || !btn || !win) return;
    const w = win.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    const desiredLeft = align === 'start' ? r.left - 4 : r.right - el.offsetWidth + 10;
    const left = Math.max(w.left + 12, Math.min(desiredLeft, w.right - el.offsetWidth - 12));
    const below = r.bottom + 8 + el.offsetHeight <= w.bottom - 12;
    const rawTop = below ? r.bottom - w.top + 8 : r.top - w.top - 8 - el.offsetHeight;
    const top = Math.max(12, Math.min(rawTop, w.height - el.offsetHeight - 12));
    el.style.left = `${left - w.left}px`;
    el.style.top = `${top}px`;
    el.style.setProperty('--ox', `${Math.min(el.offsetWidth - 16, Math.max(16, r.left + r.width / 2 - left))}px`);
    el.classList.toggle('flip', !below);
  });

  const stepMonth = (delta: number) => {
    const d = new Date(ym.y, ym.m - 1 + delta, 1);
    setYm({ y: d.getFullYear(), m: d.getMonth() + 1 });
  };

  const moveCursor = (delta: number) => {
    const next = addDays(cursor, delta);
    setKeyNav(true);
    setCursor(next);
    const nextYm = parseYm(next);
    if (nextYm.y !== ym.y || nextYm.m !== ym.m) setYm(nextYm);
  };

  const pick = (k: string) => {
    if (k === value) { dismiss(); return; }
    onPick(k);
  };

  const today = S.today;
  const lang = S.settings.lang;
  const todayYm = parseYm(today);
  const onTodayMonth = ym.y === todayYm.y && ym.m === todayYm.m;
  const firstKey = monthDayKey(ym.y, ym.m, 1) ?? today;
  const gridStart = mondayOf(firstKey);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const title = lang === 'zh' ? `${ym.y}年 ${ym.m}月` : `${MONTHS_EN[ym.m - 1]} ${ym.y}`;
  const wds = lang === 'zh' ? WD_ZH : WD_EN;
  const presets: [string, string][] = [
    [L('今天', 'Today'), today],
    [L('明天', 'Tomorrow'), addDays(today, 1)],
    [L('下周一', 'Next Mon'), addDays(mondayOf(today), 7)],
  ];

  const win = $('#win');
  if (!win) return null;

  return createPortal(
    <div
      ref={popRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label={L('选择日期', 'Choose date')}
      className={cx('pop cal', closing && 'out')}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(() => anchor.current?.focus()); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); moveCursor(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); moveCursor(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(-7); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(7); }
        else if (e.key === 'Enter' || e.key === ' ') {
          if ((e.target as HTMLElement).tagName === 'BUTTON' && !(e.target as HTMLElement).classList.contains('cal-day')) return;
          e.preventDefault();
          pick(cursor);
        }
      }}
    >
      <div className="cal-quick">
        {presets.map(([lbl, k]) => (
          <button key={k} type="button" className={cx('cal-chip', value === k && 'is-on')} onClick={() => pick(k)}>
            {lbl}
          </button>
        ))}
      </div>
      <div className="cal-head">
        <span className="cal-title">{title}</span>
        <div className="cal-nav">
          <button type="button" aria-label={L('上个月', 'Previous month')} onClick={() => stepMonth(-1)}>
            <Icon n="chevron-left" />
          </button>
          <button
            type="button"
            className={cx('cal-now', onTodayMonth && 'is-cur-month')}
            aria-label={L('回到本月', 'Current month')}
            data-tip={L('回到本月', 'Current month')}
            onClick={() => { setYm(todayYm); setCursor(today); }}
          >
            <i />
          </button>
          <button type="button" aria-label={L('下个月', 'Next month')} onClick={() => stepMonth(1)}>
            <Icon n="chevron-right" />
          </button>
        </div>
      </div>
      <div className="cal-wd" aria-hidden="true">
        {wds.map((w, i) => <span key={i} className={cx(i >= 5 && 'wknd')}>{w}</span>)}
      </div>
      <div className="cal-grid" role="grid" aria-label={title}>
        {days.map(k => {
          const inMonth = Number(k.slice(5, 7)) === ym.m;
          const isSel = k === value;
          const isToday = k === today;
          const hasTasks = hasOpenTasks(k);
          return (
            <button
              key={k}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-current={isToday ? 'date' : undefined}
              className={cx(
                'cal-day',
                !inMonth && 'is-out',
                isToday && 'is-today',
                isSel && 'is-sel',
                keyNav && k === cursor && 'is-cur',
              )}
              onPointerMove={() => { if (keyNav) setKeyNav(false); }}
              onClick={() => pick(k)}
            >
              <span>{dayNum(k)}</span>
              {hasTasks && <i className="cal-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>,
    win,
  );
}
