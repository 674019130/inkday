/* The day as one sentence: set large, in two tones, a sticker in front of the word it shows. The connecting words are
   ours, so they stay grey; what the user wrote is ink. Labels that file a task (tags, money, where it was carried from)
   are left to the list. Short things run on in one line; long ones, or ones with commas of their own, take a line each.
   Clicking a thing ticks it off, and its sticker turns into a sun. */
import { Fragment, useEffect, useRef } from 'react';
import type { Task } from '../core/model';
import { S, L, nextSt } from '../app/store';
import { setStatus } from '../app/actions';
import { langOf, useThings } from '../app/share';
import { crowded } from '../core/sentence';
import { cx, vars } from './bits';
import { Sticker } from './Sticker';

/** Short things never break across lines, nor from the words that lead into them; the sticker always stays with the
    word it stands in front of. */
function Item({ t, icon, at, text, past, k }: { t: Task; icon: string; at: number; text: string; past: boolean; k: number }) {
  const [before, after] = [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
  const head = /^[\w'’.-]+/.exec(after)?.[0] ?? [...after][0] ?? '';
  const act = (alt: boolean) => setStatus(t.id, nextSt(t.st, alt));
  const id = t.st === 2 && !past ? 'done' : icon;
  return (
    <span
      data-id={t.id}
      role="button"
      tabIndex={0}
      aria-pressed={t.st === 2}
      className={cx('st-it', `st-${t.st}`, S.ui.focus === t.id && 'is-focus')}
      style={vars({ '--k': k })}
      data-tip={t.st === 2 ? L('重新打开', 'Reopen') : L('完成 · ⌥ 点按标为进行中', 'Done · ⌥-click for in progress')}
      onClick={(e) => act(e.altKey)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        act(e.altKey);
      }}
    >
      {before && <span className="st-w">{before}</span>}
      <span className={cx('st-glue', before && 'mid')}><Sticker key={id} id={id} /><span className="st-w">{head}</span></span>
      <span className="st-w">{after.slice(head.length)}</span>
    </span>
  );
}

const width = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.55 : 1), 0);

export function Stream({ date }: { date: string }) {
  const d = S.vault.days[date];
  const live = (ts: Task[] = []) => ts.filter((t) => !t.forwarded);
  const first = live(d?.first);
  const second = live(d?.second);
  const all = [...first, ...second];
  const things = useThings(date);
  const said = new Map(things.map((x) => [x.id, x]));
  // Pauses arrive a moment after the words and can turn a running line into rows. The first showing waits for them,
  // and an edit keeps the shape it had, so nothing jumps under the reader.
  const pending = things.some((x) => x.pending);
  const shape = useRef<boolean | null>(null);
  const rows = pending && shape.current !== null ? shape.current : crowded(things.map((x) => x.text));
  useEffect(() => {
    if (!pending) shape.current = rows;
  });
  const zh = langOf(things) === 'zh';
  const w = (a: string, b: string) => (zh ? a : b);
  const past = date < S.today;
  const groups = (past
    ? [
        { key: 'done', lead: w('做完了：', 'Got done: '), ts: all.filter((t) => t.st === 2) },
        { key: 'left', lead: w('没顾上：', 'Didn’t get to: '), ts: all.filter((t) => t.st !== 2) },
      ]
    : [
        { key: 'first', lead: w('想做的：', 'Want to: '), ts: first },
        { key: 'second', lead: w('别忘了：', 'Don’t forget: '), ts: second },
      ]
  ).filter((g) => g.ts.length);
  const long = all.reduce((n, t) => n + width(said.get(t.id)!.text) + 2, 0);
  const size = rows ? (all.length > 7 ? 's' : 'm') : long < 34 ? 'xl' : long < 80 ? 'l' : long < 150 ? 'm' : 's';
  let k = 0;
  const item = (t: Task) => {
    const { icon = '', at = 0, text } = said.get(t.id)!;
    return <Item t={t} icon={icon} at={at} text={text} past={past} k={k++} />;
  };
  return (
    <p className={cx('stream', past && 'past', rows && 'rows')} data-size={size} data-wait={pending && shape.current === null ? '' : undefined} data-enter="">
      {groups.map((g) => (
        <span key={g.key} className={g.key}>
          {rows && <span className="st-lead">{g.lead.replace(/[：:]\s*$/, '')}</span>}
          {g.ts.map((t, i) => {
            if (rows) return <span key={t.id} className="st-row">{item(t)}</span>;
            const { text } = said.get(t.id)!;
            const left = g.ts.length - 1 - i;
            const wide = g.ts.some((x) => said.get(x.id)!.text.includes('、'));
            const sep = left === 0 ? w('。', '. ') : zh ? (wide ? '，' : '、') : left > 1 ? ', ' : g.ts.length > 2 ? ', and ' : ' and ';
            const lead = i === 0 ? g.lead : '';
            const joined = width(lead + text) <= 13;
            return (
              <Fragment key={t.id}>
                {lead && !joined && <span className="st-short">{lead}</span>}
                <span className={width(text) <= 13 ? 'st-short' : undefined}>{joined && lead}{item(t)}{sep.trimEnd()}</span>
                {/\s$/.test(sep) && ' '}
              </Fragment>
            );
          })}
        </span>
      ))}
      {!past && all.length > 0 && all.every((t) => t.st === 2) && <span className="st-clear">{w('放晴了。', 'And it clears.')}</span>}
    </p>
  );
}
