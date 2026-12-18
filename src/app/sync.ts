/* Git sync: commit locally after a short pause, then pull --rebase and push when a remote exists. */
import type { Commit } from '../backend/types';
import { fmtShort } from '../core/dates';
import { S, emit, L, type SyncMode } from './store';
import { flush } from './actions';
import { reloadAll } from './boot';
import { toast, dismissWhere } from '../ui/toast';
import { $, shake } from '../ui/fx';
import { saveSettings } from './store';

let autoT: ReturnType<typeof setTimeout> | undefined;
let periodicT: ReturnType<typeof setInterval> | undefined;
let retryT: ReturnType<typeof setTimeout> | undefined;

const idle = (): 'synced' | 'local' => (S.sync.remote ? 'synced' : 'local');

export function scheduleSync() {
  const sy = S.sync;
  if (sy.phase === 'conflict' || sy.phase === 'syncing') return;
  if (sy.phase !== 'offline') sy.phase = 'dirty';
  emit();
  clearTimeout(autoT);
  if (S.settings.mode === 0) autoT = setTimeout(() => void syncNow(false), 6000);
}

export function setMode(m: SyncMode) {
  saveSettings({ mode: m });
  S.sync.mode = m;
  clearInterval(periodicT);
  clearTimeout(autoT);
  if (m === 1) periodicT = setInterval(() => { if (S.sync.changes.length || S.sync.phase === 'offline') void syncNow(false); }, 5 * 60_000);
  if (m === 0 && S.sync.changes.length) scheduleSync();
  emit();
}

export function commitMessage() {
  const cs = S.sync.changes;
  const k = fmtShort(S.today);
  if (!cs.length) return L(`Inkday · ${k} 同步`, `Inkday · sync ${k}`);
  const more = cs.length > 1 ? L(` 等 ${cs.length} 处`, ` +${cs.length - 1} more`) : '';
  return `${L('日记', 'Journal')} ${k} · ${cs[0].summary}${more}`;
}

export async function refreshGit() {
  const b = S.backend;
  if (!b) return;
  try {
    const st = await b.git.status();
    const [last] = await b.git.log(1);
    if (b !== S.backend) return;
    Object.assign(S.sync, { branch: st.branch || 'main', remote: st.remote, last: last ?? null, conflicts: st.conflicts });
    if (st.conflicts.length) S.sync.phase = 'conflict';
    else if (S.sync.phase !== 'syncing' && S.sync.phase !== 'offline') S.sync.phase = S.sync.changes.length || st.changes.length || st.ahead || st.behind ? 'dirty' : idle();
    emit();
  } catch (e) {
    console.warn('git status failed', e);
  }
}

