import { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SecKey, Task } from '../../core/model';
import { activeTasks, dayProgress, heatLevel, heatStart, heatStats, heatVal } from '../../core/derive';
import { addDays, dayNum, fmtMonthDay, fmtShort, fmtWeekday, toDate } from '../../core/dates';
import { S, L, asList, blankDay, emit, useApp } from '../../app/store';
import { useThings } from '../../app/share';
import { carryOver, carryable, go, moveTaskSec, plainOf, setStatus, toggleHeat, toggleList } from '../../app/actions';
import { Box, Pie, cx, vars, Icon } from '../bits';
import { AddInput, TaskRow, clearDayDragId, getDayDragId } from '../Task';
import { DatePop } from '../DatePop';
import { Fold } from '../Fold';
import { Say, heatMark } from '../Say';
import { NotesEditor } from '../Notes';
import { OrganizeBox, ViewToggle } from '../Organize';
import { Stream } from '../Stream';
import { useSky } from '../Backdrop';
import { pop } from '../cheer';
import { afterPaint, collapseOut, reduced } from '../fx';

export function Head({ title, sub, right, className, style }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cx('pg-head', className)} style={style} data-enter="">
      <div className="pg-title"><h1>{title}</h1>{sub != null && <span className="pg-sub">{sub}</span>}</div>
      {right}
    </div>
  );
}

const within = (a: string, b: string) => Math.abs(toDate(a).getTime() - toDate(b).getTime()) <= 3.5 * 864e5;
/** The middle of the strip stays put while the day being read is still on it, so the next day to press is where it was. */
let mid = '', midOf = '';
function middle(day: string, today: string) {
  if (midOf !== today || !within(day, mid)) mid = within(day, today) ? today : day;
  midOf = today;
  return mid;
}
/** A day was pressed on the strip, which only shows under the pointer. The page is new and the browser finds the pointer
    again when it next moves, so until then the strip is told to stay. */
let pressed = false;

function WeekStrip() {
  const { ui, today, vault } = S;
  const lang = S.settings.lang;
  const base = middle(ui.day, today);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(base, i - 3));
  const foldLabel = ui.heat ? L('收起半年格子', 'Fold half-year grid') : L('展开半年格子', 'Unfold half a year');
  return (
    <div className="week" role="group" aria-label={L('本周日期', 'Week days')}>
      {strip.map(k => {
        const d = vault.days[k];
        const has = !!d && activeTasks(d).length > 0;
        const tip = `${fmtWeekday(k, lang)} ${fmtMonthDay(k, lang)}${has ? L(`，进度 ${Math.round(dayProgress(d) * 100)}%`, `, progress ${Math.round(dayProgress(d) * 100)}%`) : ''}`;
        return (
          <button key={k} type="button" aria-label={tip} aria-current={k === ui.day ? 'date' : undefined} className={cx(k === ui.day && 'is-sel', k === today && 'is-today', !has && 'gap')} data-day={k} data-tip={tip} onClick={() => { pressed = k !== ui.day; go('today', { day: k }); }}>
            <span>{dayNum(k)}</span><Pie p={has ? dayProgress(d) : 0} />
          </button>
        );
      })}
      <button type="button" className={cx('wk-more', ui.heat && 'on')} aria-label={foldLabel} aria-expanded={ui.heat} data-tip={ui.heat ? L('收起', 'Fold') : L('展开半年', 'Unfold half a year')} data-kbd="Y" onClick={() => toggleHeat()}><Icon n="chevron-down" /></button>
    </div>
  );
}

function DayMore() {
  const [kept, setKept] = useState(() => pressed);
  useEffect(() => {
    pressed = false;
    if (!kept) return;
    const found = () => { if (!document.documentElement.classList.contains('vt-page')) setKept(false); };
    addEventListener('pointermove', found);
    return () => removeEventListener('pointermove', found);
  }, [kept]);
  return <div className={cx('day-more', kept && 'is-kept')}><WeekStrip /></div>;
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
        ? L('空白页', 'Blank page')
        : dayTasks.length > 0
        ? L(`完成 ${dayDone}/${dayTasks.length}`, `${dayDone}/${dayTasks.length} done`)
        : L('写了几句', 'Wrote a little');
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
            ? L('写了几句', 'Wrote a little')
            : L('空白页', 'Blank page')}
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
        <button type="button" className="add-row" onClick={open}><span className="add-mark"><Icon n="add" /></span>{L('新的一件', 'Add one')}</button>
      </footer>}
    </section>
  );
}

