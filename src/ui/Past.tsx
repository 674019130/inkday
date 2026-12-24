/* Going back. Every save is a stroke on a line of days, longer the more was written; the one being read has the sun
   over it, and under the line the day is told the way it stood then. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Backend, Commit, Version } from '../backend/types';
import { addDays, fmtMonthDay, fmtWhen, keyOf } from '../core/dates';
import { dateOf, dayPath } from '../core/files';
import { dayAt, pageAt, said, type Row } from '../core/history';
import type { Lang } from '../core/model';
import { recount, spoken, type Piece, type Thing } from '../core/sentence';
import { S, L, useApp } from '../app/store';
import { flush, runUndo, undoable } from '../app/actions';
import { isPage, pageName } from '../app/names';
import { restoreFile, restoreTo } from '../app/sync';
import { cx, Icon, vars } from './bits';
import { tap } from './cheer';
import { reduced } from './fx';
import { PageText, touched } from './PageText';
import { thingsFor } from './paper/ink';
import { Told } from './Told';
import { toast } from './toast';

const FIRST = 80, MORE = 160;
/** Changes that are not in the history yet. */
const NOW = 'now';
/** Pages named before the rest is folded into a number. */
const NAMES = 4;

interface Moment { hash: string; time: number; day: string; pages: string[]; tall: number; text: string; more: number }

const lines = (c: Commit) => c.files.reduce((n, f) => (isPage(f.path) ? n + f.add + f.del : n), 0);
const tallOf = (n: number) => Math.round(9 + 17 * Math.min(1, Math.log2(1 + n) / 6));

/** Commits never change, so what they say about a page is asked for once. */
const asked = new WeakMap<Backend, Map<string, Promise<Version>>>();
function versionAt(b: Backend, hash: string, path: string) {
  let m = asked.get(b);
  if (!m) asked.set(b, m = new Map());
  const id = `${hash} ${path}`;
  let v = m.get(id);
  if (!v) m.set(id, v = b.git.version(hash, path).catch(e => { m.delete(id); throw e; }));
  return v;
}

function useMoments() {
  const { sync, backend, settings, today } = useApp();
  const [limit, setLimit] = useState(FIRST);
  const [log, setLog] = useState<Commit[]>([]);
  useEffect(() => {
    let on = true;
    void backend?.git.log(limit).then(l => { if (on) setLog(l); }).catch(() => undefined);
    return () => { on = false; };
  }, [backend, limit, sync.last?.hash]);
  const unsaved = [...new Set(sync.changes.map(c => c.path))].filter(isPage).join('\n');
  const moments = useMemo(() => {
    const { lang } = settings, at = new Map(log.map(c => [c.short, c.time]));
    const when = (short: string) => {
      const t = [...at].find(([s]) => s.startsWith(short) || short.startsWith(s))?.[1];
      return t == null ? null : fmtWhen(t, today, lang);
    };
    const all: Moment[] = log.flatMap(c => {
      const pages = c.files.map(f => f.path).filter(isPage).sort((a, b) => (a < b ? 1 : -1));
      return pages.length ? [{ hash: c.hash, time: c.time, day: keyOf(new Date(c.time)), pages, tall: tallOf(lines(c)), ...said(c.message, lang, when) }] : [];
    }).reverse();
    if (unsaved) all.push({ hash: NOW, time: Date.now(), day: today, pages: unsaved.split('\n'), tall: 14, text: L('还没存', 'Not saved yet'), more: 0 });
    return all;
  }, [log, unsaved, settings, today]);
  return { moments, older: log.length >= limit, more: () => { if (log.length >= limit) setLimit(limit + MORE); } };
}

/* ---------- the line of days ---------- */
const REACH = 30;

