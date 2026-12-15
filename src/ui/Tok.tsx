/* Renders one line of markdown as words: people, tags, works and projects read as part of the sentence. */
import { Fragment, type ReactNode } from 'react';
import type { WorkKind } from '../core/model';
import { tokenize, type Tok } from '../core/inline';
import { S, L, personOf, projOf } from '../app/store';
import { go, jumpList, lex, openPerson } from '../app/actions';
import { Avatar, vars } from './bits';
import { openUrl } from './open';
import { Math as TeX } from './math';

export const KINDS: Record<WorkKind | 'place', { h: number; icon: string }> = {
  book: { h: 70, icon: 'mgc_book_2' },
  film: { h: 350, icon: 'mgc_clapperboard' },
  music: { h: 295, icon: 'mgc_disc' },
  game: { h: 120, icon: 'mgc_game_2' },
  place: { h: 160, icon: 'mgc_location' },
};

const stop = (fn: () => void) => (e: { stopPropagation(): void }) => { e.stopPropagation(); fn(); };

export function Who({ names }: { names: string[] }) {
  const shown = names.map(n => personOf(n)?.name ?? n);
  return (
    <a className={'tok who' + (names.length > 1 ? ' duo' : '')} onClick={stop(() => openPerson(names[0]))}>
      {names.map((n, i) => <Avatar key={i} name={n} />)}
      {shown.join(L('、', ', '))}
    </a>
  );
}

export function Proj({ id }: { id: string }) {
  const p = projOf(id);
  if (!p) return <>{id}</>;
  return (
    <a className="tok proj" style={vars({ '--h': p.h })} onClick={stop(() => go('project', { proj: p.id }))}>
      <b className="pj">{[...p.name][0]}</b>{p.name}
    </a>
  );
}

export function Work({ v, kind }: { v: string; kind: WorkKind | 'place' }) {
  const k = KINDS[kind];
  const open = () => { if (kind !== 'place') S.ui.workKind = kind; jumpList(kind === 'place' ? 'l-place' : 'l-works'); };
  return (
    <a className="tok work" data-kind={kind} style={vars({ '--h': k.h })} onClick={stop(open)}>
      {kind === 'place' || kind === 'game' ? <><i className={`${k.icon}_fill`} />{v}</> : <><span className="qm">《</span>{v}<span className="qm">》</span></>}
    </a>
  );
}

function one(t: Tok, i: number, hotTime: boolean, math: boolean): ReactNode {
  switch (t.t) {
    case 'text': return <Fragment key={i}>{t.v}</Fragment>;
    case 'tag': return <a key={i} className="tok tag" style={vars({ '--h': tagHue(t.v) })} onClick={stop(() => jumpList('l-tags'))}><b>#</b>{t.v}</a>;
    case 'proj': return <Proj key={i} id={t.id} />;
    case 'work': return <Work key={i} v={t.v} kind={t.kind} />;
    case 'place': return <Work key={i} v={t.v} kind="place" />;
    case 'time': return <span key={i} className={'tok time' + (hotTime ? ' hot' : '')}><i className="mgc_time_line" />{t.v}</span>;
    case 'date': return <span key={i} className="tok date" onClick={t.key ? stop(() => go('today', { day: t.key! })) : undefined}><i className="mgc_calendar_line" />{t.v}</span>;
    case 'money': return <span key={i} className="tok money">{t.v}</span>;
    case 'carry': return <span key={i} className="tok carry" data-tip={L(`从 ${t.v} 带过来`, `Carried over from ${t.v}`)}><i className="mgc_corner_down_left_line" />{t.v}</span>;
    case 'url':
    case 'link': {
      const gh = /github\.com/.test(t.href);
      return <a key={i} className="tok link" data-tip={t.href} onClick={stop(() => openUrl(t.href))}><i className={gh ? 'mgc_github_fill' : 'mgc_link_line'} />{t.t === 'url' ? t.v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : t.v}</a>;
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
export function renderToks(toks: Tok[], opts: { hotTime?: boolean; math?: boolean } = {}): ReactNode[] {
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
    out.push(one(t, i, !!opts.hotTime, !!opts.math));
  }
  return out;
}

export function Line({ text, date, math }: { text: string; date?: string; math?: boolean }) {
  const toks = tokenize(text, lex(), { today: date ?? S.today, math });
  return <>{renderToks(toks, { hotTime: date === S.today, math })}</>;
}
