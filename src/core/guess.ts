/* What the on-device recognizer returns, and the few rules for turning its guesses into explicit syntax.
   Guesses are suggestions only: nothing here is written to the vault until the user confirms one. */
import type { Vault } from './model';

export type EntityLabel = 'person' | 'organization' | 'activity' | 'time' | 'project';

/** One span found by `detect_entities`. Offsets are UTF-16 indexes into the line that was sent. */
export interface Entity {
  start: number;
  end: number;
  text: string;
  label: EntityLabel;
  source: string;
  score: number | null;
  decision: 'auto' | 'ask';
}

export interface Registry {
  people: { name: string; aliases: string[] }[];
  projects: { name: string; aliases: string[] }[];
  ignored: string[];
}

export interface EngineStatus {
  state: 'idle' | 'loading' | 'ready' | 'rules_only' | 'error' | 'off';
  model: boolean;
  detail?: string | null;
}

export const registryOf = (v: Vault): Registry => ({
  people: v.people.map((p) => ({ name: p.name, aliases: p.aliases })),
  projects: v.projects.map((p) => ({ name: p.name, aliases: p.aliases })),
  ignored: v.ignored ?? [],
});

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Person guesses worth offering inline: not ignored, not a registered project, each span once. */
export function personGuesses(ents: Entity[], v: Vault): Entity[] {
  const ignored = v.ignored ?? [];
  const projects = v.projects.flatMap((p) => [p.name, ...p.aliases]);
  return ents.filter(
    (e, i) =>
      e.label === 'person' &&
      e.end > e.start &&
      !ignored.some((n) => same(n, e.text)) &&
      !projects.some((n) => same(n, e.text)) &&
      ents.findIndex((x) => x.start === e.start && x.end === e.end) === i,
  );
}

/** The line with the guess at `at` written as `@name`, or null when the line no longer has it there. */
export function writeMention(text: string, at: number, v: string): string | null {
  if (!v || text.slice(at, at + v.length) !== v) return null;
  // `@` right after a latin letter or digit reads as an e-mail address, not a mention.
  const gap = /[A-Za-z0-9_.+-]/.test(text[at - 1] ?? '') ? ' ' : '';
  return text.slice(0, at) + gap + '@' + v + text.slice(at + v.length);
}

export const IGNORED_HEAD = '# 不再提示的识别建议 / Suggestions to skip';

export function parseIgnored(md: string): string[] {
  const out: string[] = [];
  for (const l of md.split(/\r?\n/)) {
    const m = /^\s*[-*+]\s+(.+?)\s*$/.exec(l);
    if (m && !out.some((x) => same(x, m[1]))) out.push(m[1]);
  }
  return out;
}

export const serializeIgnored = (names: string[]) => [IGNORED_HEAD, '', ...names.map((n) => `- ${n}`), ''].join('\n');
