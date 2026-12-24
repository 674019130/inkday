/* A stretch of the journal leaving in one piece: which days are in it, what it is called, how it reads as Markdown,
   and how its pages fill up. */
import type { Day, Lang, Task } from './model';
import { MONTHS_LONG, addDays, fmtMonthDay, fmtWeekday, mondayOf, dayNum } from './dates';
import { toLines } from './lines';
import { formatPlanNote } from './recall';
import { shiftMonth } from './windows';

export const SPANS = ['week', 'month', 'year', 'all'] as const;
export type Span = (typeof SPANS)[number];
export interface Range { span: Span; from: string; until: string }

const lastOf = (ym: string) => addDays(`${shiftMonth(ym, 1)}-01`, -1);

/** The stretch of that length around `date`. Everything runs from the first page ever written to the last. */
export function spanOf(span: Span, date: string, written: string[]): Range {
  const ym = date.slice(0, 7), y = date.slice(0, 4);
  if (span === 'week') return { span, from: mondayOf(date), until: addDays(mondayOf(date), 6) };
  if (span === 'month') return { span, from: `${ym}-01`, until: lastOf(ym) };
  if (span === 'year') return { span, from: `${y}-01-01`, until: `${y}-12-31` };
  if (span === 'all' && written.length) {
    const s = [...written].sort();
    return { span, from: s[0], until: s[s.length - 1] };
  }
  return { span, from: date, until: date };
}

/** The stretch around `date`, or the nearest one that holds anything, looking back first. */
export function around(span: Span, date: string, written: string[]): Range {
  const here = spanOf(span, date, written);
  if (written.some((k) => k >= here.from && k <= here.until)) return here;
  const s = [...written].sort();
  return spanOf(span, s.filter((k) => k <= date).pop() ?? s[0] ?? date, written);
}

/** Every stretch of that length that holds anything, the latest first. */
export const stretches = (span: Span, written: string[]): Range[] =>
  [...new Map([...written].sort().reverse().map((k) => { const r = spanOf(span, k, written); return [r.from, r] as const; })).values()];

/** The day to stand on to be in the next stretch that holds anything, or undefined at either end. */
export const beyond = ({ from, until }: Range, n: 1 | -1, written: string[]): string | undefined =>
  n > 0 ? written.filter((k) => k > until).sort()[0] : written.filter((k) => k < from).sort().pop();

const HAN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const monthOf = (k: string) => Number(k.slice(5, 7));
/** A month spelled out, for a title. */
export const monthWord = (k: string, lang: Lang) => (lang === 'zh' ? `${HAN[monthOf(k) - 1]}月` : MONTHS_LONG[monthOf(k) - 1]);
const monthYear = (k: string, lang: Lang) => (lang === 'zh' ? `${k.slice(0, 4)}年${monthOf(k)}月` : `${MONTHS_LONG[monthOf(k) - 1]} ${k.slice(0, 4)}`);

/** Two ends of a stretch, saying what they share only once. */
function between(from: string, until: string, lang: Lang): string {
  const same = from.slice(0, 7) === until.slice(0, 7);
  return `${fmtMonthDay(from, lang)} – ${same ? (lang === 'zh' ? `${dayNum(until)}日` : dayNum(until)) : fmtMonthDay(until, lang)}`;
}

/** The year is only said where leaving it out would mislead. */
export function spanTitle({ span, from, until }: Range, lang: Lang, today: string): string {
  const y = from.slice(0, 4), far = y !== today.slice(0, 4);
  if (span === 'week') return far ? (lang === 'zh' ? `${y}年${between(from, until, lang)}` : `${between(from, until, lang)}, ${y}`) : between(from, until, lang);
  if (span === 'month') return monthYear(from, lang);
  if (span === 'year') return lang === 'zh' ? `${y}年` : y;
  return from.slice(0, 7) === until.slice(0, 7) ? monthYear(from, lang) : `${monthYear(from, lang)} – ${monthYear(until, lang)}`;
}

