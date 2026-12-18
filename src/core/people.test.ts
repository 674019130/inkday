import { describe, expect, it } from 'vitest';
import type { Person } from './model';
import { loadVault } from './files';
import { lexicon } from './derive';
import { looseMentions, matchPerson } from './people';

const person = (id: string, name: string, aliases: string[] = []): Person => ({ id, name, aliases, tags: [], note: '' });
const zhouLin = person('zhou-lin', 'zhou lin');
const people = [zhouLin, person('leo', 'Leo', ['李昂']), person('lao-zhou', '老周')];

describe('matchPerson', () => {
  it('ignores case', () => {
    expect(matchPerson('LEO', people)).toEqual({ kind: 'same', person: people[1] });
    expect(matchPerson('Zhou Lin', people)).toEqual({ kind: 'same', person: zhouLin });
    expect(matchPerson('李昂', people).kind).toBe('same');
  });
  it('treats spacing and punctuation as a near match, never the same person', () => {
    for (const n of ['zhoulin', 'ZhouLin', 'zhou-lin', 'zhou_lin', 'zhou.lin']) expect(matchPerson(n, people)).toEqual({ kind: 'near', person: zhouLin });
  });
  it('treats one word of a multi-word name as a near match', () => {
    expect(matchPerson('zhou', people)).toEqual({ kind: 'near', person: zhouLin });
    expect(matchPerson('Lin', people)).toEqual({ kind: 'near', person: zhouLin });
  });
  it('does not join unrelated names', () => {
    expect(matchPerson('jason', people).kind).toBe('new');
    expect(matchPerson('周', people).kind).toBe('new');
    expect(matchPerson('zho', people).kind).toBe('new');
    expect(matchPerson('Leon', people).kind).toBe('new');
  });
});

/* The journal that showed only one contact on the People page (2026-12-18). */
const files = {
  'journal/2026-12-17.md': '# 2026-12-17\n\n## Most important\n- [x] 跟 @jason 去看展览\n',
  'journal/2026-12-18.md': [
    '# 2026-12-18', '', '## Most important',
    '- [ ] @Sophia 的 newsletter 初稿',
    '- [ ] @jason 那边的海报 draft 看看配色',
    '- [ ] @zhou lin 提出的对 homepage 的反馈，颜色和间距上的',
    '  - [ ] 问 @Jason 和 @zhou 细节',
    '', '## Notes', '和 @sophia 对了一下', '```', '@notaperson', '```', 'mail a@b.com', '',
  ].join('\n'),
  'people/zhou-lin.md': '---\nname: zhou lin\n---\n',
};

describe('looseMentions', () => {
  const v = loadVault(files);
  it('reads a minimal contact file written by 2.2.0', () => {
    expect(v.people).toEqual([expect.objectContaining({ id: 'zhou-lin', name: 'zhou lin', aliases: [] })]);
  });
  it('lists each uncovered name once, whatever its case, and flags near matches', () => {
    const loose = looseMentions(v, lexicon(v));
    expect(loose.map(x => [x.name, x.count, x.near?.id])).toEqual([
      ['jason', 3, undefined],
      ['Sophia', 2, undefined],
      ['zhou', 1, 'zhou-lin'],
    ]);
  });
  it('scans only the days asked for', () => {
    expect(looseMentions(v, lexicon(v), ['2026-12-17']).map(x => x.name)).toEqual(['jason']);
  });
  it('skips names the user marked as not a person', () => {
    const w = { ...v, ignored: ['JASON'] };
    expect(looseMentions(w, lexicon(w)).map(x => x.name)).toEqual(['Sophia', 'zhou']);
  });
  it('finds nothing once every name has a contact', () => {
    const w = { ...v, people: [...v.people, person('jason', 'jason'), person('sophia', 'Sophia', ['zhou'])] };
    expect(looseMentions(w, lexicon(w))).toEqual([]);
  });
});
