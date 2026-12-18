/* Who a written `@name` refers to. Contacts live in `people/*.md`; a mention without one is "loose".
   Case never decides anything. Spacing and punctuation do not either, but they can join two different
   people ("zhou" and "zhou lin"), so those are near matches the user settles. */
import type { Person, Vault } from './model';
import { tokenize, type Lexicon } from './inline';

const squash = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s._\-·・]+/g, '');
const namesOf = (p: Person) => [p.name, ...p.aliases].filter(Boolean);

export type PersonMatch =
  | { kind: 'same'; person: Person }
  | { kind: 'near'; person: Person }
  | { kind: 'new' };

export function matchPerson(name: string, people: Person[]): PersonMatch {
  const q = name.trim().toLowerCase();
  const same = people.find(p => namesOf(p).some(n => n.toLowerCase() === q));
  if (same) return { kind: 'same', person: same };
  const sq = squash(name);
  if (!sq) return { kind: 'new' };
  const near = people.find(p =>
    namesOf(p).some(n => {
      if (squash(n) === sq) return true;
      const words = n.toLowerCase().split(/\s+/);
      return words.length > 1 && words.includes(q);
    }),
  );
  return near ? { kind: 'near', person: near } : { kind: 'new' };
}

export interface LooseMention {
  /** Spelling of the first occurrence. */
  name: string;
  count: number;
  /** Set when an existing contact may be the same person. */
  near?: Person;
}

const FENCE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm;

/** `@name` mentions in these days (all days when omitted) that no contact covers. Names in
    `.inkday/ignored.md` are left alone: the user said they are not people. */
export function looseMentions(v: Vault, lex: Lexicon, days?: string[]): LooseMention[] {
  const found = new Map<string, LooseMention>();
  const skip = new Set((v.ignored ?? []).map(n => n.toLowerCase()));
  const scan = (text: string) => {
    for (const t of tokenize(text, lex)) {
      if (t.t !== 'who' || t.id || !t.v) continue;
      const key = t.v.toLowerCase();
      if (skip.has(key)) continue;
      const cur = found.get(key);
      if (cur) { cur.count++; continue; }
      const m = matchPerson(t.v, v.people);
      if (m.kind === 'same') continue;
      found.set(key, { name: t.v, count: 1, near: m.kind === 'near' ? m.person : undefined });
    }
  };
  for (const k of days ?? Object.keys(v.days).sort()) {
    const d = v.days[k];
    if (!d) continue;
    for (const t of [...d.first, ...d.second]) {
      scan(t.text);
      for (const s of t.subs) scan(s.text);
    }
    if (d.notes) for (const line of d.notes.replace(FENCE, '').split('\n')) scan(line);
  }
  return [...found.values()];
}
