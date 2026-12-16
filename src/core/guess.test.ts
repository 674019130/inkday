import { describe, expect, it } from 'vitest';
import { mergeImplicit, mentions, plainText, tokenize, untokenize, type Lexicon, type Tok } from './inline';
import { parseIgnored, personGuesses, registryOf, serializeIgnored, writeMention, type Entity } from './guess';
import { IGNORED_PATH, loadVault, newProject, vaultFiles } from './files';
import type { Person, Vault } from './model';

const person = (id: string, name: string, aliases: string[] = []): Person => ({ id, name, aliases, tags: [], note: '' });
const lex: Lexicon = { people: [person('sophia', 'Sophia')], projects: [newProject('Zen')], works: [], places: [] };
const vault = (extra: Partial<Vault> = {}): Vault => ({ days: {}, people: lex.people, projects: lex.projects, works: [], places: [], ...extra });

/** A span found in `line` the way the Rust engine reports it: UTF-16 offsets into the line. */
function span(line: string, text: string, label: Entity['label'] = 'person', from = 0): Entity {
  const start = line.indexOf(text, from);
  if (start < 0) throw new Error(`${text} not in ${line}`);
  return { start, end: start + text.length, text, label, source: 'model', score: 0.98, decision: 'ask' };
}
const guesses = (toks: Tok[]) => toks.filter((t) => t.t === 'guess').map((t) => t.v);

describe('mergeImplicit', () => {
  it('splits plain text and keeps the line intact', () => {
    const line = '下午和 Leo 讨论 Zen 的排期';
    const toks = mergeImplicit(tokenize(line, lex), [span(line, 'Leo')]);
    expect(guesses(toks)).toEqual(['Leo']);
    expect(untokenize(toks)).toBe(line);
    expect(toks.find((t) => t.t === 'guess')).toMatchObject({ at: line.indexOf('Leo'), label: 'person' });
  });

  it('never overrides explicit syntax', () => {
    const line = '和 @Sophia 对 Zen，看《Leo》，`Leo` #Leo';
    const spans = [span(line, 'Sophia'), span(line, 'Zen'), span(line, 'Leo'), span(line, 'Leo', 'person', line.indexOf('`')), span(line, 'Leo', 'person', line.indexOf('#'))];
    const toks = mergeImplicit(tokenize(line, lex), spans);
    expect(guesses(toks)).toEqual([]);
    expect(untokenize(toks)).toBe(line);
  });

  it('uses UTF-16 offsets, so emoji before the name do not shift it', () => {
    const line = '🔖🔖 和 Amy Chen 吃饭，再找 小王';
    const toks = mergeImplicit(tokenize(line, lex), [span(line, 'Amy Chen'), span(line, '小王')]);
    expect(guesses(toks)).toEqual(['Amy Chen', '小王']);
    expect(untokenize(toks)).toBe(line);
  });

  it('drops spans that overlap, cross a token edge or no longer match', () => {
    const line = '明天和Leo开会';
    const stale: Entity = { ...span(line, 'Leo'), text: 'Lea' };
    const crossing: Entity = { ...span(line, '明天和'), text: '明天和' };
    const inner: Entity = { ...span(line, 'Le'), text: 'Le' };
    const toks = mergeImplicit(tokenize(line, lex), [stale, crossing, span(line, 'Leo'), inner]);
    expect(guesses(toks)).toEqual(['Leo']);
    expect(untokenize(toks)).toBe(line);
  });

  it('keeps guesses out of mentions and plain text', () => {
    const line = '和 Leo 吃饭';
    expect(mentions(line, lex).people).toEqual([]);
    expect(plainText(line, lex)).toBe('和 Leo 吃饭');
  });
});

describe('person guesses', () => {
  const line = '和 Leo、Zen、Apple 开会';
  const ents = [span(line, 'Leo'), span(line, 'Leo'), span(line, 'Zen'), span(line, 'Apple'), span(line, '开会', 'activity')];
  it('skips ignored names, registered projects, duplicates and other labels', () => {
    expect(personGuesses(ents, vault({ ignored: ['apple'] })).map((e) => e.text)).toEqual(['Leo']);
  });
  it('sends people, projects and ignored names as the registry', () => {
    expect(registryOf(vault({ ignored: ['Apple'] }))).toEqual({
      people: [{ name: 'Sophia', aliases: [] }],
      projects: [{ name: 'Zen', aliases: [] }],
      ignored: ['Apple'],
    });
  });
});

describe('writeMention', () => {
  it('writes the guess as an explicit mention', () => {
    const line = '和 Leo 吃饭';
    const next = writeMention(line, line.indexOf('Leo'), 'Leo')!;
    expect(next).toBe('和 @Leo 吃饭');
    expect(tokenize(next, lex).some((t) => t.t === 'who' && t.v === 'Leo')).toBe(true);
  });
  it('separates the mention from a latin word so it is not read as an address', () => {
    expect(writeMention('withLeo', 4, 'Leo')).toBe('with @Leo');
    expect(writeMention('和Leo', 1, 'Leo')).toBe('和@Leo');
  });
  it('refuses when the line changed under the guess', () => {
    expect(writeMention('和 Lea 吃饭', 2, 'Leo')).toBeNull();
  });
});

describe('ignored list file', () => {
  it('round-trips through the vault', () => {
    const md = serializeIgnored(['Apple', 'Notion']);
    expect(parseIgnored(md)).toEqual(['Apple', 'Notion']);
    expect(loadVault({ [IGNORED_PATH]: md }).ignored).toEqual(['Apple', 'Notion']);
    expect(vaultFiles(vault({ ignored: ['Apple'] }))[IGNORED_PATH]).toContain('- Apple');
    expect(vaultFiles(vault())[IGNORED_PATH]).toBeUndefined();
  });
  it('reads hand-edited lists and drops repeats', () => {
    expect(parseIgnored('notes\n* Apple\n-  apple \n+ 小米\n')).toEqual(['Apple', '小米']);
  });
});
