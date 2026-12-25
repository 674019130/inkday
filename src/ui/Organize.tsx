/* One sentence in, a sorted preview out. Nothing is written until the user accepts (↵); Esc walks away. */
import { useEffect, useRef, useState } from 'react';
import { S, L, useApp } from '../app/store';
import { adopt, organize } from '../app/organize';
import { flush, toggleList } from '../app/actions';
import { MAX_INPUT, type OrganizeBucket, type OrganizedItem } from '../core/organize';
import { Sticker } from './Sticker';
import { withMentions } from '../core/organizePlace';
import { addDays, fmtMonthDay, fmtWeekday } from '../core/dates';
import { Quiet } from './Tok';
import { cx, Icon, Kbd } from './bits';
import { shake } from './fx';
import { Seg } from './Seg';

const NEXT: Record<OrganizeBucket, OrganizeBucket> = { first: 'second', second: 'note', note: 'first' };
const GROUPS: OrganizeBucket[] = ['first', 'second', 'note'];
const groupName = (b: OrganizeBucket) => (b === 'first' ? L('想做的', 'Want to') : b === 'second' ? L('别忘了', 'Don’t forget') : L('随记', 'Notes'));

function dayWord(k: string) {
  if (k === S.today) return L('今天', 'Today');
  if (k === addDays(S.today, 1)) return L('明天', 'Tomorrow');
  if (k === addDays(S.today, 2) && S.settings.lang === 'zh') return '后天';
  return `${fmtMonthDay(k, S.settings.lang)} ${fmtWeekday(k, S.settings.lang)}`;
}

function repeatWord(it: OrganizedItem) {
  if (!it.repeat) return null;
  const n = it.every ?? 1;
  const unit = { day: L('天', 'day'), week: L('周', 'week'), month: L('月', 'month'), year: L('年', 'year') }[it.repeat];
  if (n === 1) return { day: L('每天', 'Daily'), week: L('每周', 'Weekly'), month: L('每月', 'Monthly'), year: L('每年', 'Yearly') }[it.repeat];
  return L(`每 ${n} ${unit}`, `Every ${n} ${unit}s`);
}

export function Chips({ it, day }: { it: OrganizedItem; day: string }) {
  const chips = [
    it.targetDate && it.targetDate !== day && dayWord(it.targetDate),
    it.alarm && it.alarm + (it.endTime ? '–' + it.endTime : ''),
    repeatWord(it),
    it.bucket !== 'note' && it.hold && (it.hold === 'wait' ? L('等待', 'Waiting') : L('搁置', 'Paused')),
  ].filter(Boolean);
  return chips.length ? <span className="org-chips">{chips.map((c, i) => <small key={i}>{c}</small>)}</span> : null;
}

