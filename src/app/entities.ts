/* The on-device recognizer (Rust, \`detect_entities\`). One cache keyed by the exact line text serves both
   the Records index and the inline suggestions; it is dropped whenever the registry it was computed
   with (people, projects, ignored names) changes. */
import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { S, subscribe } from './store';
import { registryOf, type Entity, type EngineStatus, type Registry } from '../core/guess';

type Detector = (lines: string[], registry: Registry) => Promise<Entity[][]>;

const BATCH = 64;
const MAX_LINE = 1024;
const native = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let detector: Detector | null = native()
  ? (lines, registry) => invoke<Entity[][]>('detect_entities', { lines, registry })
  : null;
let fetchStatus: (() => Promise<EngineStatus>) | null = native() ? () => invoke<EngineStatus>('entity_status') : null;
let warm: (() => Promise<EngineStatus>) | null = native() ? () => invoke<EngineStatus>('entity_warmup') : null;
let warming = false;

const cache = new Map<string, Entity[]>();
const inflight = new Set<string>();
const wanted = new Set<string>();
let regKey = '';
let failed = false;
let status: EngineStatus = { state: 'idle', model: false };
let version = 0;
const listeners = new Set<() => void>();
const bump = () => {
  version++;
  listeners.forEach((fn) => fn());
};
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const available = () => !!detector;
export const enabled = () => available() && S.settings.guess;

function setStatus(next: EngineStatus) {
  if (next.state === status.state && next.model === status.model && next.detail === status.detail) return;
  status = next;
  bump();
}

/** The status the UI shows: \`off\` when the user turned suggestions off or there is no engine. */
export const engineStatus = (): EngineStatus => (enabled() ? status : { state: 'off', model: false });

function registry(): Registry {
  const r = registryOf(S.vault);
  const key = JSON.stringify(r);
  if (key !== regKey) {
    regKey = key;
    cache.clear();
    bump();
  }
  return r;
}
// Checked on every store change rather than during render, so a new contact clears stale guesses.
subscribe(() => void registry());

export const cached = (text: string): Entity[] | undefined => cache.get(text);

/** Fills the cache for \`texts\`. Resolves false when the engine is off or failed. */
export async function detect(texts: string[], current: () => boolean = () => true): Promise<boolean> {
  if (!enabled() || failed) return false;
  const reg = registry();
  const key = regKey;
  const todo = [...new Set(texts)].filter((t) => t.trim() && t.length <= MAX_LINE && !cache.has(t) && !inflight.has(t));
  if (!todo.length) return true;
  if (status.state === 'idle') setStatus({ state: 'loading', model: false });
  todo.forEach((t) => inflight.add(t));
  try {
    for (let i = 0; i < todo.length; i += BATCH) {
      if (!current()) return true;
      const batch = todo.slice(i, i + BATCH);
      const replies = await detector!(batch, reg);
      if (key !== regKey) return true;
      batch.forEach((t, j) => {
        cache.set(t, replies[j] ?? []);
        inflight.delete(t);
      });
      bump();
      if (status.state === 'loading' || status.state === 'idle') await refreshStatus();
    }
    return true;
  } catch (e) {
    failed = true;
    setStatus({ state: 'error', model: false, detail: String(e) });
    return false;
  } finally {
    todo.forEach((t) => inflight.delete(t));
  }
}

async function refreshStatus() {
  try {
    if (fetchStatus) setStatus(await fetchStatus());
  } catch {
    /* keep the last known status */
  }
}

/** Loads the model in the background so the first lines are not held up by it. */
export function warmup() {
  if (warming || failed || !warm || !enabled() || status.state !== 'idle') return;
  warming = true;
  setStatus({ state: 'loading', model: false });
  warm()
    .then(setStatus, (e) => {
      failed = true;
      setStatus({ state: 'error', model: false, detail: String(e) });
    })
    .finally(() => {
      warming = false;
    });
}

let timer: ReturnType<typeof setTimeout> | undefined;
function want(text: string) {
  wanted.add(text);
  clearTimeout(timer);
  timer = setTimeout(() => {
    const texts = [...wanted];
    wanted.clear();
    void detect(texts);
  }, 300);
}

/** Entities for one line, asking the engine when they are not cached yet. Pass null to skip. */
export function useEntities(text: string | null): Entity[] | undefined {
  useSyncExternalStore(listen, () => version);
  useSyncExternalStore(subscribe, () => S.settings.guess);
  const on = text !== null && enabled();
  const hit = on ? cached(text) : undefined;
  useEffect(() => {
    if (on && !hit && text) want(text);
  }, [on, hit, text]);
  return hit;
}

export function useEngine(): EngineStatus {
  useSyncExternalStore(listen, () => version);
  useSyncExternalStore(subscribe, () => S.settings.guess);
  return engineStatus();
}

/** Called when the user turns suggestions back on, so a past failure is retried once. */
export function retry() {
  failed = false;
  if (status.state === 'error') setStatus({ state: 'idle', model: false });
  bump();
}

/** Dev and test hook: replace the native engine. */
export function setDetector(fn: Detector | null, status?: () => Promise<EngineStatus>) {
  detector = fn;
  fetchStatus = status ?? null;
  warm = null;
  cache.clear();
  failed = false;
  setStatus({ state: 'idle', model: false });
  bump();
}

export const onEntities = listen;

if (import.meta.env.DEV && typeof window !== 'undefined')
  Object.assign(window, { __inkdaySetDetector: setDetector });
