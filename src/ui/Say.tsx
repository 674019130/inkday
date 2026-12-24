import { timeline } from '../core/journalIndex';
import { useRecords } from '../app/records';
import type { Entry } from '../core/records';
/* One-sentence summaries. Glue words stay light; only the facts are dark, and every fact can be pressed.
   At most three facts so the sentence never runs past two lines. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { activeTasks, heatStats, nextBirthday } from '../core/derive';
import { fmtMonthDay, fmtWeekday } from '../core/dates';
import { tokenize } from '../core/inline';
import { S, L, personOf } from '../app/store';
import { go, lex } from '../app/actions';
import { $, ping, roll } from './fx';
import { Who, Work } from './Tok';
import { cx } from './bits';

function Num({ v, k }: { v: number; k: string }) {
  const ref = useRef<HTMLElement>(null);
  const prev = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!, s = String(v);
    if (prev.current == null) el.textContent = s;
    else if (prev.current !== s) roll(el, prev.current);
    prev.current = s;
  }, [v]);
  return <b className="n" data-k={k} data-v={v} ref={ref} />;
}

function Sv({ children, on, cheer, tip }: { children: ReactNode; on: () => void; cheer?: boolean; tip?: string }) {
  return (
    <a className={cx('sv', cheer && 'cheer')} role="button" tabIndex={0} data-tip={tip}
      onClick={e => { e.stopPropagation(); on(); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); on(); } }}>
      {children}
    </a>
  );
}

const toSel = (sel: string) => () => {
  const t = $(sel);
  if (!t) return;
  t.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  [...t.children].forEach((x, i) => setTimeout(() => ping(x), i * 50));
};
const join = (xs: ReactNode[]) => xs.flatMap((x, i) => (i ? [L('，', ', '), x] : [x])).concat(L('。', '.'));
const whoList = (ids: string[]) => ids.flatMap((id, i) => (i ? [L('、', ', '), <Who key={id} names={[id]} />] : [<Who key={id} names={[id]} />]));

interface Said { shape: string; facts: ReactNode[] }

/** A day gone by, summed up. Today and what is coming speak for themselves in the lines right below. */
function sayDay(k: string): Said | null {
  const d = S.vault.days[k];
  if (!d || k >= S.today) return null;
  const all = activeTasks(d);
  if (!all.length) return null;
  const go1 = toSel('.tasks.first'), ad = all.filter(t => t.st === 2).length, whole = ad === all.length;
  const facts: ReactNode[] = [whole
    ? <>{L('这天的 ', 'all ')}<Num v={all.length} k="all" />{L(' 件，', ' ')}<Sv on={go1} cheer>{L('全做完了', 'done')}</Sv></>
    : <>{L('这天 ', '')}<Sv on={go1}><Num v={all.length} k="all" />{L(' 件', '')}</Sv>{L('做完了 ', ' things, ')}<Sv on={go1}><Num v={ad} k="ad" />{L(' 件', ' done')}</Sv></>];
  const ppl = [...new Set([...all.map(t => t.text), d.notes].flatMap(s => tokenize(s, lex()).flatMap(t => (t.t === 'who' && t.id ? [t.id] : []))))];
  if (ppl.length) facts.push(<>{L('写到了 ', 'with ')}{whoList(ppl.slice(0, 3))}</>);
  return { shape: whole ? 'past-all' : 'past', facts };
}

function sayPerson(id: string, rows:Entry[]): Said | null {
  const p = personOf(id);
  if (!p) return null;
  const ms = timeline(S.vault,p,rows), month = ms.filter(m => m.date.slice(0, 7) === S.today.slice(0, 7)).length;
  const facts: ReactNode[] = [month
    ? <>{L(`这个月写到 ${p.name} `, 'mentioned ')}<Sv on={toSel('#pp-ms')}><Num v={month} k="m" />{L(' 次', month > 1 ? ' times' : ' time')}</Sv>{L('', ' this month')}</>
    : <>{L(`这个月还没写到 ${p.name}`, 'not mentioned this month')}</>];
  const recTok = ms.filter(m => /推荐|recommend/i.test(m.text)).flatMap(m => tokenize(m.text, lex()).filter(t => t.t === 'work'))[0];
  if (recTok && recTok.t === 'work') facts.push(<>{L('推荐过 ', 'recommended ')}<Work v={recTok.v} kind={recTok.kind} /></>);
  if (p.birthday) {
    const b = nextBirthday(p.birthday, S.today);
    const tip = `${fmtMonthDay(b.key, S.settings.lang)} · ${fmtWeekday(b.key, S.settings.lang)}`;
    facts.push(b.days
      ? <>{L('离生日还有 ', 'birthday in ')}<Sv tip={tip} on={() => go('today', { day: b.key })}><Num v={b.days} k="bd" />{L(' 天', b.days > 1 ? ' days' : ' day')}</Sv></>
      : <>{L('今天', '')}<Sv tip={tip} cheer on={() => go('today', { day: b.key })}>{L('过生日', 'birthday today')}</Sv></>);
  }
  return { shape: 'p', facts };
}

export function heatMark(set: 'streak' | 'best' | 'all') {
  const ks = heatStats(S.vault, S.today)[set] || [], step = Math.min(30, 600 / Math.max(1, ks.length));
  ks.forEach((k, i) => setTimeout(() => { const c = $(`.hc[data-hk="${k}"]`); if (c) { c.classList.remove('mark'); void c.offsetWidth; c.classList.add('mark'); setTimeout(() => c.classList.remove('mark'), 900); } }, i * step));
}

function sayHeat(): Said {
  const s = heatStats(S.vault, S.today);
  return {
    shape: 'h',
    facts: [L('', ''), <>
      {L('连续写了 ', '')}<Sv on={() => heatMark('streak')}><Num v={s.streak.length} k="st" />{L(' 天', '-day')}</Sv>{L('，这半年写了 ', ' streak, ')}
      <Sv on={() => heatMark('all')}><Num v={s.all.length} k="all" />{L(' 天', ' days')}</Sv>{L('，最长连续 ', ' written this half-year, longest run ')}
      <Sv on={() => heatMark('best')}><Num v={s.best.length} k="best" />{L(' 天', ' days')}</Sv>{L('。', '.')}
    </>],
  };
}

export function Say({ k }: { k: string }) {
  const {rows}=useRecords();
  const i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1);
  const s = kind === 'day' ? sayDay(id) : kind === 'person' ? sayPerson(id,rows) : kind === 'heat' ? sayHeat() : null;
  const ref = useRef<HTMLParagraphElement>(null);
  const prev = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !s) return;
    if (prev.current != null && prev.current !== s.shape) {
      el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
    prev.current = s.shape;
  });
  if (!s) return null;
  const facts = kind === 'heat' ? s.facts.slice(1) : join(s.facts);
  return <p className="say" data-say={k} data-shape={s.shape} data-enter="" ref={ref}>{facts.map((f, j) => <span key={j}>{f}</span>)}</p>;
}

