import type { Day, Lang, Task } from './model';
import { MARKS } from './day';
import { MONTHS_LONG, fmtWeekday } from './dates';
import { categories, type Category } from './records';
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

/* ---------- Review Markdown export ---------- */

const t = (lang: Lang, zh: string, en: string) => (lang === 'zh' ? zh : en);

function monthTitle(from: string, lang: Lang): string {
  const y = from.slice(0, 4);
  const m = Number(from.slice(5, 7));
  return lang === 'zh' ? `${y}年${m}月` : `${MONTHS_LONG[m - 1] ?? from.slice(5, 7)} ${y}`;
}

function dayHeading(date: string, lang: Lang): string {
  return `${date} ${fmtWeekday(date, lang)}`;
}

export function formatPlanNote(task: Task, lang: Lang): string {
  const p = task.plan;
  if (!p) return '';
  const unit = {
    day: t(lang, '天', 'days'),
    week: t(lang, '周', 'weeks'),
    month: t(lang, '月', 'months'),
    year: t(lang, '年', 'years'),
  };
  const once = {
    day: t(lang, '每天', 'Daily'),
    week: t(lang, '每周', 'Weekly'),
    month: t(lang, '每月', 'Monthly'),
    year: t(lang, '每年', 'Yearly'),
  };
  const parts = [
    task.st !== 2 && p.hold && (p.hold === 'wait' ? t(lang, '等待', 'Waiting') : t(lang, '搁置', 'Paused')),
    p.repeat && ((p.every || 1) === 1 ? once[p.repeat] : `${t(lang, '每 ', 'Every ')}${p.every} ${unit[p.repeat]}`),
    task.st !== 2 && p.alarm && !task.text.includes(p.alarm) && p.alarm,
    p.delays?.length ? t(lang, `延期 ${p.delays.length} 次`, `Deferred ${p.delays.length}×`) : '',
  ].filter(Boolean);
  return parts.join(' / ');
}

function formatTaskLines(task: Task, lang: Lang, priority?: boolean, includeSubs = false): string[] {
  const note = formatPlanNote(task, lang);
  const suffix = note ? (lang === 'zh' ? `（${note}）` : ` (${note})`) : '';
  const star = priority ? '★ ' : '';
  const lines = [`- [${MARKS[task.st]}] ${star}${task.text}${suffix}`];
  if (includeSubs && task.subs.length) {
    for (const sub of task.subs) lines.push(`  - [${MARKS[sub.st]}] ${sub.text}`);
  }
  return lines;
}

function formatNoteLine(raw: string): string {
  const s = raw.trim();
  return /^[-*+]\s/.test(s) ? s : `- ${s}`;
}

function pushGroupedHits(out: string[], items: Hit[], lang: Lang, level: '##' | '###', includeSubs: boolean) {
  let prevDate = '';
  for (const h of items) {
    if (h.date !== prevDate) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      out.push(`${level} ${dayHeading(h.date, lang)}`);
      prevDate = h.date;
    }
    if (h.task) {
      out.push(...formatTaskLines(h.task, lang, h.priority, includeSubs));
    } else if (h.kind === 'day') {
      out.push(`- ${t(lang, '整天', 'Full day')}`);
    } else {
      out.push(formatNoteLine(h.text));
    }
  }
}

export interface PeriodReviewInput {
  monthly: boolean;
  from: string;
  until: string;
  lang: Lang;
  done: Hit[];
  open: Hit[];
  notes: Hit[];
  records?: Array<{ kind: Category; names: string[] }>;
}

export function formatPeriodReview(input: PeriodReviewInput): string {
  const { monthly, from, until, lang, done, open, notes, records = [] } = input;
  const heading = monthly
    ? `# ${t(lang, '月回顾', 'Monthly Review')} · ${monthTitle(from, lang)}`
    : `# ${t(lang, '周回顾', 'Weekly Review')} · ${from} – ${until}`;
  const prioDone = done.filter((h) => h.priority).length;
  const summary =
    lang === 'zh'
      ? `> 完成 **${done.length}** 件 · 最重要的事 **${prioDone}** 件 · 未完成 **${open.length}** 件`
      : `> **${done.length}** done · **${prioDone}** that mattered most · **${open.length}** still open`;

  const out: string[] = [heading, '', summary];
  const activeRecords = records.filter((r) => r.names.length > 0);
  if (activeRecords.length) {
    out.push('', `## ${t(lang, '提及', 'Mentioned')}`);
    const sep = lang === 'zh' ? '、' : ', ';
    for (const r of activeRecords) {
      const label = lang === 'zh' ? categories[r.kind][0] : categories[r.kind][1];
      out.push(lang === 'zh' ? `- **${label}**：${r.names.join(sep)}` : `- **${label}**: ${r.names.join(sep)}`);
    }
  }

  const sortedDone = [...done].sort((a, b) => b.date.localeCompare(a.date) || Number(b.priority) - Number(a.priority));
  if (sortedDone.length) {
    out.push('', `## ${t(lang, '已完成', 'Done')}`);
    pushGroupedHits(out, sortedDone, lang, '###', true);
  }
  if (open.length) {
    out.push('', `## ${t(lang, '还未完成', 'Still open')}`);
    pushGroupedHits(out, open, lang, '###', true);
  }
  if (notes.length) {
    out.push('', `## ${t(lang, '随记', 'Notes')}`);
    pushGroupedHits(out, notes, lang, '###', false);
  }
  if (!activeRecords.length && !sortedDone.length && !open.length && !notes.length) {
    out.push('', t(lang, '这里还空着。', 'Nothing here yet.'));
  }
  return out.join('\n') + '\n';
}

