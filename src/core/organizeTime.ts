/* Turns the time phrases `segment` cut out ("明天 下午三点到四点", "every other Monday", "3-4pm") into a
   date, an alarm, an end time and a repeat. Deterministic and offline: the same phrase on the same `today`
   always gives the same answer, so a model only ever has to find the phrase, never compute the date. */
import RULES from './organizeRules.json';
import { addDays, monthDayKey, mondayOf } from './dates';
import { shiftMonth } from './rhythm';

export interface ResolvedTime {
  targetDate: string | null;
  alarm: string | null;
  endTime: string | null;
  repeat: 'day' | 'week' | 'month' | 'year' | null;
  every: number | null;
}

const [ZH_REPEAT, EN_REPEAT, ZH_DATE, EN_DATE, ZH_CLOCK, EN_CLOCK] = RULES.time.map((p) => new RegExp(`^(?:${p})$`, 'iu'));
const ANY = new RegExp(RULES.time.map((p) => `(?:${p})`).join('|'), 'giu');

const pad = (n: number) => String(n).padStart(2, '0');
const DIGIT: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** "12", "十二", "二十三", "两" → a number; null when it is not one. */
export function num(s: string | undefined): number | null {
  if (!s) return null;
  if (/^[0-9]+$/.test(s)) return Number(s);
  const i = s.indexOf('十');
  if (i < 0) return s.length === 1 && DIGIT[s] ? DIGIT[s] : null;
  const tens = i === 0 ? 1 : DIGIT[s.slice(0, i)];
  const ones = i === s.length - 1 ? 0 : DIGIT[s.slice(i + 1)];
  return tens && ones !== undefined && s.length <= 3 ? tens * 10 + ones : null;
}

const ZH_WD = '一二三四五六日';
/** Monday = 0 … Sunday = 6; "天" is Sunday too. */
const zhOffset = (c: string) => (c === '天' ? 6 : ZH_WD.indexOf(c));
const EN_WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const enOffset = (w: string) => EN_WD.indexOf(w.slice(0, 3));

/** The next day with this weekday, today included. */
function upcomingWeekday(today: string, off: number): string {
  const k = addDays(mondayOf(today), off);
  return k < today ? addDays(k, 7) : k;
}

/** The next date with this day of the month, today included; skips months that lack it (31号). */
function upcomingMonthDay(today: string, d: number): string | null {
  const first = today.slice(0, 8) + '01';
  for (let i = 0; i < 12; i++) {
    const m = shiftMonth(first, i);
    const k = monthDayKey(+m.slice(0, 4), +m.slice(5, 7), d);
    if (k && k >= today) return k;
  }
  return null;
}

/** M月D日 said without a year: this year unless it has already passed. */
function upcomingDate(today: string, m: number, d: number): string | null {
  const y = +today.slice(0, 4);
  const k = monthDayKey(y, m, d);
  return k && k >= today ? k : monthDayKey(y + 1, m, d);
}

type Repeat = { repeat: NonNullable<ResolvedTime['repeat']>; every: number; anchor: string | null };

const UNIT: Record<string, Repeat['repeat']> = {
  天: 'day',
  日: 'day',
  周: 'week',
  星期: 'week',
  礼拜: 'week',
  月: 'month',
  年: 'year',
  day: 'day',
  morning: 'day',
  evening: 'day',
  night: 'day',
  weekday: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};

function zhRepeat(s: string, today: string): Repeat | null {
  if (s === '天天') return { repeat: 'day', every: 1, anchor: null };
  const m = /^每(隔)?([0-9]+|[一二两三四五六七八九十]+)?个?(周|星期|礼拜|天|日|月|年)(.*)$/u.exec(s);
  if (!m) return null;
  const repeat = UNIT[m[3]];
  const n = num(m[2]) ?? 1;
  // "每隔一天" is every other day, "每隔三天" every fourth; "每隔两周" is usually meant as every two weeks.
  const every = m[1] ? (repeat === 'day' ? n + 1 : Math.max(2, n)) : n;
  let anchor: string | null = null;
  if (repeat === 'week' && m[4]) anchor = upcomingWeekday(today, zhOffset(m[4]));
  const day = /^([0-9]{1,2})(?:日|号)$/.exec(m[4]);
  if (repeat === 'month' && day) anchor = upcomingMonthDay(today, +day[1]);
  return every >= 1 && every <= 999 ? { repeat, every, anchor } : null;
}

function enRepeat(s: string, today: string): Repeat | null {
  const fixed: Record<string, Repeat['repeat']> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annually: 'year' };
  if (fixed[s]) return { repeat: fixed[s], every: 1, anchor: null };
  const m = /^(?:every|each) (other )?(?:([0-9]{1,2}) )?([a-z]+?)s?$/.exec(s);
  if (!m) return null;
  const every = m[1] ? 2 : m[2] ? +m[2] : 1;
  const off = enOffset(m[3]);
  if (m[3].length >= 6 && off >= 0) return { repeat: 'week', every, anchor: upcomingWeekday(today, off) };
  const repeat = UNIT[m[3]];
  return repeat && every >= 1 && every <= 999 ? { repeat, every, anchor: null } : null;
}

