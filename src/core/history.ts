/* The past of the journal in words: what a commit did, what a page read like at the time, and one page made of two. */
import { MARK_ST, SEC_NAMES, TASK_RE, parseDay, secOf } from './day';
import { isBlank, joinLines, lineDiff, splitLines } from './lines';
import type { Lang, St } from './model';
import { select, tidy, type PaperDay, type PaperTask } from './stretch';

/* ---------- commit messages ---------- */
export interface Said { text: string; /** How many other things the commit holds. */ more: number }

type Turn = [re: RegExp, zh: string, en: string];
/** The summaries ui actions leave behind (`record` in app/actions.ts), in either language. `$` is what they name. */
const TURNS: Turn[] = [
  [/^(?:随记|Notes) \d\d-\d\d$/, '写了随记', 'Wrote notes'],
  [/^(?:完成|Done) ?[「“](.*)[」”]$/, '做完「$」', 'Finished “$”'],
  [/^(?:开始|Started) ?[「“](.*)[」”]$/, '开始「$」', 'Started “$”'],
  [/^(?:重开|Reopened) ?[「“](.*)[」”]$/, '重新打开「$」', 'Reopened “$”'],
  [/^(?:新增|Added |加入)[「“《](.*)[」”》]$/, '加了「$」', 'Added “$”'],
  [/^(?:修改|Edited )[「“](.*)[」”]$/, '改了「$」', 'Edited “$”'],
  [/^(?:删除|Deleted |移除|Removed )[「“《](.*)[」”》]$/, '删了「$」', 'Deleted “$”'],
  [/^(?:调整「(.*)」顺序|Reordered “(.*)”)$/, '挪了「$」', 'Moved “$”'],
  [/^(?:移动|Moved )[「“](.*)[」”]$/, '挪了「$」', 'Moved “$”'],
  [/^(?:设为重点|Make priority)「(.*)」$/, '「$」成了重点', 'Made “$” a priority'],
  [/^(?:移到次要「(.*)」|Move to secondary「(.*)」|Moved “(.*)” to secondary)$/, '「$」先放一放', 'Set “$” aside'],
  [/^(?:带过来|Carried over)$/, '带来没做完的事', 'Carried things over'],
  [/^(?:调整任务安排|Update schedule)$/, '调了时间', 'Changed the schedule'],
  [/^(?:撤销安排|Undo schedule)$/, '撤回了时间', 'Undid the schedule'],
  [/^(?:转移重复安排|Advance recurrence|重复任务|Repeating task)$/, '排了下一次', 'Set up the next round'],
  [/^(?:新联系人|New contact) (.+)$/, '认识了 $', 'Met $'],
  [/^(?:更新|Updated) (.+)$/, '补了 $ 的资料', 'Updated $'],
  [/^(?:删除联系人|Removed contact) (.+)$/, '删了联系人 $', 'Removed $'],
  [/^(?:加入地点|Added place) (.+)$/, '记下 $', 'Noted $'],
  [/^(?:移除地点|Removed place) (.+)$/, '删了 $', 'Removed $'],
  [/^(.+) (?:去过|visited)$/, '去了 $', 'Went to $'],
  [/^(.+) (?:想去|to visit)$/, '想去 $', 'Wants to see $'],
  [/^《(.+)》(?:完成|Done)$/, '看完《$》', 'Finished “$”'],
  [/^《(.+)》(?:开始|Started)$/, '开始《$》', 'Started “$”'],
  [/^《(.+)》(?:重开|Reopened)$/, '重温《$》', 'Back to “$”'],
];

const isHan = (c: string | undefined) => !!c && /[\u3400-\u9fff《「]/.test(c);
/** Chinese stands off from digits and Latin letters, and not from Chinese. */
const put = (turn: string, name: string) => turn.replace(/( ?)\$( ?)/, (_, a: string, b: string) => (isHan(name[0]) ? '' : a) + name + (isHan(name[name.length - 1]) ? '' : b));

