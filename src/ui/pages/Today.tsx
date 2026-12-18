import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SecKey, Task } from '../../core/model';
import { activeTasks, dayProgress, heatLevel, heatStart, heatStats, heatVal } from '../../core/derive';
import { addDays, dayNum, fmtMonthDay, fmtShort, fmtWeekday, toDate } from '../../core/dates';
import { S, L, blankDay, emit, useApp } from '../../app/store';
import { carryOver, carryable, go, moveTaskSec, plainOf, setStatus, toggleHeat } from '../../app/actions';
import { Box, Pie, cx, vars, Icon } from '../bits';
import { AddInput, TaskRow, clearDayDragId, getDayDragId } from '../Task';
import { DatePop } from '../DatePop';
import { Say, heatMark } from '../Say';
import { NotesEditor } from '../Notes';
import { Footnotes } from './Records';
import { Rain } from '../Rain';
import { collapseOut, reduced } from '../fx';
import { useWind, wireGive, wirePath, wireY } from '../wind';

export function Head({ title, sub, right }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="pg-head" data-enter="">
      <div className="pg-title"><h1>{title}</h1>{sub != null && <span className="sub">{sub}</span>}</div>
      {right}
    </div>
  );
}

function WeekStrip() {
  const { ui, today, vault } = S;
  const lang = S.settings.lang;
  const near = Math.abs(toDate(ui.day).getTime() - toDate(today).getTime()) <= 3 * 864e5;
  const base = near ? today : ui.day;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(base, i - 3));
  const foldLabel = ui.heat ? L('收起半年格子', 'Fold half-year grid') : L('展开半年格子', 'Unfold half a year');
  return (
    <div className="week" role="group" aria-label={L('本周日期', 'Week days')}>
      {strip.map(k => {
        const d = vault.days[k];
        const has = !!d && activeTasks(d).length > 0;
        const tip = `${fmtWeekday(k, lang)} ${fmtMonthDay(k, lang)}${has ? L(`，进度 ${Math.round(dayProgress(d) * 100)}%`, `, progress ${Math.round(dayProgress(d) * 100)}%`) : ''}`;
        return (
          <button key={k} type="button" aria-label={tip} aria-current={k === ui.day ? 'date' : undefined} className={cx(k === ui.day && 'is-sel', k === today && 'is-today', !has && 'gap')} data-day={k} data-tip={tip} onClick={() => go('today', { day: k })}>
            <span>{dayNum(k)}</span><Pie p={has ? dayProgress(d) : 0} />
          </button>
        );
      })}
      <button type="button" className={cx('wk-more', ui.heat && 'on')} aria-label={foldLabel} aria-expanded={ui.heat} data-tip={ui.heat ? L('收起', 'Fold') : L('展开半年', 'Unfold half a year')} data-kbd="Y" onClick={() => toggleHeat()}><Icon n="chevron-down" /></button>
    </div>
  );
}

