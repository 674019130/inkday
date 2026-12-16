import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SecKey, Task } from '../../core/model';
import { allTasks, dayProgress, heatStats, heatVal } from '../../core/derive';
import { addDays, dayNum, fmtMonthDay, fmtWeekday, toDate } from '../../core/dates';
import { S, L, blankDay, emit, useApp } from '../../app/store';
import { carryOver, carryable, go, plainOf, setStatus, toggleHeat } from '../../app/actions';
import { Pie, cx, vars, Icon } from '../bits';
import { AddInput, TaskRow } from '../Task';
import { Say } from '../Say';
import { NotesEditor } from '../Notes';
import { Footnotes } from './Records';
import { Rain } from '../Rain';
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
  return (
    <div className="week">
      {strip.map(k => {
        const d = vault.days[k];
        const has = !!d && allTasks(d).length > 0;
        return (
          <button key={k} className={cx(k === ui.day && 'is-sel', k === today && 'is-today', !has && 'gap')} data-day={k} data-tip={`${fmtWeekday(k, lang)} ${fmtMonthDay(k, lang)}${has ? L(`，进度 ${Math.round(dayProgress(d)*100)}%`, `, progress ${Math.round(dayProgress(d)*100)}%`) : ""}`} onClick={() => go('today', { day: k })}>
            <span>{dayNum(k)}</span><Pie p={has ? dayProgress(d) : 0} />
          </button>
        );
      })}
      <button className={cx('wk-more', ui.heat && 'on')} data-tip={ui.heat ? L('收起', 'Fold') : L('展开半年', 'Unfold half a year')} data-kbd="Y" onClick={() => toggleHeat()}><Icon n="chevron-down" /></button>
    </div>
  );
}

const HEAT_WEEKS = 26;
const heatLvl = (v: number | null | undefined) => (v === undefined ? 'f' : v === null ? 0 : v < 0.34 ? 1 : v < 0.6 ? 2 : v < 0.9 ? 3 : 4);

function HeatGrid() {
  const { today, ui, vault } = S;
  const lang = S.settings.lang;
  const start = addDays(today, -((toDate(today).getDay() + 6) % 7) - (HEAT_WEEKS - 1) * 7);
  const cells: React.ReactNode[] = [], months: React.ReactNode[] = [];
  let lastM = -1;
  for (let c = 0; c < HEAT_WEEKS; c++) {
    const m = toDate(addDays(start, c * 7)).getMonth();
    if (m !== lastM) {
      if (c < HEAT_WEEKS - 2 && (c > 0 || toDate(addDays(start, 14)).getMonth() === m)) months.push(<span key={c} style={{ gridColumn: c + 1 }}>{L(`${m + 1}月`, 'JFMAMJJASOND'[m])}</span>);
      lastM = m;
    }
    for (let r = 0; r < 7; r++) {
      const k = addDays(start, c * 7 + r), v = heatVal(vault, k, today);
      const pos = vars({ '--c': HEAT_WEEKS - 1 - c, '--r': r });
      cells.push(v === undefined
        ? <i key={k} className="hc l-f" style={pos} />
        : <button key={k} className={cx('hc', `l-${heatLvl(v)}`, k === today && 'is-today', k === ui.day && 'is-sel')} style={pos} data-hk={k} data-day={k}
            data-tip={`${fmtMonthDay(k, lang)} ${fmtWeekday(k, lang)} · ${v === null ? L('没写', 'blank') : L(`做完 ${Math.round(v * 100)}%`, `${Math.round(v * 100)}% done`)}`}
            onClick={() => go('today', { day: k })} />);
    }
  }
  return (
    <div className="heat-in">
      <Say k="heat:" />
      <div className="hm">
        <div className="hm-days">{[...L('一二三四五六日', 'MTWTFSS')].map((d, i) => <span key={i}>{i % 2 ? '' : d}</span>)}</div>
        <div className="hm-body">
          <div className="hm-months" style={vars({ '--cols': HEAT_WEEKS })}>{months}</div>
          <div className="hm-grid" style={vars({ '--cols': HEAT_WEEKS })}>{cells}</div>
        </div>
      </div>
      <div className="hm-legend">{L('少', 'Less')}{[0, 1, 2, 3, 4].map(l => <i key={l} className={`hc l-${l}`} />)}{L('多', 'More')}</div>
    </div>
  );
}

/** Unfolds and folds its own height so the page below slides instead of jumping. */
function Heat() {
  const on = S.ui.heat;
  const [shown, setShown] = useState(on);
  const ref = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => { if (on) setShown(true); }, [on]);
  useLayoutEffect(() => {
    const el = ref.current;
    const wasFirst = first.current;
    first.current = false;
    if (!el) return;
    if (on && !wasFirst) {
      const h = el.offsetHeight;
      el.style.height = '0px';
      el.classList.add('unfold');
      void el.offsetHeight;
      el.style.height = h + 'px';
      const a = setTimeout(() => { el.style.height = ''; }, 560);
      const b = setTimeout(() => el.classList.remove('unfold'), 1100);
      return () => { clearTimeout(a); clearTimeout(b); };
    }
    if (!on) {
      el.style.height = el.offsetHeight + 'px';
      void el.offsetHeight;
      el.classList.add('fold');
      el.style.height = '0px';
      const t = setTimeout(() => setShown(false), 380);
      return () => clearTimeout(t);
    }
  }, [on, shown]);
  if (!shown) return null;
  return <section className="heat" id="heat" ref={ref}><HeatGrid /></section>;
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
  <svg className="teru" viewBox="0 0 40 66">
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
  <svg className="glory" viewBox="0 0 48 60" style={vars({ '--petal': GLORY[i % 3] })}>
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

