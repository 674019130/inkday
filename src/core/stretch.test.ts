import { describe, expect, it } from 'vitest';
import { around, asMarkdown, beyond, fileName, headTitle, pack, select, spanName, spanOf, spanTitle, spanWord, stretches, type Block } from './stretch';
import { parseDay } from './day';
import type { Day } from './model';

const TODAY = '2026-12-24';
const vault = (files: Record<string, string>): Record<string, Day> =>
  Object.fromEntries(Object.entries(files).map(([k, md]) => [k, parseDay(md, k)]));

describe('stretches', () => {
  it('cover the week, month, year and everything around a day', () => {
    expect(spanOf('week', '2026-12-24', [])).toEqual({ span: 'week', from: '2026-12-21', until: '2026-12-27' });
    expect(spanOf('month', '2028-02-10', [])).toMatchObject({ from: '2028-02-01', until: '2028-02-29' });
    expect(spanOf('year', '2026-12-24', [])).toMatchObject({ from: '2026-01-01', until: '2026-12-31' });
    expect(spanOf('all', '2026-12-24', ['2026-12-03', '2025-07-01'])).toMatchObject({ from: '2025-07-01', until: '2026-12-03' });
    expect(spanOf('all', '2026-12-24', [])).toMatchObject({ from: '2026-12-24', until: '2026-12-24' });
  });

  it('open where something was written and step over what is blank', () => {
    const written = ['2026-12-23', '2026-09-02', '2026-12-08'];
    expect(around('week', '2026-12-21', written)).toMatchObject({ from: '2026-12-21' });
    expect(around('week', '2026-12-31', written)).toMatchObject({ from: '2026-12-21' });
    expect(around('month', '2026-01-10', written)).toMatchObject({ from: '2026-09-01' });
    expect(around('month', '2026-01-10', [])).toMatchObject({ from: '2026-01-01' });
    const sept = around('month', '2026-09-02', written);
    expect([beyond(sept, 1, written), beyond(sept, -1, written)]).toEqual(['2026-12-08', undefined]);
    expect(beyond(around('week', '2026-12-23', written), -1, written)).toBe('2026-12-08');
  });

  it('are listed latest first, once each', () => {
    const written = ['2026-12-23', '2026-09-02', '2026-12-24', '2025-12-31'];
    expect(stretches('month', written).map((r) => r.from)).toEqual(['2026-12-01', '2026-09-01', '2025-12-01']);
    expect(stretches('week', written).map((r) => r.from)).toEqual(['2026-12-21', '2026-08-31', '2025-12-29']);
    expect(stretches('year', written).map((r) => r.until)).toEqual(['2026-12-31', '2025-12-31']);
    expect(stretches('all', written)).toEqual([{ span: 'all', from: '2025-12-31', until: '2026-12-24' }]);
    expect(stretches('all', [])).toEqual([]);
  });

  const week = spanOf('week', TODAY, []), turn = spanOf('week', '2027-01-01', []), month = spanOf('month', TODAY, []);
  const year = spanOf('year', TODAY, []), whole = spanOf('all', TODAY, ['2025-07-01', '2026-12-03']);

  it('are named in full where they are headed, and by the file they go into', () => {
    expect(spanTitle(week, 'zh', TODAY)).toBe('12月21日 – 27日');
    expect(spanTitle(turn, 'en', TODAY)).toBe('Dec 28 – Jan 3');
    expect(spanTitle(spanOf('week', '2025-12-10', []), 'zh', TODAY)).toBe('2025年12月8日 – 14日');
    expect(spanTitle(whole, 'zh', TODAY)).toBe('2025年7月 – 2026年12月');
    expect(headTitle(month, 'zh')).toEqual({ big: '十二月', small: '2026' });
    expect(headTitle(week, 'zh')).toEqual({ big: '21 – 27', small: '2026年12月' });
    expect(headTitle(turn, 'zh')).toEqual({ big: '12.28 – 1.3', small: '2026 – 2027' });
    expect(headTitle(whole, 'en')).toEqual({ big: '2025 – 2026', small: '' });
    expect(headTitle(spanOf('all', TODAY, ['2026-12-03']), 'en')).toEqual({ big: 'December', small: '2026' });
    expect([week, month, year, whole].map((r) => fileName(r, 'pdf')))
      .toEqual(['Inkday 2026-12-21 – 12-27.pdf', 'Inkday 2026-12.pdf', 'Inkday 2026.pdf', 'Inkday.pdf']);
  });

  it('fit into a sentence, saying the year only when it is another one', () => {
    const last = spanOf('week', '2026-12-15', []), before = spanOf('week', '2026-12-08', []), old = spanOf('month', '2025-03-08', []);
    expect([week, last, before, month, old, year, whole].map((r) => spanWord(r, 'zh', TODAY)))
      .toEqual(['这一周', '上一周', '12月7日那一周', '十二月', '2025年三月', '今年', '所有日子']);
    expect([week, before, month, old, year, spanOf('year', '2025-03-08', []), whole].map((r) => spanWord(r, 'en', TODAY)))
      .toEqual(['this week', 'the week of Dec 7', 'December', 'March 2025', 'this year', '2025', 'everything']);
    expect([last, before].map((r) => spanName(r, 'zh', TODAY))).toEqual(['上一周', '12月7日 – 13日']);
  });
});

