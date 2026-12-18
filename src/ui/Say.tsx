import { timeline } from '../core/journalIndex';
import { useRecords } from '../app/records';
import type { Entry } from '../core/records';
/* One-sentence summaries. Glue words stay light; only the facts are dark, and every fact can be pressed.
   At most three facts so the sentence never runs past two lines. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { activeTasks, heatStats, nextBirthday, openShopGroups, projData, shopItems } from '../core/derive';
import { addDays, fmtMonthDay, fmtWeekday } from '../core/dates';
import { tokenize } from '../core/inline';
import { S, L, personOf } from '../app/store';
import { go, jumpList, lex, setFocus } from '../app/actions';
import { $, ping, roll } from './fx';
import { Proj, Who, Work } from './Tok';
import { cx, Icon } from './bits';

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
const dayWord = (k: string) => (k === S.today ? L('今天', 'today') : k === addDays(S.today, -1) ? L('昨天', 'yesterday') : fmtMonthDay(k, S.settings.lang));
const join = (xs: ReactNode[]) => xs.flatMap((x, i) => (i ? [L('，', ', '), x] : [x])).concat(L('。', '.'));
const whoList = (ids: string[]) => ids.flatMap((id, i) => (i ? [L('、', ', '), <Who key={id} names={[id]} />] : [<Who key={id} names={[id]} />]));

interface Said { shape: string; facts: ReactNode[] }

function sayDay(k: string): Said | null {
  const d = S.vault.days[k];
  if (!d) return null;
  const all = activeTasks(d);
  if (!all.length) return null;
  const go1 = toSel('.tasks.first');
  const facts: ReactNode[] = [];
  let shape: string;
  if (k > S.today) {
    shape = 'future';
    facts.push(<>{L('这天已经排了 ', '')}<Sv on={go1}><Num v={all.length} k="all" />{L(' 件', ' things')}</Sv>{L('', ' already planned')}</>);
  } else if (k < S.today) {
    const ad = all.filter(t => t.st === 2).length;
    shape = ad === all.length ? 'past-all' : 'past';
    facts.push(ad === all.length
      ? <>{L('这天的 ', 'all ')}<Num v={all.length} k="all" />{L(' 件，', ' ')}<Sv on={go1} cheer>{L('全做完了', 'done')}</Sv></>
      : <>{L('这天 ', '')}<Sv on={go1}><Num v={all.length} k="all" />{L(' 件', '')}</Sv>{L('做完了 ', ' things, ')}<Sv on={go1}><Num v={ad} k="ad" />{L(' 件', ' done')}</Sv></>);
    const ppl = [...new Set([...all.map(t => t.text), d.notes].flatMap(s => tokenize(s, lex()).flatMap(t => (t.t === 'who' && t.id ? [t.id] : [])))) ];
    if (ppl.length) facts.push(<>{L('写到了 ', 'with ')}{whoList(ppl.slice(0, 3))}</>);
  } else {
    const F = d.first.filter(t => !t.forwarded), fd = F.filter(t => t.st === 2).length, fi = F.filter(t => t.st === 1).length;
    shape = 'zero';
    if (F.length) {
      shape = fd === F.length ? 'all' : fd ? 'some' : fi ? 'doing' : 'zero';
      facts.push(
        F.length === 1 ? <Sv on={go1} cheer={fd === 1}>{fd ? L('最重要的事完成了', 'Your top priority is done') : fi ? L('最重要的事正在进行中', 'Your top priority is underway') : L('专注这一件事', 'Focus on one thing')}</Sv>
        : fd === F.length ? <>{L('最重要的 ', 'the ')}<Num v={F.length} k="fl" />{L(' 件，', ' that matter most are ')}<Sv on={go1} cheer>{L('都做完了', 'all done')}</Sv></>
        : fd ? (S.settings.lang === 'en'
          ? <><Sv on={go1}><Num v={fd} k="fd" /></Sv>{' of the '}<Sv on={go1}><Num v={F.length} k="fl" /></Sv>{' that matter most done'}</>
          : <>{'最重要的 '}<Sv on={go1}><Num v={F.length} k="fl" />{' 件'}</Sv>{'做完了 '}<Sv on={go1}><Num v={fd} k="fd" />{' 件'}</Sv></>)
        : fi ? (S.settings.lang === 'en'
          ? <><Sv on={go1}><Num v={fi} k="fi" /></Sv>{' of the '}<Sv on={go1}><Num v={F.length} k="fl" /></Sv>{' that matter most under way'}</>
          : <>{'最重要的 '}<Sv on={go1}><Num v={F.length} k="fl" />{' 件'}</Sv>{'，'}<Sv on={go1}><Num v={fi} k="fi" />{' 件'}</Sv>{'正在做'}</>)
        : <>{L('最重要的 ', '')}<Sv on={go1}><Num v={F.length} k="fl" />{L(' 件', ' important things')}</Sv>{L('都还在等你', ' are waiting')}</>,
      );
    }
    const ev = all.find(t => t.st !== 2 && tokenize(t.text, lex()).some(x => x.t === 'time'));
    if (ev) {
      const toks = tokenize(ev.text, lex(), { today: k });
      const tm = toks.find(x => x.t === 'time')!;
      shape += '+' + ev.id;
      const bare = toks.filter(x => !['time', 'date', 'money', 'carry', 'tag', 'url', 'link'].includes(x.t));
      facts.push(<><Sv on={() => { setFocus(ev.id); ping($(`#page [data-id="${ev.id}"]`)); }}><Icon n="time" />{(tm as { v: string }).v}</Sv> {renderBare(bare)}</>);
    }
    const shop = openShopGroups(shopItems(S.vault)).length;
    if (shop) { shape += '+shop'; facts.push(<>{L('还有 ', '')}<Sv on={() => jumpList('l-shop')}><Num v={shop} k="shop" />{L(' 件', ' to buy')}</Sv>{L('要买', '')}</>); }
  }
  return { shape, facts };
}

function renderBare(toks: ReturnType<typeof tokenize>) {
  const out: ReactNode[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === 'who') {
      const names = [t.id ?? t.v];
      while (i + 2 < toks.length && toks[i + 1].t === 'text' && !('v' in toks[i + 1] && toks[i + 1].v.trim()) && toks[i + 2].t === 'who') {
        const w = toks[i + 2] as Extract<typeof t, { t: 'who' }>;
        names.push(w.id ?? w.v);
        i += 2;
      }
      out.push(<Who key={i} names={names} />);
    }
    else if (t.t === 'proj') out.push(<Proj key={i} id={t.id} />);
    else if (t.t === 'work') out.push(<Work key={i} v={t.v} kind={t.kind} />);
    else if (t.t === 'place') out.push(<Work key={i} v={t.v} kind="place" />);
    else out.push('v' in t ? t.v : '');
  }
  if (typeof out[0] === 'string') out[0] = out[0].trimStart();
  const last = out.length - 1;
  if (typeof out[last] === 'string') out[last] = out[last].trimEnd();
  return <>{out}</>;
}

function sayProj(id: string): Said | null {
  const d = projData(S.vault, id);
  if (!d) return null;
  const o = d.open.length, go1 = toSel('#pj-open');
  const facts: ReactNode[] = [o
    ? <>{L('还有 ', '')}<Sv on={go1}><Num v={o} k="o" />{L(' 件', ' open')}</Sv>{L('没做完', '')}</>
    : <>{L('手上的事', '')}<Sv on={go1} cheer>{L('都做完了', 'all done')}</Sv></>];
  if (d.people.length) facts.push(<>{L('常和 ', 'mostly with ')}{whoList(d.people.slice(0, 2).map(x => x.id))}{L(' 一起', '')}</>);
  if (d.last) { const last = d.last; facts.push(<>{L('最近一次是', 'last written ')}<Sv on={() => go('today', { day: last })}>{dayWord(last)}</Sv></>); }
  return { shape: o ? 'open' : 'done', facts };
}

function sayPerson(id: string, rows:Entry[]): Said | null {
  const p = personOf(id);
  if (!p) return null;
  const ms = timeline(S.vault,p,rows), month = ms.filter(m => m.date.slice(0, 7) === S.today.slice(0, 7)).length;
  const facts: ReactNode[] = [month
    ? <>{L(`这个月写到 ${p.name} `, 'mentioned ')}<Sv on={toSel('#pp-ms')}><Num v={month} k="m" />{L(' 次', month > 1 ? ' times' : ' time')}</Sv>{L('', ' this month')}</>
    : <>{L(`这个月还没写到 ${p.name}`, 'not mentioned this month')}</>];
  const recTok = ms.filter(m => /推荐|recommend/i.test(m.text)).flatMap(m => tokenize(m.text, lex()).filter(t => t.t === 'work'))[0];
  const projTok = ms.flatMap(m => tokenize(m.text, lex()).filter(t => t.t === 'proj'))[0];
  if (recTok && recTok.t === 'work') facts.push(<>{L('推荐过 ', 'recommended ')}<Work v={recTok.v} kind={recTok.kind} /></>);
  else if (projTok && projTok.t === 'proj') facts.push(<>{L('一起在做 ', 'working on ')}<Proj id={projTok.id} /></>);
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
  const s = kind === 'day' ? sayDay(id) : kind === 'proj' ? sayProj(id) : kind === 'person' ? sayPerson(id,rows) : kind === 'heat' ? sayHeat() : null;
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

