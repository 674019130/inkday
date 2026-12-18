/* Renders one line of markdown as words: people, tags, works and projects read as part of the sentence. */
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { WorkKind } from '../core/model';
import { mergeImplicit, tokenize, type Tok } from '../core/inline';
import { personGuesses } from '../core/guess';
import { S, L, personOf, projOf } from '../app/store';
import { confirmGuess, go, ignoreGuess, jumpList, lex, openPerson } from '../app/actions';
import { useEntities } from '../app/entities';
import { Avatar, cx, vars, Icon } from './bits';
import { openUrl } from './open';
import type { IconName } from './icons';
import { Math as TeX } from './math';
import { reduced } from './fx';

export const KINDS: Record<WorkKind | 'place', { h: number; icon: IconName }> = {
  book: { h: 70, icon: 'book' },
  film: { h: 350, icon: 'film' },
  music: { h: 295, icon: 'disc' },
  game: { h: 120, icon: 'game' },
  place: { h: 160, icon: 'place' },
};

const stop = (fn: () => void) => (e: { stopPropagation(): void }) => { e.stopPropagation(); fn(); };
const keyAct = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(); }
};

export function Who({ names }: { names: string[] }) {
  const shown = names.map(n => personOf(n)?.name ?? n);
  const act = () => openPerson(names[0]);
  return (
    <a className={'tok who' + (names.length > 1 ? ' duo' : '')} role="button" tabIndex={0} onClick={stop(act)} onKeyDown={keyAct(act)}>
      {names.map((n, i) => <Avatar key={i} name={n} />)}
      {shown.join(L('、', ', '))}
    </a>
  );
}

export function Proj({ id }: { id: string }) {
  const p = projOf(id);
  if (!p) return <>{id}</>;
  const act = () => go('project', { proj: p.id });
  return (
    <a className="tok proj" role="button" tabIndex={0} style={vars({ '--h': p.h })} onClick={stop(act)} onKeyDown={keyAct(act)}>
      <Icon n="folder" solid />{p.name}
    </a>
  );
}

export function Work({ v, kind }: { v: string; kind: WorkKind | 'place' }) {
  const k = KINDS[kind];
  const open = () => { if (kind !== 'place') S.ui.workKind = kind; jumpList(kind === 'place' ? 'l-place' : 'l-works'); };
  return (
    <a className="tok work" role="button" tabIndex={0} data-kind={kind} style={vars({ '--h': k.h })} onClick={stop(open)} onKeyDown={keyAct(open)}>
      {kind === 'place' || kind === 'game' ? <><Icon n={k.icon} solid />{v}</> : <><span className="qm">《</span>{v}<span className="qm">》</span></>}
    </a>
  );
}

/** A person the recognizer found in plain text. Nothing changes until it is confirmed (written as
    `@name`) or ignored (added to `.inkday/ignored.md`). */
function Guess({ t, task }: { t: Extract<Tok, { t: 'guess' }>; task: string }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const close = () => {
    if (!open || closing) return;
    if (reduced()) { setOpen(false); return; }
    setClosing(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setClosing(false); setOpen(false); }, 120);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!host.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent | globalThis.KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, closing]);
  const known = personOf(t.v);
  const toggle = () => { if (open) close(); else { clearTimeout(timer.current); setClosing(false); setOpen(true); } };
  return (
    <span ref={host} className={cx('tok guess', open && 'open')}>
      <span role="button" tabIndex={0} aria-expanded={open} aria-label={L(`${t.v}，可能是人名`, `${t.v}, possibly a person`)}
        data-tip={open ? undefined : L('像是人名', 'Looks like a person')}
        onClick={stop(toggle)}
        onKeyDown={keyAct(toggle)}>{t.v}</span>
      {open && (
        <span className={cx('pop guess-pop', closing && 'out')} role="menu" onClick={e => e.stopPropagation()}>
          <button type="button" className="opt" role="menuitem" autoFocus onClick={() => { setOpen(false); setClosing(false); confirmGuess(task, t.at, t.v); }}>
            {known ? <Avatar name={known.id} /> : <Icon n="user-check" />}<b>{L(`标为人物 @${t.v}`, `Mark as @${t.v}`)}</b>
          </button>
          <button type="button" className="opt" role="menuitem" onClick={() => { setOpen(false); setClosing(false); ignoreGuess(t.v); }}>
            <Icon n="question" /><b>{L('不是人名，不再提示', 'Not a person, stop suggesting')}</b>
          </button>
        </span>
      )}
    </span>
  );
}

