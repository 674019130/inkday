/* Loading the vault and taking in changes made by other programs (an editor, git pull, iCloud). */
import type { Backend } from '../backend/types';
import { keepIds, parseDay } from '../core/day';
import { loadVault } from '../core/files';
import { isTorn } from '../core/history';
import { todayKey } from '../core/dates';
import { S, emit, L } from './store';
import { adoptMentions, flush, isDirty, known } from './actions';
import { startSync } from './sync';
import { toast } from '../ui/toast';

const files: Record<string, string> = {};
let offChange: (() => void) | null = null;

/** While two versions of a file are being put together it holds both, with Git's marks around them. Until that is done
    the journal shows what this Mac wrote. */
async function readWhole(b: Backend, p: string) {
  const c = await b.readFile(p);
  if (c == null || !isTorn(c)) return c;
  const s = await b.git.sides(p).catch(() => null);
  return s ? s.mine ?? s.theirs : c;
}

async function readAll(b: Backend) {
  const paths = await b.listFiles();
  const out: Record<string, string> = {};
  await Promise.all(paths.map(async p => {
    const c = await readWhole(b, p);
    if (c != null) out[p] = c;
  }));
  return out;
}

export async function openVault(b: Backend, path: string) {
  if (S.sync.phase === 'syncing') throw new Error(L('还在同步，等它忙完再换日记本', 'Still syncing. Switch journals once it’s done.'));
  await flush();
  const info = await b.openVault(path);
  offChange?.();
  // The native root has changed. Never leave the previous journal editable on read failure.
  S.ready = false;
  S.backend = null;
  emit();
  let contents: Record<string, string>;
  try {
    contents = await readAll(b);
  } catch (error) {
    emit();
    throw error;
  }
  S.backend = b;
  S.undo = [];
  S.sync = { phase: 'local', mode: S.settings.mode, branch: 'main', remote: null, last: null, changes: [], conflicts: [], step: '', ahead: 0 };
  S.vaultPath = info.path;
  if (b.kind === 'tauri') localStorage.setItem('inkday.vault', info.path);
  for (const k in files) delete files[k];
  Object.assign(files, contents);
  known.clear();
  Object.keys(files).forEach(p => known.add(p));
  S.vault = loadVault(files);
  S.ready = true;
  emit();
  adoptMentions();
  offChange = b.onChange(paths => void reload(paths));
  startSync();
  return info;
}

const lists = (p: string) => p.startsWith('people/') || p.startsWith('lists/') || p.startsWith('.inkday/');

export async function reload(paths: string[]) {
  const b = S.backend;
  if (!b) return;
  let other = false;
  const people: string[] = [];
  const days: string[] = [];
  for (const p of paths) {
    if (isDirty(p)) continue;
    const c = await readWhole(b, p);
    if (b !== S.backend || isDirty(p)) continue;
    if (c == null) { delete files[p]; known.delete(p); } else { files[p] = c; known.add(p); }
    const m = p.match(/^journal\/(\d{4}-\d{2}-\d{2})\.md$/);
    if (m) {
      if (c == null) delete S.vault.days[m[1]];
      else { S.vault.days[m[1]] = keepIds(parseDay(c, m[1]), S.vault.days[m[1]]); days.push(m[1]); }
    } else if (lists(p)) {
      other = true;
      if (p.startsWith('people/') && p.endsWith('.md')) people.push(p);
    }
  }
  if (other) {
    const v = loadVault(files);
    const before = new Set(S.vault.people.map(p => p.id));
    Object.assign(S.vault, { people: v.people, works: v.works, places: v.places, ignored: v.ignored, quiet: v.quiet, keeps: v.keeps, docs: v.docs });
    const names = v.people.filter(p => people.some(x => x.endsWith(`/${p.id}.md`))).map(p => p.name);
    if (names.length) {
      const added = v.people.filter(p => !before.has(p.id)).length > 0;
      toast({ type: 'info', icon: 'user-check', title: added ? L(`新增联系人 · ${names.join('、')}`, `New contact · ${names.join(', ')}`) : L(`已更新 · ${names.join('、')}`, `Updated · ${names.join(', ')}`), sub: L('联系人文件有变化，已经跟上了', 'Caught up with changes to contact files'), life: 4200 });
    }
  }
  emit();
  if (days.length) adoptMentions(days);
}

export async function reloadAll() {
  const b = S.backend;
  if (!b) return;
  const all = await readAll(b);
  for (const k in files) delete files[k];
  Object.assign(files, all);
  known.clear();
  Object.keys(files).forEach(p => known.add(p));
  const v = loadVault(files);
  for (const k in v.days) keepIds(v.days[k], S.vault.days[k]);
  S.vault = v;
  if (!S.ui.editing) S.ui.focus = null;
  S.undo = [];
  emit();
  adoptMentions();
}

/** The date rolls over while the app stays open. */
export function watchToday() {
  setInterval(() => {
    const k = todayKey();
    if (k === S.today) return;
    const wasToday = S.ui.day === S.today;
    S.today = k;
    if (wasToday && !S.ui.adding && !S.ui.editing && !document.activeElement?.closest('input, textarea, [contenteditable]')) S.ui.day = k;
    emit();
  }, 30_000);
}