/** The stretch as a word that fits in the middle of a sentence. */
export function spanWord({ span, from }: Range, lang: Lang, today: string): string {
  const zh = lang === 'zh', y = from.slice(0, 4), far = y !== today.slice(0, 4);
  if (span === 'all') return zh ? '所有日子' : 'everything';
  if (span === 'year') return far ? (zh ? `${y}年` : y) : zh ? '今年' : 'this year';
  if (span === 'month') return far ? (zh ? `${y}年${monthWord(from, lang)}` : `${monthWord(from, lang)} ${y}`) : monthWord(from, lang);
  const now = mondayOf(today);
  if (from === now) return zh ? '这一周' : 'this week';
  if (from === addDays(now, -7)) return zh ? '上一周' : 'last week';
  return zh ? `${far ? `${y}年` : ''}${fmtMonthDay(from, lang)}那一周` : `the week of ${fmtMonthDay(from, lang)}${far ? `, ${y}` : ''}`;
}

/** The stretch as one of a list of them: a week says which days it has, unless everybody knows. */
export const spanName = (r: Range, lang: Lang, today: string): string =>
  r.span === 'week' && ![0, -7].some((n) => r.from === addDays(mondayOf(today), n)) ? spanTitle(r, lang, today) : spanWord(r, lang, today);

/** What the paper is headed: a large word, and a small one beside it. */
export function headTitle({ span, from, until }: Range, lang: Lang): { big: string; small: string } {
  const [y, z] = [from.slice(0, 4), until.slice(0, 4)], one = from.slice(0, 7) === until.slice(0, 7);
  if (span === 'month' || (span === 'all' && one)) return { big: monthWord(from, lang), small: y };
  if (span !== 'week') return { big: y === z ? y : `${y} – ${z}`, small: '' };
  if (one) return { big: `${dayNum(from)} – ${dayNum(until)}`, small: monthYear(from, lang) };
  const [a, b] = [from, until].map((k) => (lang === 'zh' ? `${monthOf(k)}.${dayNum(k)}` : fmtMonthDay(k, lang)));
  return { big: `${a} – ${b}`, small: y === z ? y : `${y} – ${z}` };
}

export function fileName({ span, from, until }: Range, ext: 'pdf' | 'md'): string {
  const n = { week: `${from} – ${until.slice(5)}`, month: from.slice(0, 7), year: from.slice(0, 4), all: '' }[span];
  return `Inkday${n && ' '}${n}.${ext}`;
}

/* ---------- what is in it ---------- */

/** `said`: plain lines written under a task. */
export interface PaperTask { task: Task; subs: Task[]; said: string[] }
export interface PaperDay { date: string; top: PaperTask[]; rest: PaperTask[]; notes: string; extra: Array<{ title: string; body: string }> }

const COMMENT = /<!--[^]*?-->/g;
const wordsIn = (lines: string[] = []) => lines.map((l) => l.replace(COMMENT, '').trim()).filter(Boolean);
const trimmed = (lines: string[]) => lines.join('\n').replace(COMMENT, '').trim();

/** Sections the app does not know, under their own headings. */
function sectionsOf(extra: string): PaperDay['extra'] {
  const out: Array<{ title: string; lines: string[] }> = [];
  let fence = false;
  for (const l of toLines(extra)) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const head = fence ? null : /^##\s+(.*?)\s*$/.exec(l);
    if (head) out.push({ title: head[1], lines: [] });
    else if (out.length) out[out.length - 1].lines.push(l);
  }
  return out.map(({ title, lines }) => ({ title, body: trimmed(lines) }));
}

/** The days that have something to show, oldest first. Things moved to another day are only told there. */
export function select(days: Record<string, Day>, { from, until }: Pick<Range, 'from' | 'until'>, withNotes: boolean): PaperDay[] {
  const wanted = (t: Task) => !t.forwarded && (t.text.trim() || t.subs.length);
  const list = (ts: Task[]) => ts.filter(wanted).map((task) => ({ task, subs: task.subs.filter(wanted), said: wordsIn(task.after) }));
  return Object.keys(days).filter((k) => k >= from && k <= until).sort().flatMap((date) => {
    const d = days[date];
    const lead = trimmed(toLines(d.preamble).filter((l) => !/^#\s/.test(l)));
    const notes = withNotes ? [lead, d.notes.replace(COMMENT, '').trim()].filter(Boolean).join('\n\n') : '';
    const day: PaperDay = { date, top: list(d.first), rest: list(d.second), notes, extra: withNotes ? sectionsOf(d.extra) : [] };
    return day.top.length || day.rest.length || day.notes || day.extra.length ? [day] : [];
  });
}

/* ---------- as Markdown ---------- */

const CARRY = /\s*↩\s?\d{1,2}-\d{1,2}\b/g;
/** A file kept beside the journal has no address outside it, so only its name goes along. */
const FILE = /!?\[([^\]\n]*)\]\(\.\.\/attachments\/[^)\s]+\)/g;
export const tidy = (s: string) => s.replace(CARRY, '').replace(FILE, '$1').trimEnd();

