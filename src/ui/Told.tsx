/* A day that has been, told in one sentence the way the day page tells it, only that nothing in it can be pressed. What was
   written or finished just then is under the highlighter, what was taken out is under the pen. */
import { useState } from 'react';
import { cut, lay, type Piece, type Thing } from '../core/sentence';
import { cx, vars } from './bits';
import { Sticker } from './Sticker';

function Item({ t, fresh, gone, k, still }: { t: Thing; fresh?: boolean; gone?: boolean; k: number; still?: boolean }) {
  // a picture is stuck on once: WebKit would do it again whenever its words move to another place in the sentence
  const [stuck, setStuck] = useState(still);
  const [before, after] = cut(t), head = /^[\w'’.-]+/.exec(after)?.[0] ?? [...after][0] ?? '';
  return (
    <span className={cx('st-it', `st-${t.st}`, fresh && 'is-fresh', gone && 'is-gone', stuck && 'is-stuck')} style={vars({ '--k': k })} onAnimationEnd={e => { if (e.animationName === 'st-stick') setStuck(true); }}>
      {before && <span className="st-w">{before}</span>}
      <span className={cx('st-glue', before && 'mid')}><Sticker id={t.icon} /><span className="st-w">{head}</span></span>
      <span className="st-w">{after.slice(head.length)}</span>
    </span>
  );
}

export function Told({ lines, fresh, gone, zh, still }: {
  lines: Piece[][];
  fresh: Set<string>;
  gone: Thing[];
  zh: boolean;
  /** Words take their places at once: the reader is on the way past. */
  still?: boolean;
}) {
  const rows = lines.length > 1;
  const struck = gone.map((thing): Piece => ({ thing, struck: true }));
  const out = rows ? struck.map(p => [p]) : struck.length ? [struck.flatMap((p, i) => (i ? [{ s: zh ? '、' : ',' }, p] : [p]))] : [];
  let k = 0;
  const seen = new Map<string, number>();
  const keyOf = ({ thing, struck }: Extract<Piece, { thing: Thing }>) => {
    const words = `${thing.text} ${struck}`, n = seen.get(words) ?? 0;
    seen.set(words, n + 1);
    return `${words} ${n}`;
  };
  return (
    <p className={cx('stream past told', rows && 'rows', still && 'is-still')} data-size="s">
      {[...lines, ...out].map((line, i) => (
        <span key={i} className={line.length === 1 && 's' in line[0] ? 'st-lead' : rows ? 'st-row' : 'st-line'}>
          {lay(line).map(({ s, p }, j) => ('s' in p
            ? <span key={`${j} ${s}`} className={p.note ? 'st-note' : undefined}>{s}</span>
            : <span key={keyOf(p)}>{s.startsWith(' ') && ' '}<Item t={p.thing} fresh={fresh.has(p.thing.id)} gone={p.struck} k={k++} still={still} /></span>))}
        </span>
      ))}
    </p>
  );
}
