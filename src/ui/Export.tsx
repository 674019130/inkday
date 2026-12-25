/* A stretch of the journal leaving the app. The page makes way for the sky, one long sheet of paper comes down from above
   the window, and a sentence beside it says what will be saved; its words are what can be changed. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { around, asMarkdown, beyond, fileName, select, SPANS, spanName, spanWord, stretches, type PaperDay, type Range, type Span } from '../core/stretch';
import { spoken } from '../core/sentence';
import type { Lang } from '../core/model';
import { S, L, emit, useApp } from '../app/store';
import { exportBook, exportMarkdown, revealExport } from '../app/export';
import { native, report } from '../app/rhythm';
import { Foot, Head, lightOf, monthPart, partsOf, PAGE, SKY, type Ink } from './paper/Paper';
import { inkFor, lightOn, PAPER } from './paper/ink';
import { byMonth, monthTitle, press } from './paper/press';
import { fall, fly, regroup, rise, stick, twirl } from './paper/moves';
import { afterPaint, reduced, restart, wait } from './fx';
import { useTrap } from './pop';
import { cx, Icon, vars } from './bits';
import { Doll } from './Brand';
import { Seg } from './Seg';
import { Word } from './Word';
import { headOf, SKIES, type HeadArt, type SkyId } from './shareCard';
import { toast } from './toast';

/** Paper is white, so only skies that are bright melt into it. */
const BRIGHT: SkyId[] = ['dawn', 'day', 'breeze', 'squall'];
const KEY = 'inkday:export';
interface Choice { text: boolean; span: Span; sky: SkyId; notes: boolean }
function remembered(): Choice {
  let x: Partial<Choice> = {};
  try { x = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* start afresh */ }
  if ((x.sky as string) === 'rain') x.sky = 'breeze';
  return {
    text: x.text === true,
    span: SPANS.includes(x.span as Span) ? x.span! : 'month',
    // until one is picked, it hangs in the weather the app is showing
    sky: BRIGHT.includes(x.sky!) ? x.sky! : ({ base: 'dawn', summer: 'day', storm: 'squall', shade: 'breeze', lake: 'breeze', snow: 'breeze' } as const)[S.settings.pal],
    notes: x.notes !== false,
  };
}

const standing = () => {
  const { exporting, view, month, day } = S.ui;
  if (exporting?.date) return exporting.date;
  if (view === 'days') return day.startsWith(month) ? day : `${month}-28`;
  return view === 'today' ? day : S.today;
};

/** The pages fade back in: styles/rest.css. */
const BACK = 320;
/** Longer than this, and the paper comes down with the rest of its writing still on the way. */
const PATIENCE = 500;
/** How much of a very long Markdown file is shown. */
const ROWS = 600;

/** What the sentence asks for; the paper follows as fast as it can move. */
interface Want { range: Range; notes: boolean; text: boolean }

/* ---------- the paper ---------- */

const Month = memo(function Month({ ym, title, days, before, after, ink }: { ym: string; title?: string; days: PaperDay[]; before: string; after: string; ink: Ink }) {
  const light = days.map(lightOn), over = title ? monthPart(ym, title) : null;
  const from = `color-mix(in oklab, ${before}, ${light[0]})`, opens = before === PAPER, ends = after === PAPER;
  return (
    <div className="ex-month">
      {over && <div className={cx('lf-in ex-day', opens && 'opens')} data-day={over.day} style={{ paddingTop: opens ? 0 : over.gap, ...vars({ '--t0': from, '--t1': from, '--t2': from }) }}>{over.el}</div>}
      {days.map((d, i) => {
        const [when, ...parts] = partsOf(d, ink), first = !i && !title && opens;
        return (
          <section key={d.date} className={cx('lf-in ex-day', first && 'opens', ends && i === days.length - 1 && 'ends')} data-day={d.date}
            style={{ paddingTop: first ? 0 : when.gap, ...lightOf(light[i - 1] ?? before, light[i], light[i + 1] ?? after) }}>
            {when.el}
            {parts.map((p, n) => <div key={n} className={p.note ? 'lf-x' : undefined} style={{ marginTop: p.gap }}>{p.el}</div>)}
          </section>
        );
      })}
    </div>
  );
});

