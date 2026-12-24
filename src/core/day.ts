/* Day files: journal/YYYY-MM-DD.md. Untouched content is written back byte-for-byte. */
import {readPlan,planText} from './rhythm';
import type { Day, DayLayout, Lang, SecKey, SecName, St, Task } from './model';
import { fromLines, isBlank, joinLines, splitLines, toLines, trimBlank } from './lines';

export const SEC_NAMES: Record<SecName, Record<Lang, string>> = {
  first: { zh: '最重要的事', en: 'Most important' },
  second: { zh: '次重要的事', en: 'Also' },
  notes: { zh: '随记', en: 'Notes' },
};
const SECS: SecName[] = ['first', 'second', 'notes'];
export const MARKS = [' ', '/', 'x'] as const;
export const MARK_ST: Record<string, St> = { ' ': 0, '/': 1, x: 2, X: 2 };
export const TASK_RE = /^([ \t]*)([-*+])([ \t]+)\[([ xX/])\]([ \t]*)(.*)$/;
const H2_RE = /^##[ \t]+(.*?)[ \t]*$/;
const FENCE_RE = /^[ \t]*(```|~~~)/;

let seq = 0;
/** Unique for the session; ids are not stored in files. */
export const newTaskId = () => `t${(++seq).toString(36)}`;

export const newTask = (text: string, st: St = 0): Task => ({ id: newTaskId(), st, text, subs: [] });

const isSubIndent = (s: string) => s.includes('\t') || s.length >= 2;

export function secOf(title: string): { key: SecName; lang: Lang } | null {
  const t = title.trim().toLowerCase();
  for (const key of SECS) for (const lang of ['zh', 'en'] as const) if (SEC_NAMES[key][lang].toLowerCase() === t) return { key, lang };
  return null;
}

function parseTasks(body: string[]): { tasks: Task[]; lead: string[]; tail: string[] } {
  let end = body.length;
  while (end > 0 && isBlank(body[end - 1])) end--;
  const tasks: Task[] = [];
  const lead: string[] = [];
  let top: Task | null = null;
  let last: Task | null = null;
  for (const l of body.slice(0, end)) {
    const m = TASK_RE.exec(l);
    if (m && (top || !isSubIndent(m[1]))) {
      const [, indent, bullet, gap, mark, pad, text] = m;
      const t: Task = { id: newTaskId(), st: MARK_ST[mark], text, subs: [], fmt: { indent, bullet, gap, mark, pad } };
      const link = / <!--inkday:forwarded=(\d{4}-\d{2}-\d{2})-->$/.exec(text);
      if (link) {
        t.forwarded = link[1];
        t.text = text.slice(0, link.index);
      }
      readPlan(t);
      if (isSubIndent(indent)) top!.subs.push(t);
      else tasks.push((top = t));
      last = t;
    } else if (last) (last.after ??= []).push(l);
    else lead.push(l);
  }
  return { tasks, lead, tail: body.slice(end) };
}

/** `fallback` is the heading language assumed when the file has no known section yet. */
export function parseDay(md: string, date: string, fallback: Lang = 'zh'): Day {
  const { lines, eol, crlf } = splitLines(md);
  const pre: string[] = [];
  const secs: Array<{ key: SecName | null; head: string; body: string[] }> = [];
  const seen = new Set<SecName>();
  let lang: Lang | null = null;
  let fence = false;
  for (const l of lines) {
    const cur = secs[secs.length - 1];
    if (FENCE_RE.test(l)) fence = !fence;
    const m = fence ? null : H2_RE.exec(l);
    if (m) {
      const s = secOf(m[1]);
      const key = s && !seen.has(s.key) ? s.key : null;
      // Notes allow their own `##` headings; only a known section ends them.
      if (key || cur?.key !== 'notes') {
        if (s && key) {
          seen.add(key);
          lang ??= s.lang;
        }
        secs.push({ key, head: l, body: [] });
        continue;
      }
    }
    (cur ? cur.body : pre).push(l);
  }

  const day: Day = { date, first: [], second: [], notes: '', lang: lang ?? fallback, preamble: fromLines(pre), extra: '' };
  const layout: DayLayout = { order: [], heads: {}, lead: {}, tail: {}, eol, crlf };
  const extra: string[] = [];
  for (const s of secs) {
    if (!s.key) {
      extra.push(s.head, ...s.body);
      layout.order.push(s.body.length + 1);
      continue;
    }
    layout.order.push(s.key);
    layout.heads[s.key] = s.head;
    if (s.key === 'notes') {
      const { lead, mid, tail } = trimBlank(s.body);
      day.notes = mid.join('\n');
      layout.lead.notes = lead;
      layout.tail.notes = tail;
    } else {
      const r = parseTasks(s.body);
      day[s.key] = r.tasks;
      layout.lead[s.key] = r.lead;
      layout.tail[s.key] = r.tail;
    }
  }
  day.extra = fromLines(extra);
  day.layout = layout;
  return day;
}

