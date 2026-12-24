/* Non-journal vault files and the path → content mapping of a whole vault. */
import type { ItemSrc, Keep, Lang, ListLayout, Person, Place, St, Vault, Work, WorkKind } from './model';
import { keyOf, toDate } from './dates';
import { isEmptyDay, MARKS, parseDay, serializeDay } from './day';
import { fnv, joinLines, splitLines, trimBlank } from './lines';
import { parseIgnored, serializeIgnored } from './guess';

export const WORKS_PATH = 'lists/works.md';
export const PLACES_PATH = 'lists/places.md';
const LEGACY_PROJECTS_PATH = '.inkday/projects.md';
export const IGNORED_PATH = '.inkday/ignored.md';
export const KEEPS_PATH = 'lists/ongoing.md';
export const dayPath = (k: string) => `journal/${k}.md`;
export const dateOf = (path: string) => /^journal\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path)?.[1];
export const personPath = (id: string) => `people/${id}.md`;
/** Vault-relative path of a person's avatar, if any. */
export const avatarPath = (p: Person) => (p.avatar ? `people/${p.avatar}` : null);

export const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

/** File-name id: latin lowercase-hyphen, or a short stable hash when the name has no latin letters. */
export function slugId(name: string): string {
  const latin = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return /[a-z]/.test(latin) ? latin : `p-${fnv(name).toString(16).padStart(8, '0').slice(0, 4)}`;
}

export function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  let id = base;
  for (let n = 2; set.has(id); n++) id = `${base}-${n}`;
  return id;
}

const MARK_ST: Record<string, St> = { ' ': 0, '/': 1, x: 2, X: 2 };

/* ---------- people: YAML front matter subset ---------- */

interface FmEntry {
  key: string;
  start: number;
  end: number;
  value: string | string[];
}

function unquote(v: string): string {
  if (/^".*"$/.test(v)) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  return /^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v;
}

function readFm(lines: string[]): FmEntry[] {
  const out: FmEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*?)[ \t]*$/.exec(lines[i]);
    const last = out[out.length - 1];
    if (!m) {
      // Indented continuation or block-sequence item of the previous key.
      if (last && last.end === i && (/^[ \t]/.test(lines[i]) || /^-[ \t]/.test(lines[i]))) {
        last.end = i + 1;
        const item = /^[ \t]*-[ \t]+(.*?)[ \t]*$/.exec(lines[i]);
        if (item) last.value = [...(Array.isArray(last.value) ? last.value : []), unquote(item[1])];
      }
      continue;
    }
    const raw = m[2];
    const value = /^\[.*\]$/.test(raw)
      ? raw.slice(1, -1).split(',').map(s => unquote(s.trim())).filter(Boolean)
      : unquote(raw);
    out.push({ key: m[1], start: i, end: i + 1, value });
  }
  return out;
}

const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(', ') : (v ?? ''));
const arr = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const PERSON_KEYS = ['name', 'aliases', 'org', 'birthday', 'tags', 'avatar'] as const;
type PersonKey = (typeof PERSON_KEYS)[number];

function fieldOf(key: PersonKey, v: string | string[] | undefined): string | string[] | undefined {
  if (key === 'aliases' || key === 'tags') return arr(v);
  const s = str(v);
  if (key === 'birthday') return s ? s.slice(-5) : undefined;
  return s || undefined;
}

export function parsePerson(id: string, md: string): Person {
  const { lines, eol } = splitLines(md);
  let fm: string[] | null = null;
  let body = lines;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      fm = lines.slice(1, end);
      body = lines.slice(end + 1);
    }
  }
  const entries = fm ? readFm(fm) : [];
  const get = (k: PersonKey) => fieldOf(k, entries.find(e => e.key === k)?.value);
  const { lead, mid, tail } = trimBlank(body);
  const p: Person = {
    id,
    name: (get('name') as string | undefined) ?? id,
    aliases: get('aliases') as string[],
    tags: get('tags') as string[],
    note: mid.join('\n'),
    src: { fm, lead, tail, eol },
  };
  for (const k of ['org', 'birthday', 'avatar'] as const) {
    const v = get(k) as string | undefined;
    if (v) p[k] = v;
  }
  return p;
}