/** The sky at its head. A new one comes up over the last. */
function Sky({ art }: { art: HeadArt | null }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el || !art) return;
    const old = [...el.children], im = new Image();
    im.alt = '';
    im.src = art.sky;
    el.append(im);
    const gone = () => old.forEach((o) => o.remove());
    if (reduced() || !old.length) return gone();
    im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: 'ease-out' }).finished.then(gone, gone);
  }, [art]);
  return <span className="ex-photo" ref={host} aria-hidden="true" />;
}

function Text({ days, range, lang }: { days: PaperDay[]; range: Range; lang: Lang }) {
  const rows = useMemo(() => asMarkdown(days, range, lang, S.today).trimEnd().split('\n'), [days, range, lang]);
  return (
    <pre className="ex-md">
      {rows.slice(0, ROWS).map((l, i) => <span key={i} className={/^#/.test(l) ? 'h' : /^\s*- \[ \]/.test(l) ? 'open' : undefined}>{l}{'\n'}</span>)}
      {rows.length > ROWS && <em>{L(`后面还有 ${rows.length - ROWS} 行，都会存下来`, `${rows.length - ROWS} more lines will be saved too`)}</em>}
    </pre>
  );
}

/* ---------- which stretch ---------- */

/** What the days of a stretch looked like outside, as one thin line. */
function bandOf(days: PaperDay[]): string {
  const n = Math.min(days.length, 14), at = Array.from({ length: n }, (_, i) => lightOn(days[Math.floor((i * days.length) / n)]));
  return `linear-gradient(to right, ${at.length > 1 ? at.join(', ') : `${at[0]}, ${at[0]}`})`;
}

function Stretches({ all, range, onPick, close }: { all: PaperDay[]; range: Range; onPick: (r: Range) => void; close: () => void }) {
  const { settings: { lang }, today } = useApp();
  const written = useMemo(() => all.map((d) => d.date), [all]);
  const rows = useMemo(() => stretches(range.span, written).map((r) => {
    const days = all.filter((d) => d.date >= r.from && d.date <= r.until);
    return { r, n: days.length, band: bandOf(days) };
  }), [all, written, range.span]);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = list.current, on = el?.querySelector<HTMLElement>('.is-sel');
    if (el && on) el.scrollTop = on.offsetTop - el.offsetTop - (el.clientHeight - on.offsetHeight) / 2;
  }, [range.span]);
  return (
    <>
      <Seg label={L('多长一段', 'How long')} items={[L('周', 'Week'), L('月', 'Month'), L('年', 'Year'), L('全部', 'All')]} value={SPANS.indexOf(range.span)}
        onPick={(i) => onPick(around(SPANS[i], all.filter((d) => d.date >= range.from && d.date <= range.until).at(-1)?.date ?? range.from, written))} />
      <div className="ex-list" ref={list} key={range.span}>
        {rows.map(({ r, n, band }, i) => {
          const on = r.from === range.from;
          return (
            <button key={r.from} type="button" className={cx('opt', on && 'is-sel')} aria-pressed={on} style={vars({ '--i': Math.min(i, 9) })} onClick={() => { onPick(r); close(); }}>
              <b>{spanName(r, lang, today)}</b>
              <i className="ex-band" style={{ backgroundImage: band }} />
              <small>{L(`${n} 天`, n > 1 ? `${n} days` : '1 day')}</small>
              <Icon n="check" className="opt-chk" />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** A word that turns over where it stands when it changes. */
function Turning({ say, tip, off, onTurn }: { say: string; tip: string; off?: boolean; onTurn: () => void }) {
  const el = useRef<HTMLButtonElement>(null), was = useRef(say);
  useLayoutEffect(() => {
    if (was.current === say) return;
    was.current = say;
    if (!reduced()) el.current?.animate([{ opacity: 0, transform: 'perspective(400px) translateY(0.4em) rotateX(-70deg)' }, { opacity: 1, transform: 'perspective(400px)' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [say]);
  return <button ref={el} type="button" className="g-w" data-tip={tip} aria-label={`${say}, ${tip}`} disabled={off} onClick={onTurn}>{say}</button>;
}

/* ---------- the scene ---------- */

export function Export() {
  const { settings: { lang: ours, pal }, today } = useApp();
  const all = useMemo(() => select(S.vault.days, { from: '', until: '~' }, true), []);
  const written = useMemo(() => all.map((d) => d.date), [all]);
  const [sky, setSky] = useState(() => remembered().sky);
  const [want, setWant] = useState<Want>(() => {
    const { span, text, notes } = remembered();
    return { range: around(S.ui.exporting?.span ?? span, standing(), written), text, notes };
  });
  const [hung, setHung] = useState<Want | null>(null);
  const [inks, setInks] = useState<ReadonlyMap<string, Ink>>(new Map());
  const [art, setArt] = useState<HeadArt | null>(null);
  const [phase, setPhase] = useState<'' | 'asking' | 'binding' | 'leaving'>('');

  const ref = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), leaf = useRef<HTMLElement>(null);
  const alive = useRef(true), moving = useRef(false), asked = useRef(want), shown = useRef<Want | null>(null), wants = useRef(sky);
  const pots = useRef(new Map<string, Promise<Ink>>());

  /** What there is to know about a stretch, whichever way it is shown. Notes are always counted in, so leaving them out or
      taking them along again needs nothing new. */
  const about = useCallback((range: Range) => {
    const full = all.filter((d) => d.date >= range.from && d.date <= range.until);
    const lang = spoken(full.flatMap((d) => [...[...d.top, ...d.rest].map((t) => t.task.text), d.notes]), S.settings.lang);
    return { full, lang, months: byMonth(full) };
  }, [all]);
  const inkOf = useCallback((range: Range, ym: string) => {
    const { months, lang } = about(range), key = `${range.span === 'week' ? range.from : ''} ${lang} ${ym}`;
    let p = pots.current.get(key);
    if (!p) pots.current.set(key, (p = inkFor(months.find(([m]) => m === ym)![1], lang)));
    return p;
  }, [about]);

  const now = useMemo(() => about(want.range), [about, want.range]);
  const on = useMemo(() => (hung ? { ...hung, ...about(hung.range) } : null), [about, hung]);
  const days = useMemo(() => (!on ? [] : on.notes ? on.full : select(S.vault.days, on.range, false)), [on]);
  const jotted = useMemo(() => now.full.some((d) => d.notes || d.extra.length), [now]);
  const bare = !want.notes && !now.full.some((d) => d.top.length || d.rest.length);

  useTrap(ref);
  useEffect(() => {
    alive.current = true;
    view.current?.focus({ preventScroll: true });
    return () => { alive.current = false; };
  }, []);

  // the sheet grows with the window it hangs in
  useLayoutEffect(() => {
    const fit = () => ref.current?.style.setProperty('--k', String(Math.round(Math.max(0.92, Math.min(1.24, innerHeight / 780, innerWidth / 1080)) * 100) / 100));
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);

  /* ---------- the paper follows the sentence ---------- */
  const follow = useCallback(async () => {
    if (moving.current) return;
    moving.current = true;
    try {
      // React flushes nothing from inside an effect, and painting a sky holds up the frame the scene opens in
      await (shown.current ? null : new Promise<void>((r) => afterPaint(r)));
      while (alive.current && shown.current !== asked.current) {
        const to = asked.current, was = shown.current, el = leaf.current!, v = view.current!;
        const got = new Map<string, Ink>();
        const put = (fresh = false) => { shown.current = to; flushSync(() => { if (fresh) setInks(new Map(got)); setHung(to); }); };
        if (was?.range === to.range) {
          if (was.text !== to.text) await twirl(el, () => { v.scrollTop = 0; put(); });
          else regroup(el, v, () => put());
          continue;
        }
        const first = about(to.range).months[0]?.[0];
        const ready = Promise.all([first && inkOf(to.range, first).then((k) => got.set(first, k)), was ? null : headOf(wants.current, PAGE.w, SKY).then(setArt)]);
        await Promise.all([was && rise(el, v), Promise.race([ready, wait(was ? PATIENCE : PATIENCE * 2)])]);
        if (!alive.current) return;
        // asked for another one while this was on its way up
        if (asked.current.range !== to.range) continue;
        put(true);
        v.scrollTop = 0;
        fall(el, v);
        stick(el);
      }
    } catch (e) { report(e); }
    finally { moving.current = false; }
  }, [about, inkOf]);
  useEffect(() => { asked.current = want; void follow(); }, [want, follow]);

  // the months after the first are written while it is being read
  const { range: hangs } = hung ?? {};
  useEffect(() => {
    if (!hangs) return;
    let live = true;
    void (async () => {
      for (const [ym] of about(hangs).months) {
        const ink = await inkOf(hangs, ym);
        if (!live) return;
        setInks((m) => (m.get(ym) === ink ? m : new Map(m).set(ym, ink)));
      }
    })().catch(report);
    return () => { live = false; };
  }, [hangs, about, inkOf]);

  const ask = (c: Partial<Want>) => {
    const next = { ...asked.current, ...c };
    setWant(next);
    localStorage.setItem(KEY, JSON.stringify({ text: next.text, notes: next.notes, span: next.range.span, sky: wants.current }));
  };
  const [back, forth] = ([-1, 1] as const).map((n) => (want.range.span === 'all' ? undefined : beyond(want.range, n, written)));
  const stepTo = (day?: string) => { if (day) ask({ range: around(want.range.span, day, written) }); };
  const turnSky = () => {
    const next = BRIGHT[(BRIGHT.indexOf(sky) + 1) % BRIGHT.length];
    wants.current = next;
    setSky(next);
    void headOf(next, PAGE.w, SKY).then((a) => alive.current && wants.current === next && setArt(a), report);
    ask({});
    restart(leaf.current?.querySelector('.doll'), 'swinging', 1300);
  };

  /* ---------- out ---------- */
  const leave = async (gone: Promise<void>) => {
    const root = document.documentElement;
    setPhase('leaving');
    S.ui.exporting = undefined;
    root.dataset.waking = '';
    emit();
    await Promise.all([gone, wait(reduced() ? 0 : BACK)]);
    delete root.dataset.waking;
    if (S.ui.overlay === 'export') S.ui.overlay = null;
    emit();
  };
  const close = () => { if (phase !== 'leaving') void leave(leaf.current && view.current ? rise(leaf.current, view.current) : Promise.resolve()); };

  const nothing = !now.full.length || bare;
  const save = async () => {
    if (phase || nothing) return;
    const { range, notes, text } = want, { lang } = now;
    const out = notes ? now.full : select(S.vault.days, range, false);
    let name: string | null = null;
    setPhase('asking');
    try {
      if (text) name = await exportMarkdown(fileName(range, 'md'), asMarkdown(out, range, lang, today));
      else {
        const { html, spec } = await press({ range, days: out, lang, sky: (await headOf(sky, PAGE.w, SKY, true)).sky });
        name = await exportBook(fileName(range, 'pdf'), html, spec, () => alive.current && setPhase((p) => (p === 'asking' ? 'binding' : p)));
      }
    } catch (e) { report(e); }
    if (name) toast({
      type: 'ok', icon: 'check-circle', title: L('存好了', 'Saved'), sub: name,
      action: native() ? { label: L('在访达中显示', 'Show in Finder'), fn: () => void revealExport().catch(report) } : undefined,
    });
    if (!alive.current || !S.ui.exporting) return;
    if (name && leaf.current && view.current) return leave(fly(leaf.current, view.current));
    setPhase('');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey, el = e.target as HTMLElement;
      const go = (fn: () => void) => { e.preventDefault(); fn(); };
      if (e.key === 'Escape') return go(close);
      if (phase) return;
      if (mod && e.key === '[') return go(() => stepTo(back));
      if (mod && e.key === ']') return go(() => stepTo(forth));
      if (!mod && !e.altKey && e.key === 'Enter' && !el.closest('button, [role="button"]')) go(() => void save());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const { doll } = SKIES.find((s) => s.id === sky)!;
  const word = spanWord(want.range, ours, today), busy = phase === 'asking' || phase === 'binding';
  const stretch = (
    <Word label={L(`换一段，现在是${word}`, `Another stretch, now ${word}`)} pop={(shut) => <Stretches all={all} range={want.range} onPick={(range) => ask({ range })} close={shut} />}>{word}</Word>
  );
  const format = <Turning say={want.text ? 'Markdown' : L('PDF', 'a PDF')} tip={want.text ? L('换成 PDF', 'As a PDF instead') : L('换成 Markdown', 'As Markdown instead')} onTurn={() => ask({ text: !want.text })} />;
  const jots = <Turning say={want.notes ? L('随记也带上', 'notes included') : L('不带随记', 'without the notes')} tip={want.notes ? L('不带随记', 'Leave the notes out') : L('带上随记', 'Take the notes along')} onTurn={() => ask({ notes: !want.notes })} />;

  const months = byMonth(days), several = !!on && on.months.length > 1;
  const at = months.findIndex(([ym]) => !inks.has(ym)), up = at < 0 ? months : months.slice(0, at);

  return (
    <div ref={ref} className={cx('ex', phase === 'leaving' && 'out', busy && 'busy')} role="dialog" aria-modal="true" aria-label={L('导出', 'Export')} aria-busy={busy}>
      {pal === 'base' && art && <i className="ex-air" style={{ backgroundImage: `url("${art.air}")` }} />}
      <div className="ex-view" ref={view} tabIndex={-1} onClick={(e) => { if (!(e.target as Element).closest('.leaf, .ex-in')) close(); }}>
        <div className="ex-say">
          <div className="ex-in" inert={busy || phase === 'leaving'}>
            {!written.length ? <h1>{L('先写一天，再来存。', 'Write a day first, then come back for it.')}</h1> : (
              <h1>
                {ours === 'zh'
                  ? <><span>把{stretch}存成 {format}{jotted ? '，' : '。'}</span>{jotted && <> <span>{jots}。</span></>}</>
                  : <>Save {stretch} as {format}{jotted && <>, {jots}</>}.</>}
              </h1>
            )}
            {written.length > 0 && (
              <button type="button" className="btn primary" disabled={nothing || busy} onClick={() => void save()}>
                {busy ? <i className="spin" /> : <Icon n="download" />}{busy ? L('正在存…', 'Saving…') : L('存下来', 'Save')}{!busy && <kbd>↵</kbd>}
              </button>
            )}
          </div>
        </div>
        <div className="ex-hang">
          <article ref={leaf} className={cx('leaf', !hung && 'off', on?.text && 'text')} lang={on?.lang === 'zh' ? 'zh-CN' : 'en'} aria-label={L('纸上的样子', 'What it looks like on paper')}>
            {on && (on.text ? <Text days={days} range={on.range} lang={on.lang} /> : (
              <>
                <Head range={on.range} days={days} lang={on.lang}>
                  <button type="button" className="ex-sky" data-tip={L('换一片天', 'Another sky')} aria-label={L('换一片天', 'Another sky')} disabled={!!phase} onClick={turnSky}>
                    <Sky art={art} />
                    <span className="hang" style={{ left: `${doll * 100}%` }}><Doll mood={days.length ? 2 : 0} /></span>
                  </button>
                </Head>
                {up.map(([ym, mine], i) => (
                  <Month key={ym} ym={ym} title={several ? monthTitle(ym, on.range, on.lang) : undefined} days={mine} ink={inks.get(ym)!}
                    before={i ? lightOn(months[i - 1][1].at(-1)!) : PAPER} after={months[i + 1] ? lightOn(months[i + 1][1][0]) : PAPER} />
                ))}
                {!days.length && <p className="ex-none">{written.length ? L('这里只有随记。', 'Only notes here.') : L('还是一张白纸。', 'Still a blank sheet.')}</p>}
                <Foot />
              </>
            ))}
          </article>
        </div>
      </div>
      <div className="ex-top" data-tauri-drag-region />
      <button type="button" className="tb-btn ex-x" aria-label={L('关上', 'Close')} data-tip={L('关上', 'Close')} data-kbd="esc" onClick={close}><Icon n="close" /></button>
    </div>
  );
}
