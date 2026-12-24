import { beforeEach, expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../backend/memory';
import { dayPath, KEEPS_PATH } from '../core/files';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('../ui/toast', () => ({ toast: () => ({ update: vi.fn() }) }));
const { S } = await import('./store');
const { openVault, reload } = await import('./boot');
const { flush, runUndo } = await import('./actions');
const { addKeep, editKeep, nudgeKeep, removeKeep, setKeepSt } = await import('./keeps');

const read = () => S.backend!.readFile(KEEPS_PATH);
beforeEach(async () => {
  vi.useFakeTimers();
  S.settings.mode = 2;
  await openVault(createMemoryBackend({ [KEEPS_PATH]: '# 惦记\n\n- [/] 学日语 <!--inkday:since=2026-10-01;mood=calm-->\n' }, { remote: null }), 'test');
  S.today = '2026-12-18';
});

it('adds once per name, ignoring case and aliases, and writes the start day', async () => {
  expect(addKeep('  Learn   guitar ')).not.toBeNull();
  expect(addKeep('learn GUITAR')).toBeNull();
  expect(addKeep('学日语')).toBeNull();
  expect(addKeep('   ')).toBeNull();
  await flush();
  expect(await read()).toBe('# 惦记\n\n- [/] 学日语 <!--inkday:since=2026-10-01;mood=calm-->\n- [ ] Learn guitar <!--inkday:since=2026-12-18-->\n');
  runUndo();
  await flush();
  expect(await read()).toBe('# 惦记\n\n- [/] 学日语 <!--inkday:since=2026-10-01;mood=calm-->\n');
});

it('finishing records the day, undo restores the line exactly', async () => {
  const k = S.vault.keeps![0];
  setKeepSt(k, 2);
  await flush();
  expect(await read()).toContain('- [x] 学日语 <!--inkday:since=2026-10-01;done=2026-12-18;mood=calm-->');
  runUndo();
  await flush();
  expect(await read()).toContain('- [/] 学日语 <!--inkday:since=2026-10-01;mood=calm-->');
});

it('a rename keeps the old name as an alias; renaming back drops it', async () => {
  const k = S.vault.keeps![0];
  addKeep('跑步');
  expect(editKeep(k, '跑步')).toBe(false);
  expect(editKeep(k, '日语 N2 · 每周两节课')).toBe(true);
  expect([k.name, k.note, k.aliases]).toEqual(['日语 N2', '每周两节课', ['学日语']]);
  expect(editKeep(k, '学日语')).toBe(true);
  expect(k.aliases).toEqual(['日语 N2']);
  runUndo();
  runUndo();
  await flush();
  expect(await read()).toContain('- [/] 学日语 <!--inkday:since=2026-10-01;mood=calm-->');
});

it('letting go can be undone in place', async () => {
  addKeep('跑步');
  const k = S.vault.keeps![0];
  removeKeep(k);
  expect(S.vault.keeps!.map(x => x.name)).toEqual(['跑步']);
  runUndo();
  expect(S.vault.keeps!.map(x => x.name)).toEqual(['学日语', '跑步']);
});

it('bringing it into today adds one line, then finds it', async () => {
  const k = S.vault.keeps![0];
  expect(nudgeKeep(k)).toBe('added');
  expect(nudgeKeep(k)).toBe('there');
  await flush();
  expect(await S.backend!.readFile(dayPath('2026-12-18'))).toContain('- [ ] 学日语\n');
  expect(S.vault.days['2026-12-18'].second.map(t => t.text)).toEqual(['学日语']);
});

it('picks up the file when another program changes it', async () => {
  await S.backend!.writeFile(KEEPS_PATH, '- [ ] 搬家\n');
  await reload([KEEPS_PATH]);
  expect(S.vault.keeps!.map(k => k.name)).toEqual(['搬家']);
  addKeep('装修');
  await flush();
  expect(await read()).toBe('- [ ] 搬家\n- [ ] 装修 <!--inkday:since=2026-12-18-->\n');
});

it('starts the file when the vault has none', async () => {
  await openVault(createMemoryBackend({}, { remote: null }), 'empty');
  S.today = '2026-12-18';
  addKeep('学游泳');
  await flush();
  expect(await read()).toBe('- [ ] 学游泳 <!--inkday:since=2026-12-18-->\n');
});