function Line({ moments, at, onPick, onEdge, onHold }: { moments: Moment[]; at: number; onPick: (i: number) => void; onEdge: () => void; onHold: (on: boolean) => void }) {
  const { today, settings } = useApp();
  const view = useRef<HTMLDivElement>(null), sun = useRef<HTMLElement>(null);
  const spots = useRef<{ el: HTMLElement; x: number }[]>([]);
  const over = useRef<number | null>(null);
  const held = useRef(false), pointer = useRef(0), roll = useRef(0), end = useRef(true);
  const first = moments[0]?.hash, wide = useRef({ first, w: 0 });

  const days = useMemo(() => {
    const out: { day: string; from: number; list: Moment[] }[] = [];
    moments.forEach((m, i) => {
      const last = out[out.length - 1];
      if (last?.day === m.day) last.list.push(m); else out.push({ day: m.day, from: i, list: [m] });
    });
    return out;
  }, [moments]);

  const measure = () => {
    const el = view.current;
    if (!el) return;
    spots.current = [...el.querySelectorAll<HTMLElement>('.ln-t')].map(t => ({ el: t, x: t.offsetLeft + t.offsetWidth / 2 }));
  };
  const edges = () => {
    const el = view.current;
    if (!el) return;
    el.toggleAttribute('data-before', el.scrollLeft > 4);
    el.toggleAttribute('data-after', el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  };
  // It is simply there at first. A short hop bounces; bouncing over a long way would throw it off the end of the line.
  const shine = (x: number, how: 'sit' | 'go') => {
    const el = sun.current, far = over.current == null ? null : Math.abs(x - over.current);
    if (!el || (far === 0 && how === 'go')) return;
    el.style.transition = how === 'sit' || far == null ? 'none' : far > 40 ? 'translate 320ms var(--ease-emph)' : '';
    el.style.translate = `${x}px 0`;
    over.current = x;
  };
  // the sun goes over to the stroke being read, which may have to come into view first
  const place = () => {
    const el = view.current, spot = spots.current[at];
    if (!el || !spot || !sun.current || held.current) return;
    shine(spot.x, 'go');
    const left = spot.x - el.scrollLeft, room = Math.min(72, el.clientWidth / 4);
    if (left < room) el.scrollLeft = spot.x - room; else if (left > el.clientWidth - room) el.scrollLeft = spot.x - el.clientWidth + room;
  };
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    measure();
    const was = wide.current;
    // older days are put in front of what is being looked at, newer ones behind it
    if (was.w && was.first !== first) el.scrollLeft += el.scrollWidth - was.w;
    else if (end.current && at === moments.length - 1) el.scrollLeft = el.scrollWidth;
    wide.current = { first, w: el.scrollWidth };
    place();
    edges();
  });
  useEffect(() => {
    const el = view.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { measure(); place(); edges(); });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  useEffect(() => () => cancelAnimationFrame(roll.current), []);

  const inside = (clientX: number) => clientX - view.current!.getBoundingClientRect().left + view.current!.scrollLeft;
  const wave = (x: number | null) => {
    if (reduced()) return;
    for (const s of spots.current) {
      const d = x == null ? REACH * 3 : Math.abs(s.x - x);
      s.el.style.setProperty('--w', d >= REACH * 2.4 ? '0' : Math.exp(-((d / REACH) ** 2)).toFixed(2));
    }
  };
  const nearest = (x: number) => {
    let best = 0;
    spots.current.forEach((s, i) => { if (Math.abs(s.x - x) < Math.abs(spots.current[best].x - x)) best = i; });
    return best;
  };
  const cur = useRef(at);
  useEffect(() => { cur.current = at; });
  const pick = (clientX: number) => {
    const x = inside(clientX), i = nearest(x), all = spots.current;
    wave(x);
    // while it is held the sun stays under the finger, and goes to the stroke when it is let go
    if (all.length) shine(Math.max(all[0].x, Math.min(all[all.length - 1].x, x)), 'sit');
    if (i === cur.current) return;
    cur.current = i;
    tap();
    onPick(i);
  };
  // held near an end, the line keeps coming
  const follow = () => {
    const el = view.current;
    if (!el || !held.current) return;
    const r = el.getBoundingClientRect(), l = pointer.current - r.left, over = l < 40 ? l - 40 : l > r.width - 40 ? l - r.width + 40 : 0;
    if (over) { el.scrollLeft += over * 0.25; pick(pointer.current); }
    roll.current = requestAnimationFrame(follow);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = true;
    pointer.current = e.clientX;
    onHold(true);
    pick(e.clientX);
    roll.current = requestAnimationFrame(follow);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    pointer.current = e.clientX;
    if (held.current) pick(e.clientX); else wave(inside(e.clientX));
  };
  const up = () => {
    if (!held.current) return;
    held.current = false;
    cancelAnimationFrame(roll.current);
    onHold(false);
    place();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const day = days.findIndex(d => at >= d.from && at < d.from + d.list.length);
    const to = {
      ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: moments.length - 1,
      PageDown: day > 0 ? days[day - 1].from + days[day - 1].list.length - 1 : 0, PageUp: day < days.length - 1 ? days[day + 1].from : moments.length - 1,
    }[e.key];
    if (to == null) return;
    e.preventDefault();
    e.stopPropagation();
    onPick(to);
  };

  const m = moments[at], { lang } = settings;
  const label = (d: string) => (d === today ? L('今天', 'Today') : d === addDays(today, -1) ? L('昨天', 'Yesterday') : fmtMonthDay(d, lang));
  return (
    <div ref={view} className="ln" role="slider" tabIndex={0} aria-label={L('以前的样子', 'Earlier versions')} aria-valuemin={1} aria-valuemax={moments.length} aria-valuenow={at + 1}
      aria-valuetext={`${fmtWhen(m.time, today, lang)}, ${m.text}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (!held.current) wave(null); }} onLostPointerCapture={up} onKeyDown={keys}
      onScroll={e => {
        const el = e.currentTarget;
        end.current = el.scrollLeft >= el.scrollWidth - el.clientWidth - 8;
        edges();
        if (el.scrollLeft < 160 && el.scrollWidth > el.clientWidth) onEdge();
      }}>
      <div className="ln-in">
        <i ref={sun} className="ln-sun" />
        {days.map(d => (
          <div key={d.day} className={cx('ln-d', at >= d.from && at < d.from + d.list.length && 'is-on')}>
            <div className="ln-ts">
              {d.list.map((x, i) => (
                <i key={x.hash} className={cx('ln-t', d.from + i === at && 'is-on', x.hash === NOW && 'is-now')} style={vars({ '--h': `${x.tall}px` })}
                  data-tip={x.hash === NOW ? L('现在，还没存', 'Now, not saved yet') : `${fmtWhen(x.time, x.day, lang)}  ${x.text}`} />
              ))}
            </div>
            <span>{label(d.day)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- the day as it was ---------- */
interface Tale { lines: Piece[][]; fresh: Set<string>; gone: Thing[]; zh: boolean }
interface Shown { id: string; tale?: Tale; rows: Row[]; same: boolean; gone: boolean; /** It came by while the line was being dragged. */ still: boolean }

/** What `path` said at `v`: a day as a sentence with its notes under it, any other page line by line. Told from the
    day it was saved on, so what was still ahead that evening is not already missed. */
async function read(path: string, v: Version, on: string, lang: Lang): Promise<Pick<Shown, 'tale' | 'rows'>> {
  const date = dateOf(path);
  if (!date) return { rows: pageAt(v.now, v.was, lang) };
  const { day, fresh, gone, rows } = dayAt(v.now ?? '', v.was, date, lang);
  const all = (await thingsFor([{ ...day, rest: [...day.rest, ...gone] }], lang)).get(date) ?? [];
  const kept = all.slice(0, all.length - gone.length), said = spoken(all.map(t => t.text), lang);
  return { tale: all.length ? { lines: recount(kept, date, on, said), fresh, gone: all.slice(kept.length), zh: said === 'zh' } : undefined, rows };
}

export function Past() {
  const { settings, sync, today, backend, ui } = useApp();
  const { moments, more } = useMoments();
  const [picked, setPicked] = useState<string | null>(null);
  const [wanted, setWanted] = useState('');
  const [every, setEvery] = useState(false);
  const [held, setHeld] = useState(false), holding = useRef(false);
  const hold = (on: boolean) => { holding.current = on; setHeld(on); };
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const { lang } = settings;

  const last = moments.length - 1, found = picked ? moments.findIndex(m => m.hash === picked) : last;
  const at = found < 0 ? last : found, m = moments[at];
  const path = m?.pages.includes(wanted) ? wanted : m?.pages[0] ?? '';
  const pick = (i: number) => {
    const to = Math.max(0, Math.min(last, i));
    if (to === 0) more();
    setEvery(false);
    setPicked(to === last ? null : moments[to].hash);
  };

  const hash = m?.hash, unsaved = sync.changes.length;
  useEffect(() => {
    if (!backend || !hash || !path) return;
    let on = true;
    const load = async () => {
      if (hash === NOW) await flush();
      const [v, disk] = await Promise.all([
        hash === NOW ? backend.git.version('HEAD', path).then(({ now }) => ({ now: null, was: now })) : versionAt(backend, hash, path),
        backend.readFile(path),
      ]);
      if (!on) return;
      const now = hash === NOW ? disk : v.now;
      const page = await read(path, { now, was: v.was }, m.day, lang);
      if (on) setShown({ id: `${hash} ${path}`, ...page, same: now != null && disk != null && !pageAt(now, disk, lang).some(touched), gone: now == null, still: holding.current });
    };
    void load().catch(() => { if (on) setShown({ id: `${hash} ${path}`, rows: [], same: true, gone: false, still: true }); });
    for (const d of [-1, 1, -2, 2]) {
      const near = moments[at + d];
      if (!near || near.hash === NOW) continue;
      const p = near.pages.includes(path) ? path : near.pages[0];
      void versionAt(backend, near.hash, p).then(v => read(p, v, near.day, lang)).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, hash, path, lang, unsaved, sync.phase === 'dirty', sync.last?.hash]);

  // ← → turn over saves from anywhere on the page
  const turn = useRef(pick), where = useRef(at);
  useEffect(() => { turn.current = pick; where.current = at; });
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!step || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || S.ui.overlay || S.ui.rest || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable], .pop')) return;
      e.preventDefault();
      turn.current(where.current + step);
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  if (moments.length < 2 || !m) return null;

  /** A page that was thrown away in this save is brought back from the save before it that still had it. */
  const source = shown?.gone ? [...moments.slice(0, at)].reverse().find(x => x.hash !== NOW && x.pages.includes(path))?.hash : hash;
  const isNow = hash === NOW, newest = isNow || (at === last && !unsaved);
  const back = async (whole: boolean) => {
    const from = whole ? hash! : source;
    if (!from || busy) return;
    const day = path.startsWith('journal/'), name = day ? pageName(path) : L(`「${pageName(path)}」`, pageName(path)), at = fmtWhen(m.time, today, lang);
    setBusy(true);
    try {
      const head = whole ? await restoreTo(from) : await restoreFile(from, path);
      setPicked(null);
      setWanted(path);
      if (head) undoable(L('换回', 'Going back'), () => void (whole ? restoreTo(head) : restoreFile(head, path)));
      toast({
        type: 'info', icon: 'undo', title: whole ? L(`整本都回到了${/^\d/.test(at) ? ' ' : ''}${at}`, `The whole journal is back to ${at}`) : shown?.gone ? L(`${name}找回来了`, `${name} is back`) : L(`${name}回到了${/^\d/.test(at) ? ' ' : ''}${at}`, `${name} is back to ${at}`),
        action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo }, life: 7000,
      });
    } catch (e) {
      toast({ type: 'bad', icon: 'warning', title: L('没换成', 'That didn’t work'), sub: String(e).replace(/^Error:\s*/, '').slice(0, 160) });
    } finally {
      setBusy(false);
    }
  };

  // the day a save was made on is named by the line above; anything else it touched is named here
  const alone = m.pages.length === 1 && path === dayPath(m.day);
  const names = alone ? [] : every ? m.pages : m.pages.slice(0, NAMES), rest = alone ? 0 : m.pages.length - names.length;
  return (
    <section className={cx('g-past', held && 'is-held')} aria-label={L('以前的样子', 'Earlier versions')} data-day={ui.day}>
      <Line moments={moments} at={at} onPick={pick} onEdge={more} onHold={hold} />
      <header className="past-h">
        <div className="past-w">
          {names.map(p => (
            <button key={p} type="button" className={cx(p === path && 'is-on')} aria-pressed={p === path} disabled={m.pages.length === 1} onClick={() => setWanted(p)}>{pageName(p)}</button>
          ))}
          {rest > 0 && <button type="button" onClick={() => setEvery(true)}>{L(`还有 ${rest} 页`, `${rest} more`)}</button>}
          <time>{isNow ? L('现在', 'Now') : fmtWhen(m.time, today, lang)}</time>
          <b>{m.text}{m.more > 0 && L(`，还有 ${m.more} 处`, ` and ${m.more} more`)}</b>
          {!isNow && shown?.same && <span><Icon n="check" />{L('现在也是这样', 'Same as now')}</span>}
        </div>
        <div className="past-a">
          {!isNow && source && shown && !shown.same && <button type="button" className="btn" disabled={busy} onClick={() => void back(false)}><Icon n="undo" />{shown.gone ? L('找回来', 'Bring it back') : L('换回这个样子', 'Go back to this')}</button>}
          {!newest && <button type="button" className="btn ghost past-all" disabled={busy} aria-label={L('整本换回', 'Whole journal')} data-tip={L('整本都回到那时候', 'Take the whole journal back to then')} onClick={() => void back(true)}><Icon n="notebook" /></button>}
        </div>
      </header>
      {shown?.tale && <Told key={path} {...shown.tale} still={shown.still} />}
      {shown && shown.rows.length > 0 && <PageText key={`${path} rows`} rows={shown.rows} still={shown.still} />}
      {shown && !shown.tale && !shown.rows.length && <p className="past-none">{L('那时候还什么都没写。', 'Nothing on it yet.')}</p>}
    </section>
  );
}
