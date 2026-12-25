/* "Say it all, I'll sort it": one spoken or typed dump becomes tasks and notes.

   Two layers, so a model can replace the first without touching the second:
   1. `segment` (here, and the same algorithm in `src-tauri/src/ml/organize.rs`) works on the text alone:
      split, drop filler, pick a section, cut out the raw time phrase, pick an icon. Both read
      `organizeRules.json` and `iconsCatalog.json`, and both are checked against `organize.cases.json`.
   2. `finish` (frontend only) is deterministic and knows the vault: it turns time phrases into dates, times
      and repeats, lines names up with registered people, and repairs anything a model got wrong.

   Nothing here writes to the vault. `app/organize.ts` shows a preview and writes only when the user accepts. */
import RULES from './organizeRules.json';
import type { Lang } from './model';
import type { Entity, Registry } from './guess';
import { FALLBACK_ICON, hasWord, iconOf, isIconId, low } from './iconsCatalog';
import { resolveTime } from './organizeTime';
import { isKey } from './dates';

export type OrganizeBucket = 'first' | 'second' | 'note';

export interface OrganizeRequest {
  /** The raw dump, at most `MAX_INPUT` UTF-16 units. */
  text: string;
  /** YYYY-MM-DD the relative times are read against. */
  today: string;
  registry: Registry;
  lang: Lang;
}

export interface OrganizedItem {
  bucket: OrganizeBucket;
  /** The cleaned phrase to write: filler and the time phrase removed (notes keep their wording). */
  text: string;
  subs?: string[];
  /** Time and repeat phrases as said, joined by a space, e.g. "明天 下午三点". */
  timeExpr?: string | null;
  /** Filled by `finish`; null means the day the user is looking at. */
  targetDate?: string | null;
  alarm?: string | null;
  endTime?: string | null;
  repeat?: 'day' | 'week' | 'month' | 'year' | null;
  every?: number | null;
  hold?: 'wait' | 'pause' | null;
  /** An id from `iconsCatalog.json`; 'default' when nothing matched. */
  icon: string;
  entities?: Entity[];
  /** UTF-16 offsets of the source phrase in the request text. */
  sourceSpan?: [number, number];
  confidence: number;
  source: 'rules' | 'model';
}

export interface OrganizeResult {
  items: OrganizedItem[];
  mode: 'rules_only' | 'model';
  elapsedMs: number;
}

export const MAX_INPUT: number = RULES.maxLen;
export const TOO_LONG = `Input longer than ${RULES.maxLen} characters`;

const WORD = /[a-z0-9']/;
const LATIN = /[A-Za-z0-9]/;
const byLen = (xs: string[]) => [...xs].sort((a, b) => b.length - a.length);
const isAscii = (s: string) => [...s].every((c) => c.charCodeAt(0) < 128);
/** Chinese markers match anywhere; English ones only as whole words. `hay` is lowercased. */
const contains = (hay: string, kw: string) => (isAscii(kw) ? hasWord(hay, kw) : hay.includes(kw));

const CONN_ZH = byLen(RULES.connectors.zh);
const CONN_EN = byLen(RULES.connectors.en);
const LEAD_CONN = byLen(RULES.lead.conn);
const LEAD_ALL = byLen([...RULES.lead.conn, ...RULES.lead.task]);
const FIRST_LEAD = new Set(RULES.first.lead);
const TRAIL = byLen([...RULES.trail.zh, ...RULES.trail.en]);
const TIME = new RegExp(RULES.time.map((p) => `(?:${p})`).join('|'), 'giu');
const DEADLINE = byLen(RULES.deadline.suffix);
const DEADLINE_KEEP = RULES.deadline.keep;
/** Length of a "前 / 之前" right after a time phrase at `at` ("下周二前交报告"), 0 for "前台" and the like. */
const deadlineLen = (raw: string, at: number) =>
  DEADLINE_KEEP.some((k) => raw.startsWith(k, at)) ? 0 : (DEADLINE.find((s) => raw.startsWith(s, at))?.length ?? 0);
const PAUSE_WORDS = new RegExp(RULES.hold.pause, 'giu');
const HOLD = {
  wait: new RegExp(RULES.hold.wait, 'giu'),
  pause: new RegExp(RULES.hold.pause, 'giu'),
};

/** Matches of `re` that do not cut through a Latin word, scanning on from a rejected match's next character. */
function findAll(re: RegExp, s: string, reject: string[] = []): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) break;
    const a = m.index;
    const b = a + m[0].length;
    const cuts = (LATIN.test(s[a]) && LATIN.test(s[a - 1] ?? '')) || (LATIN.test(s[b - 1]) && LATIN.test(s[b] ?? ''));
    if (b > a && !cuts && !reject.includes(m[0])) {
      out.push([a, b]);
      pos = b;
    } else pos = a + 1;
  }
  return out;
}

