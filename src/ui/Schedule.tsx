import { useState } from 'react';
import { S, L } from '../app/store';
import { tokenize } from '../core/inline';
import { lex } from '../app/actions';
import { fmtMonthDay, fmtWeekday } from '../core/dates';
import { changePlan, native } from '../app/rhythm';
import type { Task } from '../core/model';
import type { Plan } from '../core/rhythm';
import { SelectField } from './SelectPop';
import { Quiet } from './Tok';

export const openSchedule = (id: string) => window.dispatchEvent(new CustomEvent('ink-plan', { detail: id }));
const periods = () => ({
  day: L('天', 'days'),
  week: L('周', 'weeks'),
  month: L('月', 'months'),
  year: L('年', 'years'),
});
export function scheduleLabel(t: Task) {
  const p = t.plan;
  if (!p) return null;
  const label = [
    t.st !== 2 && p.hold && (p.hold === 'wait' ? L('等待', 'Waiting') : L('搁置', 'Paused')),
    p.repeat &&
      ((p.every || 1) === 1
        ? {
            day: L('每天', 'Daily'),
            week: L('每周', 'Weekly'),
            month: L('每月', 'Monthly'),
            year: L('每年', 'Yearly'),
          }[p.repeat]
        : L('每', 'Every ') + p.every + ' ' + periods()[p.repeat]),
    // The time is often already in the line ("看牙医 15:00"); saying it twice reads as noise.
    t.st !== 2 && p.alarm && !t.text.includes(p.alarm) && p.alarm,
    p.delays?.length ? L('延期 ' + p.delays.length + ' 次', 'Deferred ' + p.delays.length + '×') : '',
  ]
    .filter(Boolean)
    .join(' / ');
  return label ? <small className="plan-label">{label}</small> : null;
}
function clock(v: string) {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(v);
  if (!m || +m[1] > 23 || +m[2] > 59) return undefined;
  return m[1].padStart(2, '0') + ':' + m[2];
}
export function Schedule({ task, date, close }: { task: Task; date: string; close: () => void }) {
  const [p, set] = useState<Plan>({ ...task.plan });
  const [time, setTime] = useState(task.plan?.alarm ?? '');
  // offered, never filled in: a time in the words is not yet a wish to be rung
  const spoken = tokenize(task.text, lex()).find((x) => x.t === 'time');
  const said = spoken ? clock(spoken.v) : undefined;
  return (
    <form
      className="schedule"
      onSubmit={(e) => {
        e.preventDefault();
        const changed = p.repeat !== task.plan?.repeat || p.every !== task.plan?.every;
        changePlan(task.id, {
          ...p,
          series: p.repeat ? p.series || crypto.randomUUID() : p.series,
          anchor: p.repeat && changed ? date : p.anchor,
        });
        close();
      }}
    >
      <h2>
        <Quiet text={task.text} date={date} />
      </h2>
      <small className="sheet-sub">{fmtMonthDay(date, S.settings.lang) + ' ' + fmtWeekday(date, S.settings.lang)}</small>
      <div className="plan-row">
        <span>{L('处理方式', 'Handling')}</span>
        <SelectField<NonNullable<Plan['hold']> | ''>
          ariaLabel={L('处理方式', 'Handling')}
          value={p.hold || ''}
          options={[
            { value: '', label: L('正常', 'Active'), icon: 'todo' },
            { value: 'wait', label: L('等待', 'Waiting'), icon: 'history' },
            { value: 'pause', label: L('搁置', 'Paused'), icon: 'moon' },
          ]}
          onChange={(v) => set({ ...p, hold: v || undefined })}
        />
      </div>
      <div className="plan-row">
        <span>{L('重复', 'Repeat')}</span>
        <span className="plan-ctl">
          {p.repeat && (
            <label className="plan-every">
              {L('每', 'Every')}
              <input
                aria-label={L('间隔', 'Interval')}
                type="number"
                inputMode="numeric"
                min="1"
                max="999"
                required
                value={p.every ?? 1}
                onChange={(e) => set({ ...p, every: +e.target.value })}
              />
            </label>
          )}
          <SelectField<NonNullable<Plan['repeat']> | ''>
            ariaLabel={L('重复', 'Repeat')}
            value={p.repeat || ''}
            options={[
              { value: '', label: L('不重复', 'Never') },
              ...Object.entries(periods()).map(([k, v]) => ({ value: k as NonNullable<Plan['repeat']>, label: v })),
            ]}
            onChange={(v) => set({ ...p, repeat: v || undefined })}
          />
        </span>
      </div>
      <div className="plan-row">
        <span>{L('提醒', 'Reminder')}</span>
        <span className="plan-ctl">
          <input
            className="plan-time"
            aria-label={L('提醒时间', 'Reminder time')}
            placeholder="--:--"
            inputMode="numeric"
            maxLength={5}
            pattern="([01]?\d|2[0-3]):?[0-5]\d"
            title={L('24 小时制，例如 09:30', '24-hour time, e.g. 09:30')}
            value={time}
            onChange={(e) => {
              const v = e.target.value.replace(/[^\d:]/g, '');
              setTime(v);
              set({ ...p, alarm: clock(v) });
            }}
            onBlur={() => p.alarm && setTime(p.alarm)}
          />
          {!time && said && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                setTime(said);
                set({ ...p, alarm: said });
              }}
            >
              {L('用 ' + said, 'Use ' + said)}
            </button>
          )}
          {time && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setTime('');
                set({ ...p, alarm: undefined });
              }}
            >
              {L('清除', 'Clear')}
            </button>
          )}
        </span>
      </div>
      {(p.hold || (!native() && p.alarm) || !!p.delays?.length) && (
        <div className="plan-notes">
          {p.hold && <small>{L('先让它歇会儿，想起来就去看板里叫醒它', 'Taking a nap. Wake it up from the board.')}</small>}
          {!native() && p.alarm && <small>{L('提醒要在桌面版里才响得起来', 'Reminders only ring in the desktop app')}</small>}
          {!!p.delays?.length && (
            <small>
              {L('被推迟过', 'Pushed back from')} {p.delays.join(' → ')}
            </small>
          )}
        </div>
      )}
      <footer>
        <button type="button" className="btn ghost" onClick={close}>
          {L('取消', 'Cancel')}
        </button>
        <button className="btn primary">{L('保存', 'Save')}</button>
      </footer>
    </form>
  );
}