type Hint = 'am' | 'pm' | null;

function zhDate(s: string, today: string): { date: string | null; hint: Hint } {
  const rel: Record<string, [number, Hint]> = {
    大后天: [3, null],
    后天: [2, null],
    明天: [1, null],
    明儿: [1, null],
    明早: [1, 'am'],
    明晚: [1, 'pm'],
    今天: [0, null],
    今儿: [0, null],
    今早: [0, 'am'],
    今晚: [0, 'pm'],
  };
  if (rel[s]) return { date: addDays(today, rel[s][0]), hint: rel[s][1] };
  const mon = mondayOf(today);
  let m = /^(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天])$/u.exec(s);
  if (m) {
    const off = zhOffset(m[2]);
    if (!m[1]) return { date: upcomingWeekday(today, off), hint: null };
    const week = m[1] === '下下' ? 14 : m[1] === '下' ? 7 : 0;
    return { date: addDays(mon, week + off), hint: null };
  }
  if ((m = /^([0-9]{1,2})月([0-9]{1,2})(?:日|号)$/.exec(s))) return { date: upcomingDate(today, +m[1], +m[2]), hint: null };
  if ((m = /^([0-9]{1,2})(?:日|号)$/.exec(s))) return { date: upcomingMonthDay(today, +m[1]), hint: null };
  if (s === '下周' || s === '下星期') return { date: addDays(mon, 7), hint: null };
  if (s === '下个月') return { date: shiftMonth(today.slice(0, 8) + '01', 1), hint: null };
  if (s === '月底') return { date: addDays(shiftMonth(today.slice(0, 8) + '01', 1), -1), hint: null };
  if (s === '周末' || s === '这周末') {
    const sat = addDays(mon, 5);
    return { date: sat < today ? today : sat, hint: null };
  }
  return { date: null, hint: null };
}

function enDate(s: string, today: string): { date: string | null; hint: Hint } {
  if (s === 'today') return { date: today, hint: null };
  if (s === 'tonight') return { date: today, hint: 'pm' };
  if (s === 'tomorrow' || s === 'tmrw' || s === 'tmr') return { date: addDays(today, 1), hint: null };
  if (s === 'this morning') return { date: today, hint: 'am' };
  if (s === 'this afternoon' || s === 'this evening') return { date: today, hint: 'pm' };
  const mon = mondayOf(today);
  if (s === 'next week') return { date: addDays(mon, 7), hint: null };
  if (s === 'next month') return { date: shiftMonth(today.slice(0, 8) + '01', 1), hint: null };
  if (s === 'this weekend') {
    const sat = addDays(mon, 5);
    return { date: sat < today ? today : sat, hint: null };
  }
  const m = /^(?:(?:on|by) )?(?:(next|this) )?([a-z]+)$/.exec(s);
  const off = m ? enOffset(m[2]) : -1;
  if (!m || off < 0) return { date: null, hint: null };
  if (m[1] === 'next') return { date: addDays(mon, 7 + off), hint: null };
  if (m[1] === 'this') return { date: addDays(mon, off), hint: null };
  return { date: upcomingWeekday(today, off), hint: null };
}

type Period = 'am' | 'pm' | 'noon' | 'night' | 'late' | 'dawn' | null;
const ZH_PERIOD: Record<string, Period> = {
  凌晨: 'dawn',
  清晨: 'am',
  早上: 'am',
  早晨: 'am',
  上午: 'am',
  中午: 'noon',
  午后: 'pm',
  下午: 'pm',
  傍晚: 'pm',
  晚上: 'night',
  夜里: 'night',
  半夜: 'late',
};

/** 24-hour clock from a spoken hour. Without a period, 1–6 o'clock is read as afternoon ("三点看牙医"). */
function hour24(h: number, period: Period, hint: Hint, padded: boolean): number | null {
  if (h > 24) return null;
  if (h === 24) return 0;
  const p = period ?? hint;
  switch (p) {
    case 'dawn':
      return h === 12 ? 0 : h;
    case 'am':
      return h === 12 && period === null ? 0 : h;
    case 'noon':
      return h < 5 ? h + 12 : h;
    case 'pm':
      return h < 12 ? h + 12 : h;
    case 'night':
      return h === 12 ? 0 : h <= 3 ? h : h < 12 ? h + 12 : h;
    case 'late':
      return h === 12 ? 0 : h;
    default:
      return h >= 1 && h <= 6 && !padded ? h + 12 : h;
  }
}

interface Clock {
  h: number;
  m: number;
  period: Period;
  padded: boolean;
}

const ZH_ONE = /^(凌晨|清晨|早上|早晨|上午|中午|午后|下午|傍晚|晚上|夜里|半夜)?(?:([0-9]{1,2})[:：]([0-9]{2})|([0-9]{1,2}|[一二两三四五六七八九十]{1,3})(?:点钟|点|时)(半|一刻|三刻|([0-9]{1,2}|[一二两三四五六七八九十]{1,3})分?)?)$/u;

