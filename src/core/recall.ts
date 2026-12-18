import type { Day, Task } from './model';
import { shiftMonth } from './rhythm';
export type Hit = {
  date: string;
  text: string;
  kind: 'note' | 'task' | 'day';
  context?: string;
  task?: Task;
  priority?: boolean;
  key: string;
};
export const dayHit = (date: string): Hit => ({ date, text: date, kind: 'day', key: date });
export function memories(days: Record<string, Day>, date: string) {
  return [shiftMonth(date, -1), shiftMonth(date, -12), shiftMonth(date, -24)].filter((d) => days[d]);
}
export function journal(days: Record<string, Day>, from = '', until = '') {
  const hits: Hit[] = [];
  for (const date of Object.keys(days)
    .filter((d) => d >= from && (!until || d <= until))
    .sort()
    .reverse()) {
    const d = days[date],
      ids = new Map<string, number>();
    function append(hit: Omit<Hit, 'key' | 'date'>) {
      const id = JSON.stringify([date, hit.kind, hit.text]);
      const n = ids.get(id) || 0;
      ids.set(id, n + 1);
      hits.push({ ...hit, date, key: id + n });
    }
    for (const sec of ['first', 'second'] as const) {
      for (const t of d[sec]) {
        if (t.forwarded) continue;
        for (const task of [t, ...t.subs])
          append({ kind: 'task', text: task.text, task, priority: sec === 'first' });
      }
    }
    const lines = d.notes.split('\n').filter((l) => l.trim());
    lines.forEach((text, i) =>
      append({ kind: 'note', text, context: [lines[i - 1], lines[i + 1]].filter(Boolean).join(' … ') }),
    );
  }
  return hits;
}
const compact = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return near(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}
export function matches(h: Hit, q: string, type: string, fuzzy: boolean) {
  if (type === 'open' && (!h.task || h.task.st === 2)) return false;
  if (type === 'done' && h.task?.st !== 2) return false;
  if ((type === 'task' || type === 'note') && type !== h.kind) return false;
  if (type === 'link' && !/https?:\/\//i.test(h.text)) return false;
  if (type === 'file' && !/attachments\//.test(h.text)) return false;
  if (type === 'image' && !/\.(png|jpg|jpeg|webp|gif)\)/i.test(h.text)) return false;
  const text = compact(h.text + h.date);
  return q
    .trim()
    .split(/\s+/)
    .every(
      (part) =>
        text.includes(compact(part)) ||
        (fuzzy &&
          part.length >= 4 &&
          h.text
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .some((w) => near(w, compact(part)))),
    );
}
