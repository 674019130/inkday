/* Puts the paper into a file: measures every block, fills pages with them, and writes one document that needs nothing from
   outside. The blocks are the ones on screen (Paper.tsx). */
import type { ReactElement } from 'react';
import { createElement, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { monthWord, pack, spanTitle, type PaperDay, type Range } from '../../core/stretch';
import { fmtMonthDay, fmtWeekday } from '../../core/dates';
import type { Lang } from '../../core/model';
import { S } from '../../app/store';
import { drop } from '../sky';
import { inkFor, lightOn, PAPER } from './ink';
import { FIRST, Foot, Head, monthPart, PAGE, partsOf, ROOM, SKY, WIDE, type Part } from './Paper';
import facesCss from '../../styles/faces.css?inline';
import paperCss from '../../styles/paper.css?inline';

/* ---------- setting ---------- */

/** A paragraph longer than this many rows may be parted, but never so that fewer than two stay together. */
const WHOLE = 4;

/** The rows of a paragraph as it was laid out, each a copy of its own. */
function rowsOf(box: HTMLElement): HTMLElement[] | null {
  const p = box.firstElementChild as HTMLElement;
  const lead = parseFloat(getComputedStyle(p).lineHeight);
  if (box.offsetHeight < lead * WHOLE || p.querySelector('math')) return null;
  const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  const at = document.createRange();
  const starts: Array<[Node, number]> = [];
  let base = -Infinity;
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (n.parentElement?.closest('.lf-m')) continue;
    for (let i = 0; i < n.data.length; i++) {
      at.setStart(n, i);
      at.setEnd(n, i + 1);
      const r = at.getClientRects()[0];
      if (!r?.width) continue;
      const mid = (r.top + r.bottom) / 2;
      if (mid > base + lead * 0.6) { starts.push([n, i]); base = mid; }
    }
  }
  if (starts.length < WHOLE) return null;
  return starts.map(([n, i], k) => {
    const row = p.cloneNode(false) as HTMLElement;
    row.classList.add('line');
    at.setStart(...(k ? [n, i] as const : [p, 0] as const));
    const next = starts[k + 1];
    if (next) at.setEnd(...next); else at.setEnd(p, p.childNodes.length);
    row.append(at.cloneContents());
    const wrap = box.cloneNode(false) as HTMLElement;
    wrap.append(row);
    return wrap;
  });
}

const breathe = () => new Promise((r) => setTimeout(r, 0));

interface Piece { box: HTMLElement; h: number; gap: number; keep?: boolean; day?: string }
function setParts(host: HTMLElement, parts: Part[]): Piece[] {
  const root = createRoot(host);
  flushSync(() => root.render(createElement(Fragment, null, ...parts.map((p, i) => createElement('div', { key: i, style: { display: 'flow-root' } }, p.el)))));
  const boxes = [...host.children] as HTMLElement[];
  const out = boxes.flatMap((box, i): Piece[] => {
    const { gap, keep, day, flows } = parts[i];
    const rows = flows ? rowsOf(box) : null;
    if (!rows) return [{ box: box.cloneNode(true) as HTMLElement, h: box.getBoundingClientRect().height, gap, keep, day }];
    const h = box.getBoundingClientRect().height / rows.length;
    return rows.map((r, k) => ({ box: r, h, gap: k ? 0 : gap, keep: k === 0 || k === rows.length - 2 || (keep && k === rows.length - 1) }));
  });
  root.unmount();
  return out;
}

function still(el: ReactElement): HTMLElement {
  const host = document.createElement('div'), root = createRoot(host);
  flushSync(() => root.render(el));
  const out = host.firstElementChild!.cloneNode(true) as HTMLElement;
  root.unmount();
  return out;
}

/** The same days, month by month. */
export const byMonth = (days: PaperDay[]): Array<[ym: string, days: PaperDay[]]> =>
  [...new Set(days.map((d) => d.date.slice(0, 7)))].map((ym) => [ym, days.filter((d) => d.date.startsWith(ym))]);

/** What a month is headed when it is one of several. */
export const monthTitle = (ym: string, { from, until }: Range, lang: Lang) =>
  from.slice(0, 4) === until.slice(0, 4) ? monthWord(ym, lang) : lang === 'zh' ? `${ym.slice(0, 4)}年${monthWord(ym, lang)}` : `${monthWord(ym, lang)} ${ym.slice(0, 4)}`;

