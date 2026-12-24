/* Picks the backend: the native one inside Tauri, an in-memory demo vault in a plain browser. */
import { S, emit } from './app/store';
import { openVault } from './app/boot';
import { todayKey } from './core/dates';
import { toast } from './ui/toast';

export const isTauri = () => '__TAURI_INTERNALS__' in window;

export async function startDemo() {
  const [{ createMemoryBackend }, { demoVault, demoPast }] = await Promise.all([import('./backend/memory'), import('./demo/vault')]);
  const today = todayKey(), { lang } = S.settings;
  await openVault(createMemoryBackend(demoVault(today, lang), { past: demoPast(today, lang) }), 'demo');
}

export let reopenFailed = false;

export async function start() {
  try { await startInner(); } finally { S.started = true; emit(); }
}

async function startInner() {
  if (!isTauri()) return new URLSearchParams(location.search).has('welcome') ? undefined : startDemo();
  const { createTauriBackend } = await import('./backend/tauri');
  const path = localStorage.getItem('inkday.vault');
  if (!path) return;
  try {
    await openVault(createTauriBackend(), path);
  } catch {
    // The welcome screen has no toast host. Keep the path for a later retry.
    reopenFailed = true;
  }
}

export async function chooseVault() {
  const { createTauriBackend } = await import('./backend/tauri');
  const b = createTauriBackend();
  const path = await b.pickVault();
  if (!path) return false;
  await openVault(b, path);
  return true;
}

export async function switchVault() {
  const ok = await chooseVault().catch(e => { toast({ type: 'bad', icon: 'warning', title: String(e).slice(0, 160) }); return false; });
  if (ok) { S.ui.view = 'today'; S.ui.day = S.today; S.ui.nav++; emit(); }
}
