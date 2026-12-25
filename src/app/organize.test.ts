import { expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../backend/memory';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('../ui/toast', () => ({ toast: () => ({ update: vi.fn() }) }));
const { S } = await import('./store');
const { openVault } = await import('./boot');
const { flush, runUndo } = await import('./actions');
const { adopt, organize } = await import('./organize');
const { dayPath } = await import('../core/files');

const TODAY = '2026-12-18';
const b = () => S.backend!;
const DAY = [
  '# 2026-12-18 周五',
  '',
  '## 最重要的事',
  '* [x]  写周报 <!--inkday:plan=|week|1|09:00|2026-12-04|abc|-->',
  '',
  '## 次重要的事',
  '- [ ] 取快递',
  '',
  '## 读书摘抄',
  '> 慢慢来，比较快',
  '',
  '## 随记',
  '早上下雨',
  '',
].join('\n');

it('preview first, then one write that keeps the file and one undo that restores it', async () => {
  S.settings.mode = 2;
  await openVault(createMemoryBackend({ [dayPath(TODAY)]: DAY, 'people/lina.md': '---\nname: 丽娜\n---\n' }, { remote: null }), 'test');
  S.today = TODAY;
  const b = S.backend!;

  const res = await organize('先把幻灯片收尾，给丽娜买礼物，明天下午三点看牙医，挺开心的', TODAY);
  expect(res?.mode).toBe('rules_only');
  expect(await b.readFile(dayPath(TODAY))).toBe(DAY);

  const items = res!.items;
  expect(items.map((i) => i.bucket)).toEqual(['first', 'second', 'second', 'note']);
  expect(adopt(items, TODAY)).toBe(4);
  await flush();

  const md = await b.readFile(dayPath(TODAY));
  expect(md).toBe(
    [
      '# 2026-12-18 周五',
      '',
      '## 最重要的事',
      '* [x]  写周报 <!--inkday:plan=|week|1|09:00|2026-12-04|abc|-->',
      '- [ ] 幻灯片收尾',
      '',
      '## 次重要的事',
      '- [ ] 取快递',
      '- [ ] 给@丽娜买礼物',
      '',
      '## 读书摘抄',
      '> 慢慢来，比较快',
      '',
      '## 随记',
      '早上下雨',
      '',
      '挺开心的',
      '',
    ].join('\n'),
  );
  const tomorrow = await b.readFile(dayPath('2026-12-19'));
  expect(tomorrow).toContain('- [ ] 看牙医 15:00 <!--inkday:plan=||1|15:00|||-->');
  expect(S.vault.people.map((p) => p.name)).toEqual(['丽娜']);

  runUndo();
  await flush();
  expect(await b.readFile(dayPath(TODAY))).toBe(DAY);
  expect(await b.readFile(dayPath('2026-12-19'))).toBeNull();
  expect(S.vault.days['2026-12-19']).toBeUndefined();
});

it('what is taken out of a note comes back with it in one undo', async () => {
  const note = '早上下雨，记得明天下午三点看牙医';
  const items = (await organize(note, TODAY))!.items.filter(i => i.bucket !== 'note');
  expect(items).toHaveLength(1);
  adopt(items, TODAY, () => { S.vault.days[TODAY].notes = '早上下雨'; }, { notes: note, lines: [] });
  await flush();
  expect(await b().readFile(dayPath(TODAY))).toMatch(/## 随记\n早上下雨\n/);
  expect(await b().readFile(dayPath('2026-12-19'))).toContain('看牙医 15:00');
  runUndo();
  await flush();
  expect(S.vault.days[TODAY].notes).toBe(note);
  expect(await b().readFile(dayPath(TODAY))).toContain(note);
  expect(S.vault.days['2026-12-19']).toBeUndefined();
});