function one(t: Tok, i: number, hotTime: boolean, math: boolean, task?: string): ReactNode {
  switch (t.t) {
    case 'guess': return task ? <Guess key={i} t={t} task={task} /> : <Fragment key={i}>{t.v}</Fragment>;
    case 'text': return <Fragment key={i}>{t.v}</Fragment>;
    case 'tag': {
      const act = () => jumpList('tag:' + t.v);
      return <a key={i} className="tok tag" role="button" tabIndex={0} style={vars({ '--h': tagHue(t.v) })} onClick={stop(act)} onKeyDown={keyAct(act)}><b>#</b>{t.v}</a>;
    }
    case 'proj': return <Proj key={i} id={t.id} />;
    case 'work': return <Work key={i} v={t.v} kind={t.kind} />;
    case 'place': return <Work key={i} v={t.v} kind="place" />;
    case 'time': return <span key={i} className={'tok time' + (hotTime ? ' hot' : '')}><Icon n="time" />{t.v}</span>;
    case 'date': {
      const act = t.key ? () => go('today', { day: t.key! }) : undefined;
      return <span key={i} className={cx('tok date', act && 'is-link')} role={act ? 'button' : undefined} tabIndex={act ? 0 : undefined} onClick={act ? stop(act) : undefined} onKeyDown={act ? keyAct(act) : undefined}><Icon n="calendar" />{t.v}</span>;
    }
    case 'money': return <span key={i} className="tok money">{t.v}</span>;
    case 'carry': return <span key={i} className="tok carry" data-tip={L(`从 ${t.v} 带过来`, `Carried over from ${t.v}`)}><Icon n="enter" />{t.v}</span>;
    case 'url':
    case 'link': {
      const gh = /github\.com/.test(t.href);
      const act = () => void openUrl(t.href);
      return <a key={i} className="tok link" role="button" tabIndex={0} data-tip={t.href} onClick={stop(act)} onKeyDown={keyAct(act)}><Icon n={gh ? 'github' : 'link'} solid={gh} />{t.t === 'url' ? t.v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : t.v}</a>;
    }
    case 'math': return math ? <TeX key={i} src={t.v} /> : <Fragment key={i}>${t.v}$</Fragment>;
    case 'bold': return <strong key={i}>{t.v}</strong>;
    case 'em': return <em key={i}>{t.v}</em>;
    case 'code': return <code key={i} className="ic-code">{t.v}</code>;
    case 'who': return null;
  }
}

const TAG_H: Record<string, number> = { 工作: 250, work: 250, 健康: 150, health: 150, 家: 30, home: 30, 礼物: 0, gift: 0 };
export const tagHue = (n: string) => TAG_H[n.toLowerCase()] ?? [...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

/** Consecutive @people separated only by spaces become one group with stacked avatars. */
export function renderToks(toks: Tok[], opts: { hotTime?: boolean; math?: boolean; task?: string } = {}): ReactNode[] {
  const out: ReactNode[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === 'who') {
      const names = [t.id ?? t.v];
      let j = i + 1;
      while (j + 1 < toks.length && toks[j].t === 'text' && /^\s+$/.test((toks[j] as { v: string }).v) && toks[j + 1].t === 'who') {
        const w = toks[j + 1] as Extract<Tok, { t: 'who' }>;
        names.push(w.id ?? w.v);
        j += 2;
      }
      i = j - 1;
      out.push(<Who key={'w' + i} names={names} />);
      continue;
    }
    out.push(one(t, i, !!opts.hotTime, !!opts.math, opts.task));
  }
  return out;
}

/** `task` makes the line's recognizer suggestions actionable; without it none are shown. */
export function Line({ text, date, math, task }: { text: string; date?: string; math?: boolean; task?: string }) {
  const found = useEntities(task ? text : null);
  let toks = tokenize(text, lex(), { today: date ?? S.today, math });
  if (task && found?.length) toks = mergeImplicit(toks, personGuesses(found, S.vault));
  return <>{renderToks(toks, { hotTime: date === S.today, math, task })}</>;
}

/** The same words with nothing pressable inside, for rows that are themselves one button
    (search hits, review lists, record sources). */
export function Quiet({ text, date }: { text: string; date?: string }) {
  const toks = tokenize(text, lex(), { today: date ?? S.today });
  return (
    <>
      {toks.map((t, i) => {
        switch (t.t) {
          case 'who': {
            const id = t.id ?? t.v;
            return <span key={i} className="tok who"><Avatar name={id} />{personOf(id)?.name ?? t.v}</span>;
          }
          case 'proj': {
            const p = projOf(t.id);
            return p ? <span key={i} className="tok proj" style={vars({ '--h': p.h })}><Icon n="folder" solid />{p.name}</span> : <Fragment key={i}>{t.id}</Fragment>;
          }
          case 'tag': return <span key={i} className="tok tag" style={vars({ '--h': tagHue(t.v) })}><b>#</b>{t.v}</span>;
          case 'work':
          case 'place': {
            const kind = t.t === 'place' ? 'place' : t.kind;
            const k = KINDS[kind];
            return (
              <span key={i} className="tok work" data-kind={kind} style={vars({ '--h': k.h })}>
                {kind === 'place' || kind === 'game' ? <><Icon n={k.icon} solid />{t.v}</> : <><span className="qm">《</span>{t.v}<span className="qm">》</span></>}
              </span>
            );
          }
          case 'date': return <span key={i} className="tok date"><Icon n="calendar" />{t.v}</span>;
          case 'url':
          case 'link': return <span key={i} className="tok link"><Icon n={/github\.com/.test(t.href) ? 'github' : 'link'} />{t.t === 'url' ? t.v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : t.v}</span>;
          case 'guess': return <Fragment key={i}>{t.v}</Fragment>;
          default: return one(t, i, false, false);
        }
      })}
    </>
  );
}