/** Headings inside a day step down so that they stay inside it. */
function nested(md: string): string {
  let fence = false;
  return md.split('\n').map((l) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    return fence ? l : tidy(l.replace(/^(#{1,6})(?=\s)/, (h) => '#'.repeat(Math.min(6, h.length + 2))));
  }).join('\n');
}

export function asMarkdown(days: PaperDay[], range: Range, lang: Lang, today: string): string {
  const zh = lang === 'zh';
  const row = (t: Task, star: boolean) => {
    const marks = [t.st === 1 && (zh ? '进行中' : 'in progress'), formatPlanNote(t, lang)].filter(Boolean).join(' / ');
    return `- [${t.st === 2 ? 'x' : ' '}] ${star ? '★ ' : ''}${tidy(t.text)}${marks && (zh ? `（${marks}）` : ` (${marks})`)}`;
  };
  const out = [`# ${spanTitle(range, lang, today)}`];
  const years = range.from.slice(0, 4) !== range.until.slice(0, 4);
  for (const d of days) {
    const day = `${years ? `${d.date.slice(0, 4)}${zh ? '年' : ' '}` : ''}${fmtMonthDay(d.date, lang)} ${fmtWeekday(d.date, lang)}`;
    out.push('', `## ${day}`);
    // with one kind alone there is nothing to tell apart
    const both = d.top.length > 0 && d.rest.length > 0;
    const tasks = [...d.top.map((t) => ({ ...t, star: both })), ...d.rest.map((t) => ({ ...t, star: false }))];
    if (tasks.length) out.push('');
    for (const { task, subs, said, star } of tasks)
      out.push(row(task, star), ...said.map((l) => `  ${tidy(l)}`), ...subs.flatMap((s) => [`  ${row(s, false)}`, ...wordsIn(s.after).map((l) => `    ${tidy(l)}`)]));
    if (d.notes) out.push('', nested(d.notes));
    for (const x of d.extra) out.push('', `### ${x.title}`, ...(x.body ? ['', nested(x.body)] : []));
  }
  return out.join('\n') + '\n';
}

/* ---------- onto pages ---------- */

export interface Block {
  h: number;
  /** Room above it, unless it opens a page. */
  gap: number;
  /** Not to be parted from the block after it. */
  keep?: boolean;
  /** Opens a day. */
  day?: string;
}

/** Fills pages `room` high, the first of them only `first`, each given as the numbers of its blocks. A day stays whole when a
    page can hold it, and one that cannot starts at the top of a page. */
export function pack(blocks: Block[], room: number, first = room): number[][] {
  const pages: number[][] = [];
  let left = 0;
  const open = () => { pages.push([]); left = pages.length > 1 ? room : first; };
  const used = (ids: number[], opens: boolean) => ids.reduce((n, i, at) => n + blocks[i].h + (opens && !at ? 0 : blocks[i].gap), 0);
  const put = (ids: number[]) => {
    if (!pages.length) open();
    const page = pages[pages.length - 1];
    left -= used(ids, !page.length);
    page.push(...ids);
  };
  const fits = (ids: number[]) => pages.length > 0 && used(ids, !pages[pages.length - 1].length) <= left + 0.01;

  for (let i = 0; i < blocks.length; ) {
    const day: number[] = [i++];
    while (i < blocks.length && (!blocks[i].day || blocks[i - 1].keep)) day.push(i++);
    if (!fits(day)) open();
    if (fits(day)) { put(day); continue; }
    for (let k = 0; k < day.length; ) {
      const group = [day[k++]];
      while (k < day.length && blocks[group[group.length - 1]].keep) group.push(day[k++]);
      if (fits(group)) put(group);
      else if (used(group, true) <= room) { open(); put(group); }
      else for (const id of group) { if (!fits([id]) && pages[pages.length - 1].length) open(); put([id]); }
    }
  }
  return pages;
}