export function agoLabel(d: string, from: string, lang: Lang): string {
  const months =
    (Number(from.slice(0, 4)) - Number(d.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(d.slice(5, 7));
  const years = Math.round(months / 12);
  if (years > 0) return lang === 'zh' ? `${years} 年前` : years === 1 ? 'A year ago' : `${years} years ago`;
  return t(lang, '一个月前', 'A month ago');
}

function pushDayContent(out: string[], day: Day, lang: Lang) {
  const first = day.first.filter((x) => !x.forwarded);
  const second = day.second.filter((x) => !x.forwarded);
  const noteLines = day.notes.split('\n').filter((l) => l.trim());
  if (!first.length && !second.length && !noteLines.length) {
    out.push(t(lang, '_这里还空着_', '_Nothing here yet_'));
    return;
  }
  for (const task of first) out.push(...formatTaskLines(task, lang, true, true));
  for (const task of second) out.push(...formatTaskLines(task, lang, false, true));
  if (noteLines.length) {
    if (first.length || second.length) out.push('');
    for (const line of noteLines) out.push(formatNoteLine(line));
  }
}

export interface MemoriesReviewInput {
  date: string;
  dates: string[];
  days: Record<string, Day>;
  lang: Lang;
}

export function formatMemoriesReview(input: MemoriesReviewInput): string {
  const { date, dates, days, lang } = input;
  const out: string[] = [`# ${t(lang, '往日今日', 'Memories')} · ${date}`];
  if (!dates.length) {
    out.push('', t(lang, '一个月前、去年、前年的今天，都还是空白页。', 'A month, a year, two years ago: all blank pages.'));
    return out.join('\n') + '\n';
  }
  for (const d of dates) {
    out.push('', `## ${agoLabel(d, date, lang)} · ${dayHeading(d, lang)}`);
    const day = days[d];
    if (day) pushDayContent(out, day, lang);
    else out.push(t(lang, '_这里还空着_', '_Nothing here yet_'));
  }
  return out.join('\n') + '\n';
}

export interface SearchReviewInput {
  query: string;
  typeLabel?: string;
  from: string;
  until: string;
  fuzzy: boolean;
  hits: Hit[];
  lang: Lang;
}

export function formatSearchReview(input: SearchReviewInput): string {
  const { query, typeLabel, from, until, fuzzy, hits, lang } = input;
  const out: string[] = [`# ${t(lang, '搜索结果', 'Search Results')}`];
  const meta = [
    query.trim() && (lang === 'zh' ? `关键词：${query.trim()}` : `Query: ${query.trim()}`),
    typeLabel && (lang === 'zh' ? `类型：${typeLabel}` : `Type: ${typeLabel}`),
    (from || until) && (lang === 'zh' ? `日期：${from || '…'} – ${until || '…'}` : `Range: ${from || '…'} – ${until || '…'}`),
    fuzzy && t(lang, '模糊匹配', 'Fuzzy'),
    lang === 'zh' ? `共 ${hits.length} 条` : `${hits.length} ${hits.length === 1 ? 'item' : 'items'}`,
  ].filter(Boolean);
  out.push('', `> ${meta.join(' · ')}`);
  if (!hits.length) {
    out.push('', t(lang, '这里还空着。', 'Nothing here yet.'));
    return out.join('\n') + '\n';
  }
  pushGroupedHits(out, hits, lang, '##', false);
  return out.join('\n') + '\n';
}

export interface FavoritesReviewInput {
  hits: Hit[];
  days: Record<string, Day>;
  lang: Lang;
}

export function formatFavoritesReview(input: FavoritesReviewInput): string {
  const { hits, days, lang } = input;
  const out: string[] = [
    `# ${t(lang, '收藏回顾', 'Saved Favorites')}`,
    '',
    lang === 'zh' ? `> 共 ${hits.length} 条` : `> ${hits.length} ${hits.length === 1 ? 'item' : 'items'}`,
  ];
  if (!hits.length) {
    out.push('', t(lang, '这里还空着。', 'Nothing here yet.'));
    return out.join('\n') + '\n';
  }
  let openDate = '';
  for (const h of hits) {
    if (h.kind === 'day') {
      openDate = '';
      out.push('', `## ${dayHeading(h.date, lang)} · ${t(lang, '整天', 'Full day')}`);
      const day = days[h.date];
      if (day) pushDayContent(out, day, lang);
      else out.push(t(lang, '_这里还空着_', '_Nothing here yet_'));
      continue;
    }
    if (h.date !== openDate) {
      out.push('', `## ${dayHeading(h.date, lang)}`);
      openDate = h.date;
    }
    if (h.task) out.push(...formatTaskLines(h.task, lang, h.priority, false));
    else out.push(formatNoteLine(h.text));
  }
  return out.join('\n') + '\n';
}

export type ReviewExportNameSpec =
  | { tab: 0; from: string; until: string }
  | { tab: 1; from: string }
  | { tab: 2; date: string }
  | { tab: 3; today: string; from?: string; until?: string }
  | { tab: 4; today: string };

export function reviewExportName(spec: ReviewExportNameSpec): string {
  if (spec.tab === 0) return `inkday-week-${spec.from}_${spec.until}.md`;
  if (spec.tab === 1) return `inkday-month-${spec.from.slice(0, 7)}.md`;
  if (spec.tab === 2) return `inkday-memories-${spec.date}.md`;
  if (spec.tab === 3) {
    if (spec.from || spec.until) return `inkday-search-${spec.from || 'start'}_${spec.until || spec.today}.md`;
    return `inkday-search-${spec.today}.md`;
  }
  return `inkday-favorites-${spec.today}.md`;
}
