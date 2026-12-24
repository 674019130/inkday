/* A page as it read at some point, with what was written into it under a highlighter and what was taken out
   under the pen. Nothing on it can be pressed except what has been folded away. */
import { useLayoutEffect, useRef, useState } from 'react';
import type { Row } from '../core/history';
import { L } from '../app/store';
import { BoxMark, cx, vars } from './bits';
import { reduced } from './fx';
import { Quiet } from './Tok';

/** A page longer than this shows the stretches around what changed, and only its beginning when nothing did. */
const WHOLE = 16, NEAR = 2, LEAST = 3;

export const touched = (r: Row) => !!r.mark || r.was !== undefined || r.parts.some(p => p.mark);

type Shown = { row: Row; key: string } | { skip: number; key: string };
function shownOf(rows: Row[], all: boolean): Shown[] {
  const seen = new Map<string, number>();
  const keyed = rows.map(row => {
    const words = `${row.k}${row.parts.filter(p => p.mark !== 'gone').map(p => p.s).join('') || row.parts.map(p => p.s).join('')}${row.mark === 'gone' ? '−' : ''}`;
    const n = seen.get(words) ?? 0;
    seen.set(words, n + 1);
    return { row, key: `${words} ${n}` };
  });
  if (all || rows.length <= WHOLE) return keyed;
  const hits = rows.flatMap((r, i) => (touched(r) ? [i] : []));
  const keep = (i: number) => (hits.length ? hits.some(h => Math.abs(h - i) <= NEAR) : i < WHOLE - LEAST);
  const out: Shown[] = [];
  for (let i = 0; i < rows.length;) {
    let j = i;
    while (j < rows.length && !keep(j)) j++;
    if (j - i >= LEAST) out.push({ skip: j - i, key: `skip${i}` });
    else out.push(...keyed.slice(i, j));
    if (j < rows.length) out.push(keyed[j]);
    i = j + 1;
  }
  return out;
}

function Words({ row }: { row: Row }) {
  return <>{row.parts.map((p, i) => {
    const mark = row.mark ?? p.mark;
    const words = <Quiet text={p.s} />;
    return mark === 'new' ? <ins key={i}>{words}</ins> : mark === 'gone' ? <del key={i}>{words}</del> : <span key={i}>{words}</span>;
  })}</>;
}

export function PageText({ rows, still }: {
  rows: Row[];
  /** Lines take their places at once: the reader is on the way past. */
  still?: boolean;
}) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const tops = useRef(new Map<string, number>());
  const shown = shownOf(rows, all);
  useLayoutEffect(() => {
    const was = tops.current, now = new Map<string, number>();
    for (const el of list.current?.children as Iterable<HTMLElement> ?? []) {
      const key = el.dataset.k!, top = el.offsetTop, from = was.get(key);
      now.set(key, top);
      if (still || reduced() || from == null || from === top || Math.abs(from - top) > 900) continue;
      el.animate([{ translate: `0 ${from - top}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    tops.current = now;
  });
  return (
    <ul ref={list} className={cx('pt', still && 'is-still')}>
      {shown.map(x => 'skip' in x ? (
        <li key={x.key} data-k={x.key} className="pt-skip">
          <button type="button" onClick={() => setAll(true)}><i /><i /><i />{L(`还有 ${x.skip} 行`, `${x.skip} more lines`)}</button>
        </li>
      ) : (
        <li key={x.key} data-k={x.key} className={cx(`pt-${x.row.k}`, x.row.mark && `is-${x.row.mark}`, x.row.st != null && `st-${x.row.st}`)} style={x.row.depth ? vars({ '--d': x.row.depth }) : undefined}>
          {x.row.k === 't' && <span className={cx('box', x.row.was !== undefined && 'is-turned', x.row.was !== undefined && x.row.st === 2 && !still && 'bursting')}><BoxMark /></span>}
          {x.row.k === 'l' && <i className="pt-dot" />}
          <p><Words row={x.row} /></p>
        </li>
      ))}
    </ul>
  );
}
