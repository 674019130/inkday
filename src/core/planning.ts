import type { Day, SecKey, Task, Vault } from './model';
import { addDays, fmtMonthDay } from './dates';
import { newTaskId, SEC_KEYS } from './day';
import { lexicon, personOf } from './derive';
import { plainText, tokenize } from './inline';

export interface BoardEntry {
  k: string;
  sec: SecKey;
  t: Task;
}

/**
 * Planning agenda across days, newest day first.
 * By default (`doneDays = 0`), includes all non-forwarded open tasks plus only today's completed tasks.
 */
export function agenda(days: Record<string, Day>, today: string, doneDays = 0): BoardEntry[] {
  const start = Number.isFinite(doneDays) ? addDays(today, -Math.max(0, doneDays)) : '';
  return Object.keys(days).sort().reverse().flatMap(k =>
    SEC_KEYS.flatMap(sec => days[k][sec]
      .filter(t => !t.forwarded && !t.plan?.hold && (t.st !== 2 || ((!start || k >= start) && k <= today)))
      .map(t => ({ k, sec, t }))));
}

export function forward(t: Task, target: string): Task {
  t.forwarded = target;
  return { id: newTaskId(), st: t.st, text: t.text, plan:t.plan,
    subs: t.subs.map(s => ({ ...s, id: newTaskId() })) };
}

export type BoardTimeFilter = 'default' | 'today' | '7d' | '30d' | 'older' | 'all' | 'wait' | 'pause';

export interface BoardFilter {
  q?: string;
  time?: BoardTimeFilter;
  onlyFirst?: boolean;
  future?: boolean;
  /** `proj:<id>` or `tag:<name>` */
  topic?: string;
  /** Person `id`, or `@<lowercase-handle>` for unregistered `@mentions`. */
  who?: string;
}

export interface BoardTopicFacet {
  value: string;
  label: string;
  kind: 'proj' | 'tag';
  count: number;
}

export interface BoardPersonFacet {
  value: string;
  label: string;
  count: number;
}

export interface BoardView {
  items: BoardEntry[];
  upcoming: number;
  topics: BoardTopicFacet[];
  people: BoardPersonFacet[];
  scopedTotal: number;
}

export function filterBoard(v: Vault, today: string, f: BoardFilter = {}): BoardView {
  const lex = lexicon(v);
  const time = f.time ?? 'default';
  const allowFuture = Boolean(f.future) && time !== 'today' && time !== 'older';
  const start7 = addDays(today, -6);
  const start30 = addDays(today, -29);

  const allEntries: BoardEntry[] = Object.keys(v.days)
    .sort()
    .reverse()
    .flatMap(k =>
      SEC_KEYS.flatMap(sec =>
        v.days[k][sec]
          .filter(t => !t.forwarded)
          .map(t => ({ k, sec, t })),
      ),
    );

  const upcoming = allEntries.filter(x => x.k > today && x.t.st !== 2).length;

  const inTime = ({ k, t }: BoardEntry): boolean => {
    if(time==='wait'||time==='pause')return t.plan?.hold===time&&t.st!==2;
    if(t.plan?.hold && t.st!==2 && time==='default')return false;
    if (k > today) return allowFuture;
    switch (time) {
      case 'default':
        return t.st !== 2 || k === today;
      case 'today':
        return k === today;
      case '7d':
        return k >= start7;
      case '30d':
        return k >= start30;
      case 'older':
        return k < start7 && t.st !== 2;
      case 'all':
        return true;
    }
  };

  const scoped = allEntries.filter(inTime);

  const projNames = new Map(v.projects.map(p => [p.id, p.name]));
  const topicMap = new Map<string, BoardTopicFacet>();
  const peopleMap = new Map<string, BoardPersonFacet>();
  const entryTopics = new Map<string, Set<string>>();
  const entryPeople = new Map<string, Set<string>>();

  for (const x of scoped) {
    const tSet = new Set<string>();
    const pSet = new Set<string>();
    const lines = [x.t.text, ...x.t.subs.map(s => s.text)];
    for (const line of lines) {
      for (const tok of tokenize(line, lex, { today: x.k })) {
        if (tok.t === 'proj') {
          const key = `proj:${tok.id}`;
          tSet.add(key);
          if (!topicMap.has(key)) {
            topicMap.set(key, { value: key, label: projNames.get(tok.id) ?? tok.v, kind: 'proj', count: 0 });
          }
        } else if (tok.t === 'tag') {
          const key = `tag:${tok.v}`;
          tSet.add(key);
          if (!topicMap.has(key)) {
            topicMap.set(key, { value: key, label: `#${tok.v}`, kind: 'tag', count: 0 });
          }
        } else if (tok.t === 'who') {
          const known = tok.id ? v.people.find(p => p.id === tok.id) : personOf(v, tok.v);
          const key = known ? known.id : `@${tok.v.toLowerCase()}`;
          const label = known ? known.name : `@${tok.v}`;
          pSet.add(key);
          if (!peopleMap.has(key)) {
            peopleMap.set(key, { value: key, label, count: 0 });
          }
        }
      }
    }
    for (const key of tSet) topicMap.get(key)!.count++;
    for (const key of pSet) peopleMap.get(key)!.count++;
    entryTopics.set(x.t.id, tSet);
    entryPeople.set(x.t.id, pSet);
  }

  const topics = [...topicMap.values()].sort(
    (a, b) => (a.kind === b.kind ? 0 : a.kind === 'proj' ? -1 : 1) || b.count - a.count || a.label.localeCompare(b.label),
  );
  const people = [...peopleMap.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );

  const terms = (f.q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);

  const items = scoped.filter(x => {
    if (f.onlyFirst && x.sec !== 'first') return false;
    if (f.topic && !entryTopics.get(x.t.id)?.has(f.topic)) return false;
    if (f.who && !entryPeople.get(x.t.id)?.has(f.who)) return false;
    if (terms.length > 0) {
      const hay = [
        x.t.text,
        plainText(x.t.text, lex),
        ...x.t.subs.flatMap(s => [s.text, plainText(s.text, lex)]),
        x.k,
        fmtMonthDay(x.k, 'zh'),
        fmtMonthDay(x.k, 'en'),
      ]
        .join(' ')
        .toLowerCase();
      if (!terms.every(term => hay.includes(term))) return false;
    }
    return true;
  });

  return { items, upcoming, topics, people, scopedTotal: scoped.length };
}