export async function syncNow(manual: boolean) {
  const b = S.backend, sy = S.sync;
  if (!b) return;
  clearTimeout(autoT);
  clearTimeout(retryT);
  if (sy.phase === 'conflict') {
    shake($('#syncCard'));
    if (manual) toast({ type: 'warn', icon: 'warning', title: L('先处理一个冲突', 'Resolve a conflict first'), action: { label: L('去处理', 'Show me'), fn: () => import('./actions').then(a => a.go('git')) } });
    return;
  }
  if (sy.phase === 'syncing') return;
  const batch = new Set(sy.changes);
  const n = batch.size;
  sy.phase = 'syncing';
  sy.step = L('保存', 'Saving');
  emit();
  const t = manual ? toast({ spin: true, type: 'info', title: L('正在同步', 'Syncing'), sub: sy.remote ? `origin/${sy.branch}` : L('本地历史', 'local history'), life: 0 }) : null;
  const step = (s: string) => { sy.step = s; emit(); };
  try {
    await flush();
    step(L('提交', 'Committing'));
    const msg = commitMessage();
    const c: Commit | null = await b.git.commit(msg);
    sy.changes = sy.changes.filter(change => !batch.has(change));
    if (c) sy.last = c;
    if (!sy.remote) {
      sy.phase = sy.changes.length ? 'dirty' : 'local';
      if (sy.changes.length) scheduleSync();
      emit();
      t?.update({ type: 'ok', icon: 'check-circle', title: c ? L('已存进本地历史', 'Saved to local history') : L('没有新改动', 'Nothing new'), code: c?.short, sub: L('还没有连接远端仓库', 'No remote connected yet'), life: 3000 });
      return;
    }
    step(L(`拉取 origin/${sy.branch}`, `Pulling origin/${sy.branch}`));
    const r = await b.git.sync();
    if (r.pulled && !r.conflicts?.length) {
      await flush();
      await reloadAll();
    }
    if (r.offline) {
      sy.phase = 'offline';
      emit();
      retryT = setTimeout(() => void syncNow(false), 60_000);
      t?.update({ type: 'warn', icon: 'offline', title: L('现在离线', 'Offline'), sub: L('改动都在本地，联网后自动推送', 'Changes are safe locally and will push when you are back online'), life: 3600 });
      return;
    }
    if (r.conflicts?.length) {
      sy.phase = 'conflict';
      sy.conflicts = r.conflicts;
      emit();
      t?.close();
      toast({ type: 'warn', icon: 'warning', title: L('另一台设备也改了同一处', 'Another device changed the same lines'), sub: r.conflicts[0], action: { label: L('去选', 'Choose'), fn: () => import('./actions').then(a => a.go('git')) }, life: 0 });
      return;
    }
    if (!r.ok) throw new Error(r.error || 'sync failed');
    const [last] = await b.git.log(1);
    sy.last = last ?? sy.last;
    sy.phase = sy.changes.length ? 'dirty' : 'synced';
    if (sy.changes.length) scheduleSync();
    emit();
    t?.update({
      type: 'ok', icon: 'check-circle',
      title: n ? L(`已推送 ${n} 处改动`, `Pushed ${n} change${n > 1 ? 's' : ''}`) : r.pulled ? L(`收到 ${r.pulled} 个新提交`, `Pulled ${r.pulled} commit${r.pulled > 1 ? 's' : ''}`) : L('已是最新', 'Up to date'),
      code: sy.last?.short, sub: `→ origin/${sy.branch}`, life: 3000,
    });
  } catch (e) {
    sy.phase = 'dirty';
    emit();
    (t ?? toast({ title: '' })).update({ type: 'bad', icon: 'warning', title: L('同步失败', 'Sync failed'), sub: String(e).slice(0, 160), life: 6000 });
  }
}

export async function resolveConflict(path: string, side: 'ours' | 'theirs') {
  const b = S.backend;
  if (!b) return;
  try {
    await b.git.resolve(path, side);
    dismissWhere(o => o.life === 0 && o.type === 'warn');
    await reloadAll();
    S.sync.conflicts = S.sync.conflicts.filter(p => p !== path);
    if (!S.sync.conflicts.length) { S.sync.phase = 'dirty'; await refreshGit(); }
    emit();
    toast({ type: 'ok', icon: 'git-merge', title: L('冲突已解决', 'Conflict resolved'), sub: side === 'ours' ? L('保留了这台 Mac 的版本', 'Kept this Mac’s version') : L('保留了另一台设备的版本', 'Kept the other device’s version'), life: 3200 });
    if (!S.sync.conflicts.length) void syncNow(false);
  } catch (e) {
    toast({ type: 'bad', icon: 'warning', title: L('没能解决冲突', 'Could not resolve'), sub: String(e).slice(0, 160), life: 6000 });
  }
}

export async function restoreTo(hash: string) {
  const b = S.backend;
  if (!b) return null;
  await flush();
  if (S.sync.changes.length) await b.git.commit(commitMessage());
  S.sync.changes = [];
  const c = await b.git.restore(hash);
  await reloadAll();
  S.sync.last = c;
  scheduleSync();
  return c;
}

export async function setRemote(url: string | null) {
  const b = S.backend;
  if (!b) return;
  try {
    await b.git.setRemote(url);
    await refreshGit();
    if (url) void syncNow(true);
    else toast({ type: 'info', icon: 'link', title: L('已断开远端仓库', 'Disconnected remote'), sub: L('之后的改动保存在这台 Mac 上', 'Future changes stay on this Mac'), life: 2800 });
  } catch (e) {
    toast({ type: 'bad', icon: 'warning', title: L('没能设置远端仓库', 'Could not set remote'), sub: String(e).slice(0, 160), life: 5000 });
  }
}

export function startSync() {
  clearTimeout(retryT);
  setMode(S.settings.mode);
  void refreshGit();
}
