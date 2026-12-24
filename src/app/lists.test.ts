import { expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../backend/memory';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('../ui/toast', () => ({ toast: () => ({ update: vi.fn() }) }));
const { S } = await import('./store');
const { openVault } = await import('./boot');
const { addPlace, addWork, flush } = await import('./actions');

it('list edits keep hand-written headings and unknown sections', async () => {
  S.settings.mode = 2;
  await openVault(createMemoryBackend({
    'lists/places.md': '# 想去的地方\n\n- [ ] 良渚博物院\n',
    'lists/works.md': '## 书\n- [ ] 置身事内\n\n## 播客\n- 随机波动\n',
  }, { remote: null }), 'test');
  addPlace('西溪湿地');
  addWork('长安的荔枝', 'book');
  await flush();
  const b = S.backend!;
  expect(await b.readFile('lists/places.md')).toContain('# 想去的地方');
  expect(await b.readFile('lists/works.md')).toContain('## 播客\n- 随机波动');
});