/** `when` puts the time of another commit, given by its short hash, into words. */
export function said(message: string, lang: Lang, when: (short: string) => string | null = () => null): Said {
  const line = message.split('\n')[0].trim(), zh = lang === 'zh';
  const only = (z: string, e: string): Said => ({ text: zh ? z : e, more: 0 });
  if (line === 'Initialize Inkday vault' || line === 'Initial vault') return only('从这里开始', 'It starts here');
  if (/^Merge the (?:remote copy|other device)$/.test(line)) return only('把两份合到了一起', 'Put two copies together');
  if (line === 'Save while syncing') return only('同步时又写了几笔', 'A few words during a sync');
  if (/^Save before restoring \w+$/.test(line)) return only('换回之前，先存了一次', 'Saved before going back');
  const back = /^Restore (?:(\S.*) from )?(\w{4,})$/.exec(line);
  if (back) {
    const at = when(back[2]);
    return at ? only(put('换回 $ 的样子', at), `Back to ${at}`) : only('换回以前的样子', 'Back to an earlier version');
  }
  if (/^Inkday · (?:\d\d-\d\d 同步|sync \d\d-\d\d)$/.test(line)) return only('存了一次', 'Saved');
  const day = /^(?:日记|Journal) \d\d-\d\d · (.+)$/.exec(line);
  if (!day) return { text: line, more: 0 };
  let what = day[1], more = 0;
  const n = /^(.*?)(?: 等 (\d+) 处| \+(\d+) more)$/.exec(what);
  if (n) {
    what = n[1];
    more = n[2] ? Number(n[2]) - 1 : Number(n[3]);
  }
  // a paste or a sorted line of several things counts them inside the summary
  const many = /^(?:新增「(.*)」等 (\d+) 件|Added “(.*)” and (\d+) more|整理出「(.*)」(?:等 (\d+) 件)?|Sorted “(.*)”(?: and (\d+) more)?)$/.exec(what);
  if (many) {
    const name = many[1] ?? many[3] ?? many[5] ?? many[7];
    const rest = many[2] ? Number(many[2]) - 1 : many[4] ? Number(many[4]) : many[6] ? Number(many[6]) - 1 : Number(many[8] ?? 0);
    return { text: zh ? `加了「${name}」` : `Added “${name}”`, more: more + rest };
  }
  for (const [re, z, e] of TURNS) {
    const m = re.exec(what);
    const name = m?.slice(1).find(x => x != null) ?? '';
    if (m) return { text: zh ? put(z, name) : e.replace('$', () => name), more };
  }
  return { text: what, more };
}

/* ---------- a page at a point in time ---------- */
/** Heading, task, list item or paragraph. */
export type RowKind = 'h' | 't' | 'l' | 'p';
export interface Row {
  k: RowKind;
  /** The words, whole or cut where something was put in or taken out. */
  parts: { s: string; mark?: 'new' | 'gone' }[];
  depth: number;
  st?: St;
  /** The mark on the task was a different one before. */
  was?: St;
  /** The whole line is new, or is not there any more. */
  mark?: 'new' | 'gone';
}

const bare = (s: string) => s.replace(/\s*<!--.*?-->/g, '').trimEnd();
const depthOf = (indent: string) => Math.min(3, Math.floor(indent.replace(/\t/g, '  ').length / 2));

