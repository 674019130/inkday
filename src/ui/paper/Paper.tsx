/* What the paper is made of. Each day comes apart into blocks no taller than they need to be: on screen they hang in one long
   sheet, and press.ts fills pages with the same ones. Nothing in here knows where it will end up. */
import { Fragment, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { Node as PMNode } from 'prosemirror-model';
import type { Lang } from '../../core/model';
import { headTitle, tidy, type PaperDay, type Range } from '../../core/stretch';
import { dayNum, fmtWeekday } from '../../core/dates';
import { tokenize, type Lexicon } from '../../core/inline';
import { cut, lay, moodOf, recount, spoken, type Piece, type Thing } from '../../core/sentence';
import { cx, vars } from '../bits';
import { Wordmark } from '../Brand';
import { Sticker } from '../Sticker';
import { attachment } from '../editor/attachment';
import { parseMd } from '../editor/markdown';

export interface Picture { src: string; w: number; h: number }
/** Everything the paper shows that has to be looked up or drawn first. */
export interface Ink {
  lang: Lang;
  today: string;
  names: Lexicon;
  nameOf: (t: { v: string; id: string | null }) => string;
  things: (date: string) => Thing[];
  picture: (file: string) => Picture | undefined;
  tex: (src: string, display: boolean) => string;
}

export interface Part {
  el: ReactElement;
  gap: number;
  keep?: boolean;
  day?: string;
  /** Running text, which may part between two lines. */
  flows?: boolean;
  /** Belongs to the notes. */
  note?: boolean;
}

const WEB = /^(https?:|mailto:)/i;
const Tex = ({ html }: { html: string }) => <span dangerouslySetInnerHTML={{ __html: html }} />;

/** One line of writing. Names, tags and titles read as part of the sentence; only addresses can be pressed. */
function Words({ text, date, ink }: { text: string; date: string; ink: Ink }) {
  return (
    <>
      {tokenize(text, ink.names, { today: date, math: true }).map((t, i): ReactNode => {
        switch (t.t) {
          case 'who': return <b key={i}>{ink.nameOf(t)}</b>;
          case 'tag': return <span key={i} className="lf-tag">#{t.v}</span>;
          case 'work': return <Fragment key={i}>{t.kind === 'game' ? t.v : `《${t.v}》`}</Fragment>;
          case 'carry': return null;
          case 'url': return <a key={i} href={t.href}>{t.v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>;
          case 'link': return WEB.test(t.href) ? <a key={i} href={t.href}>{t.v}</a> : <Fragment key={i}>{t.v}</Fragment>;
          case 'math': return <Tex key={i} html={ink.tex(t.v, false)} />;
          case 'bold': return <b key={i}>{t.v}</b>;
          case 'em': return <em key={i}>{t.v}</em>;
          case 'code': return <code key={i}>{t.v}</code>;
          default: return <Fragment key={i}>{t.v}</Fragment>;
        }
      })}
    </>
  );
}

/** Notes come as Markdown of any shape and leave as a run of rows, each knowing how far in it stands. */
function notesOf(md: string, date: string, ink: Ink, first: number): Part[] {
  const out: Part[] = [];
  let after = 0;
  const add = (p: Omit<Part, 'gap'>, before: number, next = 0) => { out.push({ ...p, note: true, gap: out.length ? Math.max(after, before) : first }); after = next; };

  const inline = (nodes: PMNode[]) => nodes.map((n, i): ReactNode => {
    const has = (m: string) => n.marks.find((x) => x.type.name === m);
    const text = n.text ?? '';
    if (has('code')) return <code key={i}>{text}</code>;
    const link = has('link'), href = String(link?.attrs.href ?? '');
    let el: ReactNode = link ? (WEB.test(href) ? <a href={href}>{text}</a> : text) : <Words text={tidy(text)} date={date} ink={ink} />;
    if (has('em')) el = <em>{el}</em>;
    if (has('strong')) el = <b>{el}</b>;
    return <Fragment key={i}>{el}</Fragment>;
  });

  /** As many rows as the paragraph has line breaks; pictures kept with the journal step out of it. */
  const paragraph = (n: PMNode, cls: string, depth: number, before = 6, mark?: ReactNode) => {
    const math = /^\$\$([^]+)\$\$$/.exec(n.textBetween(0, n.content.size, '', '\n').trim());
    if (math) return add({ el: <div className="lf-tex"><Tex html={ink.tex(math[1].trim(), true)} /></div> }, 9, 9);
    const rows: PMNode[][] = [[]];
    const shots: Picture[] = [];
    n.forEach((c) => {
      if (c.type.name === 'hard_break') { rows.push([]); return; }
      const href = c.marks.find((m) => m.type.name === 'link')?.attrs.href as string | undefined;
      const file = href && attachment(href), shot = file ? ink.picture(file) : undefined;
      if (shot) shots.push(shot);
      else rows[rows.length - 1].push(c);
    });
    const style = depth ? { paddingLeft: depth * STEP } : undefined;
    rows.filter((r) => mark || r.some((c) => c.text?.trim())).forEach((r, i) =>
      add({ flows: true, el: <p className={cx('lf-n', cls)} style={style}>{!i && mark}{inline(r)}</p> }, i ? 0 : before));
    for (const s of shots) {
      const k = Math.min(1, (WIDE - depth * STEP) / s.w, 280 / s.h);
      add({ el: <img className="lf-img" src={s.src} alt="" style={{ width: s.w * k, height: s.h * k, marginLeft: depth * STEP }} /> }, 9, 9);
    }
  };

  const walk = (n: PMNode, cls: string, depth: number, before = 6): void => {
    switch (n.type.name) {
      case 'paragraph': return paragraph(n, cls, depth, before);
      case 'heading': {
        const at = out.length;
        paragraph(n, cx('h', Number(n.attrs.level) < 3 && 'big'), depth, 14);
        out.slice(at).forEach((p) => Object.assign(p, { keep: true, flows: false }));
        return;
      }
      case 'blockquote': return n.forEach((c) => walk(c, 'q', depth + 1));
      case 'horizontal_rule': return add({ el: <div className="lf-hr" /> }, 14, 14);
      case 'code_block': {
        const lines = n.textContent.replace(/\n$/, '').split('\n'), end = lines.length - 1;
        return lines.forEach((l, i) => add({ el: <pre className={cx('lf-c', !i && 'a', i === end && 'z')}>{l || ' '}</pre> }, i ? 0 : 9, i === end ? 9 : 0));
      }
      case 'bullet_list':
      case 'ordered_list':
        return n.forEach((item, _, i) => {
          const checked = item.attrs.checked as number | null;
          const mark = checked == null
            ? <i className="lf-m">{n.type.name === 'ordered_list' ? `${Number(n.attrs.order ?? 1) + i}.` : '•'}</i>
            : <i className={cx('lf-m', checked === 2 && 'on')}><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8.6" />{checked === 2 && <path d="M5.9 10.5c1.3.6 2.2 1.5 2.9 2.7 1.3-2.7 3.1-4.7 5.6-6.2" />}</svg></i>;
          item.forEach((c, __, k) => {
            const room = i || k || depth ? 2 : before;
            if (k) walk(c, cls, depth + 1, room);
            else paragraph(c, cls, depth + 1, room, mark);
          });
        });
    }
  };
  parseMd(md).forEach((n) => walk(n, '', 0));
  return out;
}

export const PAGE = { w: 420, h: 595 } as const;
/** How tall the sky at the head of the paper is, melted into the paper at its foot. */
export const SKY = 300;
/** The width of the writing beside its date, and the height a page has for it: with the sky on it, and without. */
export const WIDE = 296;
export const ROOM = 488;
export const FIRST = 226;
/** How far in each level of a list or a quotation stands. */
const STEP = 16;

/* ---------- a day ---------- */

/** Air before a picture inside a sentence. As a space it is left behind where the line turns; a margin would come along. */
const THIN = '\u2009';
const Mine = ({ thing }: { thing: Thing }) => {
  const [before, after] = cut(thing), first = /^[\w'’.-]+/.exec(after)?.[0] ?? [...after][0] ?? '';
  return (
    <span className={cx('lf-t', thing.top && 'top', thing.st !== 2 && 'open')}>
      {before}{before && !/\s$/.test(before) && THIN}<span className="lf-g"><Sticker id={thing.icon} />{first}</span>{after.slice(first.length)}
    </span>
  );
};

export const Line = ({ line }: { line: Piece[] }) => (
  <p className={cx('lf-l', line.length === 1 && 's' in line[0] && 'lead')}>
    {lay(line).map(({ s, p }, i, all) => {
      if ('s' in p) return <span key={i} className="lf-o">{s}</span>;
      const tight = !p.thing.at && /[\p{L}\p{N}]$/u.test(all[i - 1]?.s ?? '');
      return <Fragment key={i}>{s.startsWith(' ') ? ' ' : tight && THIN}<Mine thing={p.thing} /></Fragment>;
    })}
  </p>
);

/** Its date stands in the margin and takes no room of its own. */
export function partsOf(d: PaperDay, ink: Ink): Part[] {
  const things = ink.things(d.date);
  const told = recount(things, d.date, ink.today, spoken(things.map((t) => t.text), ink.lang));
  const parts: Part[] = [{
    day: d.date, gap: 24, keep: true,
    el: <div className="lf-when"><b>{dayNum(d.date)}</b><small>{fmtWeekday(d.date, ink.lang)}</small></div>,
  }];
  told.forEach((line, i) => parts.push({ gap: i ? 3 : 0, keep: line.length === 1 && 's' in line[0], el: <Line line={line} /> }));
  if (d.notes) parts.push(...notesOf(d.notes, d.date, ink, told.length ? 8 : 0));
  for (const x of d.extra) {
    parts.push({ gap: parts.length > 1 ? 12 : 0, keep: !!x.body, note: true, el: <p className="lf-n h">{x.title}</p> });
    if (x.body) parts.push(...notesOf(x.body, d.date, ink, 3));
  }
  return parts;
}

/** Stands over the first day of each month when there are several. */
export const monthPart = (ym: string, title: string): Part => ({ day: `m:${ym}`, gap: 44, keep: true, el: <h2 className="lf-h">{title}</h2> });

/* ---------- the head and the foot ---------- */

/** What the days add up to. */
function sumOf(days: PaperDay[], lang: Lang): string {
  const n = days.length, clear = days.filter((d) => moodOf([...d.top, ...d.rest].map((t) => t.task)) === 2).length;
  if (lang === 'zh') return `写了 ${n} 天${clear ? `，放晴 ${clear} 天` : ''}`;
  return `${n} ${n > 1 ? 'days' : 'day'}${clear ? `, ${clear} of them clear` : ''}`;
}

export function Head({ range, days, lang, children }: { range: Range; days: PaperDay[]; lang: Lang; children?: ReactNode }) {
  const { big, small } = headTitle(range, lang);
  return (
    <header className="lf-head">
      {children}
      <h1 className={cx([...big].length > 9 && 'long')}>{big}{small && <small>{small}</small>}</h1>
      {days.length > 0 && <p>{sumOf(days, lang)}</p>}
    </header>
  );
}

export const Foot = ({ children }: { children?: ReactNode }) => <footer className="lf-foot"><Wordmark />{children}</footer>;

/** The light of a day along the edge of the paper, handed on to the day after it. */
export const lightOf = (before: string, own: string, after: string): CSSProperties =>
  vars({ '--t0': `color-mix(in oklab, ${before}, ${own})`, '--t1': own, '--t2': `color-mix(in oklab, ${own}, ${after})` });
