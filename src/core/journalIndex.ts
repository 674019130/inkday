import { dayLines, lexicon, mentionsOf, type Line } from './derive';
import type { Vault, Person } from './model';
import { clean, recognize, type Entry, type Hint, type Memory } from './records';

// Corrections use a content key, never the transient task ID or a copy of the diary text.
function fingerprint(text: string) {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b, 33) ^ n;
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
}
export class JournalIndex {
  /** Recognizer hints keyed by the raw line text. */
  hints = new Map<string, Hint[]>();
  cache = new Map<string, Entry[]>();
  private lexKey = '';
  sentences(v: Vault) {
    const lines: (Line & { pending: boolean })[] = [];
    for (const k of Object.keys(v.days).sort().reverse()) {
      let planning = false;
      for (const l of dayLines(v.days[k])) {
        if (l.task?.forwarded || l.parent?.forwarded) continue;
        const t = l.text.trim();
        if (
          !l.task &&
          /^(?:#{1,6}\s+)?(?:今天|明天|今日|明日|本周|下周|近期|工作|生活)?(?:的)?(?:最重要的事|重要事项|待办|计划|安排|任务|todo|to do|plans?)\s*[:：]?$/i.test(
            t,
          )
        ) {
          planning = true;
          continue;
        }
        if (!l.task && !/^(?:\d+[.)、]|[-*+]\s)/.test(t)) planning = false;
        if (/^(?:#{1,6}\s|>)/.test(t) || !clean(t)) continue;
        lines.push({ ...l, pending: l.task ? l.task.st !== 2 : planning && !/^[-*+]\s+\[[xX]\]/.test(t) });
      }
    }
    return lines;
  }
  collect(v: Vault, memory: Memory, lines = this.sentences(v)) {
    const lex = lexicon(v);
    const version = JSON.stringify(lex);
    if (version !== this.lexKey) {
      this.cache.clear();
      this.lexKey = version;
    }
    const next = new Map<string, Entry[]>(),
      counts = new Map<string, number>();
    const result: Entry[] = [];
    for (const l of lines) {
      const text = clean(l.text);
      const source = l.date + ':' + fingerprint(l.text);
      const n = counts.get(source) ?? 0;
      counts.set(source, n + 1);
      const key = source + ':' + n;
      const hints = this.hints.get(l.text);
      const cacheKey = key + ':' + l.pending + ':' + (hints ? JSON.stringify(hints) : '');
      const facts =
        this.cache.get(cacheKey) ??
        recognize(text, lex, hints, l.pending).map((f) => ({
          ...f,
          date: l.date,
          text: l.text,
          id: key + ':' + f.kind + ':' + fingerprint(f.name + f.detail),
        }));
      next.set(cacheKey, facts);
      for (const f of facts) {
        const edit = memory.edits[f.id];
        if (edit === null) continue;
        const alias = memory.aliases.find((a) => a.kind === f.kind && a.from === f.name);
        const row = !alias && !edit ? f : { ...f, ...(alias ? { name: alias.to } : {}), ...edit };
        if (!memory.muted.includes(row.kind)) result.push(row);
      }
    }
    this.cache = next;
    return result;
  }
}

// Manual lists are authoritative. For unregistered items project the last observed
// state without creating a file or replacing historical entries.
export function shelves(v: Vault, rows: Entry[]) {
  const works = new Map(v.works.map((w) => [w.title, w]));
  const observed = new Map<string, Entry>();
  const places = new Map<string, Entry>();
  // Later notes within the same journal day have priority.
  const newest = rows
    .slice()
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const row of newest) {
    if (row.kind === 'place' && !places.has(row.name)) places.set(row.name, row);
    if (!['work', 'music', 'game'].includes(row.kind)) continue;
    if (!observed.has(row.name)) observed.set(row.name, row);
    if (works.has(row.name)) continue;
    works.set(row.name, {
      title: row.name,
      kind: row.kind === 'work' ? 'book' : row.kind === 'music' ? 'music' : 'game',
      st: row.phase === 'finished' ? 2 : row.phase === 'active' || row.phase === 'paused' ? 1 : 0,
    });
  }
  return { works: [...works.values()], observed, places };
}

export function timeline(v: Vault, p: Person, rows: Entry[]) {
  const explicit = mentionsOf(v, p.id);
  const seen = new Set(explicit.map((m) => m.date + m.text));
  return [
    ...explicit,
    ...rows.filter((r) => r.kind === 'person' && r.name === p.name && !seen.has(r.date + r.text)),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
