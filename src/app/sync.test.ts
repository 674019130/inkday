import { beforeEach, expect, it, vi } from 'vitest';
import { createMemoryBackend, type MemoryBackend } from '../backend/memory';
import { dayPath } from '../core/files';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
const toast = vi.fn((_: { title: string }) => ({ update: vi.fn(), close: vi.fn() }));
vi.mock('../ui/toast', () => ({ toast: (o: { title: string }) => toast(o), dismissWhere: vi.fn() }));
const { S } = await import('./store');
const { openVault, reloadAll } = await import('./boot');
const { ensureDay, record, flush } = await import('./actions');
const { catchUp, connect, disconnect, restoreFile, restoreTo, startSync, syncNow } = await import('./sync');
const day = '2026-12-15', path = dayPath(day);
const page = (notes: string) => `# ${day}\n\n## 最重要的事\n- [ ] 写周报\n\n## 随记\n${notes}\n`;
const FAR = 'git@github.com:me/journal.git';
let b: MemoryBackend;

function write(text: string) {
  ensureDay(day).notes = text;
  record(path, 'notes', '随记 12-15');
}
const start = async (remote: string | null) => {
  b = createMemoryBackend({ [path]: page('早上下雨') }, { remote });
  await openVault(b, 'test');
  await vi.advanceTimersByTimeAsync(0);
};
beforeEach(() => {
  vi.useFakeTimers();
  toast.mockClear();
  S.settings.mode = 2;
  S.ui.view = 'today';
  S.ui.editing = null;
});

it('keeps why a sync failed until one works, and says it once', async () => {
  await start(FAR);
  b.remoteSays('git@github.com: Permission denied (publickey).');
  write('一');
  await syncNow(false);
  expect(S.sync).toMatchObject({ phase: 'dirty', changes: [], ahead: 1, error: { kind: 'auth', saved: true } });
  write('二');
  await syncNow(false);
  expect(toast).toHaveBeenCalledTimes(1);
  expect(S.sync.ahead).toBe(2);
  b.remoteSays(null);
  await syncNow(false);
  expect(S.sync).toMatchObject({ phase: 'synced', ahead: 0, error: undefined });
});

it('says nothing over the sync page', async () => {
  await start(FAR);
  S.ui.view = 'git';
  b.remoteSays('Authentication failed');
  await syncNow(true);
  expect(S.sync.error?.kind).toBe('auth');
  expect(toast).not.toHaveBeenCalled();
});

it('does not write down an address that did not answer', async () => {
  await start(null);
  b.remoteSays('remote: Repository not found.');
  expect(await connect('github.com/me/typo')).toMatchObject({ kind: 'missing' });
  expect((await b.git.status()).remote).toBeNull();
  b.remoteSays(null);
  expect(await connect('github.com/me/public')).toBe('public');
  expect(S.sync.remote).toBeNull();
  expect(await connect('github.com/me/public', true)).toBe('ok');
  expect(S.sync.remote).toBe('https://github.com/me/public');
  await disconnect();
  expect(S.sync).toMatchObject({ remote: null, phase: 'local' });
});

it('only speaks to the remote when something here has not reached it', async () => {
  S.settings.mode = 0;
  await start(FAR);
  const sync = vi.spyOn(b.git, 'sync');
  vi.setSystemTime(Date.now() + 60 * 60_000);
  catchUp();
  await vi.advanceTimersByTimeAsync(0);
  expect(sync).not.toHaveBeenCalled();
  b.remoteSays('offline');
  write('没网时写的');
  await syncNow(false);
  expect(S.sync).toMatchObject({ phase: 'offline', ahead: 1 });
  b.remoteSays(null);
  sync.mockClear();
  S.settings.mode = 2;
  catchUp();
  expect(sync).not.toHaveBeenCalled(); // by hand means by hand
  S.settings.mode = 0;
  catchUp();
  await vi.advanceTimersByTimeAsync(0);
  expect(sync).toHaveBeenCalledTimes(1);
  expect(S.sync).toMatchObject({ phase: 'synced', ahead: 0 });
});

