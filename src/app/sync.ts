/* Saving: a commit on this Mac after a short pause, and a copy of it sent out when there is somewhere to send it. */
import type { Backend, Commit } from '../backend/types';
import { fmtShort } from '../core/dates';
import { both, canJoin } from '../core/history';
import { placeOf, tidyUrl, troubleOf, type Trouble } from '../core/trouble';
import { S, emit, L, saveSettings, type SyncMode } from './store';
import { flush } from './actions';
import { reloadAll } from './boot';
import { tell } from './trouble';
import { toast } from '../ui/toast';

let autoT: ReturnType<typeof setTimeout> | undefined;
let periodicT: ReturnType<typeof setInterval> | undefined;
let retryT: ReturnType<typeof setTimeout> | undefined;

const idle = (): 'synced' | 'local' => (S.sync.remote ? 'synced' : 'local');
const wordsOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The sync page says how things stand in its first line, so nothing pops up over it. */
const onPage = () => S.ui.view === 'git';
const show = { label: () => L('看看', 'Show me'), fn: () => void import('./actions').then(a => a.go('git')) };

export function scheduleSync() {
  const sy = S.sync;
  if (sy.phase === 'syncing') return;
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
  if (m === 1) periodicT = setInterval(() => { if (S.sync.changes.length || S.sync.phase === 'dirty' || S.sync.phase === 'offline') void syncNow(false); }, 5 * 60_000);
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
    Object.assign(S.sync, { branch: st.branch || 'main', remote: st.remote, last: last ?? null, conflicts: st.conflicts, ahead: st.ahead });
    if (S.sync.phase !== 'syncing' && S.sync.phase !== 'offline') S.sync.phase = S.sync.changes.length || st.changes.length || st.conflicts.length || st.ahead ? 'dirty' : idle();
    emit();
  } catch (e) {
    console.warn('git status failed', e);
  }
}

/** Saves and sends what was left behind, when the journal opens, when its window is come back to and when the network
    is back. */
export function catchUp() {
  const { phase, conflicts } = S.sync;
  if (!S.backend || (S.settings.mode === 2 && !conflicts.length)) return;
  if (phase === 'dirty' || phase === 'offline') void syncNow(false);
}

/** The remote held other words for the same lines. A day keeps everything from both; of anything else this Mac's stays,
    and the other one is in the history. */
async function putTogether(b: Backend) {
  // finishing one commit of a rebase that an older version left behind may bring up the next
  for (let n = 0; n < 200; n++) {
    const [path] = (await b.git.status()).conflicts;
    if (!path) break;
    const { mine, theirs } = await b.git.sides(path);
    if (mine != null && theirs != null && canJoin(path)) await b.git.resolveWith(path, both(mine, theirs));
    // a page thrown away here and carried on over there is one somebody still wants
    else await b.git.resolve(path, mine == null && theirs != null ? 'theirs' : 'ours');
  }
  S.sync.conflicts = [];
}

export async function syncNow(manual: boolean) {
  const b = S.backend, sy = S.sync;
  if (!b) return;
  clearTimeout(autoT);
  clearTimeout(retryT);
  if (sy.phase === 'syncing') return;
  const batch = new Set(sy.changes);
  const n = batch.size;
  const { host } = placeOf(sy.remote ?? '');
  sy.phase = 'syncing';
  sy.step = L('正在存', 'Saving');
  emit();
  const t = manual && !onPage() ? toast({ spin: true, type: 'info', title: L('正在存', 'Saving'), life: 0 }) : null;
  let saved = false;
  try {
    await flush();
    let met = sy.conflicts.length > 0;
    if (met) await putTogether(b);
    const c: Commit | null = await b.git.commit(commitMessage());
    saved = true;
    sy.changes = sy.changes.filter(change => !batch.has(change));
    if (c) sy.last = c;
    if (!sy.remote) {
      sy.phase = sy.changes.length ? 'dirty' : 'local';
      sy.error = undefined;
      sy.ahead = 0;
      if (met) await reloadAll();
      if (sy.changes.length) scheduleSync();
      emit();
      t?.update({ type: 'ok', icon: 'check-circle', title: c ? L('存好了', 'Saved') : L('已经都存好了', 'Already saved'), sub: L('在这台 Mac 上', 'On this Mac'), life: 2600 });
      return;
    }
    sy.step = L(`正在传到 ${host}`, `Sending to ${host}`);
    emit();
    let r = await b.git.sync();
    if (r.conflicts?.length) {
      sy.conflicts = r.conflicts; // still to be done if this is cut short
      await putTogether(b);
      met = true;
      r = await b.git.sync();
    }
    if (r.pulled || met) {
      await flush();
      await reloadAll();
    }
    if (r.offline) {
      sy.phase = 'offline';
      sy.error = undefined;
      emit();
      retryT = setTimeout(() => void syncNow(false), 60_000);
      await countAhead();
      t?.update({ type: 'warn', icon: 'offline', title: L('网断了，先存在这台 Mac 上', 'You’re offline, so it’s saved on this Mac'), sub: L(`一回网就补到 ${host}`, `It goes to ${host} once you’re back`), life: 3600 });
      return;
    }
    if (!r.ok) throw new Error(r.error || 'sync failed');
    const [last] = await b.git.log(1);
    sy.last = last ?? sy.last;
    sy.phase = sy.changes.length ? 'dirty' : 'synced';
    sy.error = undefined;
    sy.ahead = 0;
    if (sy.changes.length) scheduleSync();
    emit();
    t?.update({
      type: 'ok', icon: 'check-circle',
      title: n || c || r.pushed ? L('存好了', 'Saved') : L('已经都存好了', 'Already saved'),
      sub: L(`这台 Mac 和 ${host} 上各有一份`, `On this Mac and on ${host}`), life: 2600,
    });
  } catch (e) {
    const before = sy.error?.kind;
    sy.phase = 'dirty';
    sy.error = { ...troubleOf(wordsOf(e)), saved };
    emit();
    if (saved) await countAhead();
    // the same trouble every few seconds is said once; it stays in the sidebar and on the sync page until it is over
    if (!t && (onPage() || before === sy.error.kind)) return;
    const say = tell(sy.error, sy.remote);
    (t ?? toast({ title: '' })).update({ type: 'bad', icon: 'warning', title: saved ? L(`没传到 ${host}`, `Couldn’t reach ${host}`) : L('这次没存上', 'That didn’t save'), sub: say.why, action: { label: show.label(), fn: show.fn }, life: 6000 });
  }
}

