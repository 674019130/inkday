import { beforeEach, expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../backend/memory';
import { dayPath } from '../core/files';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('../ui/toast', () => ({ toast: () => ({ update: vi.fn() }) }));
const { S } = await import('./store');
const { openVault } = await import('./boot');
const { ensureDay, record, isDirty, flush } = await import('./actions');
const { syncNow } = await import('./sync');
const day = '2026-12-15', path = dayPath(day);
function edit(text: string) {
  ensureDay(day).notes = text;
  record(path, 'same-key', text);
}
beforeEach(async () => {
  vi.useFakeTimers();
  S.settings.mode = 2;
  await openVault(createMemoryBackend({}, { remote: null }), 'test');
});

it('does not commit or switch journals after a failed save; retry keeps the text', async () => {
  const b = S.backend!;
  const commit = vi.spyOn(b.git, 'commit');
  vi.spyOn(b, 'writeFile').mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('disk full'));
  edit('keep me');
  await syncNow(false);
  expect(commit).not.toHaveBeenCalled();
  expect(isDirty(path)).toBe(true);
  expect(S.sync.phase).toBe('dirty');
  await expect(openVault(createMemoryBackend({}), 'next')).rejects.toThrow();
  expect(S.backend).toBe(b);
  await syncNow(false);
  expect(await b.readFile(path)).toContain('keep me');
  expect(commit).toHaveBeenCalledTimes(1);
});

it('retains edits to the same note while the previous commit is running', async () => {
  const b = S.backend!;
  const commit = b.git.commit.bind(b.git);
  vi.spyOn(b.git, 'commit').mockImplementationOnce(msg => {
    edit('second');
    return commit(msg);
  });
  edit('first');
  await syncNow(false);
  expect(S.sync.changes.map(c => c.summary)).toEqual(['second']);
  expect(S.sync.phase).toBe('dirty');
  await syncNow(false);
  expect(await b.readFile(path)).toContain('second');
});

it('finishes pending writes in the old journal and clears its undo and sync history', async () => {
  const old = S.backend!;
  edit('only in old');
  S.undo.push({label:'old',fn:vi.fn()});
  const next = createMemoryBackend({});
  await openVault(next, 'next');
  await flush();
  expect(await old.readFile(path)).toContain('only in old');
  expect(await next.readFile(path)).toBeNull();
  expect(S.undo).toEqual([]);
  expect(S.sync.changes).toEqual([]);
});

it('does not expose the previous journal for editing when loading the new one fails', async () => {
  const broken = createMemoryBackend({});
  vi.spyOn(broken, 'listFiles').mockRejectedValueOnce(new Error('read failed'));
  await expect(openVault(broken, 'unreadable')).rejects.toThrow('read failed');
  expect(S.ready).toBe(false);
  expect(S.backend).toBeNull();
});

it('deletes removed person files from disk and restores them on undo', async () => {
  const { addPerson, removePerson, addTask, moveTaskSec, reorderTask, stepTaskOrder, toggleShopGroup, setWorkSt, removeWork, addPlace, removePlace, runUndo } = await import('./actions');
  const b = S.backend!;
  addPerson('阿哲');
  await flush();
  const id = S.vault.people.find(p => p.name === '阿哲')!.id;
  expect(await b.readFile(`people/${id}.md`)).toContain('阿哲');

  removePerson(id);
  await flush();
  expect(S.vault.people.find(p => p.id === id)).toBeUndefined();
  expect(await b.readFile(`people/${id}.md`)).toBeNull();

  runUndo();
  await flush();
  expect(S.vault.people.find(p => p.id === id)?.name).toBe('阿哲');
  expect(await b.readFile(`people/${id}.md`)).toContain('阿哲');

  // Task section promotion/demotion & reordering + undo
  S.today = day;
  addTask(day, 'first', '写周报');
  addTask(day, 'first', '改样式');
  const [a, c] = S.vault.days[day].first.map(t => t.id);
  stepTaskOrder(c, -1);
  expect(S.vault.days[day].first.map(t => t.id)).toEqual([c, a]);
  moveTaskSec(c, 'second');
  expect(S.vault.days[day].second.map(t => t.id)).toEqual([c]);
  reorderTask(c, a, 'after');
  expect(S.vault.days[day].first.map(t => t.id)).toEqual([a, c]);

  // Grouped shopping toggle + undo
  addTask(day, 'second', '买洗衣液 ¥39');
  addTask('2026-12-14', 'second', '买洗衣液 ¥39');
  const shopIds = [S.vault.days[day].second.at(-1)!.id, S.vault.days['2026-12-14'].second.at(-1)!.id];
  toggleShopGroup(shopIds, 2);
  expect(S.vault.days[day].second.at(-1)!.st).toBe(2);
  expect(S.vault.days['2026-12-14'].second.at(-1)!.st).toBe(2);
  runUndo();
  expect(S.vault.days[day].second.at(-1)!.st).toBe(0);
  expect(S.vault.days['2026-12-14'].second.at(-1)!.st).toBe(0);

  // Works & places CRUD + undo
  setWorkSt('沙丘', 1, 'film');
  expect(S.vault.works.find(w => w.title === '沙丘')?.st).toBe(1);
  removeWork('沙丘');
  expect(S.vault.works.find(w => w.title === '沙丘')).toBeUndefined();
  runUndo();
  expect(S.vault.works.find(w => w.title === '沙丘')?.st).toBe(1);

  addPlace('景山公园');
  expect(S.vault.places.find(p => p.name === '景山公园')?.st).toBe(0);
  removePlace('景山公园');
  expect(S.vault.places.find(p => p.name === '景山公园')).toBeUndefined();
  runUndo();
  expect(S.vault.places.find(p => p.name === '景山公园')?.st).toBe(0);
});