const TWO = {
  '2026-12-24': '# 2026-12-24\n\n## 最重要的事\n- [x] 交护照资料 ↩12-23\n  - [ ] 复印件\n- [/] 上海的医院 <!--inkday:forwarded=2026-12-25-->\n\n## 次重要的事\n- [/] 看合同\n  要带身份证\n\n## 随记\n# 下雨\n一整天。\n\n[照片.jpg](../attachments/ab-12.jpg)\n',
  '2026-12-22': '# 2026-12-22\n\n## 最重要的事\n- [ ] 买菜\n\n## 菜单\n- 面\n\n## 随记\n',
  '2026-12-23': '# 2026-12-23\n\n## 最重要的事\n\n## 次重要的事\n\n## 随记\n',
};

describe('select', () => {
  it('takes written days oldest first and leaves moved things to the day they went to', () => {
    const book = select(vault(TWO), { from: '2026-12-01', until: '2026-12-31' }, true);
    expect(book.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-24']);
    expect(book[1].top.map((t) => t.task.text)).toEqual(['交护照资料 ↩12-23']);
    expect(book[1].rest[0].said).toEqual(['要带身份证']);
    expect(book[0].extra).toEqual([{ title: '菜单', body: '- 面' }]);
  });

  it('can leave out what was only jotted down, and with it the days that had nothing else', () => {
    const files = { ...TWO, '2026-12-20': '# 2026-12-20\n\n## 最重要的事\n\n## 次重要的事\n\n## 随记\n在路上。\n' };
    const book = select(vault(files), { from: '2026-12-01', until: '2026-12-31' }, false);
    expect(book.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-24']);
    expect(book.map((d) => [d.notes, d.extra])).toEqual([['', []], ['', []]]);
    expect(book[1].top[0].subs.map((s) => s.text)).toEqual(['复印件']);
  });
});

it('reads as clean Markdown', () => {
  const range = spanOf('month', '2026-12-24', []);
  expect(asMarkdown(select(vault(TWO), range, true), range, 'zh', TODAY)).toBe(
    `# 2026年12月

## 12月22日 周二

- [ ] 买菜

### 菜单

- 面

## 12月24日 周四

- [x] ★ 交护照资料
  - [ ] 复印件
- [ ] 看合同（进行中）
  要带身份证

### 下雨
一整天。

照片.jpg
`);
});

describe('pack', () => {
  const day = (n: number, ...h: number[]): Block[] => h.map((x, i) => ({ h: x, gap: i ? 0 : 10, ...(i ? {} : { day: String(n), keep: true }) }));

  it('keeps a day whole and lets short days share a page', () => {
    expect(pack([...day(1, 20, 20), ...day(2, 20, 20), ...day(3, 20, 20)], 100)).toEqual([[0, 1, 2, 3], [4, 5]]);
  });

  it('starts a day too long for any page at the top of one, then carries on', () => {
    expect(pack([...day(1, 10, 10), ...day(2, 10, 40, 40, 40), ...day(3, 10, 10)], 100)).toEqual([[0, 1], [2, 3, 4], [5, 6, 7]]);
  });

  it('never leaves a block at the foot of a page that belongs to the next', () => {
    const blocks = [...day(1, 10, 80, 5, 30)];
    blocks[2].keep = true;
    expect(pack(blocks, 100)).toEqual([[0, 1], [2, 3]]);
  });

  it('makes room for the sky on the first page, and for what is taller than a page', () => {
    expect(pack([...day(1, 20), ...day(2, 20), ...day(3, 20), ...day(4, 20)], 100, 50)).toEqual([[0, 1], [2, 3]]);
    expect(pack([...day(1, 10, 10), ...day(2, 10, 200, 10)], 100)).toEqual([[0, 1], [2], [3], [4]]);
  });

  it('places every block once, in order', () => {
    const blocks = Array.from({ length: 200 }, (_, i): Block => ({ h: (i * 37) % 60 + 5, gap: i % 7, keep: i % 5 === 0, ...(i % 9 === 0 ? { day: String(i) } : {}) }));
    expect(pack(blocks, 120).flat()).toEqual(blocks.map((_, i) => i));
  });
});
