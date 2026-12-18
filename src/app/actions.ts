import {postpone} from '../core/rhythm';
import { agenda, forward } from '../core/planning';
/* Every user change goes through here: mutate the vault, schedule the file write, record a change for
   the commit message, push an undo step, then let React re-render. */
import { flushSync } from 'react-dom';
import type { Person, Project, SecKey, St, Task, WorkKind } from '../core/model';
import { addDays, fmtMonthDay } from '../core/dates';
import { emptyDay, isEmptyDay, newTaskId, serializeDay } from '../core/day';
import {
  dayPath, personPath, slugId, serializePerson, serializeWorks, serializePlaces, serializeProjects,
  WORKS_PATH, PLACES_PATH, PROJECTS_PATH, IGNORED_PATH, hue,
} from '../core/files';
import { serializeIgnored, writeMention } from '../core/guess';
import type { PastedTask } from '../core/paste';
import { plainText } from '../core/inline';
import { heatStats, lexicon } from '../core/derive';
import { looseMentions } from '../core/people';
import { S, emit, L, locate, MARK, personOf, type View } from './store';
import { scheduleSync } from './sync';
import { toast } from '../ui/toast';
import { $, $$, afterPaint, flip, growIn, leaveTask, ping, reduced, restart, shake } from '../ui/fx';
const emitLeave = (id: string) => {
  if (typeof document === 'undefined') { emit(); return; }
  leaveTask(id, emit);
};

export const lex = () => lexicon(S.vault);
export const plainOf = (t: Task | string) => plainText(typeof t === 'string' ? t : t.text, lex());

/* ---------- persistence ---------- */
export const known = new Set<string>();
const dirty = new Set<string>();
let flushT: ReturnType<typeof setTimeout> | undefined;

export function touch(path: string) {
  dirty.add(path);
  clearTimeout(flushT);
  flushT = setTimeout(() => void flush().catch(() => { /* reported by writePending */ }), 300);
}

function fileFor(path: string): string | null {
  const v = S.vault;
  if (path.startsWith('journal/')) {
    const k = path.slice(8, 18);
    const d = v.days[k];
    if (!d || (isEmptyDay(d) && !known.has(path))) return null;
    return serializeDay(d);
  }
  if (path === WORKS_PATH) return serializeWorks(v.works);
  if (path === PLACES_PATH) return serializePlaces(v.places);
  if (path === PROJECTS_PATH) return serializeProjects(v.projects);
  if (path === IGNORED_PATH) return serializeIgnored(v.ignored ?? []);
  if (path.startsWith('people/')) {
    const p = v.people.find(x => personPath(x.id) === path);
    return p ? serializePerson(p) : null;
  }
  return null;
}

let writing: Promise<void> | undefined;
export async function flush() {
  clearTimeout(flushT);
  if (writing) await writing;
  if (!dirty.size) return;
  writing = writePending().finally(() => { writing = undefined; });
  await writing;
}

async function writePending() {
  let failed = false;
  clearTimeout(flushT);
  const b = S.backend;
  if (!b || !dirty.size) return;
  const paths = [...dirty];
  dirty.clear();
  for (const p of paths) {
    const content = fileFor(p);
    if (content == null) {
      if (known.has(p) && b.removeFile) {
        try {
          await b.removeFile(p);
          known.delete(p);
        } catch (e) {
          failed = true;
          dirty.add(p);
          toast({ type: 'bad', icon: 'warning', title: L('没能保存', 'Could not save'), sub: `${p} · ${String(e)}`, life: 6000 });
        }
      }
      continue;
    }
    try {
      await b.writeFile(p, content);
      known.add(p);
    } catch (e) {
      failed = true;
      dirty.add(p);
      toast({ type: 'bad', icon: 'warning', title: L('没能保存', 'Could not save'), sub: `${p} · ${String(e)}`, life: 6000 });
    }
  }
  if (failed) throw new Error(L('部分改动未能保存，已暂停同步', 'Save failed. Sync paused.'));
}
export const isDirty = (path: string) => dirty.has(path);

/* ---------- changes & undo ---------- */
export function record(path: string, key: string, summary: string) {
  const cs = S.sync.changes;
  const i = cs.findIndex(c => c.key === key);
  if (i >= 0) cs[i] = { path, key, summary };
  else cs.push({ path, key, summary });
  touch(path);
  scheduleSync();
}

export function undoable(label: string, fn: () => void) {
  S.undo.push({ label, fn });
  if (S.undo.length > 100) S.undo.shift();
}
export function runUndo() {
  const u = S.undo.pop();
  if (!u) { shake($('#toolbar')); return; }
  u.fn();
  toast({ type: 'info', icon: 'undo', title: L(`已撤销${u.label}`, `Undid ${u.label.toLowerCase()}`), life: 2400 });
}

/* ---------- days ---------- */
export function ensureDay(k: string) {
  return (S.vault.days[k] ||= emptyDay(k, S.settings.lang));
}

const verbOf = (st: St) => (st === 2 ? L('完成', 'Done') : st === 1 ? L('开始', 'Started') : L('重开', 'Reopened'));