/** What a contact's front matter says, in the words of the contact page. */
const FIELDS: Record<string, [zh: string, en: string]> = { name: ['名字', 'Name'], aliases: ['也叫', 'Also'], org: ['在哪', 'Where'], birthday: ['生日', 'Birthday'], tags: ['标签', 'Tags'], avatar: ['头像', 'Photo'] };
function field(line: string, lang?: Lang) {
  const m = /^([\w-]+):\s*(.*)$/.exec(line), f = m && FIELDS[m[1]];
  if (!f) return line;
  const value = m[2].replace(/^\[(.*)\]$/, '$1').split(/,\s*/).map(x => x.replace(/^(["'])(.*)\1$/, '$2').replace(/^.*\//, '')).filter(Boolean).join(lang === 'en' ? ', ' : '、');
  return value && `${f[lang === 'en' ? 1 : 0]}  ${value}`;
}

interface Plain { k: RowKind; s: string; depth: number; st?: St }
function plain(md: string, lang?: Lang): Plain[] {
  const { lines } = splitLines(md);
  const out: Plain[] = [];
  const front = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  lines.forEach((raw, i) => {
    if (i === 0 && front > 0 || i === front) return;
    const l = i < front ? field(bare(raw), lang) : bare(raw);
    // the title of a page is its date or name, which stands above it already
    if (isBlank(l) || /^#\s/.test(l)) return;
    const h = /^#{2,6}\s+(.*)$/.exec(l), t = TASK_RE.exec(l), li = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (h) {
      const sec = secOf(h[1]);
      out.push({ k: 'h', s: sec ? SEC_NAMES[sec.key][lang ?? sec.lang] : h[1], depth: 0 });
    } else if (t) out.push({ k: 't', s: t[6].trim(), depth: depthOf(t[1]), st: MARK_ST[t[4]] });
    else if (li) out.push({ k: 'l', s: li[2], depth: depthOf(li[1]) });
    else out.push({ k: 'p', s: l.trim().replace(/^>\s?/, ''), depth: depthOf(/^\s*/.exec(l)![0]) });
  });
  return out.filter((r, i) => r.k !== 'h' || (out[i + 1] && out[i + 1].k !== 'h'));
}

const keyOf = (r: Plain) => `${r.k}${r.depth} ${r.s}`;

/** What two versions of a line share at each end, when that is most of the shorter one. */
function shared(a: Plain, b: Plain): [head: number, tail: number] | null {
  if (a.k !== b.k || a.k === 'h') return null;
  const x = Array.from(a.s), y = Array.from(b.s), n = Math.min(x.length, y.length);
  if (n < 2) return null;
  let h = 0, t = 0;
  while (h < n && x[h] === y[h]) h++;
  while (t < n - h && x[x.length - 1 - t] === y[y.length - 1 - t]) t++;
  return h + t >= n * 0.5 ? [h, t] : null;
}

function edited(a: Plain, b: Plain, [h, t]: [number, number]): Row {
  const x = Array.from(a.s), y = Array.from(b.s);
  const parts: Row['parts'] = [
    { s: y.slice(0, h).join('') },
    { s: x.slice(h, x.length - t).join(''), mark: 'gone' },
    { s: y.slice(h, y.length - t).join(''), mark: 'new' },
    { s: y.slice(y.length - t).join('') },
  ];
  return { k: b.k, depth: b.depth, st: b.st, was: a.st === b.st ? undefined : a.st, parts: parts.filter(p => p.s) };
}

/** The page `now` with what was written since `was` marked on it. A task that was only ticked is not a change of
    words. Without `was` nothing is marked: there is no before to compare with. */
export function pageAt(now: string | null, was: string | null, lang?: Lang): Row[] {
  const b = plain(now ?? '', lang), a = plain(was ?? '', lang);
  const whole = (r: Plain, mark?: Row['mark']): Row => ({ k: r.k, depth: r.depth, st: r.st, parts: [{ s: r.s }], mark });
  if (was == null) return b.map(r => whole(r));
  const out: Row[] = [];
  let i = 0, j = 0, gone: Plain[] = [], fresh: Plain[] = [];
  // between two lines that carry on, what was taken out stands before what took its place
  const settle = () => {
    let g = 0, f = 0;
    const strike = (gs: number, fs: number) => {
      while (g < gs) out.push(whole(gone[g++], 'gone'));
      while (f < fs) out.push(whole(fresh[f++], 'new'));
    };
    fresh.forEach((line, n) => {
      let hit: [number, number] | null = null;
      const at = gone.findIndex((old, i) => i >= g && !!(hit = shared(old, line)));
      if (at < 0 || !hit) return;
      strike(at, n);
      out.push(edited(gone[g++], fresh[f++], hit));
    });
    strike(gone.length, fresh.length);
    gone = [];
    fresh = [];
  };
  for (const [sign] of lineDiff(a.map(keyOf), b.map(keyOf))) {
    if (sign === '-') gone.push(a[i++]);
    else if (sign === '+') fresh.push(b[j++]);
    else {
      settle();
      const x = a[i++], y = b[j++];
      out.push({ ...whole(y), was: x.st === y.st ? undefined : x.st });
    }
  }
  settle();
  // a heading whose lines are all gone went with them
  return out.map(r => (r.k === 'h' && r.mark === 'gone' ? null : r)).filter((r): r is Row => !!r);
}

/** A day at a point in time, to be told as a sentence. `fresh` were written or finished in that save, `gone` taken out by it.
    `rows` is what was jotted down, line by line. */
export interface DayAt { day: PaperDay; fresh: Set<string>; gone: PaperTask[]; rows: Row[] }
export function dayAt(now: string, was: string | null, date: string, lang?: Lang): DayAt {
  const read = (md: string | null): PaperDay => (md == null ? undefined : select({ [date]: parseDay(md, date) }, { from: date, until: date }, true)[0]) ?? { date, top: [], rest: [], notes: '', extra: [] };
  const day = read(now), old = read(was);
  const words = (d: PaperDay) => [d.notes, ...d.extra.map(x => `## ${x.title}\n${x.body}`)].filter(Boolean).join('\n');
  const rows = pageAt(words(day), was == null ? null : words(old), lang);
  const left = [...old.top, ...old.rest], fresh = new Set<string>();
  if (was == null) return { day, fresh, gone: [], rows };
  const mine = [...day.top, ...day.rest], plainly = ({ task }: PaperTask): Plain => ({ k: 't', s: tidy(task.text), depth: 0 });
  const take = (at: number) => (at < 0 ? undefined : left.splice(at, 1)[0]);
  const strangers = mine.filter(t => {
    const same = take(left.findIndex(o => tidy(o.task.text) === tidy(t.task.text)));
    if (same && t.task.st === 2 && same.task.st !== 2) fresh.add(t.task.id);
    return !same;
  });
  // reworded, not one thing gone and another come
  for (const t of strangers) {
    take(left.findIndex(o => shared(plainly(o), plainly(t))));
    fresh.add(t.task.id);
  }
  return { day, fresh, gone: left, rows };
}

/** Git's own marks for two versions in one file. */
export const isTorn = (md: string) => /^<{7} /m.test(md) && /^>{7} /m.test(md);

/* ---------- one page made of two ---------- */
export const canJoin = (path: string) => /^journal\/\d{4}-\d{2}-\d{2}\.md$/.test(path);

interface Block { head: string; body: string[] }
/** A task keeps what is indented under it, so that two lists can be put together without mixing up whose is whose. */
function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let task = false;
  for (const l of lines) {
    const under = /^(\t| {2,})\S/.test(l);
    if (under && task) { out[out.length - 1].body.push(l); continue; }
    task = TASK_RE.test(l);
    out.push({ head: l, body: [] });
  }
  return out;
}
const lineKey = (l: string) => {
  const s = bare(l), h = /^##\s+(.*)$/.exec(s), sec = h && secOf(h[1]), t = TASK_RE.exec(s);
  return sec ? `# ${sec.key}` : t ? `t${depthOf(t[1])} ${t[6].trim()}` : s;
};
/** Of the same line written twice, the one that got further. */
function further(a: string, b: string) {
  const x = TASK_RE.exec(a), y = TASK_RE.exec(b);
  if (!x || !y) return a;
  const dx = MARK_ST[x[4]], dy = MARK_ST[y[4]];
  return dx !== dy ? (dx > dy ? a : b) : b.length > a.length ? b : a;
}

function join(a: string[], b: string[], deep = false): string[] {
  const A = deep ? a.map(head => ({ head, body: [] })) : blocks(a), B = deep ? b.map(head => ({ head, body: [] })) : blocks(b);
  const out: string[] = [];
  let i = 0, j = 0, mine: Block[] = [], theirs: Block[] = [];
  const settle = () => {
    // a line one side only carried further already says all the other one does
    const has = (list: Block[], x: Block) => !isBlank(x.head) && !x.body.length && !TASK_RE.test(x.head)
      && list.some(y => y !== x && bare(y.head).length > bare(x.head).length && bare(y.head).includes(bare(x.head).trim()));
    const keep = [...mine.filter(x => !has(theirs, x)), ...theirs.filter(x => !has(mine, x))];
    keep.forEach(x => out.push(x.head, ...x.body));
    mine = [];
    theirs = [];
  };
  for (const [sign] of lineDiff(A.map(x => lineKey(x.head)), B.map(x => lineKey(x.head)))) {
    if (sign === '-') mine.push(A[i++]);
    else if (sign === '+') theirs.push(B[j++]);
    else {
      settle();
      const x = A[i++], y = B[j++];
      out.push(further(x.head, y.head), ...(x.body.length && y.body.length ? join(x.body, y.body, true) : [...x.body, ...y.body]));
    }
  }
  settle();
  return out;
}

/** Everything either side wrote, once. Lines both have stay single, and a task done on one of them is done. */
export function both(mine: string, theirs: string): string {
  const a = splitLines(mine), b = splitLines(theirs);
  const lines = join(a.lines, b.lines).filter((l, i, all) => !isBlank(l) || !i || !isBlank(all[i - 1]));
  return joinLines(lines, true, a.crlf);
}