async function countAhead() {
  const st = await S.backend?.git.status().catch(() => null);
  if (!st || st.ahead === S.sync.ahead) return;
  S.sync.ahead = st.ahead;
  emit();
}

/** What is not in the history yet goes in first, so that going back can itself be taken back. */
async function saveFirst() {
  const b = S.backend!;
  await flush();
  await b.git.commit(commitMessage());
  S.sync.changes = [];
  const [head] = await b.git.log(1);
  return head.hash;
}
async function wentBack(c: Commit | null) {
  await reloadAll();
  if (c) S.sync.last = c;
  await refreshGit();
  if (S.sync.remote && S.settings.mode === 0) void syncNow(false);
}

/** The whole journal as it was. Returns the commit to go back to for undoing it. */
export async function restoreTo(hash: string) {
  const b = S.backend;
  if (!b) return null;
  const head = await saveFirst();
  await wentBack(await b.git.restore(hash));
  return head;
}

/** One file as it was, the rest of the journal untouched. Returns the commit to go back to for undoing it. */
export async function restoreFile(hash: string, path: string) {
  const b = S.backend;
  if (!b) return null;
  const head = await saveFirst();
  const { now } = await b.git.version(hash, path);
  if (now == null) await b.removeFile?.(path);
  else await b.writeFile(path, now);
  await wentBack(await b.git.commit(`Restore ${path} from ${hash.slice(0, 7)}`));
  return head;
}

/** `public`: strangers can read it, so it takes a second yes. */
export type Linked = 'ok' | 'public' | Trouble;

/** Connects an address once it has answered. One that does not is never written down. */
export async function connect(raw: string, sure = false): Promise<Linked> {
  const b = S.backend, url = tidyUrl(raw);
  if (!b || !url) return troubleOf('');
  try {
    if (!sure) {
      const p = await b.git.probe(url);
      if (!p.ok) return troubleOf(p.error ?? '', p.offline);
      if (p.public) return 'public';
    }
    await b.git.setRemote(url);
    S.sync.phase = 'dirty';
    S.sync.error = undefined;
    await refreshGit();
    void syncNow(true);
    return 'ok';
  } catch (e) {
    return troubleOf(wordsOf(e));
  }
}

export async function disconnect() {
  const b = S.backend, was = S.sync.remote;
  if (!b || !was) return;
  clearTimeout(retryT);
  await b.git.setRemote(null);
  Object.assign(S.sync, { phase: S.sync.changes.length ? 'dirty' : 'local', error: undefined, ahead: 0 });
  await refreshGit();
  toast({
    type: 'info', icon: 'link', title: L('断开了', 'Disconnected'), sub: L(`${placeOf(was).host} 上那份还在，之后写的只留在这台 Mac`, `The copy on ${placeOf(was).host} is still there. New words stay on this Mac`),
    action: { label: L('撤销', 'Undo'), fn: () => void connect(was, true) }, life: 5000,
  });
}

export function startSync() {
  clearTimeout(retryT);
  setMode(S.settings.mode);
  void refreshGit().then(catchUp);
}
