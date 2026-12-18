import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { newTask, parseDay, serializeDay } from '../core/day';
import { parseMd, toMd } from '../ui/editor/markdown';
import { createMemoryBackend } from '../backend/memory';

vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('./sync', () => ({ scheduleSync: vi.fn() }));
vi.mock('../ui/toast', () => ({ toast: vi.fn() }));
const { S } = await import('./store');
const { ensureDay } = await import('./actions');
const { generate } = await import('./rhythm');
const { attach, attachment } = await import('../ui/editor/attachment');
beforeEach(() => {
  vi.useFakeTimers();
  S.today = '2026-12-18';
  S.vault.days = {};
  S.backend = createMemoryBackend({});
});
afterEach(() => {
  vi.useRealTimers();
});
it('rolls a completed series over once, resets subtasks and stops on removal', () => {
  const date = '2026-12-17';
  const previous = newTask('read', 2);
  previous.subs.push(newTask('chapter', 2));
  previous.plan = { repeat: 'day', anchor: date, series: 'abc', alarm: '08:10' };
  ensureDay(date).first.push(previous);
  generate();
  generate();
  const current = ensureDay(S.today);
  expect(current.first).toHaveLength(1);
  const saved = parseDay(serializeDay(current), S.today);
  expect(saved.first[0]).toMatchObject({
    text: 'read',
    st: 0,
    plan: { alarm: '08:10', repeat: 'day' },
    subs: [{ text: 'chapter', st: 0 }],
  });
  expect(previous.plan?.repeat).toBeUndefined();
  current.first = [];
  generate();
  expect(current.first).toHaveLength(0);
});
it('inserts image and document links and stores the original bytes', async () => {
  let state = EditorState.create({ doc: parseMd('') });
  const view = {
    get state() {
      return state;
    },
    dispatch(tr: typeof state.tr) {
      state = state.apply(tr);
    },
    focus() {},
  } as EditorView;
  const file = (name: string) => new File(['abc'], name);
  await attach(view, [file('example.png'), file('memo.pdf')]);
  const md = toMd(state.doc);
  expect(md).toContain('[example.png](../attachments/');
  expect(md).toContain('[memo.pdf](../attachments/');
  expect(toMd(parseMd(md))).toBe(md);
  for (const m of md.matchAll(/\(([^)]+)\)/g)) {
    const path = attachment(m[1]);
    expect(path).toBeTruthy();
    expect(S.backend!.fileUrl(path!)).toContain('base64,YWJj');
  }
  expect(attachment('../attachments/../../other')).toBeNull();
});
