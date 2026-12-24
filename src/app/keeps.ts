/* Keeps: add, rename, finish, let go, and bring a bit of one into today. Every step is one undo. */
import type { Keep, St } from '../core/model';
import { KEEPS_PATH } from '../core/files';
import { cleanKeepName, namesOf, says } from '../core/keeps';
import { S, emit, L } from './store';
import { addTask, record, runUndo, touch, undoable } from './actions';
import { toast } from '../ui/toast';

const list = () => (S.vault.keeps ??= []);
const ids = new WeakMap<Keep, string>();
let seq = 0;
/** Stable for the life of the object, so a rename does not remount its row. */
export function keepId(k: Keep) {
  let id = ids.get(k);
  if (!id) ids.set(k, (id = `keep-${++seq}`));
  return id;
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const taken = (name: string, except?: Keep) => list().some(k => k !== except && namesOf(k).some(n => same(n, name)));
const changed = (summary: string) => record(KEEPS_PATH, 'keep:' + summary, summary);
const restore = (fn: () => void) => () => { fn(); emit(); touch(KEEPS_PATH); };

export function addKeep(raw: string): Keep | null {
  const name = cleanKeepName(raw);
  if (!name || taken(name)) return null;
  const k: Keep = { name, st: 0, aliases: [], since: S.today };
  list().push(k);
  emit();
  changed(L(`惦记上「${name}」`, `Keeping “${name}” in mind`));
  undoable(L('惦记', 'Keep'), restore(() => {
    const i = list().indexOf(k);
    if (i >= 0) list().splice(i, 1);
  }));
  return k;
}

export function setKeepSt(k: Keep, st: St, paint: () => void = emit) {
  if (k.st === st || !list().includes(k)) return;
  const prev = { st: k.st, done: k.done };
  k.st = st;
  if (st === 2) k.done = S.today;
  else delete k.done;
  paint();
  const verb = st === 2 ? L('做到了', 'made it') : st === 1 ? L('开始了', 'started') : L('重新惦记', 'back on the mind');
  changed(L(`「${k.name}」${verb}`, `“${k.name}” ${verb}`));
  undoable(L('状态', 'Status'), restore(() => {
    k.st = prev.st;
    if (prev.done) k.done = prev.done;
    else delete k.done;
  }));
}

/** `name · note`; a new name keeps the old one as an alias so the thread keeps its past. */
export function editKeep(k: Keep, raw: string): boolean {
  const [head, ...rest] = raw.replace(/\s+/g, ' ').trim().split(/ · /);
  const name = cleanKeepName(head ?? '');
  const note = rest.join(' · ').trim() || undefined;
  if (!name || taken(name, k)) return false;
  if (name === k.name && note === k.note) return true;
  const prev = { name: k.name, note: k.note, aliases: k.aliases };
  let aliases = k.aliases.filter(a => !same(a, name));
  if (!same(prev.name, name) && !/[,，、]/.test(prev.name) && !aliases.some(a => same(a, prev.name))) aliases = [...aliases, prev.name];
  Object.assign(k, { name, aliases });
  if (note) k.note = note;
  else delete k.note;
  emit();
  changed(L(`改写「${name}」`, `Reworded “${name}”`));
  undoable(L('改写', 'Edit'), restore(() => {
    Object.assign(k, { name: prev.name, aliases: prev.aliases });
    if (prev.note) k.note = prev.note;
    else delete k.note;
  }));
  return true;
}

export function removeKeep(k: Keep, paint: () => void = emit) {
  const i = list().indexOf(k);
  if (i < 0) return;
  list().splice(i, 1);
  paint();
  changed(L(`放下「${k.name}」`, `Let go of “${k.name}”`));
  undoable(L('放下', 'Let go'), restore(() => list().splice(Math.min(i, list().length), 0, k)));
  toast({
    type: 'info',
    icon: 'trash',
    title: L(`放下了 · ${k.name}`, `Let go · ${k.name}`),
    sub: L('日记里写过的，一行都不动', 'Your journal lines stay just as they were'),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
}

/** An open task on today's page that already says this keep. */
export function todayTouch(k: Keep) {
  const d = S.vault.days[S.today];
  if (!d) return null;
  const names = namesOf(k);
  return [...d.first, ...d.second].flatMap(t => [t, ...t.subs]).find(t => !t.forwarded && names.some(n => says(t.text, n))) ?? null;
}

/** Puts the keep on today's list once; a second press finds the line already there. */
export function nudgeKeep(k: Keep): 'added' | 'there' {
  if (todayTouch(k)) return 'there';
  addTask(S.today, 'second', k.name);
  S.ui.focus = null;
  emit();
  toast({
    type: 'info',
    icon: 'check',
    title: L(`「${k.name}」放进今天了`, `“${k.name}” is on today’s list`),
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
  return 'added';
}
