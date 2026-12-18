import { useState } from 'react';
import { L } from '../app/store';
import { changePlan, native } from '../app/rhythm';
import type { Task } from '../core/model';
import type { Plan } from '../core/rhythm';
import { Icon } from './bits';

export function scheduleButton(t: Task) {
  const text = L('任务安排', 'Schedule');
  return (
    <button
      type="button"
      data-tip={text}
      aria-label={text}
      onClick={(e) => {
        e.stopPropagation();
        window.dispatchEvent(new CustomEvent('ink-plan', { detail: t.id }));
      }}
    >
      <Icon n="time" />
    </button>
  );
}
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
    t.st !== 2 && p.alarm,
    p.delays?.length ? L('延期 ' + p.delays.length + ' 次', 'Deferred ' + p.delays.length + '×') : '',
  ]
    .filter(Boolean)
    .join(' / ');
  return label ? <small className="plan-label">{label}</small> : null;
}
export function Schedule({ task, date, close }: { task: Task; date: string; close: () => void }) {
  const [p, set] = useState<Plan>({ ...task.plan });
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
      <h2>{task.text}</h2>
      <small>{date}</small>
      <label>
        {L('处理方式', 'Handling')}
        <select
          value={p.hold || ''}
          onChange={(e) => set({ ...p, hold: (e.target.value as Plan['hold']) || undefined })}
        >
          <option value="">{L('正常', 'Active')}</option>
          <option value="wait">{L('等待', 'Waiting')}</option>
          <option value="pause">{L('搁置', 'Paused')}</option>
        </select>
      </label>
      <label>
        {L('重复', 'Repeat')}
        <span>
          {p.repeat && (
            <input
              aria-label={L('间隔', 'Interval')}
              type="number"
              min="1"
              max="999"
              required
              value={p.every ?? 1}
              onChange={(e) => set({ ...p, every: +e.target.value })}
            />
          )}
          <select
            value={p.repeat || ''}
            onChange={(e) => set({ ...p, repeat: (e.target.value as Plan['repeat']) || undefined })}
          >
            <option value="">{L('不重复', 'Never')}</option>
            {Object.entries(periods()).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label>
        {L('提醒', 'Reminder')}
        <span>
          <input type="time" value={p.alarm || ''} onChange={(e) => set({ ...p, alarm: e.target.value })} />
          {p.alarm && (
            <button type="button" onClick={() => set({ ...p, alarm: undefined })}>
              {L('取消提醒', 'Clear')}
            </button>
          )}
        </span>
      </label>
      {p.hold && (
        <small>
          {L('暂停提醒与重复，在看板中按状态找回', 'Alerts and repeats paused. Filter by status on the board.')}
        </small>
      )}
      {!native() && p.alarm && (
        <small>{L('系统通知仅在桌面版可用', 'Notifications require the desktop app')}</small>
      )}
      {!!p.delays?.length && (
        <p>
          {L('延期记录', 'Deferred from')} {p.delays.join(' → ')}
        </p>
      )}
      <button className="primary">{L('保存', 'Save')}</button>
    </form>
  );
}
