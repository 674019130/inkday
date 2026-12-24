import { useEffect, useLayoutEffect, useRef } from 'react';
import { activeTasks } from '../../core/derive';
import { MONTHS_LONG, addDays, dayNum, fmtMonthDay, fmtWeekday } from '../../core/dates';
import { monthDays, seenOn } from '../../core/windows';
import { L, blankDay, useApp } from '../../app/store';
import { windows } from '../../app/windows';
import { go, openExport } from '../../app/actions';
import { cx, Icon, vars } from '../bits';
import { useSky } from '../Backdrop';
import { $, reduced } from '../fx';
import { PANE, forgetSmall, keyOf, outlookOf, paint, type Outlook } from '../sky';
import { Head } from './Today';

function Pane({ o, i }: { o: Outlook; i: number }) {
  const ref = useRef<HTMLCanvasElement>(null), key = keyOf(o);
  const latest = useRef(o);
  useLayoutEffect(() => { latest.current = o; });
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let off = false;
    void paint(cv.getContext('2d', { alpha: false })!, latest.current, '-small', PANE.crop, () => off).then(() => {
      if (off || cv.classList.contains('is-in')) return;
      cv.classList.add('is-in');
      if (!reduced()) cv.animate({ opacity: [0, 1] }, { duration: 420, delay: i * 14, easing: 'ease-out', fill: 'backwards' });
    }, e => console.warn('pane', e));
    return () => { off = true; };
  }, [key, i]);
  return <canvas ref={ref} width={PANE.w} height={PANE.h} aria-hidden="true" />;
}

/** Each day is what was outside the window while it was written, with a lamp lit for every thing done. */
export function DaysPage() {
  const { ui, today, vault, settings: { lang } } = useApp();
  const sky = useSky(), seen = windows();
  const { days, lead } = monthDays(ui.month);
  const month = Number(ui.month.slice(5));
  const here = days.includes(ui.day) ? ui.day : days.includes(today) ? today : days[0];

  useEffect(() => forgetSmall, []);

  const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const at = (e.target as HTMLElement).dataset.day;
    if (!step || !at || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    $(`.days-grid [data-day="${addDays(at, step)}"]`)?.focus();
  };

  return (
    <div className="days" style={vars({ '--rows': Math.ceil((days.length + lead) / 7) })}>
      <Head title={L(`${month}月`, MONTHS_LONG[month - 1])} right={(
        <div className="days-right">
          <button type="button" className="btn ghost" onClick={() => openExport()}><Icon n="download" />{L('导出', 'Export')}</button>
          <span className="days-year">{ui.month.slice(0, 4)}</span>
        </div>
      )} />
      <div className="days-wd" aria-hidden="true">{(lang === 'zh' ? [...'一二三四五六日'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']).map(w => <span key={w}>{w}</span>)}</div>
      <div className="days-grid" role="group" aria-label={monthTitle(ui.month)} onKeyDown={onKey}>
        {days.map((k, i) => {
          const d = vault.days[k], wrote = !!d && !blankDay(k);
          const [weather, night] = k === today && sky.pal !== 'base' ? [sky.pal, sky.night] as const : seenOn(seen, k);
          const o = k === today || (wrote && k < today) ? outlookOf(d, weather, k === today ? sky.night : night) : null;
          const tasks = d ? activeTasks(d) : [], done = tasks.filter(t => t.st === 2).length;
          const said = tasks.length
            ? k > today ? L(`排了 ${tasks.length} 件`, `${tasks.length} planned`) : L(`完成 ${done}/${tasks.length}`, `${done}/${tasks.length} done`)
            : wrote ? L('写了几句', 'Wrote a little') : L('空白页', 'Blank page');
          const label = `${fmtMonthDay(k, lang)} ${fmtWeekday(k, lang)} · ${said}`;
          return (
            <button key={k} type="button" data-day={k} aria-label={label} aria-current={k === today ? 'date' : undefined} data-tip={label}
              tabIndex={k === here ? 0 : -1}
              className={cx('pane', o ? (o.night >= 0.4 ? 'dk' : 'lt') : wrote && 'planned', k === today && 'is-today')}
              style={i ? undefined : vars({ gridColumnStart: lead + 1 })}
              onClick={() => go('today', { day: k })}>
              {o && <Pane o={o} i={i} />}
              <b>{dayNum(k)}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const monthTitle = (ym: string) => L(`${ym.slice(0, 4)}年${Number(ym.slice(5))}月`, `${MONTHS_LONG[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`);