const needsQuote = (v: string) => v === '' || /^[\s\-?:,[\]{}#&*!|>'"%@`]|: | #|\s$/.test(v) || /^(true|false|null|yes|no|~)$/i.test(v);
const q = (v: string) => (needsQuote(v) ? JSON.stringify(v) : v);
const qi = (v: string) => (needsQuote(v) || /[,[\]]/.test(v) ? JSON.stringify(v) : v);

export function serializePerson(p: Person): string {
  const vals: Record<PersonKey, string | string[] | undefined> = {
    name: p.name,
    aliases: p.aliases,
    org: p.org,
    birthday: p.birthday,
    tags: p.tags,
    avatar: p.avatar,
  };
  const empty = (v: string | string[] | undefined) => v === undefined || v === '' || (Array.isArray(v) && !v.length);
  const line = (k: string, v: string | string[]) => `${k}: ${Array.isArray(v) ? `[${v.map(qi).join(', ')}]` : q(v)}`;
  const src = p.src;
  const out: string[] = [];
  if (src?.fm) {
    const done = new Set<string>();
    let i = 0;
    for (const e of readFm(src.fm)) {
      out.push(...src.fm.slice(i, e.start));
      i = e.end;
      const key = e.key as PersonKey;
      if (!PERSON_KEYS.includes(key) || done.has(key)) {
        out.push(...src.fm.slice(e.start, e.end));
        continue;
      }
      done.add(key);
      const now = vals[key];
      if (JSON.stringify(fieldOf(key, e.value) ?? '') === JSON.stringify(now ?? '')) out.push(...src.fm.slice(e.start, e.end));
      else if (!empty(now)) out.push(line(key, now!));
    }
    out.push(...src.fm.slice(i));
    for (const k of PERSON_KEYS) if (!done.has(k) && !empty(vals[k])) out.push(line(k, vals[k]!));
  } else {
    const bare = src && p.name === p.id && PERSON_KEYS.every(k => k === 'name' || empty(vals[k]));
    if (!bare) for (const k of PERSON_KEYS) if (!empty(vals[k])) out.push(line(k, vals[k]!));
  }
  const lines = [...(out.length || src?.fm ? ['---', ...out, '---'] : []), ...(src?.lead ?? []), ...(p.note ? p.note.split('\n') : []), ...(src?.tail ?? [])];
  return joinLines(lines, src?.eol ?? true);
}

/* ---------- list files: works, places ---------- */

interface RawItem {
  line: string;
  st: St;
  text: string;
  sec: number;
  after: string[];
}

const ITEM_RE = /^([-*+][ \t]+)(?:\[([ xX/])\][ \t]+)?(.*?)[ \t]*$/;

function readList(md: string, keyOf: ((title: string) => string | null) | null): { layout: ListLayout; items: RawItem[] } {
  const { lines, eol } = splitLines(md);
  const layout: ListLayout = { pre: [], secs: [], eol, lang: 'zh' };
  const bodies: string[][] = [];
  if (!keyOf) {
    layout.secs.push({ key: '', head: null, lead: [], tail: [] });
    bodies.push([]);
  }
  for (const l of lines) {
    const m = keyOf && /^##[ \t]+(.*?)[ \t]*$/.exec(l);
    if (m) {
      layout.secs.push({ key: keyOf(m[1]), head: l, lead: [], tail: [] });
      bodies.push([]);
    } else if (bodies.length) bodies[bodies.length - 1].push(l);
    else layout.pre.push(l);
  }
  const items: RawItem[] = [];
  layout.secs.forEach((s, sec) => {
    const body = bodies[sec];
    if (s.key === null) {
      s.raw = body;
      return;
    }
    let end = body.length;
    while (end > 0 && !body[end - 1].trim()) end--;
    s.tail = body.slice(end);
    let last: RawItem | null = null;
    for (const l of body.slice(0, end)) {
      const m = ITEM_RE.exec(l);
      if (m && m[3]) items.push((last = { line: l, st: m[2] ? MARK_ST[m[2]] : 0, text: m[3], sec, after: [] }));
      else if (last) last.after.push(l);
      else s.lead.push(l);
    }
  });
  return { layout, items };
}

const srcOf = (it: RawItem, sig: string): ItemSrc => ({ line: it.line, sig, sec: it.sec, ...(it.after.length ? { after: it.after } : {}) });
const parts = (s: string) => s.split(/\s+·\s+/);

function writeList<T extends { src?: ItemSrc }>(
  L: ListLayout,
  items: T[],
  keyOf: (t: T) => string,
  line: (t: T) => string,
  sig: (t: T) => string,
  head: (key: string) => string | null,
  keys: string[],
): string {
  const out = [...L.pre];
  const placed = new Set<T>();
  const firstSec = new Map<string, number>();
  L.secs.forEach((s, i) => s.key !== null && !firstSec.has(s.key) && firstSec.set(s.key, i));
  L.secs.forEach((s, i) => {
    if (s.head !== null) out.push(s.head);
    if (s.key === null) {
      out.push(...(s.raw ?? []));
      return;
    }
    out.push(...s.lead);
    for (const t of items) {
      const k = keyOf(t);
      if (k !== s.key || placed.has(t)) continue;
      const home = t.src && L.secs[t.src.sec]?.key === k ? t.src.sec : firstSec.get(k);
      if (home !== i) continue;
      placed.add(t);
      out.push(t.src && t.src.sig === sig(t) ? t.src.line : line(t), ...(t.src?.after ?? []));
    }
    out.push(...s.tail);
  });
  for (const key of keys) {
    const rest = items.filter(t => keyOf(t) === key && !placed.has(t));
    if (!rest.length) continue;
    const h = head(key);
    if (h && out.length && out[out.length - 1].trim()) out.push('');
    if (h) out.push(h);
    out.push(...rest.map(line));
  }
  return joinLines(out, L.eol);
}

export const WORK_KINDS: WorkKind[] = ['book', 'film', 'music', 'game'];
export const WORK_HEADS: Record<WorkKind, Record<Lang, string>> = {
  book: { zh: '书', en: 'Books' },
  film: { zh: '影', en: 'Films' },
  music: { zh: '歌', en: 'Music' },
  game: { zh: '游戏', en: 'Games' },
};
const WORK_ALIASES: Record<WorkKind, string[]> = {
  book: ['书', '书单', 'books', 'book', 'reading'],
  film: ['影', '影单', '电影', 'films', 'film', 'movies'],
  music: ['歌', '歌单', '音乐', 'music'],
  game: ['游戏', 'games', 'game'],
};
const workSig = (w: Work) => JSON.stringify([w.title, w.by ?? '', w.st]);
const workLine = (w: Work) => `- [${MARKS[w.st]}] ${w.title}${w.by ? ` · ${w.by}` : ''}`;

export function parseWorks(md: string): { works: Work[]; layout: ListLayout } {
  const det: { lang: Lang | null } = { lang: null };
  const { layout, items } = readList(md, title => {
    const t = title.toLowerCase();
    const kind = WORK_KINDS.find(k => WORK_ALIASES[k].includes(t)) ?? null;
    if (kind) det.lang ??= /[a-z]/.test(t) ? 'en' : 'zh';
    return kind;
  });
  layout.lang = det.lang ?? 'zh';
  const works = items.map(it => {
    const [title, ...by] = parts(it.text);
    const w: Work = { title, kind: layout.secs[it.sec].key as WorkKind, st: it.st };
    if (by.length) w.by = by.join(' · ');
    w.src = srcOf(it, workSig(w));
    return w;
  });
  return { works, layout };
}

export function serializeWorks(works: Work[], layout?: ListLayout, lang: Lang = 'zh'): string {
  const L: ListLayout = layout ?? {
    pre: [],
    secs: WORK_KINDS.map(k => ({ key: k, head: `## ${WORK_HEADS[k][lang]}`, lead: [], tail: [] })),
    eol: true,
    lang,
  };
  return writeList(L, works, w => w.kind, workLine, workSig, k => `## ${WORK_HEADS[k as WorkKind][L.lang]}`, WORK_KINDS);
}

const flatLayout = (): ListLayout => ({ pre: [], secs: [{ key: '', head: null, lead: [], tail: [] }], eol: true, lang: 'zh' });

const placeSig = (p: Place) => JSON.stringify([p.name, p.note ?? '', p.st]);
const placeLine = (p: Place) => `- [${MARKS[p.st]}] ${p.name}${p.note ? ` · ${p.note}` : ''}`;

export function parsePlaces(md: string): { places: Place[]; layout: ListLayout } {
  const { layout, items } = readList(md, null);
  const places = items.map(it => {
    const [name, ...note] = parts(it.text);
    const p: Place = { name, st: it.st };
    if (note.length) p.note = note.join(' · ');
    p.src = srcOf(it, placeSig(p));
    return p;
  });
  return { places, layout };
}

export const serializePlaces = (places: Place[], layout?: ListLayout) =>
  writeList(layout ?? flatLayout(), places, () => '', placeLine, placeSig, () => null, ['']);

/** Names and aliases in a `projects.md` left behind by an older version. The file itself is never written. */
export function legacyNames(md: string): string[] {
  return readList(md, null).items.flatMap(it => {
    const [name, ...rest] = parts(it.text);
    const aliases = rest.flatMap(r => /^(?:aliases|alias|别名)\s*[:：]\s*(.*)$/i.exec(r)?.[1].split(/\s*[,，、]\s*/) ?? []);
    return [name, ...aliases].filter(Boolean);
  });
}

/* `- [/] 学日语 · 每周两节课 · aliases: 日语 <!--inkday:since=2026-12-01-->` */
const KEEP_META = /[ \t]*<!--inkday:([^<>]*)-->$/;
const isDay = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && keyOf(toDate(d)) === d;
const keepSig = (k: Keep) => JSON.stringify([k.name, k.note ?? '', k.aliases, k.st, k.since ?? '', k.done ?? '', k.meta ?? []]);
function keepLine(k: Keep) {
  const meta = [k.since && `since=${k.since}`, k.done && `done=${k.done}`, ...(k.meta ?? [])].filter(Boolean);
  return `- [${MARKS[k.st]}] ${k.name}${k.note ? ` · ${k.note}` : ''}${k.aliases.length ? ` · aliases: ${k.aliases.join(', ')}` : ''}${meta.length ? ` <!--inkday:${meta.join(';')}-->` : ''}`;
}

export function parseKeeps(md: string): { keeps: Keep[]; layout: ListLayout } {
  const { layout, items } = readList(md, null);
  const keeps = items.map(it => {
    let text = it.text;
    let since: string | undefined, done: string | undefined;
    const meta: string[] = [];
    const m = KEEP_META.exec(text);
    if (m) {
      text = text.slice(0, m.index);
      for (const pair of m[1].split(';').map(s => s.trim()).filter(Boolean)) {
        const [key, val = ''] = pair.split('=');
        if (key === 'since' && !since && isDay(val)) since = val;
        else if (key === 'done' && !done && isDay(val)) done = val;
        else meta.push(pair);
      }
    }
    const [name, ...rest] = parts(text);
    const notes: string[] = [];
    let aliases: string[] = [];
    for (const r of rest) {
      const a = /^(?:aliases|alias|别名)\s*[:：]\s*(.*)$/i.exec(r);
      if (a) aliases = a[1].split(/\s*[,，、]\s*/).filter(Boolean);
      else notes.push(r);
    }
    const k: Keep = { name: name.trim(), st: it.st, aliases };
    if (notes.length) k.note = notes.join(' · ');
    if (since) k.since = since;
    if (done) k.done = done;
    if (meta.length) k.meta = meta;
    k.src = srcOf(it, keepSig(k));
    return k;
  });
  return { keeps, layout };
}

export const serializeKeeps = (keeps: Keep[], layout?: ListLayout) =>
  writeList(layout ?? flatLayout(), keeps, () => '', keepLine, keepSig, () => null, ['']);

/* ---------- whole vault ---------- */

/** `lang` is the heading language assumed for day files that have no known section. */
export function loadVault(files: Record<string, string>, lang: Lang = 'zh'): Vault {
  const v: Vault = { days: {}, people: [], works: [], places: [], docs: {} };
  for (const path of Object.keys(files).sort()) {
    const text = files[path];
    let m: RegExpExecArray | null;
    if ((m = /^journal\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path))) v.days[m[1]] = parseDay(text, m[1], lang);
    else if ((m = /^people\/([^/]+)\.md$/.exec(path))) v.people.push(parsePerson(m[1], text));
    else if (path === WORKS_PATH) ({ works: v.works, layout: v.docs!.works } = parseWorks(text));
    else if (path === PLACES_PATH) ({ places: v.places, layout: v.docs!.places } = parsePlaces(text));
    else if (path === LEGACY_PROJECTS_PATH) v.quiet = legacyNames(text);
    else if (path === IGNORED_PATH) v.ignored = parseIgnored(text);
    else if (path === KEEPS_PATH) ({ keeps: v.keeps, layout: v.docs!.keeps } = parseKeeps(text));
  }
  return v;
}

/** Every file the vault would write. Empty days are left out. */
export function vaultFiles(v: Vault): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, d] of Object.entries(v.days)) if (!isEmptyDay(d)) out[dayPath(k)] = serializeDay(d);
  for (const p of v.people) out[personPath(p.id)] = serializePerson(p);
  if (v.works.length || v.docs?.works) out[WORKS_PATH] = serializeWorks(v.works, v.docs?.works);
  if (v.places.length || v.docs?.places) out[PLACES_PATH] = serializePlaces(v.places, v.docs?.places);
  if (v.ignored?.length) out[IGNORED_PATH] = serializeIgnored(v.ignored);
  if (v.keeps?.length || v.docs?.keeps) out[KEEPS_PATH] = serializeKeeps(v.keeps ?? [], v.docs?.keeps);
  return out;
}