const PAPER_TOP = { first: 306, rest: 44 };
const BAND = 104;
type Stop = [colour: string, y: number];
/** The light along a page's edge, painted: WebKit leaves a gradient with any transparency in it out of a PDF. */
function bandOf(stops: Stop[]): string {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  [cv.width, cv.height] = [BAND * 2, PAGE.h * 2];
  const down = c.createLinearGradient(0, 0, 0, cv.height), over = c.createLinearGradient(0, 0, cv.width, 0);
  let last = 0;
  for (const [colour, y] of stops) down.addColorStop((last = Math.max(last, Math.min(1, Math.max(0, y / PAGE.h)))), colour);
  for (const [at, a] of [[0, 0], [0.45, 0.55], [1, 1]]) over.addColorStop(at, `rgb(255 255 255 / ${a})`);
  for (const fill of [down, over]) { c.fillStyle = fill; c.fillRect(0, 0, cv.width, cv.height); }
  const src = cv.toDataURL('image/jpeg', 0.92);
  drop(cv);
  return src;
}
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface Order { range: Range; days: PaperDay[]; lang: Lang; sky: string }
/** The finished document, and what the binder has to know about it. */
export async function press({ range, days, lang, sky }: Order): Promise<{ html: string; spec: string }> {
  const months = byMonth(days), several = months.length > 1;
  const host = document.createElement('div');
  host.className = 'leaf';
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDE}px;visibility:hidden;contain:layout style;`;
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  try {
    const set: Piece[] = [];
    for (const [ym, mine] of months) {
      const ink = await inkFor(mine, lang);
      set.push(...setParts(host, [...(several ? [monthPart(ym, monthTitle(ym, range, lang))] : []), ...mine.flatMap((d) => partsOf(d, ink))]));
      await breathe();
    }
    const light = new Map(days.map((d) => [d.date, lightOn(d)]));
    const outline: Array<{ label: string; page: number; deep: boolean }> = [];
    let day = '', ym = '';
    const pages = pack(set, ROOM, FIRST).map((ids, n, all) => {
      const page = document.createElement('div'), inner = document.createElement('div');
      page.className = 'leaf pg';
      inner.className = 'lf-in';
      const top = n ? PAPER_TOP.rest : PAPER_TOP.first, stops: Stop[] = n ? [] : [[PAPER, SKY]];
      let y = top, from = y;
      const shine = () => { if (day && y > from) stops.push([light.get(day)!, (from + y) / 2]); from = y; };
      ids.forEach((id, k) => {
        const { box, gap, h, day: opens } = set[id];
        if (opens) {
          shine();
          if (opens[1] === ':') ym = opens.slice(2);
          else { day = opens; ym ||= opens.slice(0, 7); }
          outline.push(opens[1] === ':' ? { label: monthTitle(ym, range, lang), page: n, deep: false } : { label: `${fmtMonthDay(day, lang)} ${fmtWeekday(day, lang)}`, page: n, deep: several });
        }
        if (k) { box.style.marginTop = `${gap}px`; y += gap; }
        inner.append(box);
        y += h;
      });
      shine();
      if (n === all.length - 1) stops.push([PAPER, y + 40]);
      const band = document.createElement('img');
      band.className = 'lf-band';
      band.alt = '';
      band.src = bandOf(stops);
      page.append(band);
      if (!n) page.append(still(createElement(Head, { range, days, lang, children: createElement('img', { src: sky, alt: '' }) })));
      page.append(inner, still(createElement(Foot, null, createElement('span', null, several && monthTitle(ym, range, lang), createElement('b', null, n + 1)))));
      return page.outerHTML;
    });
    const title = `Inkday · ${spanTitle(range, lang, S.today)}`;
    const html = `<!doctype html><html lang="${lang === 'zh' ? 'zh-Hans' : 'en'}"><head><meta charset="utf-8">`
      + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`
      + `<title>${escape(title)}</title><style>${facesCss}${paperCss}@page{size:${PAGE.w}px ${PAGE.h}px;margin:0}html,body{margin:0;background:#fff}.leaf{break-after:page}</style></head>`
      + `<body>${pages.join('')}</body></html>`;
    return { html, spec: JSON.stringify({ title, pages: pages.length, width: PAGE.w, height: PAGE.h, outline, links: [] }) };
  } finally {
    host.remove();
  }
}