function Sky({ first }: { first: Task[] }) {
  const pal = S.settings.pal;
  const band = useRef<HTMLDivElement>(null), line = useRef<SVGPathElement>(null);
  useWind(band, line, pal);
  if (pal === 'base') return null;
  const F = first.slice(0, 3), done = first.filter(t => t.st === 2).length;
  const xs = [[], [72], [62, 80], [55, 69, 83]][F.length];
  const stars = [[], [52], [42, 55], [33, 45, 57]][F.length];
  const Draw = pal === 'rain' ? Teru : Glory;
  return (
    <div ref={band} className={cx('sky', F.length > 0 && done === first.length && 'clear')} style={vars({ '--clear': F.length ? done / first.length : 0 })} data-enter="">
      {pal === 'rain' && <Rain amount={F.length ? 1 - done / first.length : 1} />}<i className="rays" />
      <svg className="sky-line" viewBox="0 0 100 230" preserveAspectRatio="none">
        <path ref={line} className={pal === 'rain' ? 'wire' : 'vine'} d={wirePath()} />
      </svg>
      {F.map((t, i) => (
        <button key={t.id} className={`charm st-${t.st}`} data-tid={t.id} aria-label={plainOf(t)} aria-pressed={t.st === 2} data-tip={plainOf(t)} style={vars({ '--x': `${xs[i]}%`, '--y': `${wireY(xs[i]) / 2.3}%`, '--i': i, '--star-x': `${stars[i]}%`, '--star-y': `${wireY(stars[i]) / 4.6}%`, '--k': wireGive(xs[i]), '--k-star': wireGive(stars[i]) })}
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
  const adding = S.ui.adding?.sec === sec && S.ui.adding.date === date;
  if (!list.length && !adding) return (
    <button className="quiet-add" data-sec={sec} onClick={() => { S.ui.adding = { sec, date }; emit(); }}>
      <Icon n="add" />{sec === 'first' ? L('重点任务', 'Priority task') : L('任务', 'Task')}
    </button>
  );
  const allDone = sec === 'first' && list.length > 0 && list.every(t => t.st === 2);
  const open = () => { S.ui.adding = { sec, date }; emit(); };
  return (
    <section className={cx('block dcard', sec, allDone && 'all-done')} data-enter="" data-sec={sec}>
      <h2 className="sec-label">{label}{sec === 'first' && <Icon n="check-circle" solid className="done-mark" />}{list.length > 0 && <span className="sec-count num">{list.filter(t => t.st === 2).length}/{list.length}</span>}</h2>
      <ul className={`tasks ${sec}`} data-sec={sec}>
        {list.map(t => <TaskRow key={t.id} t={t} date={date} />)}
        {adding && <AddInput date={date} sec={sec} onClose={() => { S.ui.adding = null; emit(); }} />}
      </ul>
      {!adding && <footer className="card-f">
        <button className="add-row" onClick={open}><span className="plus"><Icon n="add" /></span>{L('新的一件', 'Add one')}</button>
      </footer>}
    </section>
  );
}

export function TodayPage() {
  const s = useApp();
  const { ui, today } = s;
  const lang = s.settings.lang;
  const k = ui.day;
  const d = s.vault.days[k];
  const first = d?.first ?? [], second = d?.second ?? [];
  const isFuture = k > today;
  const streak = heatStats(s.vault, today).streak.length;
  const empty = blankDay(k);
  const carry = k === today ? carryable(k) : [];
  const sub = (
    <>
      {fmtWeekday(k, lang)}{k === today && L('，今天', ', Today')}
      {k === today && streak >= 3 && (
        <> <button className="streak" data-tip={L('连续写日记的天数', 'Days written in a row')} onClick={() => toggleHeat()}><Icon n="fire" solid /><b className="n">{streak}</b>{L(' 天', streak > 1 ? ' days' : ' day')}</button></>
      )}
    </>
  );
  return (
    <>
      <Sky first={first} />
      <Head title={fmtMonthDay(k, lang)} sub={sub} right={<WeekStrip />} />
      <Heat />
      {carry.length > 0 && <details className="backlog" key={k}>
        <summary>{L(`之前还有 ${carry.length} 件未完成`, `${carry.length} unfinished from earlier days`)}</summary>
        {carry.map(x => <button key={x.t.id} onClick={() => carryOver(k, x.t.id)}>
          <time>{x.k}</time><span>{plainOf(x.t)}</span><strong>{L('带到今天', 'Bring to today')}</strong>
        </button>)}
      </details>}
      {empty ? (
        <div className="empty" data-enter="">
          <div className="art"><Icon n={isFuture ? 'sunrise' : 'moon-stars'} className="draw" /></div>
          <div className="hint"><kbd>N</kbd>{isFuture ? L('写下这天最重要的事', 'Write what matters most that day') : L('写下这天最重要的事', 'Write what matters most today')}</div>
          <NotesEditor date={k} empty />
        </div>
      ) : (
        <>
          <Say k={'day:' + k} />
          <Block sec="first" label={L('最重要的事', 'Most important')} list={first} date={k} />
          <Block sec="second" label={L('其他任务', 'Other tasks')} list={second} date={k} />
          <section className="block dcard notes" data-enter="">
            <h2 className="sec-label">{L('随记', 'Notes')}</h2>
            <NotesEditor date={k} />
            <Footnotes date={k}/>
          </section>
        </>
      )}
    </>
  );
}