function Preview({ items, day, set }: { items: OrganizedItem[]; day: string; set: (xs: OrganizedItem[]) => void }) {
  return (
    <div className="org-preview" aria-live="polite">
      {GROUPS.map((b) => {
        const rows = items.map((it, i) => [it, i] as const).filter(([it]) => it.bucket === b);
        if (!rows.length) return null;
        return (
          <section key={b} className={cx('org-group', b)}>
            <h3>{groupName(b)}</h3>
            <ul>
              {rows.map(([it, i], j) => (
                <li key={i + ':' + it.text} className="org-row" style={{ '--k': j } as React.CSSProperties}>
                  <button
                    type="button"
                    className="org-main"
                    data-i={i}
                    data-tip={L('换个分区', 'Move to another group')}
                    onClick={() => set(items.map((x, k) => (k === i ? { ...x, bucket: NEXT[x.bucket] } : x)))}
                  >
                    <span className="org-ic" aria-hidden="true"><Sticker id={it.icon} /></span>
                    <span className="org-tx">
                      <Quiet text={withMentions(it)} date={it.targetDate ?? day} />
                      {!!it.subs?.length && <small className="org-subs">{it.subs.join(L('、', ', '))}</small>}
                    </span>
                    <Chips it={it} day={day} />
                  </button>
                  <button type="button" className="org-x" aria-label={L('不要这条', 'Drop this one')} onClick={() => set(items.filter((_, k) => k !== i))}>
                    <Icon n="close" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The input and its live preview. `sheet` lives in quick capture, `bar` on the day page. A bar with `onClose` was opened
    to be used once: it takes the caret, and goes when it is left with nothing in it. */
export function OrganizeBox({ day, variant, onDone, onClose }: { day: string; variant: 'sheet' | 'bar'; onDone?: () => void; onClose?: () => void }) {
  const [text, setText] = useState('');
  const [items, setItems] = useState<OrganizedItem[] | null>(null);
  const [from, setFrom] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const t = text.trim();
    if (!t) {
      setItems(null);
      setFrom('');
      return;
    }
    const timer = setTimeout(() => {
      void organize(t, day).then((res) => {
        if (!res) return;
        setItems(res.items);
        setFrom(t);
      }, (e) => setError(String(e)));
    }, 160);
    return () => clearTimeout(timer);
  }, [text, day]);

  useEffect(() => {
    const el = area.current;
    if (!el || variant !== 'bar') return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }, [text, variant]);

  const reset = () => {
    setText('');
    setItems(null);
    setFrom('');
    setError('');
  };

  const accept = async () => {
    const t = text.trim();
    if (!t || busy.current) return;
    busy.current = true;
    try {
      const list = from === t && items ? items : (await organize(t, day))?.items;
      if (!list?.length) {
        shake(area.current);
        return;
      }
      adopt(list, day, () => { reset(); onClose?.(); });
      if (variant === 'sheet') {
        await flush();
        onDone?.();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      busy.current = false;
    }
  };

  const shown = text.trim() && items ? items : null;
  return (
    <div className={cx('org', `org-${variant}`, shown && 'has-preview')}>
      <div className="org-field">
        {variant === 'bar' && <Icon n="sparkles" className="org-lead" />}
        <textarea
          ref={area}
          autoFocus={variant === 'sheet' || !!onClose}
          rows={1}
          maxLength={MAX_INPUT}
          aria-label={L('一句话整理', 'Sort it out')}
          placeholder={L('一句话说完，我来分好', 'Say it all, I’ll sort it')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void accept();
            } else if (e.key === 'Escape' && variant === 'bar') {
              e.preventDefault();
              e.stopPropagation();
              if (text) reset();
              else e.currentTarget.blur();
            }
          }}
          onBlur={() => { if (!text.trim() && document.hasFocus()) onClose?.(); }}
        />
      </div>
      {shown && (shown.length ? <Preview items={shown} day={day} set={setItems} /> : <p className="org-none">{L('没听出要做的事', 'Nothing to sort yet')}</p>)}
      {(variant === 'sheet' || shown) && (
        <footer className="org-foot">
          {error && <small className="sheet-error">{error}</small>}
          {variant === 'bar' && shown && (
            <button type="button" className="btn ghost" onClick={reset}>
              {L('算了', 'Never mind')}
              <Kbd k="esc" />
            </button>
          )}
          <button type="button" className="btn primary" disabled={!shown?.length} onClick={() => void accept()}>
            {L('收下', 'Keep')}
            <Kbd k="↵" />
          </button>
        </footer>
      )}
    </div>
  );
}

/** The day as a sentence, or for now as a list. */
export function ViewToggle() {
  const { ui, settings } = useApp();
  return (
    <Seg label={L('显示方式', 'View')} value={ui.list ? 1 : 0} onPick={i => toggleList(i === 1)}
      items={[{ label: L('一句话', 'Sentence'), node: <><Icon n="sentence" />{L('一句话', 'Sentence')}</> }, { label: L('清单', 'List'), node: <><Icon n="list" />{L('清单', 'List')}</>, tip: settings.rest !== false ? L('放着不动，会回到一句话', 'Left alone, it is a sentence again') : L('勾选、改字、调整顺序', 'Tick, edit and reorder'), kbd: 'L' }]} />
  );
}