const HEAT_WEEKS = 26;
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function HeatGrid() {
  const { today, ui, vault } = S;
  const lang = S.settings.lang;
  const [hoverDay, setHoverDay] = useState<string | null>(null);
  const start = heatStart(today, HEAT_WEEKS);
  const stats = heatStats(vault, today, HEAT_WEEKS);
  const cells: React.ReactNode[] = [], months: React.ReactNode[] = [];
  let lastLabelCol = -99;

  for (let c = 0; c < HEAT_WEEKS; c++) {
    let labelMonth: number | null = null;
    if (c === 0) {
      const m0 = toDate(start).getMonth();
      if (toDate(addDays(start, 14)).getMonth() === m0) labelMonth = m0;
    } else {
      for (let r = 0; r < 7; r++) {
        const dt = toDate(addDays(start, c * 7 + r));
        if (dt.getDate() === 1) { labelMonth = dt.getMonth(); break; }
      }
    }
    if (labelMonth !== null && c <= HEAT_WEEKS - 2 && c - lastLabelCol >= 3) {
      months.push(
        <span key={c} style={{ gridColumn: c + 1 }}>
          {L(`${labelMonth + 1}月`, EN_MONTHS[labelMonth])}
        </span>,
      );
      lastLabelCol = c;
    }

    for (let r = 0; r < 7; r++) {
      const k = addDays(start, c * 7 + r), v = heatVal(vault, k, today);
      const pos = vars({ '--c': HEAT_WEEKS - 1 - c, '--r': r });
      const dayRec = vault.days[k];
      const dayTasks = dayRec ? activeTasks(dayRec) : [];
      const dayDone = dayTasks.filter(t => t.st === 2).length;
      const statusText = v === null
        ? L('未记录', 'No entries')
        : dayTasks.length > 0
        ? L(`完成 ${dayDone}/${dayTasks.length}`, `${dayDone}/${dayTasks.length} done`)
        : L('写了随记', 'Notes written');
      const label = `${fmtMonthDay(k, lang)} ${fmtWeekday(k, lang)} · ${statusText}`;
      cells.push(v === undefined
        ? <i key={k} className="hc l-f" style={pos} aria-hidden="true" />
        : (
          <button
            key={k}
            type="button"
            aria-label={label}
            className={cx('hc', `l-${heatLevel(v)}`, k === today && 'is-today', k === ui.day && 'is-sel')}
            style={pos}
            data-hk={k}
            data-day={k}
            onPointerEnter={() => setHoverDay(k)}
            onFocus={() => setHoverDay(k)}
            onBlur={() => setHoverDay(cur => (cur === k ? null : cur))}
            onClick={() => go('today', { day: k })}
          />
        ));
    }
  }

  const activeDay = hoverDay;
  const activeData = activeDay ? vault.days[activeDay] : undefined;
  const activeTaskList = activeData ? activeTasks(activeData) : [];
  const activeDone = activeTaskList.filter(t => t.st === 2).length;
  const activeHasNotes = Boolean(activeData?.notes.trim());
  const readout = activeDay
    ? (
      <>
        <b>{fmtMonthDay(activeDay, lang)}</b>
        <span>{fmtWeekday(activeDay, lang)}</span>
        <i className="dot" />
        <span>
          {activeTaskList.length > 0
            ? L(`完成 ${activeDone}/${activeTaskList.length}`, `${activeDone}/${activeTaskList.length} done`)
            : activeHasNotes
            ? L('写了随记', 'Notes written')
            : L('未记录', 'No entries')}
        </span>
      </>
    )
    : (
      <span>{fmtMonthDay(start, lang)} – {fmtMonthDay(today, lang)}</span>
    );

  const wLabels = lang === 'en' ? ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'] : ['一', '', '三', '', '五', '', '日'];

  return (
    <div className="heat-in">
      <div className="heat-card">
        <div className="hm-stats">
          <button
            type="button"
            className="hm-hero"
            onClick={() => heatMark('all')}
            aria-label={L(`近半年写下 ${stats.all.length} 天，点击高亮`, `${stats.all.length} days written in 26 weeks`)}
          >
            <span className="hm-k">{L('近半年记录', 'Past 26 weeks')}</span>
            <span className="hm-v">
              <b>{stats.all.length}</b>
              <small>{L('天', stats.all.length === 1 ? 'day' : 'days')}</small>
            </span>
          </button>
          <div className="hm-substats">
            <button type="button" className="hm-stat" onClick={() => heatMark('streak')}>
              <span className="hm-sk">
                {stats.streak.length > 0 && <i className="hm-dot live" aria-hidden="true" />}
                {L('当前连续', 'Streak')}
              </span>
              <b className="hm-sv">{stats.streak.length} {L('天', 'd')}</b>
            </button>
            <button type="button" className="hm-stat" onClick={() => heatMark('best')}>
              <span className="hm-sk">{L('最长连续', 'Longest')}</span>
              <b className="hm-sv">{stats.best.length} {L('天', 'd')}</b>
            </button>
          </div>
        </div>
        <div className="hm-panel" onPointerLeave={() => setHoverDay(null)}>
          <div className="hm">
            <div className="hm-days" aria-hidden="true">
              {wLabels.map((d, i) => <span key={i}>{d}</span>)}
            </div>
            <div className="hm-body">
              <div className="hm-months" style={vars({ '--cols': HEAT_WEEKS })}>{months}</div>
              <div className="hm-grid" style={vars({ '--cols': HEAT_WEEKS })}>{cells}</div>
            </div>
          </div>
          <div className="hm-foot">
            <div className={cx('hm-readout', activeDay && 'is-on')}>{readout}</div>
            <div className="hm-legend" aria-hidden="true">
              <span>{L('少', 'Less')}</span>
              {[0, 1, 2, 3, 4].map(l => <i key={l} className={`hc l-${l}`} />)}
              <span>{L('多', 'More')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** GPU-composited FLIP unfold/fold so the frosted heatmap and page below glide with zero layout thrash. */
function Heat({ bodyRef }: { bodyRef: React.RefObject<HTMLDivElement | null> }) {
  const on = S.ui.heat;
  const [prevOn, setPrevOn] = useState(on);
  const [folding, setFolding] = useState(false);
  if (on !== prevOn) {
    setPrevOn(on);
    setFolding(!on && !reduced());
  }

  const ref = useRef<HTMLElement>(null);
  const didMount = useRef(false);
  const lastAppliedOn = useRef(on);
  const cardAnim = useRef<Animation | null>(null);
  const bodyAnim = useRef<Animation | null>(null);

  useEffect(() => () => {
    cardAnim.current?.cancel();
    bodyAnim.current?.cancel();
  }, []);

  useLayoutEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      lastAppliedOn.current = on;
      return;
    }
    if (lastAppliedOn.current === on) return;
    lastAppliedOn.current = on;

    const el = ref.current;
    const body = bodyRef.current;
    const card = el?.querySelector<HTMLElement>('.heat-card') ?? null;
    if (!el || !body || !card || reduced()) {
      cardAnim.current?.cancel();
      bodyAnim.current?.cancel();
      return;
    }

    const bodyMatrix = new DOMMatrixReadOnly(getComputedStyle(body).transform);
    const prevBodyY = bodyMatrix.m42;
    const prevCardOpacity = cardAnim.current ? Number(getComputedStyle(card).opacity) : (on ? 0 : 1);
    const prevCardY = cardAnim.current ? new DOMMatrixReadOnly(getComputedStyle(card).transform).m42 : (on ? -10 : 0);

    cardAnim.current?.cancel();
    bodyAnim.current?.cancel();
    cardAnim.current = null;
    bodyAnim.current = null;

    if (on) {
      el.style.display = 'none';
      const closedTop = body.offsetTop;
      el.style.display = '';
      const openTop = body.offsetTop;
      const dy = openTop - closedTop;
      const startBodyY = prevBodyY - dy;
      const startScale = 0.985 + 0.015 * Math.max(0, Math.min(1, prevCardOpacity));

      cardAnim.current = card.animate(
        [
          { opacity: prevCardOpacity, transform: `translate3d(0, ${prevCardY}px, 0) scale(${startScale})` },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
      if (Math.abs(startBodyY) > 0.5) {
        bodyAnim.current = body.animate(
          [
            { transform: `translate3d(0, ${startBodyY}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      }
    } else {
      el.classList.remove('is-folding');
      const openTop = body.offsetTop;
      const openCardTop = card.getBoundingClientRect().top;
      el.classList.add('is-folding');
      const closedTop = body.offsetTop;
      const absCardTop = card.getBoundingClientRect().top;
      const dy = openTop - closedTop;
      const cardFixY = openCardTop - absCardTop;
      const startBodyY = dy + prevBodyY;

      cardAnim.current = card.animate(
        [
          { opacity: prevCardOpacity, transform: `translate3d(0, ${cardFixY + prevCardY}px, 0) scale(1)` },
          { opacity: 0, transform: `translate3d(0, ${cardFixY - 12}px, 0) scale(0.985)` },
        ],
        { duration: 190, easing: 'cubic-bezier(0.32, 0, 0.67, 0)', fill: 'forwards' },
      );
      const anim = body.animate(
        [
          { transform: `translate3d(0, ${startBodyY}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      bodyAnim.current = anim;
      anim.onfinish = () => {
        if (bodyAnim.current === anim) {
          bodyAnim.current = null;
          setFolding(false);
        }
      };
    }
  }, [on, bodyRef]);

  const shown = on || folding;
  return (
    <div className="heat-anchor">
      {shown && (
        <section className={cx('heat', !on && folding && 'is-folding')} id="heat" ref={ref} aria-hidden={!on || undefined}>
          <HeatGrid />
        </section>
      )}
    </div>
  );
}

/* ---------- sky ---------- */
const GLORY = ['#2d6bff', '#e6397f', '#8a4dff'];
const lobes = (cx0: number, cy: number, R: number) => {
  let d = '';
  const p = (a: number, r: number) => `${(cx0 + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  for (let k = 0; k < 5; k++) {
    const a0 = ((k * 72 - 126) * Math.PI) / 180, a1 = ((k * 72 - 90) * Math.PI) / 180, a2 = ((k * 72 - 54) * Math.PI) / 180;
    d += (k ? '' : `M${p(a0, R * 0.84)}`) + `Q${p(a1, R * 1.2)} ${p(a2, R * 0.84)}`;
  }
  return d + 'Z';
};
const rays = (cx0: number, cy: number, R: number) => [0, 1, 2, 3, 4].map(k => { const a = ((k * 72 - 90) * Math.PI) / 180; return `M${cx0} ${cy}L${(cx0 + Math.cos(a) * R).toFixed(1)} ${(cy + Math.sin(a) * R).toFixed(1)}`; }).join('');
const PETAL = lobes(24, 38, 15), STAR = rays(24, 38, 13);

const Teru = () => (
  <svg className="teru" viewBox="0 0 40 66" aria-hidden="true">
    <path className="str" d="M20 0V12" />
    <path className="cloth" d="M11.5 29C9 39 7 49 4 58q5-3 8 1 4-4 8 1 4-5 8-1 3-4 8-1c-3-9-5-19-7.5-29z" />
    <circle className="head" cx="20" cy="22" r="11" />
    <path className="tie" d="M12 31q8 4.5 16 0" />
    <g className="face f0"><path d="M14.5 22.5h3.2M22.3 22.5h3.2" /></g>
    <g className="face f1"><circle cx="16" cy="22" r="1.4" /><circle cx="24" cy="22" r="1.4" /></g>
    <g className="face f2"><path d="M14 23.2q2-2.8 4 0M22 23.2q2-2.8 4 0M17.4 26.2q2.6 2.4 5.2 0" /><circle className="blush" cx="13.4" cy="26.4" r="1.9" /><circle className="blush" cx="26.6" cy="26.4" r="1.9" /></g>
  </svg>
);
const Glory = ({ i }: { i: number }) => (
  <svg className="glory" viewBox="0 0 48 60" style={vars({ '--petal': GLORY[i % 3] })} aria-hidden="true">
    <path className="stem" d="M24 0c0 8-3 12 0 20" />
    <path className="leaf" d="M24 7c6-5 14-2 13 5-5 2-10 0-13-5z" />
    <g className="bud"><path d="M24 20c-5 8-4 18 0 22 4-4 5-14 0-22z" /><path className="twist" d="M24 23c-2 6 2 10 0 17" /></g>
    <g className="bloom"><path className="petal" d={PETAL} /><path className="star" d={STAR} /><circle className="throat" cx="24" cy="38" r="4.2" /></g>
  </svg>
);

const NightLight = ({ paper }: { paper: boolean }) => (
  <svg className="night-light" viewBox="0 0 36 74" aria-hidden="true">
    <path d="M18 0V20" stroke="currentColor" strokeWidth=".8" />
    {paper ? <>
      <path d="M18 47V59m-2-6v8m4-8v8" stroke="currentColor" />
      <rect className="lit" x="6" y="20" width="24" height="28" rx="10" />
      <path d="M8 26h20M6 31h24M6 36h24M8 41h20M12 20h12M12 48h12" stroke="var(--canvas)" opacity=".45" />
      <path d="M13 19h10M13 49h10" stroke="currentColor" strokeWidth="3" />
    </> : <>
      <path className="lit" d="M18 18Q20 31 30 33Q20 35 18 48Q16 35 6 33Q16 31 18 18Z" />
      <circle cx="18" cy="54" r="1.5" fill="currentColor" />
    </>}
  </svg>
);

const CHARM_XS = [[], [72], [62, 80], [55, 69, 83], [50, 62, 74, 86], [46, 56.5, 67, 77.5, 88]];
const STAR_XS = [[], [52], [42, 55], [33, 45, 57], [29, 39, 49, 59], [26, 35, 44, 53, 62]];

function Sky({ first }: { first: Task[] }) {
  const pal = S.settings.pal;
  const band = useRef<HTMLDivElement>(null), line = useRef<SVGPathElement>(null);
  useWind(band, line, pal);
  if (pal === 'base') return null;
  const active = first.filter(t => !t.forwarded);
  const F = active.slice(0, 5), done = active.filter(t => t.st === 2).length;
  const xs = CHARM_XS[F.length];
  const stars = STAR_XS[F.length];
  const Draw = pal === 'rain' ? Teru : Glory;
  return (
    <div ref={band} className={cx('sky', active.length > 0 && done === active.length && 'clear')} style={vars({ '--clear': active.length ? done / active.length : 0 })} data-enter="">
      {pal === 'rain' && <Rain amount={active.length ? 1 - done / active.length : 1} />}<i className="rays" />
      <svg className="sky-line" viewBox="0 0 100 230" preserveAspectRatio="none" aria-hidden="true">
        <path ref={line} className={pal === 'rain' ? 'wire' : 'vine'} d={wirePath()} />
      </svg>
      {F.map((t, i) => (
        <button key={t.id} type="button" className={`charm st-${t.st}`} data-tid={t.id} aria-label={plainOf(t)} aria-pressed={t.st === 2} data-tip={plainOf(t)} style={vars({ '--x': `${xs[i]}%`, '--y': `${wireY(xs[i]) / 2.3}%`, '--i': i, '--star-x': `${stars[i]}%`, '--star-y': `${wireY(stars[i]) / 4.6}%`, '--k': wireGive(xs[i]), '--k-star': wireGive(stars[i]) })}
          disabled={!!t.forwarded} onClick={() => setStatus(t.id, t.st === 2 ? 0 : 2)}>
          <Draw i={i} />
          <NightLight paper={pal === 'rain'} />
        </button>
      ))}
    </div>
  );
}

/* ---------- page ---------- */
function Block({ sec, label, list, date }: { sec: SecKey; label: string; list: Task[]; date: string }) {
  const [secDrop, setSecDrop] = useState(false);
  const adding = S.ui.adding?.sec === sec && S.ui.adding.date === date;
  if (!list.length && !adding) return (
    <button
      type="button"
      className={cx('quiet-add', secDrop && 'is-drop-over')}
      data-sec={sec}
      onClick={() => { S.ui.adding = { sec, date }; emit(); }}
      onDragOver={e => {
        const dragId = getDayDragId();
        if (!dragId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!secDrop) setSecDrop(true);
      }}
      onDragLeave={() => setSecDrop(false)}
      onDrop={e => {
        e.preventDefault();
        setSecDrop(false);
        const dragId = getDayDragId() || e.dataTransfer.getData('text/plain');
        clearDayDragId();
        if (dragId) moveTaskSec(dragId, sec);
      }}
    >
      <Icon n="add" />{sec === 'first' ? L('重点任务', 'Priority task') : L('任务', 'Task')}
    </button>
  );
  const countable = list.filter(t => !t.forwarded);
  const allDone = sec === 'first' && countable.length > 0 && countable.every(t => t.st === 2);
  const open = () => { S.ui.adding = { sec, date }; emit(); };
  return (
    <section
      className={cx('block dcard', sec, allDone && 'all-done', secDrop && 'is-drop-over')}
      data-enter=""
      data-sec={sec}
      onDragOver={e => {
        const dragId = getDayDragId();
        if (!dragId) return;
        if ((e.target as HTMLElement).closest('.task[data-id]')) {
          if (secDrop) setSecDrop(false);
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!secDrop) setSecDrop(true);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSecDrop(false);
      }}
      onDropCapture={() => { if (secDrop) setSecDrop(false); }}
      onDrop={e => {
        const dragId = getDayDragId() || e.dataTransfer.getData('text/plain');
        setSecDrop(false);
        clearDayDragId();
        if (!dragId) return;
        e.preventDefault();
        moveTaskSec(dragId, sec);
      }}
    >
      <h2 className="sec-label">{label}{sec === 'first' && <Icon n="check-circle" solid className="done-mark" />}{countable.length > 0 && <span className="sec-count num">{countable.filter(t => t.st === 2).length}/{countable.length}</span>}</h2>
      <ul className={`tasks ${sec}`} data-sec={sec}>
        {list.map(t => <TaskRow key={t.id} t={t} date={date} sec={sec} />)}
        {adding && <AddInput date={date} sec={sec} onClose={() => { S.ui.adding = null; emit(); }} />}
      </ul>
      {!adding && <footer className="card-f">
        <button type="button" className="add-row" onClick={open}><span className="plus"><Icon n="add" /></span>{L('新的一件', 'Add one')}</button>
      </footer>}
    </section>
  );
}

function BacklogItem({ today, item }: { today: string; item: ReturnType<typeof carryable>[number] }) {
  const { t, k: srcDay } = item;
  const rowRef = useRef<HTMLLIElement>(null);
  const [completing, setCompleting] = useState(false);
  const shownSt = completing ? 2 : t.st;
  const prog = t.subs.length ? t.subs.filter(s => s.st === 2).length / t.subs.length : shownSt === 1 ? 0.5 : 0;
  return (
    <li ref={rowRef} className={cx('backlog-row', `st-${shownSt}`, completing && 'is-completing')} style={vars({ '--p': prog })}>
      <Box
        st={shownSt}
        onToggle={alt => {
          if (completing) return;
          if (alt) {
            setStatus(t.id, t.st === 1 ? 0 : 1);
            return;
          }
          if (reduced()) {
            setStatus(t.id, 2);
            return;
          }
          setCompleting(true);
          const el = rowRef.current;
          el?.querySelector('.box')?.classList.add('bursting');
          if (el) collapseOut(el, () => setStatus(t.id, 2), 210);
          else setTimeout(() => setStatus(t.id, 2), 210);
        }}
      />
      <button
        type="button"
        className="backlog-day"
        data-tip={L('跳到这一天', 'Open this day')}
        onClick={() => go('today', { day: srcDay })}
      >
        {fmtShort(srcDay)}
      </button>
      <button
        type="button"
        className="backlog-carry"
        onClick={() => {
          if (completing) return;
          carryOver(today, t.id);
        }}
      >
        <span className="backlog-txt">{plainOf(t)}</span>
        <strong className="backlog-act"><Icon n="forward" />{L('带到今天', 'Bring to today')}</strong>
      </button>
    </li>
  );
}

export function TodayPage() {
  const s = useApp();
  const { ui, today } = s;
  const lang = s.settings.lang;
  const k = ui.day;
  const d = s.vault.days[k];
  const first = d?.first ?? [], second = d?.second ?? [];
  const isFuture = k > today, isPast = k < today;
  const streak = heatStats(s.vault, today).streak.length;
  const empty = blankDay(k);
  const carry = k === today ? carryable(k) : [];
  const emptyHint = isFuture
    ? L('写下这天最重要的事', 'Write what matters most that day')
    : isPast
    ? L('补记这天最重要的事', 'Write what mattered most that day')
    : L('写下今天最重要的事', 'Write what matters most today');
  const sub = (
    <>
      {fmtWeekday(k, lang)}{k === today && L('，今天', ', Today')}
      {k === today && streak >= 3 && (
        <> <button type="button" className="streak" data-tip={L('连续写日记的天数', 'Days written in a row')} onClick={() => toggleHeat()}><Icon n="fire" solid /><b className="n">{streak}</b>{L(' 天', streak > 1 ? ' days' : ' day')}</button></>
      )}
    </>
  );
  const dayTitleRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dayPopOpen = Boolean(ui.dayPicker);
  const setDayPopOpen = (open: boolean) => { S.ui.dayPicker = open; emit(); };
  return (
    <>
      <Sky first={first} />
      <Head
        title={
          <>
            <button
              ref={dayTitleRef}
              type="button"
              className={cx('day-pick-btn', dayPopOpen && 'is-open')}
              aria-expanded={dayPopOpen}
              aria-label={L(`${fmtMonthDay(k, lang)} · 选择日期`, `${fmtMonthDay(k, lang)} · Jump to date`)}
              data-tip={dayPopOpen ? undefined : L('选择任意日期', 'Jump to any date')}
              data-kbd={dayPopOpen ? undefined : 'G'}
              onClick={() => setDayPopOpen(!dayPopOpen)}
            >
              <span>{fmtMonthDay(k, lang)}</span>
              <Icon n="chevron-down" className="day-pick-ic" />
            </button>
            {dayPopOpen && (
              <DatePop
                value={k}
                anchor={dayTitleRef}
                align="start"
                onPick={nk => {
                  setDayPopOpen(false);
                  go('today', { day: nk });
                }}
                onClose={() => setDayPopOpen(false)}
              />
            )}
          </>
        }
        sub={sub}
        right={<WeekStrip />}
      />
      <Heat bodyRef={bodyRef} />
      <div className="day-body" ref={bodyRef}>
        {carry.length > 0 && (
          <details className="backlog" key={k}>
            <summary className="backlog-sum">
              <Icon n="chevron-right" />
              <span>{L(`之前还有 ${carry.length} 件未完成`, `${carry.length} unfinished from earlier days`)}</span>
            </summary>
            <ul className="backlog-list">
              {carry.map(x => <BacklogItem key={x.t.id} today={k} item={x} />)}
            </ul>
          </details>
        )}
        {empty ? (
          <div className="empty" data-enter="">
            <div className="art"><Icon n={isFuture ? 'sunrise' : 'moon-stars'} className="draw" /></div>
            <div className="hint"><kbd>N</kbd>{emptyHint}</div>
            <NotesEditor date={k} empty />
          </div>
        ) : (
          <>
            <Say k={'day:' + k} />
            <Block sec="first" label={L('最重要的事', 'Most important')} list={first} date={k} />
            <Block sec="second" label={L('次重要的事', 'Also')} list={second} date={k} />
            <section className="block dcard notes" data-enter="">
              <h2 className="sec-label">{L('随记', 'Notes')}</h2>
              <NotesEditor date={k} />
              <Footnotes date={k} />
            </section>
          </>
        )}
      </div>
    </>
  );
}
