import { describe, expect, it } from 'vitest';
import {
  hue,
  loadVault,
  newProject,
  parsePerson,
  parsePlaces,
  parseProjects,
  parseWorks,
  serializePerson,
  serializePlaces,
  serializeProjects,
  serializeWorks,
  slugId,
  uniqueId,
  vaultFiles,
} from './files';
import { demoVault } from '../demo/vault';

const LEO = `---
name: Leo
aliases: [李昂]
org: Inkday · 设计
birthday: 03-21
tags: [同事]
avatar: avatars/leo.jpg
# a comment
pronouns: he
---
喜欢是枝裕和，冬天总推荐电影。
`;

describe('people', () => {
  it('reads front matter', () => {
    const p = parsePerson('leo', LEO);
    expect(p).toMatchObject({ id: 'leo', name: 'Leo', aliases: ['李昂'], org: 'Inkday · 设计', birthday: '03-21', tags: ['同事'], avatar: 'avatars/leo.jpg' });
    expect(p.note).toBe('喜欢是枝裕和，冬天总推荐电影。');
  });

  it('round-trips byte-for-byte and edits only the changed field', () => {
    const p = parsePerson('leo', LEO);
    expect(serializePerson(p)).toBe(LEO);
    p.org = 'Inkday';
    p.tags = [...p.tags, '朋友'];
    expect(serializePerson(p)).toBe(LEO.replace('org: Inkday · 设计', 'org: Inkday').replace('tags: [同事]', 'tags: [同事, 朋友]'));
    p.birthday = undefined;
    expect(serializePerson(p)).not.toContain('birthday');
    expect(serializePerson(p)).toContain('pronouns: he\n# a comment'.split('\n')[1]);
  });

  it('reads block lists and quoted values', () => {
    const p = parsePerson('x', '---\nname: "A: B"\naliases:\n  - one\n  - two\nbirthday: 1990-08-02\n---\n');
    expect(p).toMatchObject({ name: 'A: B', aliases: ['one', 'two'], birthday: '08-02' });
  });

  it('writes a new person with canonical front matter and quotes when needed', () => {
    expect(serializePerson({ id: 'x', name: 'X', aliases: ['a, b'], tags: [], note: 'hi' })).toBe('---\nname: X\naliases: ["a, b"]\n---\nhi\n');
    expect(serializePerson({ id: 'y', name: '@y', aliases: [], tags: [], note: '' })).toBe('---\nname: "@y"\n---\n');
  });

  it('keeps a file without front matter as it was', () => {
    const md = 'just a note\n';
    expect(serializePerson(parsePerson('plain', md))).toBe(md);
  });
});

describe('lists', () => {
  const WORKS = `Intro line\n\n## 书\n- [/] 置身事内 · 兰小欢\n- [x] 长安的荔枝 · 马伯庸\n  a continuation\n\n## 影\n- [ ] 海街日记 · 是枝裕和 · 2015\n\n## Random\nkeep me\n## 歌\n## 游戏\n`;

  it('reads works by section and round-trips', () => {
    const { works, layout } = parseWorks(WORKS);
    expect(works.map(w => [w.kind, w.title, w.by, w.st])).toEqual([
      ['book', '置身事内', '兰小欢', 1],
      ['book', '长安的荔枝', '马伯庸', 2],
      ['film', '海街日记', '是枝裕和 · 2015', 0],
    ]);
    expect(serializeWorks(works, layout)).toBe(WORKS);
  });

  it('edits and adds works in place', () => {
    const { works, layout } = parseWorks(WORKS);
    works[0].st = 2;
    works.push({ title: '晴天', kind: 'music', by: '周杰伦', st: 0 });
    works.push({ title: '新书', kind: 'book', st: 0 });
    const out = serializeWorks(works, layout);
    expect(out).toContain('## 书\n- [x] 置身事内 · 兰小欢\n- [x] 长安的荔枝 · 马伯庸\n  a continuation\n- [ ] 新书\n\n## 影');
    expect(out).toContain('## 歌\n- [ ] 晴天 · 周杰伦\n## 游戏');
    expect(out).toContain('## Random\nkeep me\n');
  });

  it('accepts English headings and writes new files in the given language', () => {
    const { works, layout } = parseWorks('## Books\n- [ ] Peak\n## Films\n');
    expect(layout.lang).toBe('en');
    expect(works[0].kind).toBe('book');
    expect(serializeWorks([{ title: 'Peak', kind: 'book', st: 0 }], undefined, 'en')).toBe('## Books\n- [ ] Peak\n## Films\n## Music\n## Games\n');
  });

  it('reads places and projects', () => {
    const md = '- [ ] 良渚博物院\n- [x] 西溪湿地 · 芦苇\n';
    const { places, layout } = parsePlaces(md);
    expect(places).toMatchObject([{ name: '良渚博物院', st: 0 }, { name: '西溪湿地', st: 2, note: '芦苇' }]);
    expect(serializePlaces(places, layout)).toBe(md);

    const pm = '- Zen · 公司的搜索产品 · aliases: 禅\n- Inkday · 这个 app 本身\n';
    const pr = parseProjects(pm);
    expect(pr.projects).toMatchObject([
      { id: 'zen', name: 'Zen', aliases: ['禅'], note: '公司的搜索产品', h: hue('Zen') },
      { id: 'inkday', name: 'Inkday', aliases: [], note: '这个 app 本身' },
    ]);
    expect(serializeProjects(pr.projects, pr.layout)).toBe(pm);
    pr.projects.push(newProject('Zen', pr.projects.map(p => p.id)));
    expect(pr.projects[2].id).toBe('zen-2');
    expect(serializeProjects(pr.projects, pr.layout)).toBe(pm + '- Zen\n');
  });
});

describe('ids', () => {
  it('slugs latin names and hashes others', () => {
    expect(slugId('Leo Wang')).toBe('leo-wang');
    expect(slugId('Zoë')).toBe('zoe');
    expect(slugId('老周')).toMatch(/^p-[0-9a-f]{4}$/);
    expect(slugId('老周')).toBe(slugId('老周'));
    expect(uniqueId('leo', ['leo', 'leo-2'])).toBe('leo-3');
  });

  it('derives a stable hue', () => {
    expect(hue('工作')).toBe(hue('工作'));
    expect(hue('工作')).toBeGreaterThanOrEqual(0);
    expect(hue('工作')).toBeLessThan(360);
  });
});

describe('whole vault', () => {
  for (const lang of ['zh', 'en'] as const) {
    it(`loads the ${lang} demo vault and writes it back unchanged`, () => {
      const files = demoVault('2026-12-14', lang);
      const v = loadVault(files, lang);
      expect(v.people).toHaveLength(5);
      expect(v.projects.map(p => p.id).sort()).toEqual(['inkday', 'zen']);
      expect(vaultFiles(v)).toEqual(files);
    });
  }

  it('skips empty days and unrelated files', () => {
    const v = loadVault({ 'journal/2026-12-14.md': '# 2026-12-14\n', 'README.md': 'x', 'journal/bad.md': 'x' });
    expect(Object.keys(v.days)).toEqual(['2026-12-14']);
    expect(vaultFiles(v)).toEqual({});
  });
});
