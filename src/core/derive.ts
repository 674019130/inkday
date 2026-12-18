/* Views derived from the vault. Pure functions; nothing here is stored. */
import type { Day, Person, Project, SecKey, St, Task, Vault, Work, WorkKind } from './model';
import { addDays, mondayOf, toDate, keyOf } from './dates';
import { hue, WORK_KINDS } from './files';
import { type Lexicon, type Tok, plainText, tokenize } from './inline';

export const allTasks = (day: Day | undefined): Task[] => (day ? [...day.first, ...day.second] : []);

/** Non-forwarded top-level tasks that still belong to `day`. */
export const activeTasks = (day: Day | undefined): Task[] => (day ? [...day.first, ...day.second].filter(t => !t.forwarded) : []);

/** Done counts 1, in progress ½, averaged over active top-level tasks; 0 when there are none. */
export function dayProgress(day: Day | undefined): number {
  const ts = activeTasks(day);
  return ts.length ? ts.reduce((a, t) => a + (t.st === 2 ? 1 : t.st === 1 ? 0.5 : 0), 0) / ts.length : 0;
}

export interface DayDigest {
  headline: string | null;
  done: number;
  total: number;
  progress: number;
  hasNotes: boolean;
}

/** Summary for a day row in Sidebar Recent: ignores tasks already carried forward to a later day. */
export function dayDigest(day: Day | undefined, lex: Lexicon): DayDigest {
  if (!day) return { headline: null, done: 0, total: 0, progress: 0, hasNotes: false };
  const first = day.first.filter(t => !t.forwarded);
  const second = day.second.filter(t => !t.forwarded);
  const ts = [...first, ...second];
  const done = ts.filter(t => t.st === 2).length;
  const hasNotes = Boolean(day.notes.trim());
  let headline = '';
  const leadTask = first[0] ?? second[0];
  if (leadTask) {
    headline = plainText(leadTask.text, lex);
  } else if (hasNotes) {
    let fence = false;
    for (const raw of day.notes.split('\n')) {
      if (/^[ \t]*(```|~~~)/.test(raw)) { fence = !fence; continue; }
      if (!fence && raw.trim()) {
        headline = plainText(raw.trim().replace(/^(?:#{1,6}\s+|[-*+]\s+|>\s+)/, ''), lex);
        if (headline) break;
      }
    }
  }
  return { headline: headline || null, done, total: ts.length, progress: dayProgress(day), hasNotes };
}

export const lexicon = (v: Vault): Lexicon => ({ people: v.people, projects: v.projects, works: v.works, places: v.places });

const sortedKeys = (v: Vault) => Object.keys(v.days).sort();

export interface Found {
  task: Task;
  parent?: Task;
  date: string;
  sec: SecKey;
  /** Index in the section list (of the parent, for a sub-task). */
  index: number;
  subIndex?: number;
}

export function findTask(v: Vault, id: string): Found | null {
  for (const date in v.days) {
    for (const sec of ['first', 'second'] as const) {
      const list = v.days[date][sec];
      for (let index = 0; index < list.length; index++) {
        const t = list[index];
        if (t.id === id) return { task: t, date, sec, index };
        const subIndex = t.subs.findIndex(s => s.id === id);
        if (subIndex >= 0) return { task: t.subs[subIndex], parent: t, date, sec, index, subIndex };
      }
    }
  }
  return null;
}

/** One journal line: a task, a sub-task, or a non-blank notes line (fenced code is skipped). */
export interface Line {
  date: string;
  text: string;
  task?: Task;
  parent?: Task;
  sec?: SecKey;
}

export function dayLines(day: Day): Line[] {
  const out: Line[] = [];
  for (const sec of ['first', 'second'] as const) {
    for (const t of day[sec]) {
      out.push({ date: day.date, text: t.text, task: t, sec });
      for (const s of t.subs) out.push({ date: day.date, text: s.text, task: s, parent: t, sec });
    }
  }
  let fence = false;
  for (const l of day.notes.split('\n')) {
    if (/^[ \t]*(```|~~~)/.test(l)) fence = !fence;
    else if (!fence && l.trim()) out.push({ date: day.date, text: l });
  }
  return out;
}

/** Every line with its tokens, oldest day first. */
function scan(v: Vault): Array<Line & { toks: Tok[] }> {
  const lex = lexicon(v);
  return sortedKeys(v).flatMap(k => dayLines(v.days[k]).map(l => ({ ...l, toks: tokenize(l.text, lex) })));
}

export interface BoardItem {
  task: Task;
  date: string;
  sec: SecKey;
}

export const boardItems = (v: Vault, dates: string[]): BoardItem[] =>
  dates.flatMap(date => (['first', 'second'] as const).flatMap(sec => (v.days[date]?.[sec] ?? []).map(task => ({ task, date, sec }))));

export interface ShopItem {
  id: string;
  date: string;
  name: string;
  price: number;
  st: St;
}

export function shopItems(v: Vault): ShopItem[] {
  const lex = lexicon(v);
  const out: ShopItem[] = [];
  for (const l of scan(v)) {
    const money = l.toks.find(k => k.t === 'money');
    if (!l.parent?.forwarded && l.task && !l.task.forwarded && money?.t === 'money') out.push({ id: l.task.id, date: l.date, name: plainText(l.text, lex), price: money.amount, st: l.task.st });
  }
  return out;
}

export interface ShopGroup extends ShopItem {
  ids: string[];
  dates: string[];
}

/** Consolidates identical open shopping items across days so repeated unbought reminders show once. */
export function openShopGroups(items: ShopItem[]): ShopGroup[] {
  const groups = new Map<string, ShopGroup>();
  for (const item of items) {
    if (item.st === 2) continue;
    const key = `${item.name.trim().toLowerCase()}|${item.price}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...item, ids: [item.id], dates: [item.date] });
    } else {
      if (item.date >= existing.date) {
        existing.id = item.id;
        existing.date = item.date;
        existing.name = item.name;
      }
      if (item.st === 1) existing.st = 1;
      existing.ids.push(item.id);
      if (!existing.dates.includes(item.date)) {
        existing.dates.push(item.date);
        existing.dates.sort((a, b) => b.localeCompare(a));
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Normalizes quick-add shopping input so `inline.ts` always parses a valid money token. */
export function formatShopLine(raw: string, lang: 'zh' | 'en' = 'zh'): string | null {
  const s = raw.trim();
  if (!s) return null;
  const cur = lang === 'en' ? '$' : '¥';
  if (/[¥￥$]\s*\d/.test(s)) {
    return s.replace(/([A-Za-z0-9_])([¥￥$])/g, '$1 $2').replace(/([¥￥$])\s+(\d)/g, '$1$2');
  }
  const m = /^(.*?)\s+(\d+(?:,\d{3})*(?:\.\d+)?)(?:\s*(?:元|块))?$/.exec(s);
  if (m && m[1].trim()) return `${m[1].trim()} ${cur}${m[2]}`;
  if (/^\d+(?:\.\d+)?$/.test(s)) return `${lang === 'en' ? 'Buy' : '购物'} ${cur}${s}`;
  return `${s} ${cur}0`;
}

export interface PlaceItem {
  name: string;
  /** First journal mention. */
  date: string | null;
  st: St;
  /** Task that first mentioned it. */
  id?: string;
  note?: string;
}

export function placeItems(v: Vault): PlaceItem[] {
  const map = new Map<string, PlaceItem>(v.places.map(p => [p.name, { name: p.name, date: null, st: p.st, ...(p.note ? { note: p.note } : {}) }]));
  for (const l of scan(v)) {
    for (const k of l.toks) {
      if (k.t !== 'place') continue;
      const it = map.get(k.v);
      if (!it) continue;
      if (!it.date) {
        it.date = l.date;
      }
      if (!it.id && l.task && !l.task.forwarded && !l.parent?.forwarded) it.id = l.task.id;
      if (l.task?.st === 2) it.st = 2;
    }
  }
  return [...map.values()].sort((a, b) => Number(a.st === 2) - Number(b.st === 2) || (b.date ?? '').localeCompare(a.date ?? ''));
}

export interface TagList {
  name: string;
  h: number;
  /** Oldest first; notes lines have st null. */
  items: Array<{ date: string; plain: string; st: St | null; id?: string }>;
}

export function tagLists(v: Vault): TagList[] {
  const lex = lexicon(v);
  const tags = new Map<string, TagList>();
  for (const l of scan(v)) {
    if (l.task?.forwarded || l.parent?.forwarded) continue;
    for (const name of new Set(l.toks.flatMap(k => (k.t === 'tag' ? [k.v] : [])))) {
      if (!tags.has(name)) tags.set(name, { name, h: hue(name), items: [] });
      tags.get(name)!.items.push({ date: l.date, plain: plainText(l.text, lex), st: l.task?.st ?? null, ...(l.task ? { id: l.task.id } : {}) });
    }
  }
  return [...tags.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
}

export interface MentionLine {
  parent?: Task;
  date: string;
  text: string;
  task?: Task;
}

/** Lines matching `test`, newest day first (file order within a day). */
function linesWhere(v: Vault, test: (toks: Tok[]) => boolean): Array<MentionLine & { toks: Tok[] }> {
  const byDay = new Map<string, Array<MentionLine & { toks: Tok[] }>>();
  for (const l of scan(v)) {
    if (!test(l.toks)) continue;
    if (!byDay.has(l.date)) byDay.set(l.date, []);
    byDay.get(l.date)!.push({ date: l.date, text: l.text, toks: l.toks, ...(l.parent ? { parent: l.parent } : {}), ...(l.task ? { task: l.task } : {}) });
  }
  return [...byDay.keys()].sort().reverse().flatMap(k => byDay.get(k)!);
}

export interface ProjData {
  project: Project;
  lines: MentionLine[];
  open: MentionLine[];
  people: Array<{ id: string; count: number }>;
  last: string | null;
}

export function projData(v: Vault, id: string): ProjData | null {
  const project = v.projects.find(p => p.id === id);
  if (!project) return null;
  const ls = linesWhere(v, toks => toks.some(k => k.t === 'proj' && k.id === id));
  const tally = new Map<string, number>();
  for (const l of ls) for (const pid of new Set(l.toks.flatMap(k => (k.t === 'who' && k.id ? [k.id] : [])))) tally.set(pid, (tally.get(pid) ?? 0) + 1);
  const lines = ls.map(({ toks: _toks, ...l }) => l);
  return {
    project,
    lines,
    open: lines.filter(l => l.task && !l.parent?.forwarded && !l.task.forwarded && l.task.st !== 2),
    people: [...tally].sort((a, b) => b[1] - a[1]).map(([pid, count]) => ({ id: pid, count })),
    last: lines[0]?.date ?? null,
  };
}

export const mentionsOf = (v: Vault, personId: string): MentionLine[] =>
  linesWhere(v, toks => toks.some(k => k.t === 'who' && k.id === personId)).map(({ toks: _toks, ...l }) => l);

export const personOf = (v: Vault, idOrName: string): Person | undefined => {
  const n = idOrName.toLowerCase();
  return v.people.find(p => p.id === idOrName) ?? v.people.find(p => [p.name, ...p.aliases].some(x => x.toLowerCase() === n));
};

/** undefined: future; null: nothing active written; otherwise the day's progress. */
export function heatVal(v: Vault, k: string, today: string): number | null | undefined {
  if (k > today) return undefined;
  const d = v.days[k];
  return d && (activeTasks(d).length || d.notes.trim()) ? dayProgress(d) : null;
}

/** Heat-grid shade: 'f' future, 0 blank, 1–4 by progress. */
export const heatLevel = (val: number | null | undefined): 'f' | 0 | 1 | 2 | 3 | 4 =>
  val === undefined ? 'f' : val === null ? 0 : val < 0.34 ? 1 : val < 0.6 ? 2 : val < 0.9 ? 3 : 4;

/** First day of the heat grid: the Monday `weeks - 1` weeks before this week's. */
export const heatStart = (today: string, weeks = 26) => addDays(mondayOf(today), -(weeks - 1) * 7);

export interface HeatStats {
  /** Current run of written days ending today (or yesterday while today is still blank). */
  streak: string[];
  /** Longest run inside the grid. */
  best: string[];
  /** Every written day inside the grid. */
  all: string[];
}

export function heatStats(v: Vault, today: string, weeks = 26): HeatStats {
  const on = (k: string) => heatVal(v, k, today) != null;
  const streak: string[] = [];
  for (let k = on(today) ? today : addDays(today, -1); on(k); k = addDays(k, -1)) streak.unshift(k);
  const all: string[] = [];
  let best: string[] = [];
  let run: string[] = [];
  for (let k = heatStart(today, weeks); k <= today; k = addDays(k, 1)) {
    if (on(k)) {
      all.push(k);
      run.push(k);
      if (run.length > best.length) best = run.slice();
    } else run = [];
  }
  return { streak, best, all };
}

/** Next occurrence of a MM-DD birthday on or after today (Feb 29 falls on Mar 1 in other years). */
export function nextBirthday(mmdd: string, today: string): { key: string; days: number } {
  const [m, d] = mmdd.slice(-5).split('-').map(Number);
  const y = Number(today.slice(0, 4));
  let key = keyOf(new Date(y, m - 1, d));
  if (key < today) key = keyOf(new Date(y + 1, m - 1, d));
  return { key, days: Math.round((toDate(key).getTime() - toDate(today).getTime()) / 864e5) };
}

export function worksByKind(v: Vault): Record<WorkKind, Work[]> {
  const out = Object.fromEntries(WORK_KINDS.map(k => [k, [] as Work[]])) as Record<WorkKind, Work[]>;
  for (const w of v.works) out[w.kind].push(w);
  return out;
}

/** Days before `today` with something written, newest first. */
export const recentDays = (v: Vault, today: string, n = 3) =>
  sortedKeys(v)
    .filter(k => k < today && heatVal(v, k, today) != null)
    .reverse()
    .slice(0, n);
