/* Inline syntax of one task or note line. `tokenize` reads explicit syntax only; recognizer guesses are
   laid over plain text afterwards by `mergeImplicit` and never change what the line says (see docs/VAULT_FORMAT.md). */
import type { Person, Place, Project, Work, WorkKind } from './model';
import type { EntityLabel } from './guess';
import { addDays, monthDayKey, nearestMonthDay, weekday } from './dates';

export type Tok =
  | { t: 'text'; v: string }
  | { t: 'who'; v: string; id: string | null }
  | { t: 'tag'; v: string }
  | { t: 'work'; v: string; kind: WorkKind }
  | { t: 'proj'; v: string; id: string }
  | { t: 'place'; v: string }
  | { t: 'time'; v: string }
  | { t: 'date'; v: string; key: string | null }
  | { t: 'money'; v: string; amount: number }
  | { t: 'carry'; v: string }
  | { t: 'url'; v: string; href: string }
  | { t: 'link'; v: string; href: string }
  | { t: 'math'; v: string }
  | { t: 'bold'; v: string }
  | { t: 'em'; v: string }
  | { t: 'code'; v: string }
  /** A recognizer suggestion inside plain text; `at` is its UTF-16 offset in the line. */
  | { t: 'guess'; v: string; label: EntityLabel; at: number };

export interface Lexicon {
  people: Person[];
  projects: Project[];
  works: Work[];
  places: Place[];
}

export interface TokenizeOpts {
  /** Resolves relative dates (`明天`, `周三`, `12/16`) to keys. */
  today?: string;
  /** `$…$` is inline LaTeX (notes only). */
  math?: boolean;
}

interface Name {
  s: string;
  lower: string;
  id: string;
}
interface Index {
  people: Name[];
  projects: Name[];
  places: Name[];
  works: Map<string, WorkKind>;
  starts: Set<string>;
}

