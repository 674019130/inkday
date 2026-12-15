import { describe, expect, it } from 'vitest';
import { createMemoryBackend, lineDiff } from './memory';

const seed = { 'journal/2026-12-14.md': '# 2026-12-14\n\n## 最重要的事\n- [ ] a\n- [ ] b\n', 'people/leo.md': '---\nname: Leo\n---\n' };

describe('memory backend', () => {
  it('reads, writes and lists files', async () => {
    const b = createMemoryBackend(seed);
    expect(await b.listFiles()).toEqual(['journal/2026-12-14.md', 'people/leo.md']);
    expect(await b.readFile('people/leo.md')).toBe(seed['people/leo.md']);
    expect(await b.readFile('nope.md')).toBeNull();
    await b.writeFile('lists/places.md', '- [ ] x\n');
    expect(b.snapshot()['lists/places.md']).toBe('- [ ] x\n');
  });

  it('commits, syncs, shows history and diffs', async () => {
    const b = createMemoryBackend(seed);
    let s = await b.git.status();
    expect(s).toMatchObject({ repo: true, branch: 'main', ahead: 0, behind: 0, changes: [] });
    expect(await b.git.commit('nothing')).toBeNull();

    await b.writeFile('journal/2026-12-14.md', seed['journal/2026-12-14.md'].replace('- [ ] a', '- [x] a'));
    await b.writeFile('journal/2026-12-15.md', '# 2026-12-15\n');
    s = await b.git.status();
    expect(s.changes).toEqual([
      { path: 'journal/2026-12-14.md', status: 'modified' },
      { path: 'journal/2026-12-15.md', status: 'added' },
    ]);
    const c = (await b.git.commit('Done: a'))!;
    expect(c.short).toBe(c.hash.slice(0, 7));
    expect(c.files).toEqual([
      { path: 'journal/2026-12-14.md', add: 1, del: 1 },
      { path: 'journal/2026-12-15.md', add: 1, del: 0 },
    ]);
    expect((await b.git.status()).ahead).toBe(1);
    expect(await b.git.sync()).toEqual({ ok: true, pulled: 0, pushed: 1 });
    expect((await b.git.status()).ahead).toBe(0);

    const log = await b.git.log(10);
    expect(log.map(x => x.message)).toEqual(['Done: a', 'Initial vault']);
    const diff = await b.git.diff(c.short);
    expect(diff).toContainEqual(['@', 'journal/2026-12-14.md']);
    // The hunk's context already shows `## 最重要的事`, so it is introduced by the heading above that.
    expect(diff).toContainEqual(['@', '# 2026-12-14']);
    expect(diff).toContainEqual(['-', '- [ ] a']);
    expect(diff).toContainEqual(['+', '- [x] a']);
    expect(await b.git.diff('unknown')).toEqual([]);
  });

  it('restores an old commit as a new commit', async () => {
    const b = createMemoryBackend(seed);
    const [first] = await b.git.log(1);
    await b.writeFile('people/leo.md', 'changed\n');
    await b.writeFile('people/mia.md', 'new\n');
    await b.git.commit('edit');
    const r = await b.git.restore(first.hash);
    expect(r.message).toBe(`Restore ${first.short}`);
    expect(b.snapshot()).toEqual(seed);
    expect((await b.git.log(10)).length).toBe(3);
    await expect(b.git.restore('zzz')).rejects.toThrow();
  });

  it('reports external writes and handles remotes', async () => {
    const b = createMemoryBackend(seed, { remote: null });
    const seen: string[][] = [];
    const off = b.onChange(r => seen.push(r));
    b.externalWrite('people/leo.md', 'x');
    b.externalWrite('people/leo.md', null);
    off();
    b.externalWrite('people/mia.md', 'y');
    expect(seen).toEqual([['people/leo.md'], ['people/leo.md']]);
    expect((await b.git.status()).remote).toBeNull();
    expect((await b.git.sync()).ok).toBe(false);
    await b.git.setRemote('https://example.com/j.git');
    expect((await b.git.sync()).ok).toBe(true);
  });

  it('serves bundled avatars and written binaries', async () => {
    const b = createMemoryBackend(seed);
    expect(b.fileUrl('people/avatars/leo.jpg')).toBe('/demo/avatars/leo.jpg');
    await b.writeBinary('people/avatars/new.png', new Uint8Array([137, 80, 78, 71]));
    expect(b.fileUrl('people/avatars/new.png')).toBe('data:image/png;base64,iVBORw==');
    expect(await b.listFiles()).not.toContain('people/avatars/new.png');
  });
});

describe('lineDiff', () => {
  it('keeps common lines and marks changes', () => {
    expect(lineDiff(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual([
      [' ', 'a'],
      ['-', 'b'],
      ['+', 'x'],
      [' ', 'c'],
      ['+', 'd'],
    ]);
  });
});