/** Lines come in one after another, up to where the list runs out of sight. */
const LAST_IN = 9;

function BacklogItem({ today, item, at }: { today: string; item: ReturnType<typeof carryable>[number]; at: number }) {
  const { t, k: srcDay } = item;
  const rowRef = useRef<HTMLLIElement>(null);
  const [completing, setCompleting] = useState(false);
  const shownSt = completing ? 2 : t.st;
  const prog = t.subs.length ? t.subs.filter(s => s.st === 2).length / t.subs.length : shownSt === 1 ? 0.5 : 0;
  return (
    <li ref={rowRef} data-task={t.id} className={cx('backlog-row', `st-${shownSt}`, completing && 'is-completing')} style={vars({ '--p': prog, '--k': Math.min(at, LAST_IN) })}>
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
          afterPaint(() => pop(el?.querySelector('.box')));
          if (el) collapseOut(el, () => setStatus(t.id, 2), 320);
          else setTimeout(() => setStatus(t.id, 2), 320);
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

/** Enough lines to fill the list; a long queue lays in the rest once it has opened, so opening costs the same at any length. */
const FULL = 14, OPENED = 420;
function Backlog({ today, carry }: { today: string; carry: ReturnType<typeof carryable> }) {
  const [all, setAll] = useState(carry.length <= FULL);
  useEffect(() => {
    if (all) return;
    const t = setTimeout(() => startTransition(() => setAll(true)), OPENED);
    return () => clearTimeout(t);
  }, [all]);
  return (
    <ul className="backlog-list">
      {(all ? carry : carry.slice(0, FULL)).map((x, i) => <BacklogItem key={x.t.id} today={today} item={x} at={i} />)}
    </ul>
  );
}

/** What is left from earlier days, one press away, in a row with whatever else can wait. Opening it re-renders none of the
    lines: they come in ready-made. */
function Waiting({ n, list, children }: { n: number; list: React.ReactNode; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="later-row">
        {n > 0 && (
          <button type="button" className="backlog-sum" aria-expanded={open} aria-controls="backlog" onClick={() => setOpen(!open)}>
            <Icon n="chevron-right" />
            <span>{L(`之前还有 ${n} 件在排队`, `${n} still waiting from earlier`)}</span>
          </button>
        )}
        {children}
      </div>
      {n > 0 && <Fold open={open} id="backlog">{list}</Fold>}
    </>
  );
}

/** The question an empty day opens with. The first line is written right where it stands. */
function Ask({ k, text }: { k: string; text: string }) {
  if (S.ui.adding?.date !== k) return (
    <button type="button" className="ask" onClick={() => { S.ui.adding = { sec: 'first', date: k }; emit(); }}>{text}</button>
  );
  return <ul className="ask is-on"><AddInput date={k} sec="first" placeholder={text} onClose={() => { S.ui.adding = null; emit(); }} /></ul>;
}

/** What a day of so many lines takes, in pixels: the more there is to read, the higher up it starts. */
const heightOf = (first: Task[], second: Task[]) =>
  first.reduce((n, t) => n + 46 + t.subs.length * 28, 0) + second.reduce((n, t) => n + 32 + t.subs.length * 28, 0) + (first.length && second.length ? 190 : 130);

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
  const quiet = useSky().pal !== 'base';
  // Read ahead, so the sentence and the share card open with their pauses and pictures in place.
  useThings(k);
  const carry = k === today ? carryable(k) : [];
  const queue = <Backlog today={k} carry={carry} />;
  const backlog = carry.length > 0 && <div className="backlog"><Waiting n={carry.length} list={queue} /></div>;
  const emptyHint = isFuture
    ? L('这天最要紧的是什么？', 'What matters most that day?')
    : isPast
    ? L('补上这天最要紧的事', 'Fill in what mattered that day')
    : L('今天最要紧的是什么？', 'What matters most today?');
  const run = k === today && streak >= 3 && !(quiet && empty) && (
    <button type="button" className="streak" data-tip={L('连续写日记的天数', 'Days written in a row')} onClick={() => toggleHeat()}><Icon n="fire" />{L(`连写 ${streak} 天`, `${streak}-day streak`)}</button>
  );
  const sub = quiet ? run || undefined : <>{fmtWeekday(k, lang)}{k === today && L('，今天', ', Today')}{run}</>;
  const dayTitleRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dayPopOpen = Boolean(ui.dayPicker);
  // a day whose things have all been carried on has nothing left to say, so it is always a list
  const some = [...first, ...second].some(t => !t.forwarded), stream = some && !asList();
  // the sentence has no rows to add to, so "new task" goes to the line that sorts what it is told
  const adding = stream && ui.adding?.date === k;
  useEffect(() => {
    if (!adding) return;
    S.ui.adding = null;
    S.ui.sorting = true;
    emit();
    bodyRef.current?.querySelector<HTMLTextAreaElement>('.org-bar textarea')?.focus();
  }, [adding]);
  const setDayPopOpen = (open: boolean) => { S.ui.dayPicker = open; emit(); };
  const setSorting = (on: boolean) => { S.ui.sorting = on; emit(); };
  const title = quiet ? L(`${fmtMonthDay(k, lang)}，${fmtWeekday(k, lang)}`, `${fmtWeekday(k, lang)}, ${fmtMonthDay(k, lang)}`) : fmtMonthDay(k, lang);
  // what can wait: seen when it is looked for
  const later = (
    <div className="day-later">
      <Waiting n={carry.length} list={queue}>
        {!ui.sorting && <button type="button" className="later" onClick={() => setSorting(true)}><Icon n="sparkles" />{L('一句话整理', 'Sort it out')}</button>}
        {some && <button type="button" className="later" data-kbd="L" data-tip={ui.list ? L('放着不动，也会回到一句话', 'Left alone, it goes back by itself') : L('勾选、改字、调整顺序', 'Tick, edit and reorder')} onClick={() => toggleList()}><Icon n={ui.list ? 'sentence' : 'list'} />{ui.list ? L('换成一句话', 'As a sentence') : L('换成清单', 'As a list')}</button>}
      </Waiting>
      {ui.sorting && <OrganizeBox key={k} day={k} variant="bar" onClose={() => setSorting(false)} />}
    </div>
  );
  return (
    <>
      <Head
        className={quiet ? cx('day-top day-head', empty && 'is-blank', (dayPopOpen || ui.heat) && 'is-open') : 'day-top'}
        style={quiet ? vars({ '--need': `${empty || stream ? 0 : heightOf(first, second)}px` }) : undefined}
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
              <span>{title}</span>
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
        right={quiet ? <DayMore /> : <WeekStrip />}
      />
      <Heat bodyRef={bodyRef} />
      <div className={cx('day-body', quiet && 'quiet')} ref={bodyRef}>
        {!quiet && <div className="day-tools" data-enter="">
          <OrganizeBox key={k} day={k} variant="bar" />
          {some && <ViewToggle />}
        </div>}
        {empty && quiet ? (
          <div className="blank" data-enter="">
            <Ask k={k} text={emptyHint} />
            <div className={cx('blank-more', ui.sorting && 'is-on')}>
              <NotesEditor date={k} empty />
              {later}
            </div>
          </div>
        ) : empty ? (
          <div className="empty" data-enter="">
            <div className="art"><Icon n={isFuture ? 'sunrise' : 'moon-stars'} className="draw" /></div>
            <button type="button" className="hint" onClick={() => { S.ui.adding = { sec: 'first', date: k }; emit(); }}><kbd>N</kbd>{emptyHint}</button>
            {backlog}
            <NotesEditor date={k} empty />
          </div>
        ) : (
          <>
            {!stream && <Say k={'day:' + k} />}
            {stream ? (
              <Stream key={'stream:' + k} date={k} />
            ) : (
              <>
                <Block sec="first" label={L('最重要的事', 'Most important')} list={first} date={k} />
                <Block sec="second" label={L('次重要的事', 'Also')} list={second} date={k} />
              </>
            )}
            {quiet ? later : backlog}
            <section className="block dcard notes" data-enter="">
              <h2 className="sec-label">{L('随记', 'Notes')}</h2>
              <NotesEditor date={k} />
            </section>
          </>
        )}
      </div>
    </>
  );
}