const trimStart = (s: string, chars: string) => {
  let i = 0;
  while (i < s.length && chars.includes(s[i])) i++;
  return s.slice(i);
};
const trimEnd = (s: string, chars: string) => {
  let i = s.length;
  while (i > 0 && chars.includes(s[i - 1])) i--;
  return s.slice(0, i);
};
const tidy = (s: string) => trimEnd(trimStart(s.replace(/[ \t\u3000]+/g, ' '), RULES.trimChars), RULES.trimChars);
const words = (s: string) => (s.match(/[a-z0-9']+/g) ?? []).length;

type Span = [number, number];

function trimSpan(text: string, [a, b]: Span): Span {
  while (a < b && RULES.space.includes(text[a])) a++;
  while (b > a && RULES.space.includes(text[b - 1])) b--;
  return [a, b];
}

/** Clauses end at sentence punctuation, commas, newlines, and a full stop followed by a space or the end. */
function clauses(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    const end =
      i === text.length || RULES.separators.includes(c) || (c === '.' && (i + 1 === text.length || RULES.space.includes(text[i + 1])));
    if (!end) continue;
    const s = trimSpan(text, [start, i]);
    if (s[1] > s[0]) out.push(s);
    start = i + 1;
  }
  return out;
}

/** `s` up to the next English connector or "and" ("pepper and then email…" → "pepper"). */
function upToConnector(s: string): string {
  for (let j = 1; j < s.length; j++) {
    if (s[j - 1] !== ' ') continue;
    const at = (w: string) => s.startsWith(w, j) && !WORD.test(s[j + w.length] ?? ' ');
    if (at(RULES.andSplit.word) || CONN_EN.some(at)) return s.slice(0, j);
  }
  return s;
}

/** Splits a clause before every connector ("然后", "then", or "and" between two phrases of 2+ words). */
function connectorSplit(text: string, [a, b]: Span): Span[] {
  const s = low(text.slice(a, b));
  const cuts = [0];
  let i = 1;
  while (i < s.length) {
    let hit = 0;
    if (!RULES.connectorKeep.some((k) => s.startsWith(k, i))) {
      const zh = CONN_ZH.find((c) => s.startsWith(c, i));
      if (zh) hit = zh.length;
      else if (s[i - 1] === ' ') {
        const en = CONN_EN.find((c) => s.startsWith(c, i) && !WORD.test(s[i + c.length] ?? ' '));
        const and = RULES.andSplit.word;
        if (en) hit = en.length;
        else if (
          s.startsWith(and + ' ', i) &&
          words(s.slice(cuts[cuts.length - 1], i)) >= RULES.andSplit.minWords &&
          words(upToConnector(s.slice(i + and.length))) >= RULES.andSplit.minWords
        )
          hit = and.length;
      }
    }
    if (hit) {
      cuts.push(i);
      i += hit;
    } else i++;
  }
  cuts.push(s.length);
  const out: Span[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const p = trimSpan(text, [a + cuts[k], a + cuts[k + 1]]);
    if (p[1] > p[0]) out.push(p);
  }
  return out;
}

/** "跑步、读书、写日记" is three things, but "给丽娜、小王买礼物" is one: split on 、 only when every piece has an icon. */
function listSplit(text: string, [a, b]: Span): Span[] {
  const s = text.slice(a, b);
  if (!s.includes(RULES.subs.list) || [...RULES.subs.colon].some((c) => s.includes(c))) return [[a, b]];
  const pieces: Span[] = [];
  let start = a;
  for (let i = a; i <= b; i++) {
    if (i < b && text[i] !== RULES.subs.list) continue;
    pieces.push(trimSpan(text, [start, i]));
    start = i + 1;
  }
  const real = pieces.every(([x, y]) => {
    const icon = iconOf(text.slice(x, y));
    return y > x && icon !== FALLBACK_ICON && icon !== 'mood';
  });
  return pieces.length >= 2 && real ? pieces : [[a, b]];
}

function stripLead(s: string, list: string[]): { s: string; hits: string[] } {
  const hits: string[] = [];
  let cur = s;
  for (;;) {
    cur = trimStart(cur, RULES.trimChars);
    const l = low(cur);
    if (RULES.connectorKeep.some((k) => l.startsWith(k))) return { s: cur, hits };
    const hit = list.find((e) => l.startsWith(e) && (!WORD.test(e[e.length - 1]) || !WORD.test(l[e.length] ?? ' ')));
    if (!hit) return { s: cur, hits };
    hits.push(hit);
    cur = cur.slice(hit.length);
  }
}

function stripTrail(s: string): string {
  let cur = s;
  for (;;) {
    cur = trimEnd(cur, RULES.trimChars);
    const l = low(cur);
    if (RULES.trailKeep.some((k) => l.endsWith(k))) return cur;
    const hit = TRAIL.find((t) => l.endsWith(t) && (!WORD.test(t[0]) || !WORD.test(l[l.length - t.length - 1] ?? ' ')));
    if (!hit || hit.length >= cur.length) return cur;
    cur = cur.slice(0, -hit.length);
  }
}

function holdOf(s: string): OrganizedItem['hold'] {
  if (findAll(HOLD.wait, s).length) return 'wait';
  if (findAll(HOLD.pause, s).length) return 'pause';
  return null;
}

/** "买菜：西红柿、鸡蛋、牛奶" → a task with three sub-tasks. */
function subsOf(s: string): { head: string; subs: string[] } | null {
  const i = [...s].findIndex((c) => RULES.subs.colon.includes(c));
  if (i <= 0) return null;
  const at = [...s].slice(0, i).join('').length;
  const head = tidy(s.slice(0, at));
  const subs = s
    .slice(at + 1)
    .split(RULES.subs.list)
    .map(tidy)
    .filter(Boolean);
  return head && subs.length >= 2 ? { head, subs } : null;
}

interface Pending {
  times: string[];
  first: boolean;
  hold: OrganizedItem['hold'];
  start: number;
  end: number;
}

/** Layer 1, text only. Throws `TOO_LONG` past `MAX_INPUT`. */
export function segment(text: string): OrganizedItem[] {
  if (text.length > MAX_INPUT) throw new Error(TOO_LONG);
  const items: OrganizedItem[] = [];
  let pending = null as Pending | null;
  const parts = clauses(text).flatMap((c) => connectorSplit(text, c)).flatMap((p) => listSplit(text, p));
  for (const [a, b] of parts) {
    const raw = text.slice(a, b);
    const lraw = low(raw);
    const hold = holdOf(raw);
    const times = findAll(TIME, raw, RULES.timeReject);
    const timeText = times.map(([x, y]) => raw.slice(x, y));
    const mood = RULES.note.zh.some((k) => lraw.includes(k)) || RULES.note.en.some((k) => hasWord(lraw, k));
    const rawIcon = iconOf(raw);
    const note = mood && !hold && (rawIcon === 'mood' || rawIcon === FALLBACK_ICON);

    let body: string;
    let first = false;
    let subs: string[] | undefined;
    if (note) body = tidy(stripLead(raw, LEAD_CONN).s);
    else {
      // A pause phrase says how, not what: "护照续签先放着" is the task "护照续签", on hold.
      const cut = [...times.map(([x, y]): [number, number] => [x, y + deadlineLen(raw, y)]), ...(hold === 'pause' ? findAll(PAUSE_WORDS, raw) : [])].sort((p, q) => p[0] - q[0]);
      let rest = '';
      let at = 0;
      for (const [x, y] of cut) {
        if (x < at) continue;
        rest += raw.slice(at, x);
        at = y;
      }
      rest += raw.slice(at);
      const lead = stripLead(rest, LEAD_ALL);
      first = lead.hits.some((h) => FIRST_LEAD.has(h)) || RULES.first.any.some((k) => contains(lraw, k));
      let s = stripTrail(lead.s);
      for (const [from, to] of RULES.squash) s = s.split(from).join(to);
      body = tidy(s);
      const split = subsOf(body);
      if (split) [body, subs] = [split.head, split.subs];
    }

    if (!body) {
      // "明天，给妈妈打电话": a part that was only a time or a priority word belongs to the next thing said.
      pending = {
        times: [...(pending?.times ?? []), ...timeText],
        first: (pending?.first ?? false) || first,
        hold: pending?.hold ?? hold,
        start: pending?.start ?? a,
        end: b,
      };
      continue;
    }
    const allTimes = [...(pending?.times ?? []), ...timeText];
    const icon = iconOf(body);
    items.push({
      bucket: note ? 'note' : first || pending?.first ? 'first' : 'second',
      text: body,
      ...(subs ? { subs } : {}),
      // A note is kept as said, so a time in it ("今天好累") is part of the wording, not a schedule.
      timeExpr: allTimes.length && !note ? allTimes.join(' ') : null,
      targetDate: null,
      alarm: null,
      endTime: null,
      repeat: null,
      every: null,
      hold: hold ?? pending?.hold ?? null,
      icon,
      entities: [],
      sourceSpan: [pending?.start ?? a, b],
      confidence: note ? 0.5 : icon !== FALLBACK_ICON || allTimes.length || first ? 0.6 : 0.4,
      source: 'rules',
    });
    pending = null;
  }
  // "交房租，每月15号": a time said last belongs to the task before it.
  const last = items[items.length - 1];
  if (pending && last && last.bucket !== 'note') {
    const times = [last.timeExpr, ...pending.times].filter(Boolean);
    last.timeExpr = times.length ? times.join(' ') : null;
    if (pending.first) last.bucket = 'first';
    last.hold ??= pending.hold;
    last.sourceSpan = [last.sourceSpan![0], pending.end];
  }
  return items;
}

/** The TypeScript twin of the `organize_input` command, used in the browser and when the native call fails. */
export function organizeRules(req: OrganizeRequest): OrganizeResult {
  const t0 = performance.now();
  const items = segment(req.text).map((it) => ({ ...it, entities: registryEntities(it.text, req.registry) }));
  return { items, mode: 'rules_only', elapsedMs: Math.round((performance.now() - t0) * 100) / 100 };
}

/* ---------- layer 2: deterministic finishing ---------- */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Registered people named in `text` (longest name first, whole words for Latin names). */
export function registryEntities(text: string, reg: Registry): Entity[] {
  const names = reg.people
    .flatMap((p) => [p.name, ...p.aliases])
    .filter((n) => n.trim() && !reg.ignored.some((i) => same(i, n)))
    .sort((x, y) => y.length - x.length);
  const hay = low(text);
  const out: Entity[] = [];
  for (let i = 0; i < text.length; i++) {
    const hit = names.find((n) => {
      const k = low(n);
      if (!hay.startsWith(k, i)) return false;
      if (LATIN.test(n[0]) && LATIN.test(text[i - 1] ?? '')) return false;
      return !(LATIN.test(n[n.length - 1]) && LATIN.test(text[i + n.length] ?? ''));
    });
    if (!hit) continue;
    out.push({ start: i, end: i + hit.length, text: text.slice(i, i + hit.length), label: 'person', source: 'user_override', score: null, decision: 'auto' });
    i += hit.length - 1;
  }
  return out;
}

const BUCKETS: OrganizeBucket[] = ['first', 'second', 'note'];
const REPEATS = ['day', 'week', 'month', 'year'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Layer 2. Accepts what either engine returned and makes it safe to show and write: unknown values are
    dropped, time phrases are read against `req.today`, registered names become entities. */
export function finish(res: OrganizeResult, req: OrganizeRequest): OrganizeResult {
  const items = res.items.flatMap((it): OrganizedItem[] => {
    const text = typeof it.text === 'string' ? it.text.trim() : '';
    if (!text) return [];
    const bucket = BUCKETS.includes(it.bucket) ? it.bucket : 'second';
    const repeat = it.repeat && REPEATS.includes(it.repeat) ? it.repeat : null;
    const alarm = it.alarm && HHMM.test(it.alarm) ? it.alarm : null;
    const when = it.timeExpr
      ? resolveTime(it.timeExpr, req.today)
      : {
          targetDate: it.targetDate && isKey(it.targetDate) ? it.targetDate : null,
          alarm,
          endTime: alarm && it.endTime && HHMM.test(it.endTime) && it.endTime > alarm ? it.endTime : null,
          repeat,
          every: repeat ? (Number.isInteger(it.every) && it.every! >= 1 && it.every! <= 999 ? it.every! : 1) : null,
        };
    const own = (it.entities ?? []).filter((e) => e.end > e.start && text.slice(e.start, e.end) === e.text);
    const reg = registryEntities(text, req.registry);
    const entities = [...reg, ...own.filter((e) => !reg.some((r) => r.start < e.end && e.start < r.end))].sort((x, y) => x.start - y.start);
    const subs = (it.subs ?? []).map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean);
    return [
      {
        ...it,
        bucket,
        text,
        subs: subs.length ? subs : undefined,
        ...when,
        hold: bucket !== 'note' && (it.hold === 'wait' || it.hold === 'pause') ? it.hold : null,
        icon: isIconId(it.icon) ? it.icon : iconOf(text),
        entities,
        confidence: Math.min(1, Math.max(0, Number(it.confidence) || 0)),
        source: it.source === 'model' ? 'model' : 'rules',
      },
    ];
  });
  return { ...res, items: joined(items) };
}

const HOURS = /^(?:上午|下午|早上|早晨|中午|傍晚|晚上|夜里)$/;
/** "明天下午记得给妈妈打电话" is cut in two at 记得; a part of the day on its own goes back to what it is about. */
const joined = (items: OrganizedItem[]) => items.reduceRight<OrganizedItem[]>((out, it) => {
  const next = out[0];
  if (!next || it.bucket === 'note' || next.bucket === 'note' || !HOURS.test(it.text) || !it.sourceSpan || it.sourceSpan[1] !== next.sourceSpan?.[0]) return [it, ...out];
  const n = it.text.length;
  return [{
    ...next, text: it.text + next.text, targetDate: next.targetDate ?? it.targetDate, timeExpr: next.timeExpr ?? it.timeExpr,
    bucket: it.bucket === 'first' ? 'first' : next.bucket, sourceSpan: [it.sourceSpan[0], next.sourceSpan[1]],
    entities: next.entities?.map(e => ({ ...e, start: e.start + n, end: e.end + n })),
  }, ...out.slice(1)];
}, []);
