import { describe, it, expect } from 'vitest';
import { parseDay, serializeDay, newTask, emptyDay } from './day';
import { alerts, due, nextDates, range, postpone, type Plan } from './rhythm';
import { journal, matches, memories } from './recall';
import { filterBoard, agenda } from './planning';
import type { Vault } from './model';
import { parseMd, toMd } from '../ui/editor/markdown';

const date = '2024-01-31';
function sample() {
  const d = emptyDay(date, 'zh');
  const t = newTask('Read a book');
  const plan: Plan = { anchor: date, series: 'a-1', repeat: 'month', every: 1, alarm: '09:00' };
  t.plan = plan;
  d.first.push(t);
  const vault: Vault = { days: { [date]: d }, people: [], projects: [], works: [], places: [] };
  return { t, d, plan, vault };
}
describe('calendar and task lifecycle', () => {
  it('round trips plans, carry links and deferrals without changing task wording', () => {
    const { t, d } = sample();
    postpone(t, date, '2024-02-01');
    t.forwarded = '2024-02-01';
    const md = serializeDay(d);
    const loaded = parseDay(md, date);
    expect(loaded.first[0]).toMatchObject({ text: t.text, forwarded: t.forwarded, plan: t.plan });
    expect(serializeDay(loaded)).toBe(md);
  });
  it('retains malformed metadata as text', () => {
    const { d } = sample();
    const md = serializeDay(d).replace('09:00', '29:00');
    expect(serializeDay(parseDay(md, date))).toBe(md);
  });
  it('clamps leap day and restores month end', () => {
    const { plan, vault } = sample();
    expect(nextDates(plan, date, 3)).toEqual(['2024-02-29', '2024-03-31', '2024-04-30']);
    expect(due(vault.days, '2024-02-28')).toHaveLength(0);
    expect(due(vault.days, '2024-03-30')[0].when).toBe('2024-02-29');
    expect(due(vault.days, '2024-03-31')[0].when).toBe('2024-03-31');
    expect(nextDates({ ...plan, repeat: 'year', anchor: '2024-02-29' }, '2024-02-29', 4).at(-1)).toBe(
      '2028-02-29',
    );
  });
  it('does not accumulate missed occurrences or regenerate an existing one', () => {
    const { plan, vault, t } = sample();
    plan.repeat = 'week';
    plan.every = 2;
    t.st = 2;
    const now = '2024-04-01';
    const rows = due(vault.days, now);
    expect(rows.map((x) => x.when)).toEqual(['2024-03-27']);
    const d = emptyDay(rows[0].when, 'zh');
    d.first.push({ ...t, st: 0 });
    vault.days[d.date] = d;
    expect(due(vault.days, now)).toEqual([]);
    d.first[0].plan = { ...plan, hold: 'pause' };
    expect(alerts(vault.days, new Date(now).getTime())).toEqual([]);
  });
  it('keeps held items out of active lists and reminders', () => {
    const { plan, vault } = sample();
    plan.hold = 'wait';
    expect(filterBoard(vault, date).items).toHaveLength(0);
    expect(filterBoard(vault, date, { time: 'wait' }).items).toHaveLength(1);
    expect(agenda(vault.days, date)).toHaveLength(0);
    expect(due(vault.days, '2025-01-01')).toHaveLength(0);
    expect(alerts(vault.days, 0)).toHaveLength(0);
  });
  it('schedules a single future alert and clears it when done', () => {
    const { plan, vault, t } = sample();
    plan.repeat = undefined;
    const stamp = new Date(date + 'T09:00').getTime();
    expect(alerts(vault.days, stamp - 1000)).toEqual([stamp / 1000]);
    expect(alerts(vault.days, stamp)).toEqual([]);
    t.st = 2;
    expect(alerts(vault.days, stamp - 1000)).toEqual([]);
  });
});
describe('review', () => {
  it('uses Monday boundaries and calendar memories', () => {
    expect(range('2025-01-01', false)).toEqual(['2024-12-30', '2025-01-05']);
    expect(range('2024-02-29', true)).toEqual(['2024-02-01', '2024-02-29']);
    expect(memories(sample().vault.days, '2025-01-31')).toEqual([date]);
  });
  it('finds note context, fuzzy words, distinct duplicate lines and open tasks', () => {
    const { d, vault } = sample();
    d.notes = 'coffee\ncoffee\nmeeting';
    const rows = journal(vault.days);
    expect(new Set(rows.map((x) => x.key)).size).toBe(4);
    expect(rows[2].context).toContain('meeting');
    expect(matches(rows[0], 'read book', 'open', false)).toBe(true);
    expect(matches(rows[1], 'coffe', 'task', true)).toBe(false);
    expect(matches(rows[1], 'coftee', 'note', true)).toBe(true);
    expect(journal(vault.days, '2024-02-01')).toEqual([]);
  });
  it('keeps local attachments as relative Markdown links', () => {
    const line = '[图片.png](../attachments/123-abc.png)';
    expect(toMd(parseMd(line))).toBe(line);
  });
});
