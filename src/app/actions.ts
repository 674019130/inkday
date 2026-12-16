import { agenda, forward } from '../core/planning';
/* Every user change goes through here: mutate the vault, schedule the file write, record a change for
   the commit message, push an undo step, then let React re-render. */
import { flushSync } from 'react-dom';
import type { Person, SecKey, St, Task, WorkKind } from '../core/model';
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
import { S, emit, L, locate, MARK, personOf, type View } from './store';
import { scheduleSync } from './sync';
import { toast } from '../ui/toast';
import { $, $$, afterPaint, flip, growIn, restart, shake } from '../ui/fx';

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
    if (content == null) continue;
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
  const commit = () => {
    t.st = st;
    if (f.parent && f.parent.st === 0 && st > 0) f.parent.st = 1;
  };
  const onBoard = S.ui.view === 'board';
  if (onBoard) flip('.board', () => { flushSync(() => { commit(); emit(); }); });
  else { commit(); emit(); }
  const plain = plainOf(t);
  const verb = verbOf(st);
  record(dayPath(f.date), id, `${verb}「${plain}」`);
  const first = S.vault.days[f.date].first;
  const allFirst = f.sec === 'first' && !f.parent && first.length > 0 && first.every(x => x.st === 2);
  afterPaint(() => {
    $$(`[data-id="${id}"] > .box`).forEach(b => { b.classList.remove('pop', 'undo'); if (opts.fromUndo) restart(b, 'undo'); else if (st === 2) restart(b, 'pop'); });
    $$(`.charm[data-tid="${id}"]`).forEach(c => restart(c, 'swinging'));
    if (allFirst && st === 2 && !opts.fromUndo) {
      const sec = $('.dcard.first');
      if (sec && f.date === S.ui.day) {
        $$('.tasks.first > .task', sec).forEach((e, i) => e.style.setProperty('--k', String(i)));
        restart(sec, 'celebrate', 1900);
      }
      lightDay(f.date);
    }
  });
  if (opts.fromUndo) return;
  undoable(verb, () => setStatus(id, old, { fromUndo: true }));
  if (opts.silent || st !== 2) return;
  if (allFirst) {
    const n = heatStats(S.vault, S.today).streak.length;
    toast({
      type: 'sun', icon: 'sun', title: L('最重要的事，都做完了', 'Everything that mattered most is done'),
      sub: f.date === S.today ? L(`连续记录 ${n} 天，${first.length} 件`, `${n} days of journaling, ${first.length} things`) : `${fmtMonthDay(f.date, S.settings.lang)} / ${first.length}`,
    });
  } else {
    toast({ type: 'ok', icon: 'check-circle', title: `${L('完成', 'Done')} · ${plain}`, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
  }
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
}

export function removeTask(id: string) {
  const f = locate(id);
  if (!f) return;
  const { list, task: t, date } = f;
  const idx = list.indexOf(t);
  const plain = plainOf(t);
  list.splice(idx, 1);
  if (S.ui.focus === id) S.ui.focus = null;
  emit();
  record(dayPath(date), id, L(`删除「${plain}」`, `Deleted “${plain}”`));
  undoable(L('删除', 'Delete'), () => {
    list.splice(Math.min(idx, list.length), 0, t);
    emit();
    touch(dayPath(date));
    afterPaint(() => growIn(id));
  });
  toast({ type: 'bad', icon: 'trash', title: L('已删除', 'Deleted'), sub: plain, action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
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
  ensureDay(nk)[sec].unshift(t);
  emit();
  record(dayPath(date), id, L(`移动「${plain}」`, `Moved “${plain}”`));
  touch(dayPath(nk));
  undoable(L('移动', 'Move'), () => {
    const nl = ensureDay(nk)[sec];
    const i = nl.indexOf(t);
    if (i >= 0) nl.splice(i, 1);
    list.splice(Math.min(idx, list.length), 0, t);
    emit();
    touch(dayPath(date)); touch(dayPath(nk));
    afterPaint(() => growIn(id, 'from-tomorrow'));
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
  list.push(copy);
  emit();
  touch(dayPath(k));
  record(dayPath(date), copy.id, L('带过来', 'Carried over'));
  undoable(L('带过来', 'Carry over'), () => {
    const i = list.indexOf(copy);
    if (i < 0) return;
    list.splice(i, 1);
    delete t.forwarded;
    emit();
    touch(dayPath(k));
    touch(dayPath(date));
  });
}

export function setNotes(date: string, md: string) {
  const d = ensureDay(date);
  if (d.notes === md) return;
  d.notes = md;
  emit();
  record(dayPath(date), 'notes:' + date, L(`随记 ${date.slice(5)}`, `Notes ${date.slice(5)}`));
}

/* ---------- people ---------- */
export function addPerson(name: string): Person {
  const ids = new Set(S.vault.people.map(p => p.id));
  let id = slugId(name), n = 2;
  while (ids.has(id)) id = `${slugId(name)}-${n++}`;
  const p: Person = { id, name, aliases: [], tags: [], note: '' };
  S.vault.people.push(p);
  emit();
  record(personPath(id), 'person:' + id, L(`新联系人 ${name}`, `New contact ${name}`));
  return p;
}
export function updatePerson(id: string, patch: Partial<Person>) {
  const p = S.vault.people.find(x => x.id === id);
  if (!p) return;
  Object.assign(p, patch);
  emit();
  record(personPath(id), 'person:' + id, L(`更新 ${p.name}`, `Updated ${p.name}`));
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
export function setWorkSt(title: string, st: St) {
  const w = S.vault.works.find(x => x.title === title);
  if (!w || w.st === st) return;
  const old = w.st;
  w.st = st;
  emit();
  record(WORKS_PATH, 'work:' + title, `《${title}》${verbOf(st)}`);
  undoable(verbOf(st), () => { w.st = old; emit(); touch(WORKS_PATH); });
}
export function addWork(title: string, kind: WorkKind) {
  if (S.vault.works.some(w => w.title === title)) return;
  S.vault.works.push({ title, kind, st: 0 });
  emit();
  record(WORKS_PATH, 'work+' + title, L(`加入《${title}》`, `Added “${title}”`));
}
export function setPlaceSt(name: string, st: St) {
  let p = S.vault.places.find(x => x.name === name);
  if (!p) { p = { name, st: 0 }; S.vault.places.push(p); }
  const old = p.st, place = p;
  place.st = st;
  emit();
  record(PLACES_PATH, 'place:' + name, `${name} ${st === 2 ? L('去过', 'visited') : L('想去', 'to visit')}`);
  undoable(L('修改', 'Edit'), () => { place.st = old; emit(); touch(PLACES_PATH); });
}
export function addProject(name: string, note = '') {
  const n = name.trim();
  if (!n || S.vault.projects.some(p => p.name.toLowerCase() === n.toLowerCase())) return null;
  const p = { id: slugId(n), name: n, aliases: [], note, h: hue(n) };
  S.vault.projects.push(p);
  emit();
  record(PROJECTS_PATH, 'proj+' + n, L(`新项目 ${n}`, `New project ${n}`));
  return p;
}

/* ---------- recognizer suggestions ---------- */
/** Writes a confirmed person guess into the task as `@name`. A name with a space only reads as one
    mention when it is registered, so such a name also becomes a contact. */
export function confirmGuess(id: string, at: number, name: string) {
  const f = locate(id);
  const next = f && writeMention(f.task.text, at, name);
  if (!next) return;
  if (/\s/.test(name) && !personOf(name)) addPerson(name);
  editTask(id, next);
  toast({ type: 'ok', icon: 'user-check', title: L(`已标为人物 @${name}`, `Marked @${name} as a person`), life: 2200 });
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
    title: L(`不再把「${name}」当作人名提示`, `“${name}” won't be suggested again`),
    sub: '.inkday/ignored.md',
    action: { label: L('撤销', 'Undo'), fn: runUndo },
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
  ui.dir = view === 'today' && opts.day ? dir : 0;
  ui.nav++;
  emit();
}
export const stepDay = (n: number) => go('today', { day: addDays(S.ui.day, n) });
export function jumpList(id: string) {
  S.ui.jump = id;
  const scroll = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (S.ui.view === 'lists') { emit(); scroll(); } else { go('lists'); setTimeout(scroll, 140); }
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
  const fs = $$('#page .task[data-id]:not(.add-input), #page .card');
  if (!fs.length) return;
  const i = fs.findIndex(e => e.dataset.id === S.ui.focus);
  const j = i < 0 ? (n > 0 ? 0 : fs.length - 1) : Math.min(fs.length - 1, Math.max(0, i + n));
  if (j === i) shake(fs[i]);
  setFocus(fs[j].dataset.id || null);
}

export const MARKS = MARK;