const LATIN = /[A-Za-z0-9_]/;
const isLatin = (c: string | undefined) => !!c && LATIN.test(c);
const STATIC_START = /[`$[hH@#《↩¥￥*\d今明后昨前周星礼MTWFSmtwfsyY]/;

const R = {
  code: /`([^`\n]+)`/y,
  math: /\$(?=\S)([^$\n]*?\S)\$(?!\d)/y,
  link: /\[([^\]\n]+)\]\(([^()\s]+)\)/y,
  url: /https?:\/\/[^\s<>"'()（）《》，。、；：！？「」【】]+/iy,
  who: /@([\p{L}\p{N}_][\p{L}\p{N}_-]*)/uy,
  tag: /#([\p{L}\p{N}_][\p{L}\p{N}_-]*)/uy,
  work: /《([^《》\n]+)》/y,
  carry: /↩(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2})/y,
  money: /(?:[¥￥] ?|\$)\d+(?:,\d{3})*(?:\.\d+)?/y,
  bold: /\*\*(?=\S)([^\n]*?\S)\*\*/y,
  em: /\*(?=[^\s*])([^*\n]*?[^\s*])\*/y,
  time: /(?:[01]?\d|2[0-3])[:：][0-5]\d(?![\d:：])/y,
  ymd: /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/y,
  md: /(\d{1,2})\/(\d{1,2})(?![\d/])|(\d{2})-(\d{2})(?![\d-])/y,
  rel: /今天|明天|后天|昨天|前天/y,
  wk: /(?:周|星期|礼拜)([一二三四五六日天])/y,
  enWk: /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?![A-Za-z0-9_])/y,
  enRel: /(today|tomorrow|yesterday)(?![A-Za-z0-9_])/iy,
};
const REL: Record<string, number> = { 前天: -2, 昨天: -1, 今天: 0, 明天: 1, 后天: 2, yesterday: -1, today: 0, tomorrow: 1 };
const EN_WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function at(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

let cached: { sig: string; ix: Index } | null = null;

function indexOf(lex: Lexicon): Index {
  const named = (xs: Array<{ id: string; name: string; aliases: string[] }>) =>
    xs.flatMap(x => [x.name, ...x.aliases].filter(Boolean).map(s => ({ s, lower: s.toLowerCase(), id: x.id })));
  const sig = JSON.stringify([
    lex.people.map(p => [p.id, p.name, p.aliases]),
    lex.projects.map(p => [p.id, p.name, p.aliases]),
    lex.places.map(p => p.name),
    lex.works.map(w => [w.title, w.kind]),
  ]);
  if (cached?.sig === sig) return cached.ix;
  const byLen = (a: Name, b: Name) => b.s.length - a.s.length;
  const projects = named(lex.projects).sort(byLen);
  const places = lex.places.filter(p => p.name).map(p => ({ s: p.name, lower: p.name.toLowerCase(), id: p.name })).sort(byLen);
  const starts = new Set<string>();
  for (const n of [...projects, ...places]) starts.add(n.s[0]).add(n.lower[0]);
  const ix: Index = {
    people: named(lex.people).sort(byLen),
    projects,
    places,
    works: new Map(lex.works.map(w => [w.title, w.kind])),
    starts,
  };
  cached = { sig, ix };
  return ix;
}

/** Longest lexicon name at `i`. Latin edges need a word boundary; CJK edges match anywhere. */
function matchName(s: string, i: number, list: Name[], ci: boolean): Name | null {
  for (const n of list) {
    const seg = s.slice(i, i + n.s.length);
    if (ci ? seg.toLowerCase() !== n.lower : seg !== n.s) continue;
    if (isLatin(n.s[0]) && isLatin(s[i - 1])) continue;
    if (isLatin(n.s[n.s.length - 1]) && isLatin(s[i + n.s.length])) continue;
    return n;
  }
  return null;
}

type Hit = [Tok, number] | null;

function dateAt(s: string, i: number, prev: string, today?: string): Hit {
  let m: RegExpExecArray | null;
  const c = s[i];
  if (/\d/.test(c)) {
    if (/[\d:：.\-/A-Za-z_↩]/.test(prev)) return null;
    if ((m = at(R.time, s, i))) return [{ t: 'time', v: m[0] }, m[0].length];
    if ((m = at(R.ymd, s, i))) {
      const key = monthDayKey(+m[1], +m[2], +m[3]);
      return key ? [{ t: 'date', v: m[0], key }, m[0].length] : null;
    }
    if ((m = at(R.md, s, i))) {
      const mo = +(m[1] ?? m[3]);
      const d = +(m[2] ?? m[4]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      return [{ t: 'date', v: m[0], key: today ? nearestMonthDay(mo, d, today) : null }, m[0].length];
    }
    return null;
  }
  if ((m = at(R.rel, s, i))) return [{ t: 'date', v: m[0], key: today ? addDays(today, REL[m[0]]) : null }, m[0].length];
  if (!(prev && '一两几'.includes(prev)) && (m = at(R.wk, s, i))) {
    const target = '日天'.includes(m[1]) ? 0 : '一二三四五六'.indexOf(m[1]) + 1;
    return [{ t: 'date', v: m[0], key: today ? addDays(today, (target - weekday(today) + 7) % 7) : null }, m[0].length];
  }
  if (isLatin(prev)) return null;
  if ((m = at(R.enWk, s, i))) {
    const target = EN_WD.indexOf(m[1].slice(0, 3).toLowerCase());
    return [{ t: 'date', v: m[0], key: today ? addDays(today, (target - weekday(today) + 7) % 7) : null }, m[0].length];
  }
  if ((m = at(R.enRel, s, i))) return [{ t: 'date', v: m[0], key: today ? addDays(today, REL[m[1].toLowerCase()]) : null }, m[0].length];
  return null;
}

function matchAt(s: string, i: number, ix: Index, o: TokenizeOpts): Hit {
  const c = s[i];
  const prev = s[i - 1] ?? '';
  let m: RegExpExecArray | null;
  switch (c) {
    case '`':
      if ((m = at(R.code, s, i))) return [{ t: 'code', v: m[1] }, m[0].length];
      break;
    case '$':
      if (o.math && (m = at(R.math, s, i))) return [{ t: 'math', v: m[1] }, m[0].length];
      break;
    case '[':
      if ((m = at(R.link, s, i))) return [{ t: 'link', v: m[1], href: m[2] }, m[0].length];
      break;
    case 'h':
    case 'H':
      if ((m = at(R.url, s, i))) {
        const v = m[0].replace(/[.,;:!?'"\]]+$/, '');
        if (/^https?:\/\/./i.test(v)) return [{ t: 'url', v, href: v }, v.length];
      }
      break;
    case '@':
      if (/[A-Za-z0-9_.+-]/.test(prev)) break;
      {
        const n = matchName(s, i + 1, ix.people, true);
        if (n) return [{ t: 'who', v: s.slice(i + 1, i + 1 + n.s.length), id: n.id }, n.s.length + 1];
      }
      if ((m = at(R.who, s, i))) {
        const v = m[1].replace(/-+$/, '');
        return [{ t: 'who', v, id: null }, v.length + 1];
      }
      break;
    case '#':
      if (/[A-Za-z0-9_&#/]/.test(prev)) break;
      if ((m = at(R.tag, s, i))) {
        const v = m[1].replace(/-+$/, '');
        if (/\D/.test(v)) return [{ t: 'tag', v }, v.length + 1];
      }
      break;
    case '《':
      if ((m = at(R.work, s, i))) return [{ t: 'work', v: m[1], kind: ix.works.get(m[1]) ?? 'book' }, m[0].length];
      break;
    case '↩':
      if ((m = at(R.carry, s, i))) return [{ t: 'carry', v: m[1] }, m[0].length];
      break;
    case '*':
      if ((m = at(R.bold, s, i))) return [{ t: 'bold', v: m[1] }, m[0].length];
      if (!isLatin(prev) && prev !== '*' && (m = at(R.em, s, i))) return [{ t: 'em', v: m[1] }, m[0].length];
      break;
  }
  if ((c === '¥' || c === '￥' || c === '$') && !isLatin(prev) && (m = at(R.money, s, i))) {
    return [{ t: 'money', v: m[0], amount: Number(m[0].replace(/[^\d.]/g, '')) }, m[0].length];
  }
  if (ix.starts.has(c)) {
    const p = matchName(s, i, ix.places, false);
    if (p) return [{ t: 'place', v: p.s }, p.s.length];
    const j = matchName(s, i, ix.projects, true);
    if (j) return [{ t: 'proj', v: s.slice(i, i + j.s.length), id: j.id }, j.s.length];
  }
  return dateAt(s, i, prev, o.today);
}

export function tokenize(text: string, lex: Lexicon, opts: TokenizeOpts = {}): Tok[] {
  const ix = indexOf(lex);
  const out: Tok[] = [];
  let buf = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const hit = STATIC_START.test(c) || ix.starts.has(c) ? matchAt(text, i, ix, opts) : null;
    if (!hit) {
      buf += c;
      i++;
      continue;
    }
    if (buf) out.push({ t: 'text', v: buf });
    buf = '';
    out.push(hit[0]);
    i += hit[1];
  }
  if (buf) out.push({ t: 'text', v: buf });
  return out;
}

/** The markdown a token was read from. */
export function src(k: Tok): string {
  switch (k.t) {
    case 'who':
      return '@' + k.v;
    case 'tag':
      return '#' + k.v;
    case 'work':
      return `《${k.v}》`;
    case 'carry':
      return '↩' + k.v;
    case 'link':
      return `[${k.v}](${k.href})`;
    case 'math':
      return `$${k.v}$`;
    case 'bold':
      return `**${k.v}**`;
    case 'em':
      return `*${k.v}*`;
    case 'code':
      return '`' + k.v + '`';
    default:
      return k.v;
  }
}

export const untokenize = (toks: Tok[]) => toks.map(src).join('');

export interface Implicit {
  start: number;
  end: number;
  text: string;
  label: EntityLabel;
}

/** Splits plain-text tokens around implicit spans. A span that touches any explicit token, overlaps an
    earlier span or no longer matches the text is dropped, so explicit syntax always wins. */
export function mergeImplicit(toks: Tok[], spans: Implicit[]): Tok[] {
  if (!spans.length) return toks;
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Tok[] = [];
  let pos = 0;
  for (const k of toks) {
    const len = src(k).length;
    if (k.t !== 'text') {
      out.push(k);
      pos += len;
      continue;
    }
    let cut = 0;
    for (const s of sorted) {
      const a = s.start - pos,
        b = s.end - pos;
      if (a < cut || b > len || b <= a || k.v.slice(a, b) !== s.text) continue;
      if (a > cut) out.push({ t: 'text', v: k.v.slice(cut, a) });
      out.push({ t: 'guess', v: s.text, label: s.label, at: s.start });
      cut = b;
    }
    out.push(...(cut === 0 ? [k] : cut < len ? [{ t: 'text' as const, v: k.v.slice(cut) }] : []));
    pos += len;
  }
  return out;
}

/** The line without syntax sugar, for summaries, toasts and commit messages. */
export function plainText(text: string, lex: Lexicon): string {
  const toks = tokenize(text, lex);
  const cjk = /[\u3400-\u9fff]/.test(text);
  let s = '';
  toks.forEach((k, i) => {
    switch (k.t) {
      case 'tag':
      case 'time':
      case 'date':
      case 'money':
      case 'carry':
        return;
      case 'who': {
        const gap = toks[i - 1];
        if (toks[i - 2]?.t === 'who' && gap?.t === 'text' && !gap.v.trim()) s = s.replace(/\s+$/, '') + (cjk ? '、' : ', ');
        s += k.v;
        return;
      }
      case 'work':
        s += `《${k.v}》`;
        return;
      default:
        s += k.v;
    }
  });
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s+([，。、；：！？）」』,.;:!?)])/g, '$1')
    .replace(/([（「『(])\s+/g, '$1')
    .trim();
}

export interface Mentions {
  people: string[];
  tags: string[];
  works: Array<{ v: string; kind: WorkKind }>;
  projects: string[];
  places: string[];
  /** First amount on the line. */
  money: number | null;
  /** First time on the line. */
  time: string | null;
}

export function mentions(text: string, lex: Lexicon): Mentions {
  const r: Mentions = { people: [], tags: [], works: [], projects: [], places: [], money: null, time: null };
  const add = (xs: string[], x: string) => xs.includes(x) || xs.push(x);
  for (const k of tokenize(text, lex)) {
    if (k.t === 'who' && k.id) add(r.people, k.id);
    else if (k.t === 'tag') add(r.tags, k.v);
    else if (k.t === 'work' && !r.works.some(w => w.v === k.v)) r.works.push({ v: k.v, kind: k.kind });
    else if (k.t === 'proj') add(r.projects, k.id);
    else if (k.t === 'place') add(r.places, k.v);
    else if (k.t === 'money') r.money ??= k.amount;
    else if (k.t === 'time') r.time ??= k.v;
  }
  return r;
}
