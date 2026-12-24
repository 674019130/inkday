import { describe, expect, it } from 'vitest';
import { emptyDay, isEmptyDay, keepIds, newTask, parseDay, serializeDay } from './day';

const D = '2026-12-14';
const roundTrip = (md: string) => serializeDay(parseDay(md, D));

const SPEC = `# 2026-12-14

## 最重要的事
- [/] 发布 Inkday 0.3 #工作
  - [x] 整理 changelog
  - [ ] 推到 inkday/inkday
- [ ] 和 @Leo @Mia 过一遍 Q1 计划 14:00
- [ ] 跑步 5 公里 #健康 ↩12-13

## 次重要的事
- [ ] 预约牙医 周三
- [x] 买咖啡豆 ¥98

## 随记
晚上下雨，没去跑步。@Leo 推荐了《海街日记》。
`;

const FIXTURES: Record<string, string> = {
  spec: SPEC,
  preamble: `---\nmood: ok\n---\n# Monday\n\nSome words before any section.\n\n## 最重要的事\n- [ ] a\n`,
  unknownSections: `# d\n\n## Gratitude\n- coffee\n- [ ] not a task section\n\n## 最重要的事\n- [x] a\n\n## Weather\nsunny\n\n## 随记\nnote\n\n## Links\n* x\n`,
  english: `# 2026-12-14\n\n## Most important\n- [ ] ship it\n\n## Also\n- [/] read\n\n## Notes\nfine day\n`,
  englishCase: `## MOST IMPORTANT\n- [ ] a\n## notes\nb`,
  tabSubtasks: `## 最重要的事\n- [ ] parent\n\t- [x] child one\n\t- [ ] child two\n- [ ] next\n`,
  upperX: `## 最重要的事\n- [X] done upper\n* [x] star bullet\n+   [ ]   wide gaps\n`,
  empty: '',
  onlyHeading: '# 2026-12-14\n',
  crlf: '# 2026-12-14\r\n\r\n## 最重要的事\r\n- [ ] a\r\n  - [x] b\r\n\r\n## 随记\r\nline\r\n',
  noFinalNewline: '## 最重要的事\n- [ ] a\n\n## 随记\nlast line',
  continuations: `## 最重要的事\n- [ ] a\n  more text for a\n\n- [x] b\n<!-- comment -->\n\n\n## 次重要的事\n\n- [ ] c\n`,
  fencedNotes: '## 随记\n```\n## not a heading\n- [ ] not a task\n```\nafter\n',
  duplicateSection: '## 最重要的事\n- [ ] a\n## 最重要的事\n- [ ] b\n',
  blankLinesInNotes: '## 随记\n\n\npara 1\n\n\npara 2\n\n\n',
};

describe('day round trip', () => {
  for (const [name, md] of Object.entries(FIXTURES)) it(`keeps ${name} byte-for-byte`, () => expect(roundTrip(md)).toBe(md));

  it('keeps a template-made file byte-for-byte', () => {
    const d = emptyDay(D, 'zh');
    d.first = [newTask('a')];
    const md = serializeDay(d);
    expect(roundTrip(md)).toBe(md);
  });
});

