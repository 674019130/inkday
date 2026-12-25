/* App state lives in one plain object; components re-render on every emit.
   The vault is small (a few hundred files), so this stays simpler than fine-grained subscriptions. */
import { useSyncExternalStore } from 'react';
import type { Backend, Commit } from '../backend/types';
import type { Day, Lang, Person, SecKey, St, Task, Vault, WorkKind } from '../core/model';
import { todayKey } from '../core/dates';
import { WEATHERS, type Weather } from '../core/windows';
import type { Trouble } from '../core/trouble';

export type View = 'records' | 'today' | 'days' | 'board' | 'lists' | 'keeps' | 'people' | 'git' | 'settings' | 'about';
export type Pal = 'base' | Weather;
/** `sky`: light and dark follow the time of day outside. */
export type Theme = 'sky' | 'system' | 'light' | 'dark';
export type SyncMode = 0 | 1 | 2;
export type SyncPhase = 'synced' | 'dirty' | 'syncing' | 'offline' | 'local';

export interface Change { path: string; key: string; summary: string }

export interface UIState {
  recordFilter?: {kind?: import('../core/records').Category; name?:string};
  view: View;
  day: string;
  person: string | null;
  heat: boolean;
  focus: string | null;
  /** The sidebar is pinned open; otherwise it slides in from the edge when asked for. */
  sidebar: boolean;
  peek?: boolean;
  collapsed: string[];
  workKind: WorkKind;
  jump: string | null;
  /** Bumped on navigation so the page remounts with its enter animation. */
  nav: number;
  dir: number;
  overlay: null | 'palette' | 'cheat' | 'share' | 'export';
  /** The page has made way for the paper it leaves on (ui/Export.tsx), which opens on this stretch if there is one. */
  exporting?: { span?: import('../core/stretch').Span; date?: string };
  editing: string | null;
  adding: { sec: SecKey; date: string } | null;
  addingSub: string | null;
  dayPicker?: boolean;
  /** The line that sorts what it is told is open at the foot of the day. */
  sorting?: boolean;
  /** The month on show in the calendar of days, `YYYY-MM`. */
  month: string;
  /** The day is laid out as a list to work on. Asked for each time: a day is told as a sentence, and left alone it is one
      again (ui/Rest.tsx) unless `settings.rest` is off. */
  list: boolean;
  /** Nobody has touched anything for a while: the window shows the day as a sentence (ui/Rest.tsx). */
  rest: boolean;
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
  /** Commits this Mac has and the remote does not. */
  ahead: number;
  /** Why the last try did not work out, until one does. `saved`: the words are safe in the local history. */
  error?: Trouble & { saved: boolean };
}

export interface Settings {
  lang: Lang;
  theme: Theme;
  pal: Pal;
  mode: SyncMode;
  /** Show on-device recognizer suggestions. */
  guess: boolean;
  /** The appearance was settled since skies began to follow the clock, by hand or by the first sky chosen. */
  look?: 1;
  /** `theme` was flipped away from the sky with the shortcut; flipping back returns to it. */
  skyBack?: boolean;
  /** The sidebar stays open. */
  side?: boolean;
  /** Left alone, the window turns into the day's sentence, and a list along with it. */
  rest?: boolean;
  /** On the day page the notes sit beside the things to do rather than under them. */
  beside?: boolean;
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
/** A storm unless something else was chosen. 雨后 was a sky until 2.3.0, and whoever had it gets the storm. public/theme.js
    reads all of this the same way. */
export const PALS: readonly Pal[] = ['base', ...WEATHERS];
const asPal = (p: string | null | undefined): Pal => PALS.find(x => x === p) ?? 'storm';
const pal0 = asPal(s0.pal);
/** A sky that was there before skies followed the clock starts following it. */
const adoptSky = !s0.look && pal0 !== 'base';

const today = todayKey();
export const S: AppState = {
  ready: false,
  started: false,
  backend: null,
  vaultPath: null,
  vault: { days: {}, people: [], works: [], places: [], keeps: [] },
  today,
  ui: {
    view: (params.get('v') as View) || 'today',
    day: today,
    person: null,
    heat: params.has('heat'),
    focus: null,
    sidebar: params.has('sb') ? params.get('sb') !== '0' : !!s0.side,
    collapsed: [],
    workKind: 'book',
    jump: null,
    nav: 0,
    dir: 0,
    overlay: null,
    editing: null,
    adding: null,
    addingSub: null,
    month: today.slice(0, 7),
    list: params.has('list'),
    rest: false,
  },
  sync: { phase: 'synced', mode: s0.mode ?? 0, branch: 'main', remote: null, last: null, changes: [], conflicts: [], step: '', ahead: 0 },
  settings: {
    lang: (params.get('lang') as Lang) || s0.lang || sysLang(),
    theme: (params.get('t') as Theme) || (adoptSky ? 'sky' : s0.theme) || 'system',
    pal: params.has('pal') ? asPal(params.get('pal')) : pal0,
    mode: s0.mode ?? 0,
    guess: s0.guess ?? true,
    look: s0.look ?? (adoptSky ? 1 : undefined),
    skyBack: s0.skyBack,
    side: s0.side ?? false,
    rest: s0.rest ?? true,
    beside: params.has('beside') || (s0.beside ?? false),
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

/** Nothing written for day `k` yet, so today's page shows its empty state instead of the sections. Over a sky the first
    line is written right where the question stood; the plain page moves to its sections for that. */
export const blankDay = (k: string) => {
  const d = S.vault.days[k];
  return !d?.first.length && !d?.second.length && !d?.notes.trim() && (S.settings.pal !== 'base' || !S.ui.adding);
};

/** The day page shows its list: asked for, or for as long as one of its lines is being written in. */
export const asList = () => S.ui.list || !!S.ui.editing || !!S.ui.addingSub;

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
