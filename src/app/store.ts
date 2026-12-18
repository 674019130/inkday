/* App state lives in one plain object; components re-render on every emit.
   The vault is small (a few hundred files), so this stays simpler than fine-grained subscriptions. */
import { useSyncExternalStore } from 'react';
import type { Backend, Commit } from '../backend/types';
import type { Day, Lang, Person, Project, SecKey, St, Task, Vault, WorkKind } from '../core/model';
import { todayKey } from '../core/dates';

export type View = 'records' | 'today' | 'board' | 'lists' | 'people' | 'project' | 'git' | 'settings';
export type Pal = 'base' | 'summer' | 'rain';
export type Theme = 'system' | 'light' | 'dark';
export type SyncMode = 0 | 1 | 2;
export type SyncPhase = 'synced' | 'dirty' | 'syncing' | 'conflict' | 'offline' | 'local';

export interface Change { path: string; key: string; summary: string }

export interface UIState {
  recordFilter?: {kind?: import('../core/records').Category; name?:string; date?:string};
  view: View;
  day: string;
  proj: string;
  person: string | null;
  heat: boolean;
  focus: string | null;
  sidebar: boolean;
  collapsed: string[];
  workKind: WorkKind;
  jump: string | null;
  /** Bumped on navigation so the page remounts with its enter animation. */
  nav: number;
  dir: number;
  overlay: null | 'palette' | 'cheat';
  editing: string | null;
  adding: { sec: SecKey; date: string } | null;
  addingSub: string | null;
  dayPicker?: boolean;
}

export interface SyncState {
  phase: SyncPhase;
  mode: SyncMode;
  branch: string;
  remote: string | null;
  last: Commit | null;
  changes: Change[];
  conflicts: string[];
  step: string;
}

export interface Settings {
  lang: Lang;
  theme: Theme;
  pal: Pal;
  mode: SyncMode;
  /** Show on-device recognizer suggestions. */
  guess: boolean;
}

export interface AppState {
  ready: boolean;
  /** Startup finished; when still not ready, the welcome screen shows. */
  started: boolean;
  backend: Backend | null;
  vaultPath: string | null;
  vault: Vault;
  today: string;
  ui: UIState;
  sync: SyncState;
  settings: Settings;
  undo: { label: string; fn: () => void }[];
  drafts: Partial<Record<SecKey, string>>;
}

const saved = (): Partial<Settings> => {
  try { return JSON.parse(localStorage.getItem('inkday.settings') || '{}'); } catch { return {}; }
};
const sysLang = (): Lang => (navigator.language || 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en';
const s0 = saved();
const params = new URLSearchParams(location.search);

const today = todayKey();
export const S: AppState = {
  ready: false,
  started: false,
  backend: null,
  vaultPath: null,
  vault: { days: {}, people: [], projects: [], works: [], places: [] },
  today,
  ui: {
    view: (params.get('v') as View) || 'today',
    day: today,
    proj: params.get('p') || '',
    person: null,
    heat: params.has('heat'),
    focus: null,
    sidebar: params.get('sb') !== '0',
    collapsed: [],
    workKind: 'book',
    jump: null,
    nav: 0,
    dir: 0,
    overlay: null,
    editing: null,
    adding: null,
    addingSub: null,
  },
  sync: { phase: 'synced', mode: s0.mode ?? 0, branch: 'main', remote: null, last: null, changes: [], conflicts: [], step: '' },
  settings: {
    lang: (params.get('lang') as Lang) || s0.lang || sysLang(),
    theme: (params.get('t') as Theme) || s0.theme || 'system',
    pal: (params.get('pal') as Pal) || s0.pal || 'base',
    mode: s0.mode ?? 0,
    guess: s0.guess ?? true,
  },
  undo: [],
  drafts: {},
};

let version = 0;
const subs = new Set<() => void>();
const notify = () => subs.forEach(f => f());
/* The UI may hold a redraw back to run it inside a page transition (ui/motion.ts). */
let deliver = (run: () => void) => run();
export const onDeliver = (fn: (run: () => void) => void) => { deliver = fn; };
export function emit() {
  version++;
  deliver(notify);
}
export const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
const snap = () => version;
/** Re-renders the caller on every state change and returns the state. */
export function useApp(): AppState {
  useSyncExternalStore(subscribe, snap, snap);
  return S;
}

/** Nothing written for day `k` yet, so today's page shows its empty state instead of the sections. */
export const blankDay = (k: string) => {
  const d = S.vault.days[k];
  return !d?.first.length && !d?.second.length && !d?.notes.trim() && !S.ui.adding;
};

export const L = (zh: string, en: string) => (S.settings.lang === 'en' ? en : zh);

export function saveSettings(patch: Partial<Settings>) {
  Object.assign(S.settings, patch);
  localStorage.setItem('inkday.settings', JSON.stringify(S.settings));
  emit();
}

/* ---------- lookups ---------- */
export const personOf = (n: string | null | undefined): Person | undefined => {
  if (!n) return undefined;
  const q = n.toLowerCase();
  return S.vault.people.find(p => p.id === n || p.name.toLowerCase() === q || p.aliases.some(a => a.toLowerCase() === q));
};
export const projOf = (n: string | null | undefined): Project | undefined => {
  if (!n) return undefined;
  const q = n.toLowerCase();
  return S.vault.projects.find(p => p.id === n || p.name.toLowerCase() === q || p.aliases.some(a => a.toLowerCase() === q));
};
export const dayOf = (k: string): Day | undefined => S.vault.days[k];

export interface Found { task: Task; parent?: Task; date: string; sec: SecKey; list: Task[]; index: number }
export function locate(id: string): Found | null {
  for (const date in S.vault.days) {
    const d = S.vault.days[date];
    for (const sec of ['first', 'second'] as const) {
      const list = d[sec];
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (t.id === id) return { task: t, date, sec, list, index: i };
        for (let j = 0; j < t.subs.length; j++) if (t.subs[j].id === id) return { task: t.subs[j], parent: t, date, sec, list: t.subs, index: j };
      }
    }
  }
  return null;
}

export const MARK = ['[ ]', '[/]', '[x]'] as const;
export const nextSt = (st: St, alt: boolean): St => (alt ? (st === 1 ? 0 : 1) : st === 2 ? 0 : 2);