describe('parseDay', () => {
  it('reads the spec example', () => {
    const d = parseDay(SPEC, D);
    expect(d.lang).toBe('zh');
    expect(d.first.map(t => t.st)).toEqual([1, 0, 0]);
    expect(d.first[0].text).toBe('发布 Inkday 0.3 #工作');
    expect(d.first[0].subs.map(s => [s.st, s.text])).toEqual([
      [2, '整理 changelog'],
      [0, '推到 inkday/inkday'],
    ]);
    expect(d.second.map(t => t.text)).toEqual(['预约牙医 周三', '买咖啡豆 ¥98']);
    expect(d.notes).toBe('晚上下雨，没去跑步。@Leo 推荐了《海街日记》。');
    expect(d.preamble).toBe('# 2026-12-14\n\n');
  });

  it('reads English headings case-insensitively', () => {
    const d = parseDay(FIXTURES.englishCase, D);
    expect(d.lang).toBe('en');
    expect(d.first).toHaveLength(1);
    expect(d.notes).toBe('b');
  });

  it('treats tab-indented tasks as sub-tasks and [X] as done', () => {
    expect(parseDay(FIXTURES.tabSubtasks, D).first[0].subs.map(s => s.st)).toEqual([2, 0]);
    expect(parseDay(FIXTURES.upperX, D).first.map(t => [t.st, t.text])).toEqual([
      [2, 'done upper'],
      [2, 'star bullet'],
      [0, 'wide gaps'],
    ]);
  });

  it('keeps unknown sections out of the task lists', () => {
    const d = parseDay(FIXTURES.unknownSections, D);
    expect(d.first.map(t => t.text)).toEqual(['a']);
    expect(d.extra).toContain('## Gratitude');
    // Notes may hold their own `##` headings, so a later unknown section belongs to them.
    expect(d.extra).not.toContain('## Links');
    expect(d.notes).toBe('note\n\n## Links\n* x');
  });

  it('does not read headings or tasks inside fenced code', () => {
    const d = parseDay(FIXTURES.fencedNotes, D);
    expect(d.first).toEqual([]);
    expect(d.notes).toContain('## not a heading');
  });

  it('gives every task a distinct id', () => {
    const d = parseDay(SPEC, D);
    const ids = [...d.first, ...d.second].flatMap(t => [t.id, ...t.subs.map(s => s.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses the fallback language for a file without sections', () => {
    expect(parseDay('', D, 'en').lang).toBe('en');
    expect(parseDay('# hi\n', D).lang).toBe('zh');
  });
});

describe('editing keeps the rest of the file', () => {
  it('changes only the toggled line', () => {
    const d = parseDay(SPEC, D);
    d.first[1].st = 2;
    const out = serializeDay(d);
    expect(out).toBe(SPEC.replace('- [ ] 和 @Leo', '- [x] 和 @Leo'));
  });

  it('keeps an uppercase X while the task stays done, and resets it when undone', () => {
    const d = parseDay(FIXTURES.upperX, D);
    d.first[1].text = 'star bullet edited';
    expect(serializeDay(d)).toBe(FIXTURES.upperX.replace('star bullet', 'star bullet edited'));
    d.first[0].st = 0;
    expect(serializeDay(d)).toContain('- [ ] done upper');
  });

  it('keeps CRLF line endings after an edit', () => {
    const d = parseDay(FIXTURES.crlf, D);
    d.first.push(newTask('new'));
    const out = serializeDay(d);
    expect(out).toBe(FIXTURES.crlf.replace('  - [x] b\r\n', '  - [x] b\r\n- [ ] new\r\n'));
  });

  it('adds a task before the trailing blank lines of its section', () => {
    const d = parseDay(SPEC, D);
    d.second.push(newTask('新任务'));
    expect(serializeDay(d)).toBe(SPEC.replace('- [x] 买咖啡豆 ¥98\n', '- [x] 买咖啡豆 ¥98\n- [ ] 新任务\n'));
  });

  it('keeps continuation lines with their task when tasks are reordered', () => {
    const d = parseDay(FIXTURES.continuations, D);
    d.first.reverse();
    const out = serializeDay(d);
    expect(out.indexOf('- [x] b\n<!-- comment -->')).toBeGreaterThan(-1);
    expect(out.indexOf('- [ ] a\n  more text for a')).toBeGreaterThan(out.indexOf('- [x] b'));
  });

  it('adds a missing section at the end', () => {
    const d = parseDay(FIXTURES.tabSubtasks, D);
    d.notes = 'hello';
    expect(serializeDay(d)).toBe(`${FIXTURES.tabSubtasks}\n## 随记\nhello\n`);
  });

  it('sub-tasks added to a tab-indented parent use a tab', () => {
    const d = parseDay(FIXTURES.tabSubtasks, D);
    d.first[0].subs.push(newTask('child three'));
    expect(serializeDay(d)).toContain('\t- [ ] child two\n\t- [ ] child three\n');
  });

  it('writes edited notes in place', () => {
    const d = parseDay(FIXTURES.unknownSections, D);
    d.notes = 'changed';
    expect(serializeDay(d)).toBe(FIXTURES.unknownSections.replace('## 随记\nnote\n\n## Links\n* x', '## 随记\nchanged'));
  });
});

describe('new days', () => {
  it('uses the canonical template in the app language', () => {
    const d = emptyDay(D, 'zh');
    d.first = [{ ...newTask('a', 1), subs: [newTask('b', 2)] }];
    d.second = [newTask('c')];
    d.notes = 'n';
    expect(serializeDay(d)).toBe('# 2026-12-14\n\n## 最重要的事\n- [/] a\n  - [x] b\n\n## 次重要的事\n- [ ] c\n\n## 随记\nn\n');
    const e = emptyDay(D, 'en');
    e.first = [newTask('x')];
    expect(serializeDay(e)).toBe('# 2026-12-14\n\n## Most important\n- [ ] x\n\n## Also\n\n## Notes\n');
  });

  it('knows when a day is empty', () => {
    expect(isEmptyDay(emptyDay(D, 'zh'))).toBe(true);
    expect(isEmptyDay(parseDay('# 2026-12-14\n\n## 最重要的事\n\n## 随记\n', D))).toBe(true);
    expect(isEmptyDay(parseDay(FIXTURES.unknownSections, D))).toBe(false);
    expect(isEmptyDay(parseDay('## 随记\nx\n', D))).toBe(false);
  });
});

describe('keepIds', () => {
  it('gives a day read again the ids it had, by words and then by place', () => {
    const old = parseDay(SPEC, D);
    const [a, b, c] = old.first;
    const next = keepIds(parseDay(SPEC.replace('- [ ] 跑步 5 公里 #健康 ↩12-13', '- [ ] 新的一件\n- [x] 跑步 5 公里 #健康 ↩12-13').replace('过一遍 Q1 计划 14:00', '过一遍 Q1 计划 15:00'), D), old);
    expect(next.first.map(t => t.id)).toEqual([a.id, b.id, expect.not.stringMatching(new RegExp(`^(${a.id}|${b.id}|${c.id})$`)), c.id]);
    expect(next.first[0].subs.map(t => t.id)).toEqual(a.subs.map(t => t.id));
    expect(next.second.map(t => t.id)).toEqual(old.second.map(t => t.id));
  });
});