function taskLines(t: Task, sub: boolean, sib = '  '): string[] {
  const f = t.fmt;
  let indent = f?.indent ?? '';
  if (sub !== isSubIndent(indent)) indent = sub ? sib : '';
  const mark = f && MARK_ST[f.mark] === t.st ? f.mark : MARKS[t.st];
  const text = t.text.replace(/\r?\n/g, ' ');
  const pad = f ? (text && !f.pad ? ' ' : f.pad) : text ? ' ' : '';
  const subSib = t.subs.find(s => s.fmt && isSubIndent(s.fmt.indent))?.fmt?.indent ?? sib;
  return [
    `${indent}${f?.bullet ?? '-'}${f?.gap ?? ' '}[${mark}]${pad}${text}${planText(t.plan)}${t.forwarded ? ` <!--inkday:forwarded=${t.forwarded}-->` : ''}`,
    ...(t.after ?? []),
    ...t.subs.flatMap(s => taskLines(s, true, subSib)),
  ];
}

function secBody(day: Day, k: SecName): string[] {
  if (k === 'notes') return day.notes ? day.notes.split('\n') : [];
  return day[k].flatMap(t => taskLines(t, false));
}

const heading = (k: SecName, lang: Lang) => `## ${SEC_NAMES[k][lang]}`;

function template(day: Day): string {
  const pre = day.preamble.trim() ? toLines(day.preamble) : [`# ${day.date}`];
  if (!isBlank(pre[pre.length - 1])) pre.push('');
  const out = [
    ...pre,
    heading('first', day.lang),
    ...secBody(day, 'first'),
    '',
    heading('second', day.lang),
    ...secBody(day, 'second'),
    '',
    heading('notes', day.lang),
    ...secBody(day, 'notes'),
  ];
  if (day.extra) out.push('', ...toLines(day.extra));
  return joinLines(out, true);
}

export function serializeDay(day: Day): string {
  const L = day.layout;
  if (!L || (!L.order.length && !day.preamble.trim() && !day.extra)) {
    return L && isEmptyDay(day) ? joinLines(toLines(day.preamble), L.eol, L.crlf) : template(day);
  }
  const out = toLines(day.preamble);
  const extra = toLines(day.extra);
  const counts = L.order.filter((o): o is number => typeof o === 'number');
  // If `extra` was edited the per-section counts no longer apply; keep it whole at the first unknown slot.
  const exact = counts.reduce((a, b) => a + b, 0) === extra.length;
  let xi = 0;
  const written = new Set<SecName>();
  for (const o of L.order) {
    if (typeof o === 'number') {
      const n = exact ? o : xi ? 0 : extra.length;
      out.push(...extra.slice(xi, xi + n));
      xi += n;
      continue;
    }
    written.add(o);
    out.push(L.heads[o] ?? heading(o, day.lang), ...(L.lead[o] ?? []), ...secBody(day, o), ...(L.tail[o] ?? []));
  }
  if (xi < extra.length) out.push(...extra.slice(xi));
  for (const k of SECS) {
    const body = secBody(day, k);
    if (written.has(k) || !body.length) continue;
    if (out.length && !isBlank(out[out.length - 1])) out.push('');
    out.push(heading(k, day.lang), ...body);
  }
  return joinLines(out, L.eol, L.crlf);
}

/** Ids are not in the files, so a day read again would get new ones, and a line being written at that moment would be
    gone from under the caret. Tasks keep the id they had: by their words first, then by their place. */
export function keepIds(next: Day, old: Day | undefined): Day {
  const match = (to: Task[], from: Task[]) => {
    const left = [...from];
    const take = (i: number) => left.splice(i, 1)[0];
    const pairs = to.map(t => { const i = left.findIndex(o => o.text === t.text); return i < 0 ? null : take(i); });
    to.forEach((t, i) => {
      const o = pairs[i] ?? (left.includes(from[i]) ? take(left.indexOf(from[i])) : null);
      if (!o) return;
      t.id = o.id;
      match(t.subs, o.subs);
    });
  };
  if (old) {
    match(next.first, old.first);
    match(next.second, old.second);
  }
  return next;
}

export const emptyDay = (date: string, lang: Lang): Day => ({ date, first: [], second: [], notes: '', lang, preamble: '', extra: '' });

/** Nothing worth a file: no tasks, no notes, no unknown sections, at most a `# date` heading. */
export const isEmptyDay = (d: Day) =>
  !d.first.length &&
  !d.second.length &&
  !d.notes.trim() &&
  !d.extra.trim() &&
  toLines(d.preamble).every(l => isBlank(l) || /^#\s/.test(l));

export const SEC_KEYS: SecKey[] = ['first', 'second'];
