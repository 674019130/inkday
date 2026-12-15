import type { Day, Task } from './model';
import { addDays } from './dates';
import { newTaskId, SEC_KEYS } from './day';

export function agenda(days: Record<string, Day>, today: string) {
  const start = addDays(today, -6);
  return Object.keys(days).sort().reverse().flatMap(k =>
    SEC_KEYS.flatMap(sec => days[k][sec]
      .filter(t => !t.forwarded && (t.st !== 2 || (k >= start && k <= today)))
      .map(t => ({ k, sec, t }))));
}

export function forward(t: Task, target: string): Task {
  t.forwarded = target;
  return { id: newTaskId(), st: t.st, text: t.text,
    subs: t.subs.map(s => ({ ...s, id: newTaskId() })) };
}
