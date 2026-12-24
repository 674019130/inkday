/* Things kept in mind for longer than a day (`lists/ongoing.md`). The journal is never rewritten for
   them: a day touches a keep when one of its lines says the keep's name or one of its aliases. */
import type { Day, Keep } from './model';
import { addDays, daysBetween } from './dates';

/** Days without a touch before an open keep starts to look neglected. */
export const STALE_DAYS = 14;
/** Days a thread shows, ending today. */
export const WINDOW = 84;

const word = (c: string | undefined) => !!c && /[\p{Script=Latin}\d_]/u.test(c);

/** A name the list file can hold on one line: no line breaks, and no ` · ` that would split it into fields. */
export const cleanKeepName = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/ · /g, '·');

export const namesOf = (k: Keep) => [k.name, ...k.aliases].filter(n => n.trim());

/** Whether `text` says `name`. Latin edges need a word boundary (`run` is not in `brunch`); CJK edges match anywhere. */
export function says(text: string, name: string): boolean {
  const s = text.toLowerCase(), n = name.trim().toLowerCase();
  if (!n) return false;
  for (let i = s.indexOf(n); i >= 0; i = s.indexOf(n, i + 1)) {
    if (word(n[0]) && word(s[i - 1])) continue;
    if (word(n[n.length - 1]) && word(s[i + n.length])) continue;
    return true;
  }
  return false;
}

export type Touch = 'done' | 'task' | 'note';
export interface Trace {
  date: string;
  kind: Touch;
  /** The line that said it, as written. */
  text: string;
  /** Task id, when the line is a task. */
  id?: string;
}
const RANK: Record<Touch, number> = { note: 0, task: 1, done: 2 };

/** The strongest touch on one day: a finished task outranks an open one, which outranks a note. */
function touchOn(names: string[], d: Day): Trace | null {
  const hit = (s: string) => names.some(n => says(s, n));
  let best: Trace | null = null;
  const see = (t: Trace) => { if (!best || RANK[t.kind] > RANK[best.kind]) best = t; };
  for (const t of [...d.first, ...d.second]) {
    for (const x of [t, ...t.subs]) if (hit(x.text)) see({ date: d.date, kind: x.st === 2 ? 'done' : 'task', text: x.text, id: x.id });
  }
  let fenced = false;
  for (const line of d.notes.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && hit(line)) { see({ date: d.date, kind: 'note', text: line.trim() }); break; }
  }
  return best;
}

/** One trace per day that mentions the keep, oldest first. */
export function tracesOf(k: Keep, days: Record<string, Day>): Trace[] {
  const names = namesOf(k);
  if (!names.length) return [];
  return Object.keys(days).sort().flatMap(date => touchOn(names, days[date]) ?? []);
}

/** Same answer as `threadOf(...).stale`, reading only the last few days where it can. */
export function isStale(k: Keep, days: Record<string, Day>, today: string): boolean {
  const names = namesOf(k);
  if (k.st === 2 || !names.length) return false;
  if (k.since && daysBetween(k.since, today) < STALE_DAYS) return false;
  for (let i = 0; i < STALE_DAYS; i++) {
    const d = days[addDays(today, -i)];
    if (d && touchOn(names, d)) return false;
  }
  return k.since ? true : Object.values(days).some(d => d.date < today && touchOn(names, d));
}

export interface Thread {
  /** First day it was kept: `since`, or the first trace for a hand-written line without one. */
  start: string;
  /** Last day of the thread: the day it was finished, or today. */
  end: string;
  /** Most recent trace on or before today. */
  last?: string;
  /** Days kept, counting the first day as 1. */
  age: number;
  /** Days since it was last touched (or started), while it is still open. */
  quiet: number;
  stale: boolean;
  traces: Trace[];
}

export function threadOf(k: Keep, traces: Trace[], today: string): Thread {
  const past = traces.filter(t => t.date <= today);
  let start = k.since ?? past[0]?.date ?? today;
  if (start > today) start = today;
  let end = today;
  if (k.st === 2) {
    const done = k.done ?? past[past.length - 1]?.date ?? today;
    end = done < start ? start : done > today ? today : done;
  }
  const last = past[past.length - 1]?.date;
  const seen = last && last > start ? last : start;
  const quiet = k.st === 2 ? 0 : daysBetween(seen, today);
  return { start, end, last, age: daysBetween(start, end) + 1, quiet, stale: k.st !== 2 && quiet >= STALE_DAYS, traces: past };
}

/** Index of `date` in a window of `n` days ending `today` (may fall outside 0…n-1). */
export const slotOf = (date: string, today: string, n = WINDOW) => n - 1 - daysBetween(date, today);
export const windowStart = (today: string, n = WINDOW) => addDays(today, -(n - 1));