it('puts a day the remote also wrote on together by itself, and asks nothing', async () => {
  await start(FAR);
  b.clash(path, page('晚上放晴'));
  write('早上下雨\n中午停了');
  await syncNow(false);
  expect(await b.readFile(path)).toBe(page('早上下雨\n中午停了\n晚上放晴'));
  expect(S.vault.days[day].notes).toContain('晚上放晴');
  expect(S.sync).toMatchObject({ phase: 'synced', conflicts: [], ahead: 0, changes: [] });
  expect((await b.git.log(1))[0].message).toBe('Merge the remote copy');
});

it('keeps this Mac’s version of any other page, and a page the remote still has', async () => {
  await start(FAR);
  await b.writeFile('people/leo.md', '---\nname: Leo\n---\n');
  await b.writeFile('people/mia.md', '---\nname: Mia\n---\n');
  await b.git.commit('two people');
  await b.removeFile!('people/mia.md');
  b.clash('people/leo.md', '---\nname: Leonard\n---\n');
  b.clash('people/mia.md', '---\nname: Mia\norg: Zen\n---\n');
  await syncNow(false);
  expect(await b.readFile('people/leo.md')).toContain('name: Leo\n');
  expect(await b.readFile('people/mia.md')).toContain('org: Zen');
  expect(S.sync).toMatchObject({ phase: 'synced', conflicts: [] });
});

it('finishes a merge an earlier version left waiting', async () => {
  await start(FAR);
  b.clash(path, page('晚上放晴'));
  await b.git.sync();
  startSync();
  await vi.advanceTimersByTimeAsync(0);
  expect(S.sync).toMatchObject({ phase: 'synced', conflicts: [] });
  expect(await b.readFile(path)).toBe(page('早上下雨\n晚上放晴'));
});

it('shows this Mac’s words while a file holds both versions', async () => {
  await start(FAR);
  b.clash(path, page('晚上放晴'));
  await b.git.sync();
  const read = b.readFile;
  vi.spyOn(b, 'readFile').mockImplementation(async p => (p === path ? '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n' : read(p)));
  vi.spyOn(b.git, 'sides').mockResolvedValue({ mine: page('我的'), theirs: page('它的'), mineTime: 1, theirsTime: 2, binary: false });
  await reloadAll();
  expect(S.vault.days[day].notes).toBe('我的');
});

it('goes back to one day only, saves first, and can be undone', async () => {
  await start(null);
  const [first] = await b.git.log(1);
  await b.writeFile('people/leo.md', '---\nname: Leo\n---\n');
  write('后来写的');
  await syncNow(false);
  write('还没存的');
  const head = await restoreFile(first.hash, path);
  expect(await b.readFile(path)).toBe(page('早上下雨'));
  expect(await b.readFile('people/leo.md')).toContain('Leo');
  expect(S.vault.days[day].notes).toBe('早上下雨');
  expect(S.sync).toMatchObject({ phase: 'local', changes: [] });
  expect((await b.git.log(1))[0].message).toBe(`Restore ${path} from ${first.short}`);
  await restoreFile(head!, path);
  expect(S.vault.days[day].notes).toBe('还没存的');

  await restoreTo(first.hash);
  expect(await b.readFile('people/leo.md')).toBeNull();
});

it('takes away a day that was not there yet', async () => {
  await start(null);
  const [first] = await b.git.log(1);
  const later = dayPath('2026-12-16');
  await b.writeFile(later, '# 2026-12-16\n\n## 随记\n新的一天\n');
  await b.git.commit('later');
  await restoreFile(first.hash, later);
  expect(await b.readFile(later)).toBeNull();
});

it('leaves the line being written alone when the file changes on disk', async () => {
  await start(FAR);
  const id = S.vault.days[day].first[0].id;
  S.ui.editing = id;
  await b.writeFile(path, page('别处写的'));
  await reloadAll();
  expect(S.vault.days[day].first[0].id).toBe(id);
  expect(S.vault.days[day].notes).toBe('别处写的');
  await flush();
});
