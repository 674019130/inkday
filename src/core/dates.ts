/* Day keys are local calendar dates as `YYYY-MM-DD`. */
import type { Lang } from './model';

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD_ZH = '日一二三四五六';
const WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = (now: Date = new Date()) => keyOf(now);

export function toDate(k: string): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(k: string, n: number): string {
  const d = toDate(k);
  d.setDate(d.getDate() + n);
  return keyOf(d);
}

/** Whole days from `a` to `b`; positive when `b` is later. Rounding absorbs DST shifts. */
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 864e5);

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (k: string) => toDate(k).getDay();
export const dayNum = (k: string) => Number(k.slice(8, 10));
/** "12-14" (MM-DD), the form carry markers use. */
export const fmtShort = (k: string) => k.slice(5, 10);

export function fmtMonthDay(k: string, lang: Lang): string {
  const d = toDate(k);
  return lang === 'zh' ? `${d.getMonth() + 1}月${d.getDate()}日` : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}`;
}

export const fmtWeekday = (k: string, lang: Lang) => (lang === 'zh' ? '周' + WD_ZH[weekday(k)] : WD_EN[weekday(k)]);

/** A moment by the clock, with its day in front once that is not today. */
export function fmtWhen(ms: number, today: string, lang: Lang): string {
  const d = new Date(ms), k = keyOf(d), at = `${d.getHours()}:${pad(d.getMinutes())}`;
  if (k === today) return at;
  if (k === addDays(today, -1)) return lang === 'zh' ? `昨天 ${at}` : `yesterday ${at}`;
  if (k.slice(0, 4) === today.slice(0, 4)) return lang === 'zh' ? `${fmtMonthDay(k, lang)} ${at}` : `${fmtMonthDay(k, lang)}, ${at}`;
  return lang === 'zh' ? `${k.slice(0, 4)}年${fmtMonthDay(k, lang)}` : `${fmtMonthDay(k, lang)}, ${k.slice(0, 4)}`;
}

export const isKey = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && keyOf(toDate(s)) === s;

/** Monday of the week containing `k`. */
export const mondayOf = (k: string) => addDays(k, -((weekday(k) + 6) % 7));

export function monthDayKey(y: number, m: number, d: number): string | null {
  const k = `${y}-${pad(m)}-${pad(d)}`;
  return isKey(k) ? k : null;
}

/** A month/day written without a year resolves to the closest such date around `today`. */
export function nearestMonthDay(m: number, d: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  let best: string | null = null;
  for (const yy of [y - 1, y, y + 1]) {
    const k = monthDayKey(yy, m, d);
    if (k && (!best || Math.abs(daysBetween(today, k)) < Math.abs(daysBetween(today, best)))) best = k;
  }
  return best;
}
