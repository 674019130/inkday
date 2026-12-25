/* Carrying a day out of the app: as formatted words, as words with pictures, or as a card. What you see is exactly
   what gets copied. */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtMonthDay, fmtWeekday } from '../core/dates';
import { asEmoji, lay, moodOf, type Piece } from '../core/sentence';
import { emojiOf } from '../core/iconsCatalog';
import { S, L, useApp } from '../app/store';
import { copyFormatted, copyPicture, emojiText, langOf, savePicture, sentenceOf, useThings } from '../app/share';
import { copyText } from '../app/export';
import { report } from '../app/rhythm';
import { useTrap } from './pop';
import { reduced } from './fx';
import { Seg } from './Seg';
import { cx, Icon, vars } from './bits';
import { Doll } from './Brand';
import { drawCard, pngOf, SKIES, type CardSpec, type SkyId } from './shareCard';

type Mode = 0 | 1 | 2;
const PICTURE = 2;
const KEY = 'inkday:share';
/** A saved `sky` is from before the storm was on offer, so only a `pick` outranks the default. */
const remembered = (): { mode: Mode; sky: SkyId | null } => {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // 雨后 gave its place to 起风
    if (x.pick === 'rain') x.pick = 'breeze';
    return { mode: [0, 1, 2].includes(x.mode) ? x.mode : PICTURE, sky: SKIES.some((s) => s.id === x.pick) ? x.pick : null };
  } catch {
    return { mode: PICTURE, sky: null };
  }
};

const stormNow = (): SkyId => (document.documentElement.dataset.theme === 'dark' ? 'gale' : 'squall');

function Formatted({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {lay(pieces).map(({ s, p }, i) => {
        const T = 's' in p ? 'span' : p.struck ? 's' : p.thing.top ? 'b' : 'span';
        const gap = s.startsWith(' ');
        return <Fragment key={i}>{gap && ' '}<T className={'thing' in p ? 'mine' : p.note ? 'note' : undefined}>{gap ? s.slice(1) : s}</T>{'s' in p && p.br && <br />}</Fragment>;
      })}
    </>
  );
}

/** The real card at preview size. A new sky fades in over the old one. */
function Picture({ spec }: { spec: CardSpec }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    drawCard(spec, 1)
      .then((c) => {
        const el = host.current;
        if (!live || !el) return;
        const old = [...el.children];
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', L('分享图预览', 'Card preview'));
        el.style.aspectRatio = `${c.width} / ${c.height}`;
        el.append(c);
        setReady(true);
        const gone = () => old.forEach((o) => o.remove());
        if (reduced() || !old.length) gone();
        else c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }).finished.then(gone, gone);
      })
      .catch((e) => live && report(e));
    return () => { live = false; };
  }, [spec]);
  return <div className={cx('sh-pic', ready && 'ready')} ref={host} />;
}

export function Share({ close }: { close: () => void }) {
  useApp();
  const date = S.ui.view === 'today' ? S.ui.day : S.today;
  const things = useThings(date);
  const lang = langOf(things);
  const pieces = sentenceOf(things, date);
  const [mode, setMode] = useState<Mode>(() => remembered().mode);
  const [sky, setSky] = useState<SkyId>(() => remembered().sky ?? stormNow());
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  useTrap(ref);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  const sig = JSON.stringify([pieces, sky, date, lang]);
  const spec = useMemo<CardSpec>(
    () => ({ sky, pieces, date: fmtMonthDay(date, lang), weekday: fmtWeekday(date, lang), mood: moodOf(things) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the store is mutable; the signature stands for all of it
    [sig],
  );

  // the panel grows or shrinks to the chosen way instead of jumping
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const from = tall.current;
    const to = el.offsetHeight;
    tall.current = to;
    if (from && from !== to && !reduced())
      el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 300, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  }, [mode]);

  const pick = (m: Mode, s: SkyId | null = remembered().sky) => {
    setMode(m);
    setDone(false);
    localStorage.setItem(KEY, JSON.stringify({ mode: m, pick: s }));
  };
  const png = () => drawCard(spec, 2).then(pngOf);
  const copy = async () => {
    try {
      if (mode === 0) await copyFormatted(pieces);
      else if (mode === 1) await copyText(emojiText(pieces));
      else await copyPicture(png());
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 1800);
    } catch (e) {
      report(e);
    }
  };
  const save = () => savePicture(png(), `inkday-${date}.png`).catch(report);

  // On the document, so the keys still answer when a click has left focus nowhere.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && pieces.length && !getSelection()?.toString()) { e.preventDefault(); void copy(); }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  });

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className={cx('sheet share', mode === PICTURE && 'pic')}
      role="dialog"
      aria-modal="true"
      aria-label={L('分享这一天', 'Share this day')}
    >
      {!pieces.length ? (
        <div className="p-none"><Doll mood={0} /><span>{L('这一天还没写什么', 'Nothing on this day yet')}</span></div>
      ) : (
        <>
          <div className="sh-body" ref={body}>
            {mode === PICTURE ? <Picture spec={spec} /> : (
              <p className={cx('sh-text', mode !== 0 && 'plain')}>{mode === 0 ? <Formatted pieces={pieces} /> : asEmoji(pieces, emojiOf)}</p>
            )}
          </div>
          <div className="sh-bar">
            <Seg label={L('分享方式', 'Share as')} value={mode} onPick={(i) => pick(i as Mode)}
              items={[L('格式', 'Rich'), 'Emoji', L('图片', 'Card')]} />
            <span className="sp" />
            {mode === PICTURE && (
              <div className="sh-skies" role="group" aria-label={L('天空', 'Sky')}>
                {SKIES.map((s) => (
                  <button key={s.id} type="button" aria-pressed={s.id === sky} aria-label={L(s.zh, s.en)} data-tip={L(s.zh, s.en)}
                    style={vars({ '--a': s.dots[0], '--b': s.dots[1] })} onClick={() => { setSky(s.id); pick(PICTURE, s.id); }} />
                ))}
              </div>
            )}
            {mode === PICTURE && <button type="button" className="tb-btn" aria-label={L('保存图片', 'Save image')} data-tip={L('保存图片', 'Save image')} onClick={() => void save()}><Icon n="download" /></button>}
            <button type="button" className={cx('btn primary', done && 'ok')} onClick={() => void copy()}>
              <Icon key={String(done)} n={done ? 'check' : 'copy'} className={done ? 'draw' : undefined} />
              <span>{done ? L('已复制', 'Copied') : L('复制', 'Copy')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