function zhOne(s: string): Clock | null {
  const m = ZH_ONE.exec(s);
  if (!m) return null;
  const period = m[1] ? ZH_PERIOD[m[1]] : null;
  if (m[2] !== undefined) return { h: +m[2], m: +m[3], period, padded: m[2].length === 2 && m[2][0] === '0' };
  const h = num(m[4]);
  const min = m[5] === '半' ? 30 : m[5] === '一刻' ? 15 : m[5] === '三刻' ? 45 : m[6] ? num(m[6]) : 0;
  return h === null || min === null ? null : { h, m: min, period, padded: false };
}

function zhClock(s: string): [Clock, Clock | null] | null {
  const body = s.replace(/^(?:在|于)/u, '');
  const parts = body.split(/到|至|-|~|–|—/u);
  // "3-4点": the start borrows the end's 点.
  const a = zhOne(parts[0]) ?? (parts.length === 2 ? zhOne(parts[0] + '点') : null);
  if (!a) return null;
  const b = parts.length === 2 ? zhOne(parts[1]) : null;
  return [a, b];
}

function enClock(s: string): [Clock, Clock | null] | null {
  const body = s.replace(/^(?:at|around|by|from) /, '');
  if (body === 'noon') return [{ h: 12, m: 0, period: 'noon', padded: true }, null];
  if (body === 'midnight') return [{ h: 0, m: 0, period: null, padded: true }, null];
  const m = /^([0-9]{1,2})(?::([0-9]{2}))? ?(am|pm)?(?: ?(?:-|–|to|until|till) ?([0-9]{1,2})(?::([0-9]{2}))? ?(am|pm)?)?$/.exec(body);
  if (!m) return null;
  const pa = (m[3] ?? m[6] ?? null) as Period;
  const one = (h: string, min: string | undefined, p: Period): Clock => ({ h: +h, m: min ? +min : 0, period: p === 'am' ? 'dawn' : p, padded: h.length === 2 });
  // "3-4pm": the start borrows the end's pm.
  const a = one(m[1], m[2], pa);
  return [a, m[4] ? one(m[4], m[5], (m[6] ?? pa) as Period) : null];
}

const valid = (h: number | null, m: number) => h !== null && h >= 0 && h <= 23 && m >= 0 && m <= 59;

function clockOf(pair: [Clock, Clock | null], hint: Hint): { alarm: string; endTime: string | null } | null {
  const [a, b] = pair;
  const h = hour24(a.h, a.period, hint, a.padded);
  if (!valid(h, a.m)) return null;
  const alarm = `${pad(h!)}:${pad(a.m)}`;
  if (!b) return { alarm, endTime: null };
  let eh = hour24(b.h, b.period ?? a.period, hint, b.padded || a.padded || h! >= 12);
  if (eh !== null && eh * 60 + b.m <= h! * 60 + a.m && eh + 12 < 24) eh += 12;
  return { alarm, endTime: valid(eh, b.m) && eh! * 60 + b.m > h! * 60 + a.m ? `${pad(eh!)}:${pad(b.m)}` : null };
}

/** Phrases as found by the shared time pattern; anything else in `expr` is ignored. */
function phrases(expr: string): string[] {
  ANY.lastIndex = 0;
  return [...expr.matchAll(ANY)].map((m) => m[0].toLowerCase().replace(/\s+/g, ' ').trim()).filter((p) => !RULES.timeReject.includes(p));
}

export function resolveTime(expr: string | null | undefined, today: string): ResolvedTime {
  const out: ResolvedTime = { targetDate: null, alarm: null, endTime: null, repeat: null, every: null };
  if (!expr) return out;
  let rep: Repeat | null = null;
  let date: string | null = null;
  let hint: Hint = null;
  const clocks: Array<[Clock, Clock | null]> = [];
  for (const p of phrases(expr)) {
    if (ZH_REPEAT.test(p) || EN_REPEAT.test(p)) {
      rep ??= zhRepeat(p, today) ?? enRepeat(p, today);
      if (/morning/.test(p)) hint ??= 'am';
      if (/evening|night/.test(p)) hint ??= 'pm';
    } else if (ZH_DATE.test(p) || EN_DATE.test(p)) {
      const d = ZH_DATE.test(p) ? zhDate(p, today) : enDate(p, today);
      date ??= d.date;
      hint ??= d.hint;
    } else if (ZH_CLOCK.test(p) || EN_CLOCK.test(p)) {
      const c = (ZH_CLOCK.test(p) && zhClock(p)) || enClock(p);
      if (c) clocks.push(c);
    }
  }
  const clock = clocks.length ? clockOf(clocks[0], hint) : null;
  return {
    targetDate: rep?.anchor ?? date,
    alarm: clock?.alarm ?? null,
    endTime: clock?.endTime ?? null,
    repeat: rep?.repeat ?? null,
    every: rep ? rep.every : null,
  };
}
