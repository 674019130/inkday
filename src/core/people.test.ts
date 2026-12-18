import { describe, expect, it } from 'vitest';
import type { Person } from './model';
import { loadVault } from './files';
import { lexicon } from './derive';
import { looseMentions, matchPerson } from './people';

const person = (id: string, name: string, aliases: string[] = []): Person => ({ id, name, aliases, tags: [], note: '' });
const zhouXin = person('zhou-xin', 'zhou xin');
const people = [zhouXin, person('leo', 'Leo', ['李昂']), person('lao-zhou', '老周')];

describe('matchPerson', () => {
  it('ignores case', () => {
    expect(matchPerson('LEO', people)).toEqual({ kind: 'same', person: people[1] });
    expect(matchPerson('Zhou Xin', people)).toEqual({ kind: 'same', person: zhouXin });
    expect(matchPerson('李昂', people).kind).toBe('same');
  });
  it('treats spacing and punctuation as a near match, never the same person', () => {
    for (const n of ['zhouxin', 'ZhouXin', 'zhou-xin', 'zhou_xin', 'zhou.xin']) expect(matchPerson(n, people)).toEqual({ kind: 'near', person: zhouXin });
  });
  it('treats one word of a multi-word name as a near match', () => {
    expect(matchPerson('zhou', people)).toEqual({ kind: 'near', person: zhouXin });
    expect(matchPerson('Xin', people)).toEqual({ kind: 'near', person: zhouXin });
  });
  it('does not join unrelated names', () => {
    expect(matchPerson('kenny', people).kind).toBe('new');
    expect(matchPerson('周', people).kind).toBe('new');
    expect(matchPerson('zho', people).kind).toBe('new');
    expect(matchPerson('Leon', people).kind).toBe('new');
  });
});

/* The journal that showed only one contact on the People page (2026-12-18). */
const files = {
  'journal/2026-12-17.md': '# 2026-12-17\n\n## Most important\n- [x] 跟 @kenny 去喝咖啡\n',
  'journal/2026-12-18.md': [
    '# 2026-12-18', '', '## Most important',
    '- [ ] @Vivian 的 migration 需求',
    '- [ ] @kenny 那边的搜索 latest 看看方向',
    '- [ ] @zhou xin 提出的对 zen 的反馈，逻辑和功能上的',
    '  - [ ] 问 @Kenny 和 @zhou 细节',
    '', '## Notes', '和 @vivian 对了一下', '```', '@notaperson', '```', 'mail a@b.com', '',
  ].join('\n'),
  'people/zhou-xin.md': '---\nname: zhou xin\n---\n',
};

describe('looseMentions', () => {
  const v = loadVault(files);
  it('reads a minimal contact file written by 2.2.0', () => {
    expect(v.people).toEqual([expect.objectContaining({ id: 'zhou-xin', name: 'zhou xin', aliases: [] })]);
  });
  it('lists each uncovered name once, whatever its case, and flags near matches', () => {
    const loose = looseMentions(v, lexicon(v));
    expect(loose.map(x => [x.name, x.count, x.near?.id])).toEqual([
      ['kenny', 3, undefined],
      ['Vivian', 2, undefined],
      ['zhou', 1, 'zhou-xin'],
    ]);
  });
  it('scans only the days asked for', () => {
    expect(looseMentions(v, lexicon(v), ['2026-12-17']).map(x => x.name)).toEqual(['kenny']);
  });
  it('skips names the user marked as not a person', () => {
    const w = { ...v, ignored: ['KENNY'] };
    expect(looseMentions(w, lexicon(w)).map(x => x.name)).toEqual(['Vivian', 'zhou']);
  });
  it('finds nothing once every name has a contact', () => {
    const w = { ...v, people: [...v.people, person('kenny', 'kenny'), person('vivian', 'Vivian', ['zhou'])] };
    expect(looseMentions(w, lexicon(w))).toEqual([]);
  });
});
