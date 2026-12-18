import { beforeEach, expect, it, vi } from 'vitest';
import { newTask, parseDay, serializeDay } from '../core/day';
import { agenda, filterBoard } from '../core/planning';

vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('./sync', () => ({ scheduleSync: vi.fn() }));
vi.mock('../ui/toast', () => ({ toast: vi.fn() }));
vi.mock('../ui/fx', () => ({ afterPaint: vi.fn() }));
const { S } = await import('./store');
const { ensureDay, carryable, carryOver, moveTomorrow, runUndo, removeTask, setStatus, addProject, updateProject, removeProject } = await import('./actions');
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

it('defaults to all open work plus only today completed items, with optional doneDays window', () => {
  ensureDay(today).first.push(newTask('finished today', 2), newTask('open today', 0));
  ensureDay('2026-12-09').first.push(newTask('included in 7d', 2));
  ensureDay('2026-12-08').first.push(newTask('excluded from 7d', 2));

  expect(agenda(S.vault.days, today).map(x => x.t.text)).toEqual(['finished today', 'open today', 'old']);
  expect(agenda(S.vault.days, today, 6).map(x => x.t.text)).toEqual([
    'finished today',
    'open today',
    'finished yesterday',
    'included in 7d',
    'old',
  ]);
});

it('filters board across time scopes, priority, projects, tags, @people and search queries', () => {
  S.vault.projects = [];
  const zen = addProject('Zen', 'search');
  S.vault.people = [{ id: 'mia', name: 'Mia', aliases: ['米娅'], tags: [], note: '' }];

  ensureDay(today).first.push(
    newTask('调优 Zen 排序 @米娅 #工作', 0),
    newTask('今天已完成的重点 #生活', 2),
  );
  const coffee = newTask('跟 @kenny 去喝咖啡', 1);
  coffee.subs.push(newTask('带上笔记本', 0));
  ensureDay(today).second.push(coffee);
  ensureDay('2026-12-18').first.push(newTask('未来的发布计划 #工作', 0));

  // Default: all open (<= today) + only today's done (excludes yesterday's done and future tasks)
  const def = filterBoard(S.vault, today);
  expect(def.upcoming).toBe(1);
  expect(def.items.map(x => x.t.text)).toEqual([
    '调优 Zen 排序 @米娅 #工作',
    '今天已完成的重点 #生活',
    '跟 @kenny 去喝咖啡',
    'old',
  ]);

  // Facets include project, tags, registered person (via alias), and unregistered @kenny
  expect(def.topics.map(t => t.value)).toEqual(expect.arrayContaining([`proj:${zen!.id}`, 'tag:工作', 'tag:生活']));
  expect(def.people.map(p => p.value)).toEqual(expect.arrayContaining(['mia', '@kenny']));

  // Filter by project
  expect(filterBoard(S.vault, today, { topic: `proj:${zen!.id}` }).items.map(x => x.t.text)).toEqual([
    '调优 Zen 排序 @米娅 #工作',
  ]);

  // Filter by unregistered @kenny + subtask keyword
  expect(filterBoard(S.vault, today, { who: '@kenny', q: '笔记本' }).items.map(x => x.t.text)).toEqual([
    '跟 @kenny 去喝咖啡',
  ]);

  // Filter by registered person Mia matched via alias @米娅
  expect(filterBoard(S.vault, today, { who: 'mia' }).items.map(x => x.t.text)).toEqual([
    '调优 Zen 排序 @米娅 #工作',
  ]);

  // Priority filter + future toggle
  expect(filterBoard(S.vault, today, { onlyFirst: true, future: true }).items.map(x => x.t.text)).toEqual([
    '未来的发布计划 #工作',
    '调优 Zen 排序 @米娅 #工作',
    '今天已完成的重点 #生活',
    'old',
  ]);

  // Time scopes: '7d' brings back yesterday's done; 'older' isolates stale open work (> 7d ago)
  expect(filterBoard(S.vault, today, { time: '7d' }).items.map(x => x.t.text)).toContain('finished yesterday');
  expect(filterBoard(S.vault, today, { time: 'older' }).items.map(x => x.t.text)).toEqual(['old']);
  expect(filterBoard(S.vault, today, { time: 'all' }).items.map(x => x.t.text)).toContain('done');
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

it('syncs parent status with sub-task completion and restores both on undo', () => {
  const parent = newTask('ship release', 0);
  const s1 = newTask('write changelog', 0);
  const s2 = newTask('tag version', 0);
  parent.subs.push(s1, s2);
  ensureDay(today).first.push(parent);

  setStatus(s1.id, 2);
  expect(parent.st).toBe(1);
  runUndo();
  expect(s1.st).toBe(0);
  expect(parent.st).toBe(0);

  setStatus(s1.id, 2);
  setStatus(s2.id, 2);
  expect(parent.st).toBe(2);

  setStatus(s2.id, 0);
  expect(parent.st).toBe(1);
  runUndo();
  expect(s2.st).toBe(2);
  expect(parent.st).toBe(2);

  const single = newTask('solo parent', 0);
  const c1 = newTask('only child', 0);
  single.subs.push(c1);
  ensureDay(today).second.push(single);
  setStatus(c1.id, 2);
  expect(single.st).toBe(2);
  setStatus(c1.id, 0);
  expect(single.st).toBe(0);
});

it('updates and removes projects with full undo restoration', () => {
  S.vault.projects = [];
  const p1 = addProject('Alpha', 'initial');
  const p2 = addProject('Beta', 'second');
  expect(p1).toBeTruthy();
  expect(p2).toBeTruthy();
  S.ui.view = 'project';
  S.ui.proj = p1!.id;

  updateProject(p1!.id, { note: 'refined' });
  expect(S.vault.projects[0].note).toBe('refined');

  removeProject(p1!.id);
  expect(S.vault.projects.map(p => p.id)).toEqual([p2!.id]);
  expect(S.ui.proj).toBe(p2!.id);

  runUndo();
  expect(S.vault.projects.map(p => p.id)).toEqual([p1!.id, p2!.id]);
  expect(S.ui.proj).toBe(p1!.id);

  removeProject(p1!.id);
  removeProject(p2!.id);
  expect(S.vault.projects).toEqual([]);
  expect(S.ui.view).toBe('today');
});

it('completes an earlier unfinished backlog task in place and restores it on undo', () => {
  const [openOld] = carryable(today);
  expect(openOld.t.text).toBe('old');
  setStatus(openOld.t.id, 2);
  expect(carryable(today)).toEqual([]);
  expect(ensureDay(today).first).toEqual([]);
  runUndo();
  expect(carryable(today).map(x => x.t.id)).toEqual([openOld.t.id]);
});
