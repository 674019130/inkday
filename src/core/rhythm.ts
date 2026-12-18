import { addDays, daysBetween, keyOf, toDate } from './dates';
import type { Day, Task, SecKey } from './model';

export interface Plan {
  hold?: 'wait' | 'pause';
  repeat?: 'day' | 'week' | 'month' | 'year';
  every?: number;
  alarm?: string;
  anchor?: string;
  series?: string;
  delays?: string[];
}
// Keep scheduling independent of task wording and the original checkbox.
export function readPlan(t: Task) {
  const m = / <!--inkday:plan=([a-z0-9:,|_-]+)-->$/.exec(t.text);
  if (!m) return;
  const [hold, repeat, every, alarm, anchor, series, dates, ...extra] = m[1].split('|');
  const valid = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && keyOf(toDate(d)) === d;
  if (
    extra.length ||
    dates === undefined ||
    !['', 'wait', 'pause'].includes(hold) ||
    !['', 'day', 'week', 'month', 'year'].includes(repeat) ||
    !/^[1-9]\d{0,2}$/.test(every) ||
    (alarm && !/^([01]\d|2[0-3]):[0-5]\d$/.test(alarm)) ||
    (anchor && !valid(anchor)) ||
    (repeat && (!anchor || !series)) ||
    (dates && !dates.split(',').every(valid))
  )
    return;
  t.plan = {
    hold: (hold as Plan['hold']) || undefined,
    repeat: (repeat as Plan['repeat']) || undefined,
    every: +every,
    alarm: alarm || undefined,
    anchor,
    series,
    delays: dates ? dates.split(',') : [],
  };
  t.text = t.text.slice(0, m.index);
}
export function planText(p?: Plan) {
  return p && (p.hold || p.repeat || p.alarm || p.delays?.length || p.series)
    ? ' <!--inkday:plan=' +
        [p.hold, p.repeat, p.every || 1, p.alarm, p.anchor, p.series, p.delays?.join(',')].join('|') +
        '-->'
    : '';
}
export function shiftMonth(date: string, n: number) {
  const d = toDate(date),
    day = d.getDate();
  d.setMonth(d.getMonth() + n, 1);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return keyOf(d);
}
export function range(date: string, monthly: boolean) {
  const start = monthly ? date.slice(0, 8) + '01' : addDays(date, -((toDate(date).getDay() + 6) % 7));
  return [start, monthly ? addDays(shiftMonth(start, 1), -1) : addDays(start, 6)];
}
export function instances(days: Record<string, Day>) {
  return Object.values(days).flatMap((d) =>
    (['first', 'second'] as SecKey[]).flatMap((sec) =>
      d[sec].filter((t) => !t.forwarded).map((t) => ({ date: d.date, sec, t })),
    ),
  );
}
export function due(days: Record<string, Day>, today: string) {
  const latest = new Map<string, ReturnType<typeof instances>[number]>();
  for (const row of instances(days)) {
    const id = row.t.plan?.series;
    if (id && (latest.get(id)?.date ?? '') < row.date) latest.set(id, row);
  }
  return [...latest.values()].flatMap(({ date, t, sec }) => {
    const p = t.plan;
    if (!p?.repeat || !p.anchor || p.hold || date >= today) return [];
    const step = p.every || 1;
    const months =
      (+today.slice(0, 4) - +p.anchor.slice(0, 4)) * 12 + (+today.slice(5, 7) - +p.anchor.slice(5, 7));
    const interval = step * (p.repeat === 'year' ? 12 : 1);
    const stride = step * (p.repeat === 'week' ? 7 : 1);
    let when =
      p.repeat === 'day' || p.repeat === 'week'
        ? addDays(p.anchor, Math.floor(daysBetween(p.anchor, today) / stride) * stride)
        : shiftMonth(p.anchor, Math.floor(months / interval) * interval);
    if (when > today) when = shiftMonth(p.anchor, (Math.floor(months / interval) - 1) * interval);
    return when > date ? [{ when, t, sec, date }] : [];
  });
}
export function postpone(t: Task, from: string, to: string) {
  if (to > from && t.st !== 2) t.plan = { ...t.plan, delays: [...(t.plan?.delays ?? []), from] };
}

export function nextDates(p: Plan, after: string, count: number) {
  if (!p.anchor || !p.repeat) return [];
  const stride = (p.every || 1) * (p.repeat === 'week' ? 7 : 1);
  const interval = (p.every || 1) * (p.repeat === 'year' ? 12 : 1);
  const delta = (+after.slice(0, 4) - +p.anchor.slice(0, 4)) * 12 + (+after.slice(5, 7) - +p.anchor.slice(5, 7));
  const monthly = p.repeat === 'month' || p.repeat === 'year';
  const index = Math.max(0, Math.floor(monthly ? delta / interval : daysBetween(p.anchor, after) / stride));
  return Array.from({ length: count + 1 }, (_, i) =>
    monthly ? shiftMonth(p.anchor!, interval * (index + i)) : addDays(p.anchor!, stride * (index + i)),
  )
    .filter((k) => k > after)
    .slice(0, count);
}
export function alerts(days: Record<string, Day>, now: number) {
  const times = new Set<number>();
  const entries = instances(days);
  const latest = new Map<string, string>();
  for (const { t, date } of entries) {
    const id = t.plan?.series;
    if (id && (latest.get(id) || '') < date) latest.set(id, date);
  }
  for (const { date, t } of entries) {
    const p = t.plan;
    if (!p?.alarm || p.hold || (p.series && latest.get(p.series) !== date)) continue;
    const after = [date, keyOf(new Date(now))].sort()[1];
    const dates = [...(t.st === 2 ? [] : [date]), ...nextDates(p, after, 60)];
    for (const k of dates) {
      const stamp = new Date(k + 'T' + p.alarm).getTime();
      if (stamp > now) times.add(Math.floor(stamp / 1000));
    }
  }
  return [...times].sort((a, b) => a - b).slice(0, 60);
}