export function setStatus(id: string, st: St, opts: { fromUndo?: boolean; silent?: boolean } = {}) {
  const f = locate(id);
  if (!f) return;
  const t = f.task, old = t.st;
  if (t.forwarded || f.parent?.forwarded || old === st) return;
  const prevParentSt = f.parent?.st;
  const commit = () => {
    t.st = st;
    if (f.parent && !f.parent.forwarded) {
      if (f.parent.subs.every(s => s.st === 2)) f.parent.st = 2;
      else if (f.parent.subs.some(s => s.st > 0)) f.parent.st = 1;
      else if (prevParentSt === 2 && st === 0) f.parent.st = 0;
    }
  };
  const onBoard = S.ui.view === 'board';
  if (onBoard) flip('.board', () => { flushSync(() => { commit(); emit(); }); });
  else { commit(); emit(); }
  const plain = plainOf(t);
  const verb = verbOf(st);
  record(dayPath(f.date), id, `${verb}「${plain}」`);
  const first = S.vault.days[f.date].first;
  const parentJustFinished = Boolean(f.parent && prevParentSt !== 2 && f.parent.st === 2);
  const allFirst = f.sec === 'first' && (!f.parent || parentJustFinished) && first.length > 0 && first.every(x => x.st === 2);
  afterPaint(() => {
    $$(`[data-id="${id}"] > .box`).forEach(b => { b.classList.remove('bursting', 'undo'); if (opts.fromUndo) restart(b, 'undo', 420); else if (st === 2) restart(b, 'bursting', 520); });
    if (parentJustFinished && f.parent) $$(`[data-id="${f.parent.id}"] > .box`).forEach(b => restart(b, 'bursting', 520));
    $$(`.charm[data-tid="${f.parent?.id ?? id}"]`).forEach(c => restart(c, 'swinging'));
    if (allFirst && st === 2 && !opts.fromUndo) {
      const sec = $('.dcard.first');
      if (sec && f.date === S.ui.day) {
        $$('.tasks.first > .task', sec).forEach((e, i) => e.style.setProperty('--k', String(i)));
        restart(sec, 'celebrate', 1900);
      }
      lightDay(f.date);
    } else if (st === 2 && !opts.fromUndo && f.date !== S.ui.day) {
      lightDay(f.date);
    }
  });
  if (opts.fromUndo) return;
  undoable(verb, () => {
    if (f.parent && prevParentSt != null) f.parent.st = prevParentSt;
    setStatus(id, old, { fromUndo: true });
  });
  if (opts.silent || st !== 2) return;
  if (allFirst) {
    const n = heatStats(S.vault, S.today).streak.length;
    toast({
      type: 'sun', icon: 'sun', title: L('最重要的事，都做完了', 'Everything that mattered most is done'),
      sub: f.date === S.today ? L(`连续记录 ${n} 天，${first.length} 件`, `${n} days of journaling, ${first.length} things`) : `${fmtMonthDay(f.date, S.settings.lang)} / ${first.length}`,
      action: f.date !== S.ui.day ? { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } : undefined,
    });
  } else {
    toast({ type: 'ok', icon: 'check-circle', title: `${L('完成', 'Done')} · ${plain}`, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
  }
}

export function toggleShopGroup(ids: string[], st: St) {
  if (!ids.length) return;
  if (ids.length === 1) {
    setStatus(ids[0], st);
    return;
  }
  const snapshots: Array<{ id: string; old: St; parent?: Task; prevParentSt?: St; date: string }> = [];
  for (const id of ids) {
    const f = locate(id);
    if (!f || f.task.forwarded || f.parent?.forwarded || f.task.st === st) continue;
    snapshots.push({ id, old: f.task.st, parent: f.parent, prevParentSt: f.parent?.st, date: f.date });
    f.task.st = st;
    if (f.parent && !f.parent.forwarded) {
      if (f.parent.subs.every(s => s.st === 2)) f.parent.st = 2;
      else if (f.parent.subs.some(s => s.st > 0)) f.parent.st = 1;
      else if (snapshots[snapshots.length - 1].prevParentSt === 2 && st === 0) f.parent.st = 0;
    }
  }
  if (!snapshots.length) return;
  emit();
  const firstFound = locate(snapshots[0].id);
  const plain = firstFound ? plainOf(firstFound.task) : '';
  const verb = verbOf(st);
  const touchedDates = new Set(snapshots.map(x => x.date));
  touchedDates.forEach(d => record(dayPath(d), `shop:${snapshots[0].id}:${d}`, `${verb}「${plain}」`));
  afterPaint(() => {
    snapshots.forEach(({ id, date }) => {
      if (st === 2) {
        $$(`[data-id="${id}"] > .box`).forEach(b => restart(b, 'bursting', 520));
        lightDay(date);
      }
    });
  });
  undoable(verb, () => {
    for (const snap of snapshots) {
      const f = locate(snap.id);
      if (!f) continue;
      f.task.st = snap.old;
      if (snap.parent && snap.prevParentSt != null) snap.parent.st = snap.prevParentSt;
      touch(dayPath(snap.date));
    }
    emit();
  });
  if (st === 2) {
    toast({ type: 'ok', icon: 'check-circle', title: `${L('完成', 'Done')} · ${plain}`, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
  }
}

export function addShopTask(raw: string, format: (s: string, lang: 'zh' | 'en') => string | null) {
  const line = format(raw, S.settings.lang);
  if (!line) return null;
  return addTask(S.today, 'second', line);
}

export function lightDay(k: string) {
  $$(`.week [data-day="${k}"], .hc[data-hk="${k}"]`).forEach(e => restart(e, 'lit', 1700));
}

export function addTask(date: string, sec: SecKey, raw: string, parentId?: string) {
  const d = ensureDay(date);
  const t: Task = { id: newTaskId(), st: 0, text: raw, subs: [] };
  let list: Task[] = d[sec];
  if (parentId) {
    const p = locate(parentId);
    if (p) list = p.task.subs;
  }
  list.push(t);
  S.ui.focus = t.id;
  emit();
  record(dayPath(date), t.id, L(`新增「${plainOf(raw)}」`, `Added “${plainOf(raw)}”`));
  afterPaint(() => $(`#page [data-id="${t.id}"]`)?.classList.add('born'));
  undoable(L('新增', 'Add'), () => {
    const i = list.indexOf(t);
    if (i >= 0) list.splice(i, 1);
    emit();
    touch(dayPath(date));
  });
  adoptMentions([date]);
  return t;
}

/** Several new tasks at once, such as a pasted list. One undo step takes them all back. */
export function addTasks(date: string, sec: SecKey, items: PastedTask[], parentId?: string) {
  const d = ensureDay(date);
  const top = (parentId && locate(parentId)?.task.subs) || d[sec];
  const added: [Task[], Task][] = [];
  let last: Task | undefined;
  for (const it of items) {
    const t: Task = { id: newTaskId(), st: it.st, text: it.text, subs: [] };
    const list = it.sub && last && !parentId ? last.subs : top;
    if (list !== top && it.st > 0 && last!.st === 0) last!.st = 1;
    list.push(t);
    added.push([list, t]);
    if (list === top) last = t;
  }
  if (!added.length) return;
  S.ui.focus = added[added.length - 1][1].id;
  emit();
  const first = plainOf(added[0][1]);
  record(dayPath(date), added[0][1].id, added.length > 1
    ? L(`新增「${first}」等 ${added.length} 件`, `Added “${first}” and ${added.length - 1} more`)
    : L(`新增「${first}」`, `Added “${first}”`));
  afterPaint(() => added.forEach(([, t]) => $(`#page [data-id="${t.id}"]`)?.classList.add('born')));
  undoable(L('粘贴', 'Paste'), () => {
    for (const [list, t] of added.reverse()) {
      const i = list.indexOf(t);
      if (i >= 0) list.splice(i, 1);
    }
    emit();
    touch(dayPath(date));
  });
  adoptMentions([date]);
}

export function editTask(id: string, raw: string) {
  const f = locate(id);
  if (!f || f.task.text === raw) return;
  const before = f.task.text;
  f.task.text = raw;
  emit();
  record(dayPath(f.date), id + ':text', L(`修改「${plainOf(raw)}」`, `Edited “${plainOf(raw)}”`));
  undoable(L('修改', 'Edit'), () => {
    const g = locate(id);
    if (!g) return;
    g.task.text = before;
    emit();
    touch(dayPath(g.date));
  });
  adoptMentions([f.date]);
}

export function removeTask(id: string) {
  const f = locate(id);
  if (!f) return;
  const { list, task: t, date } = f;
  const idx = list.indexOf(t);
  const plain = plainOf(t);
  list.splice(idx, 1);
  if (S.ui.focus === id) S.ui.focus = null;
  emitLeave(id);
  record(dayPath(date), id, L(`删除「${plain}」`, `Deleted “${plain}”`));
  undoable(L('删除', 'Delete'), () => {
    list.splice(Math.min(idx, list.length), 0, t);
    emit();
    touch(dayPath(date));
    afterPaint(() => growIn(id));
  });
  toast({ type: 'bad', icon: 'trash', title: L('已删除', 'Deleted'), sub: plain, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
}

export function moveTaskSec(id: string, targetSec?: SecKey) {
  const f = locate(id);
  if (!f || f.parent || f.task.forwarded) return;
  const { date, sec: fromSec, list: fromList, task: t } = f;
  const toSec: SecKey = targetSec ?? (fromSec === 'first' ? 'second' : 'first');
  if (toSec === fromSec) return;
  const fromIdx = fromList.indexOf(t);
  const toList = ensureDay(date)[toSec];
  const run = () => {
    fromList.splice(fromIdx, 1);
    toList.push(t);
    S.ui.focus = t.id;
  };
  if (typeof document !== 'undefined' && S.ui.view === 'today') {
    flip('#page', () => { flushSync(() => { run(); emit(); }); });
  } else {
    run();
    emit();
  }
  const label = toSec === 'first' ? L('设为重点', 'Make priority') : L('移到次要', 'Move to secondary');
  record(dayPath(date), id + ':sec', `${label}「${plainOf(t)}」`);
  undoable(label, () => {
    const i = toList.indexOf(t);
    if (i >= 0) toList.splice(i, 1);
    fromList.splice(Math.min(fromIdx, fromList.length), 0, t);
    S.ui.focus = t.id;
    emit();
    touch(dayPath(date));
  });
}

export function reorderTask(dragId: string, targetId: string, pos: 'before' | 'after') {
  if (dragId === targetId) return;
  const src = locate(dragId);
  const dst = locate(targetId);
  if (!src || !dst || src.parent || dst.parent || src.date !== dst.date || src.task.forwarded) return;
  const { date, list: fromList, task: t } = src;
  const fromIdx = fromList.indexOf(t);
  const toList = dst.list;
  const currentDstIdx = toList.indexOf(dst.task);
  if (fromList === toList) {
    const noopBefore = pos === 'before' && fromIdx === currentDstIdx - 1;
    const noopAfter = pos === 'after' && fromIdx === currentDstIdx + 1;
    if (noopBefore || noopAfter) return;
  }
  const run = () => {
    fromList.splice(fromIdx, 1);
    const targetIdx = toList.indexOf(dst.task);
    const insertAt = targetIdx < 0 ? toList.length : pos === 'before' ? targetIdx : targetIdx + 1;
    toList.splice(insertAt, 0, t);
    S.ui.focus = t.id;
  };
  if (typeof document !== 'undefined' && S.ui.view === 'today') {
    flip('#page', () => { flushSync(() => { run(); emit(); }); });
  } else {
    run();
    emit();
  }
  record(dayPath(date), dragId + ':ord', L(`调整「${plainOf(t)}」顺序`, `Reordered “${plainOf(t)}”`));
  undoable(L('排序', 'Reorder'), () => {
    const i = toList.indexOf(t);
    if (i >= 0) toList.splice(i, 1);
    fromList.splice(Math.min(fromIdx, fromList.length), 0, t);
    S.ui.focus = t.id;
    emit();
    touch(dayPath(date));
  });
}

export function stepTaskOrder(id: string, dir: -1 | 1) {
  const f = locate(id);
  if (!f || f.task.forwarded) return;
  if (f.parent) {
    const subs = f.parent.subs;
    const i = subs.indexOf(f.task);
    const j = i + dir;
    if (j < 0 || j >= subs.length) { if (typeof document !== 'undefined') shake($(`[data-id="${id}"]`)); return; }
    subs.splice(i, 1);
    subs.splice(j, 0, f.task);
    S.ui.focus = id;
    emit();
    record(dayPath(f.date), id + ':ord', L(`调整「${plainOf(f.task)}」顺序`, `Reordered “${plainOf(f.task)}”`));
    undoable(L('排序', 'Reorder'), () => {
      const cur = subs.indexOf(f.task);
      if (cur >= 0) subs.splice(cur, 1);
      subs.splice(Math.min(i, subs.length), 0, f.task);
      S.ui.focus = id;
      emit();
      touch(dayPath(f.date));
    });
    return;
  }
  const d = ensureDay(f.date);
  const list = d[f.sec];
  const i = list.indexOf(f.task);
  const j = i + dir;
  if (j >= 0 && j < list.length) {
    reorderTask(id, list[j].id, dir < 0 ? 'before' : 'after');
  } else if (dir < 0 && f.sec === 'second') {
    moveTaskSec(id, 'first');
  } else if (dir > 0 && f.sec === 'first') {
    const fromIdx = d.first.indexOf(f.task);
    const run = () => {
      d.first.splice(fromIdx, 1);
      d.second.unshift(f.task);
      S.ui.focus = id;
    };
    if (typeof document !== 'undefined' && S.ui.view === 'today') flip('#page', () => { flushSync(() => { run(); emit(); }); });
    else { run(); emit(); }
    record(dayPath(f.date), id + ':sec', L(`移到次要「${plainOf(f.task)}」`, `Moved “${plainOf(f.task)}” to secondary`));
    undoable(L('移到次要', 'Move to secondary'), () => {
      const k = d.second.indexOf(f.task);
      if (k >= 0) d.second.splice(k, 1);
      d.first.splice(Math.min(fromIdx, d.first.length), 0, f.task);
      S.ui.focus = id;
      emit();
      touch(dayPath(f.date));
    });
  } else if (typeof document !== 'undefined') {
    shake($(`[data-id="${id}"]`));
  }
}

export function moveTomorrow(id: string) {
  moveToDay(id, addDays(S.today, 1));
}

export function moveToDay(id: string, nk: string) {
  const f = locate(id);
  if (!f || f.parent) return;
  const { list, task: t, sec, date } = f;
  const idx = list.indexOf(t);
  if (date === nk || t.forwarded) return;
  const plain = plainOf(t);
  list.splice(idx, 1);
  if (S.ui.focus === id) S.ui.focus = null;
  const previous = t.plan;
  postpone(t,date,nk);
  ensureDay(nk)[sec].unshift(t);
  emitLeave(id);
  record(dayPath(date), id, L(`移动「${plain}」`, `Moved “${plain}”`));
  touch(dayPath(nk));
  undoable(L('移动', 'Move'), () => {
    t.plan=previous;
    const nl = ensureDay(nk)[sec];
    const i = nl.indexOf(t);
    if (i >= 0) nl.splice(i, 1);
    list.splice(Math.min(idx, list.length), 0, t);
    emit();
    touch(dayPath(date)); touch(dayPath(nk));
    afterPaint(() => growIn(id));
  });
  toast({ type: 'info', icon: 'forward', title: L(`移到${fmtMonthDay(nk, 'zh')}`, `Moved to ${fmtMonthDay(nk, 'en')}`), sub: plain, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
}

export function carryable(date: string) {
  return agenda(S.vault.days, date).filter(x => x.k < date && x.t.st !== 2);
}

export function carryOver(date: string, id: string) {
  const source = carryable(date).find(x => x.t.id === id);
  if (!source) return;
  const { t, sec, k } = source;
  const list = ensureDay(date)[sec];
  S.ui.focus = null;
  const copy = forward(t, date);
  postpone(copy,k,date);
  list.push(copy);
  emit();
  touch(dayPath(k));
  record(dayPath(date), copy.id, L('带过来', 'Carried over'));
  afterPaint(() => $(`#page [data-id="${copy.id}"]`)?.classList.add('born'));
  undoable(L('带过来', 'Carry over'), () => {
    const i = list.indexOf(copy);
    if (i < 0) return;
    list.splice(i, 1);
    delete t.forwarded;
    emit();
    touch(dayPath(k));
    touch(dayPath(date));
  });
  toast({ type: 'info', icon: 'forward', title: L('已带到今天', 'Brought to today'), sub: plainOf(t), action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
}

export function setNotes(date: string, md: string) {
  const d = ensureDay(date);
  if (d.notes === md) return;
  d.notes = md;
  emit();
  record(dayPath(date), 'notes:' + date, L(`随记 ${date.slice(5)}`, `Notes ${date.slice(5)}`));
}

/* ---------- people ---------- */
function makePerson(name: string): Person {
  const ids = new Set(S.vault.people.map(p => p.id));
  let id = slugId(name), n = 2;
  while (ids.has(id)) id = `${slugId(name)}-${n++}`;
  const p: Person = { id, name, aliases: [], tags: [], note: '' };
  S.vault.people.push(p);
  record(personPath(id), 'person:' + id, L(`新联系人 ${name}`, `New contact ${name}`));
  return p;
}
function dropPeople(made: Person[]) {
  for (const p of made) {
    const i = S.vault.people.indexOf(p);
    if (i >= 0) S.vault.people.splice(i, 1);
    if (S.ui.person === p.id) S.ui.person = S.vault.people[0]?.id ?? null;
    touch(personPath(p.id));
  }
}
export function addPerson(name: string): Person {
  const prevSel = S.ui.person;
  const p = makePerson(name);
  emit();
  undoable(L('新建联系人', 'Add contact'), () => {
    dropPeople([p]);
    if (prevSel && S.vault.people.some(x => x.id === prevSel)) S.ui.person = prevSel;
    emit();
  });
  return p;
}

/** Every `@name` in these days (all days when omitted) gets a contact file, so the People page,
    Records, the Board and summaries count the same people. Near matches ("zhou" next to "zhou lin")
    wait for the user; see `matchPerson`. */
export function adoptMentions(days?: string[]): Person[] {
  if (!S.ready) return [];
  const loose = looseMentions(S.vault, lex(), days).filter(x => !x.near);
  if (!loose.length) return [];
  const made = loose.map(x => makePerson(x.name));
  emit();
  undoable(L('自动建档', 'Add contacts'), () => {
    dropPeople(made);
    emit();
  });
  const names = made.map(p => p.name).join(L('、', ', '));
  toast({
    type: 'ok',
    icon: 'user-check',
    title: L(`已建档 · ${names}`, `New contact${made.length > 1 ? 's' : ''} · ${names}`),
    sub: L('日记里 @ 到的人会自动成为联系人', 'People you @mention become contacts'),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
    life: 4200,
  });
  return made;
}

/** The user says `@name` is someone they already have: keep the text, remember the spelling. */
export function linkMention(name: string, personId: string) {
  const p = S.vault.people.find(x => x.id === personId);
  if (!p || [p.name, ...p.aliases].some(n => n.toLowerCase() === name.toLowerCase())) return;
  updatePerson(p.id, { aliases: [...p.aliases, name] });
  toast({ type: 'ok', icon: 'user-check', title: L(`@${name} 就是 ${p.name}`, `@${name} is ${p.name}`), sub: L(`已记为 ${p.name} 的别名`, `Saved as another name for ${p.name}`), action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo }, life: 3200 });
}
export function updatePerson(id: string, patch: Partial<Person>) {
  const p = S.vault.people.find(x => x.id === id);
  if (!p) return;
  const before: Person = { ...p, aliases: [...p.aliases], tags: [...p.tags] };
  Object.assign(p, patch);
  emit();
  record(personPath(id), 'person:' + id, L(`更新 ${p.name}`, `Updated ${p.name}`));
  undoable(L('修改联系人', 'Edit contact'), () => {
    const cur = S.vault.people.find(x => x.id === id);
    if (!cur) return;
    cur.name = before.name;
    cur.aliases = [...before.aliases];
    cur.org = before.org;
    cur.birthday = before.birthday;
    cur.tags = [...before.tags];
    cur.note = before.note;
    cur.avatar = before.avatar;
    emit();
    touch(personPath(id));
  });
}
export function removePerson(id: string) {
  const idx = S.vault.people.findIndex(x => x.id === id);
  if (idx < 0) return;
  const v = S.vault;
  const adoptable = () => looseMentions(v, lex()).filter(x => !x.near).map(x => x.name);
  const before = new Set(adoptable().map(n => n.toLowerCase()));
  const [p] = v.people.splice(idx, 1);
  if (S.ui.person === id || !S.ui.person) {
    S.ui.person = (v.people[idx] ?? v.people[idx - 1])?.id ?? null;
  }
  /* Its mentions stay in the journal. Without this, the next save would make the contact again. */
  const prevIgnored = v.ignored;
  const freed = adoptable().filter(n => !before.has(n.toLowerCase()));
  if (freed.length) {
    v.ignored = [...(v.ignored ?? []), ...freed];
    record(IGNORED_PATH, 'ignored+' + id, L(`不再自动建档「${p.name}」`, `Stopped auto-adding “${p.name}”`));
  }
  emit();
  record(personPath(id), 'person-' + id, L(`删除联系人 ${p.name}`, `Removed contact ${p.name}`));
  undoable(L('删除联系人', 'Delete contact'), () => {
    v.people.splice(Math.min(idx, v.people.length), 0, p);
    S.ui.person = p.id;
    if (freed.length) {
      v.ignored = prevIgnored;
      touch(IGNORED_PATH);
    }
    emit();
    touch(personPath(p.id));
  });
  toast({
    type: 'info',
    icon: 'trash',
    title: L(`已删除联系人 · ${p.name}`, `Deleted contact · ${p.name}`),
    sub: L('日记里的文字不会变', 'Journal lines stay untouched'),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
}
export async function setAvatar(id: string, file: File) {
  const p = S.vault.people.find(x => x.id === id);
  const b = S.backend;
  if (!p || !b || !file.type.startsWith('image/')) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.src = url;
  await img.decode();
  const s = Math.min(img.width, img.height), c = document.createElement('canvas');
  c.width = c.height = 256;
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
  URL.revokeObjectURL(url);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.86));
  if (!blob) return;
  const rel = `avatars/${id}.jpg`;
  await b.writeBinary(`people/${rel}`, new Uint8Array(await blob.arrayBuffer()));
  avatarBust.set(id, Date.now());
  updatePerson(id, { avatar: rel });
  toast({ type: 'ok', icon: 'image', title: L(`已更新 ${p.name} 的头像`, `Updated ${p.name}'s photo`), sub: `people/${rel} · 256×256`, life: 2600 });
}
const avatarBust = new Map<string, number>();
export function avatarUrl(p: Person | undefined): string | null {
  if (!p?.avatar || !S.backend) return null;
  const u = S.backend.fileUrl(`people/${p.avatar}`);
  const v = avatarBust.get(p.id);
  return v ? `${u}${u.includes('?') ? '&' : '?'}v=${v}` : u;
}

/* ---------- lists & projects ---------- */
export function setWorkSt(title: string, st: St, fallbackKind: WorkKind = 'book') {
  let w = S.vault.works.find(x => x.title === title);
  const created = !w;
  if (!w) {
    w = { title, kind: fallbackKind, st };
    S.vault.works.push(w);
  } else {
    if (w.st === st) return;
  }
  const old = w.st;
  const work = w;
  work.st = st;
  emit();
  record(WORKS_PATH, 'work:' + title, `《${title}》${verbOf(st)}`);
  undoable(verbOf(st), () => {
    if (created) {
      const i = S.vault.works.indexOf(work);
      if (i >= 0) S.vault.works.splice(i, 1);
    } else {
      work.st = old;
    }
    emit();
    touch(WORKS_PATH);
  });
}
export function addWork(title: string, kind: WorkKind) {
  const cleanTitle = title.trim();
  if (!cleanTitle || S.vault.works.some(w => w.title === cleanTitle)) return;
  const item = { title: cleanTitle, kind, st: 0 as St };
  S.vault.works.push(item);
  emit();
  record(WORKS_PATH, 'work+' + cleanTitle, L(`加入《${cleanTitle}》`, `Added “${cleanTitle}”`));
  undoable(L('加入作品', 'Add work'), () => {
    const i = S.vault.works.indexOf(item);
    if (i >= 0) S.vault.works.splice(i, 1);
    emit();
    touch(WORKS_PATH);
  });
}
export function removeWork(title: string) {
  const idx = S.vault.works.findIndex(w => w.title === title);
  if (idx < 0) return;
  const [item] = S.vault.works.splice(idx, 1);
  emit();
  record(WORKS_PATH, 'work-' + title, L(`移除《${title}》`, `Removed “${title}”`));
  undoable(L('移除作品', 'Remove work'), () => {
    S.vault.works.splice(Math.min(idx, S.vault.works.length), 0, item);
    emit();
    touch(WORKS_PATH);
  });
  toast({
    type: 'info',
    icon: 'trash',
    title: L(`已从清单移除 · 《${title}》`, `Removed · “${title}”`),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
}
export function addPlace(raw: string) {
  const name = raw.trim();
  if (!name || S.vault.places.some(p => p.name.toLowerCase() === name.toLowerCase())) return null;
  const item = { name, st: 0 as St };
  S.vault.places.push(item);
  emit();
  record(PLACES_PATH, 'place+' + name, L(`加入地点 ${name}`, `Added place ${name}`));
  undoable(L('加入地点', 'Add place'), () => {
    const i = S.vault.places.indexOf(item);
    if (i >= 0) S.vault.places.splice(i, 1);
    emit();
    touch(PLACES_PATH);
  });
  return item;
}
export function setPlaceSt(name: string, st: St) {
  let p = S.vault.places.find(x => x.name === name);
  const created = !p;
  if (!p) { p = { name, st: 0 }; S.vault.places.push(p); }
  const old = p.st, place = p;
  if (!created && old === st) return;
  place.st = st;
  emit();
  record(PLACES_PATH, 'place:' + name, `${name} ${st === 2 ? L('去过', 'visited') : L('想去', 'to visit')}`);
  undoable(L('修改', 'Edit'), () => {
    if (created) {
      const i = S.vault.places.indexOf(place);
      if (i >= 0) S.vault.places.splice(i, 1);
    } else {
      place.st = old;
    }
    emit();
    touch(PLACES_PATH);
  });
}
export function removePlace(name: string) {
  const idx = S.vault.places.findIndex(p => p.name === name);
  if (idx < 0) return;
  const [item] = S.vault.places.splice(idx, 1);
  emit();
  record(PLACES_PATH, 'place-' + name, L(`移除地点 ${name}`, `Removed place ${name}`));
  undoable(L('移除地点', 'Remove place'), () => {
    S.vault.places.splice(Math.min(idx, S.vault.places.length), 0, item);
    emit();
    touch(PLACES_PATH);
  });
  toast({
    type: 'info',
    icon: 'trash',
    title: L(`已移除地点 · ${name}`, `Removed place · ${name}`),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
}
export function addProject(name: string, note = '') {
  const n = name.trim();
  if (!n || S.vault.projects.some(p => p.name.toLowerCase() === n.toLowerCase())) return null;
  const p = { id: slugId(n), name: n, aliases: [], note, h: hue(n) };
  const prevProj = S.ui.proj;
  const prevView = S.ui.view;
  S.vault.projects.push(p);
  emit();
  record(PROJECTS_PATH, 'proj+' + n, L(`新项目 ${n}`, `New project ${n}`));
  undoable(L('新建项目', 'Add project'), () => {
    const i = S.vault.projects.indexOf(p);
    if (i >= 0) S.vault.projects.splice(i, 1);
    if (S.ui.proj === p.id) S.ui.proj = prevProj || (S.vault.projects[0]?.id ?? '');
    if (!S.vault.projects.length && S.ui.view === 'project') S.ui.view = prevView === 'project' ? 'today' : prevView;
    emit();
    touch(PROJECTS_PATH);
  });
  return p;
}
export function updateProject(id: string, patch: Partial<Project>) {
  const p = S.vault.projects.find(x => x.id === id);
  if (!p) return;
  const before: Project = { ...p, aliases: [...p.aliases] };
  Object.assign(p, patch);
  if (patch.name) p.h = hue(p.name);
  emit();
  record(PROJECTS_PATH, 'proj:' + id, L(`更新项目 ${p.name}`, `Updated project ${p.name}`));
  undoable(L('修改项目', 'Edit project'), () => {
    const cur = S.vault.projects.find(x => x.id === id);
    if (!cur) return;
    cur.name = before.name;
    cur.aliases = [...before.aliases];
    cur.note = before.note;
    cur.h = before.h;
    emit();
    touch(PROJECTS_PATH);
  });
}
export function removeProject(id: string) {
  const idx = S.vault.projects.findIndex(x => x.id === id);
  if (idx < 0) return;
  const [p] = S.vault.projects.splice(idx, 1);
  if (S.ui.proj === id) S.ui.proj = S.vault.projects[0]?.id ?? '';
  if (!S.vault.projects.length && S.ui.view === 'project') S.ui.view = 'today';
  emit();
  record(PROJECTS_PATH, 'proj-' + id, L(`移除项目 ${p.name}`, `Removed project ${p.name}`));
  undoable(L('移除项目', 'Remove project'), () => {
    S.vault.projects.splice(Math.min(idx, S.vault.projects.length), 0, p);
    S.ui.proj = p.id;
    emit();
    touch(PROJECTS_PATH);
  });
  toast({ type: 'info', icon: 'trash', title: L(`已移除项目 · ${p.name}`, `Removed project · ${p.name}`), sub: L('日记里的文字不会变', 'Journal lines stay untouched'), action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
}

/* ---------- recognizer suggestions ---------- */
/** Writes a confirmed person guess into the task as `@name`. A name with a space only reads as one
    mention when it is registered, so such a name also becomes a contact. */
export function confirmGuess(id: string, at: number, name: string) {
  const f = locate(id);
  const next = f && writeMention(f.task.text, at, name);
  if (!next) return;
  const made = !personOf(name) && makePerson(name);
  editTask(id, next);
  const edit = S.undo.at(-1);
  if (made && edit) S.undo[S.undo.length - 1] = { label: edit.label, fn: () => { dropPeople([made]); edit.fn(); } };
  toast({ type: 'ok', icon: 'user-check', title: made ? L(`已标为人物并建档 @${name}`, `Marked @${name} as a person and added the contact`) : L(`已标为人物 @${name}`, `Marked @${name} as a person`), life: 2200 });
}

export function ignoreGuess(name: string) {
  const v = S.vault;
  if ((v.ignored ?? []).some(n => n.toLowerCase() === name.toLowerCase())) return;
  v.ignored = [...(v.ignored ?? []), name];
  emit();
  record(IGNORED_PATH, 'ignored+' + name, L(`不再提示「${name}」`, `Stopped suggesting “${name}”`));
  undoable(L('忽略建议', 'Ignore suggestion'), () => {
    v.ignored = (v.ignored ?? []).filter(n => n !== name);
    emit();
    touch(IGNORED_PATH);
  });
  toast({
    type: 'info',
    icon: 'user',
    title: L(`不再把「${name}」当作人名提示`, `“${name}” won't be suggested again`),
    sub: '.inkday/ignored.md',
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
    life: 4200,
  });
}

/* ---------- navigation ---------- */
export function go(view: View, opts: { day?: string; force?: boolean; proj?: string; person?: string } = {}) {
  const ui = S.ui;
  const same = ui.view === view && (!opts.day || opts.day === ui.day) && (!opts.proj || opts.proj === ui.proj) && (!opts.person || opts.person === ui.person);
  let dir = 0;
  if (opts.day) { dir = opts.day > ui.day ? 1 : opts.day < ui.day ? -1 : 0; ui.day = opts.day; }
  if (opts.proj) ui.proj = opts.proj;
  if (opts.person) ui.person = opts.person;
  if (same && !opts.force) return;
  ui.view = view;
  ui.focus = null;
  ui.editing = null;
  ui.adding = null;
  ui.addingSub = null;
  ui.dayPicker = false;
  if (view === 'lists') ui.jump = '';
  ui.dir = view === 'today' && opts.day ? dir : 0;
  ui.nav++;
  emit();
}
export const stepDay = (n: number) => go('today', { day: addDays(S.ui.day, n) });
export function jumpList(id: string) {
  const scroll = (smooth: boolean) => {
    if (typeof document === 'undefined') return;
    const sc = document.getElementById('scroller');
    const el = document.getElementById(id);
    if (sc && el) {
      const top = id === 'l-works' ? 0 : Math.max(0, el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 68);
      sc.scrollTo({ top, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    }
    if (id.startsWith('tag:')) ping(el);
  };
  if (S.ui.view === 'lists') {
    S.ui.jump = id;
    emit();
    afterPaint(() => scroll(true));
  } else {
    go('lists');
    S.ui.jump = id;
    emit();
    afterPaint(() => scroll(false));
  }
}
export function openPerson(n: string) {
  const p = personOf(n);
  if (p) go('people', { person: p.id, force: true });
}
export function toggleHeat(force?: boolean) {
  if (S.ui.view !== 'today') { S.ui.heat = true; go('today', { day: S.today, force: true }); return; }
  const on = force ?? !S.ui.heat;
  if (on === S.ui.heat) return;
  S.ui.heat = on;
  emit();
}
export function setFocus(id: string | null, scroll = true) {
  S.ui.focus = id;
  emit();
  if (id && scroll) afterPaint(() => $(`#page [data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
export function moveFocus(n: number) {
  const fs = $$('#page .task[data-id]:not(.add-input), #page .sub[data-id]:not(.is-editing), #page .card');
  if (!fs.length) return;
  const i = fs.findIndex(e => e.dataset.id === S.ui.focus);
  const j = i < 0 ? (n > 0 ? 0 : fs.length - 1) : Math.min(fs.length - 1, Math.max(0, i + n));
  if (j === i) shake(fs[i]);
  setFocus(fs[j].dataset.id || null);
}

export const MARKS = MARK;
