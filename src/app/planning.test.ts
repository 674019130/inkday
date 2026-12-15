import { beforeEach, expect, it, vi } from 'vitest';
import { newTask, parseDay, serializeDay } from '../core/day';
import { agenda } from '../core/planning';

vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('./sync', () => ({ scheduleSync: vi.fn() }));
vi.mock('../ui/toast', () => ({ toast: vi.fn() }));
vi.mock('../ui/fx', () => ({ afterPaint: vi.fn() }));
const { S } = await import('./store');
const { ensureDay, carryable, carryOver, moveTomorrow, runUndo, removeTask } = await import('./actions');
const today = '2026-12-15', old = '2026-11-01';
beforeEach(() => {
  vi.useFakeTimers();
  S.today = today;
  S.vault.days = {};
  S.undo = [];
  ensureDay(old).first.push(newTask('old', 1), newTask('done', 2));
  ensureDay('2026-12-14').second.push(newTask('finished yesterday', 2));
  ensureDay(today).notes = 'existing notes';
});

it('keeps older open work and exactly seven calendar days of done items', () => {
  ensureDay('2026-12-09').first.push(newTask('included', 2));
  ensureDay('2026-12-08').first.push(newTask('excluded', 2));
  expect(agenda(S.vault.days, today).map(x => x.t.text)).toEqual(['finished yesterday', 'included', 'old']);
});

it('carries once across gaps and preserves original markdown and subtask state on reload', () => {
  const t = ensureDay(old).first[0];
  t.subs.push(newTask('child'));
  expect(carryable(today).map(x => x.t)).toEqual([t]);
  carryOver(today, t.id);
  carryOver(today, t.id);
  const copy = ensureDay(today).first[0];
  expect(copy.subs[0].id).not.toBe(t.subs[0].id);
  copy.subs[0].st = 2;
  for (const k of [old, today]) S.vault.days[k] = parseDay(serializeDay(ensureDay(k)), k);
  expect(ensureDay(old).first[0]).toMatchObject({ text: 'old', forwarded: today, st: 1, subs: [{ st: 0 }] });
  expect(carryable(today)).toEqual([]);
  expect(agenda(S.vault.days, today).filter(x => x.t.st !== 2)).toHaveLength(1);
});

it('undo restores both sides of a carry', () => {
  const t = ensureDay(old).first[0];
  carryOver(today, t.id);
  runUndo();
  expect(ensureDay(today).first).toEqual([]);
  expect(carryable(today).map(x => x.t)).toEqual([t]);
});

it('moves relative to today and immediate undo preserves order without duplicates', () => {
  const list = ensureDay(old).first;
  const [a,b] = list;
  moveTomorrow(a.id);
  expect(ensureDay('2026-12-16').first).toEqual([a]);
  runUndo();
  expect(ensureDay('2026-12-16').first).toEqual([]);
  removeTask(a.id);
  expect(list).toEqual([b]);
  runUndo();
  expect(list).toEqual([a,b]);
});
