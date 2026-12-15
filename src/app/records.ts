import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { S, subscribe } from './store';
import { JournalIndex } from '../core/journalIndex';
import { clean, fresh, type Entry, type Hint, type Memory } from '../core/records';

type Snapshot = {
  recent?: Set<string>;
  rows: Entry[];
  memory: Memory;
  engine: 'rules' | 'loading' | 'local' | 'fallback';
};
let state: Snapshot = { rows: [], memory: fresh(), engine: 'rules' };
const listeners = new Set<() => void>();
function listen(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useRecords() {
  return useSyncExternalStore(listen, () => state);
}
function publish(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
let path = '',
  index = new JournalIndex();
const storage = () => 'inkday.records.v1:' + path;
export function remember(memory: Memory) {
  localStorage.setItem(storage(), JSON.stringify(memory));
  publish({ memory, rows: index.collect(S.vault, memory) });
}
export function useJournalIndex() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>,
      generation = 0,
      composing = false;
    async function scan() {
      if (!S.ready || composing) return;
      const run = ++generation;
      const vault = S.vault;
      const native = '__TAURI_INTERNALS__' in window;
      const key = (S.backend?.kind ?? '') + ':' + S.vaultPath;
      if (path !== key) {
        path = key;
        index = new JournalIndex();
        let memory = fresh();
        try {
          memory = JSON.parse(localStorage.getItem(storage()) ?? 'null') ?? memory;
        } catch {
          /* use defaults */
        }
        publish({ rows: [], memory, recent: undefined, engine: native ? 'loading' : 'rules' });
      }
      const lines = index.sentences(vault);
      const live = new Set(lines.map((l) => clean(l.text)));
      for (const t of index.hints.keys()) if (!live.has(t)) index.hints.delete(t);
      const rows = index.collect(vault, state.memory, lines);
      const known = new Set(state.rows.map((r) => r.id));
      const added = state.rows.length ? rows.filter((r) => !known.has(r.id)) : [];
      const recent = added.length ? new Set(added.map((r) => r.date + r.text)) : state.recent;
      if (rows.length !== state.rows.length || rows.some((r, i) => r !== state.rows[i])) publish({ rows, recent });
      if (!native || state.engine === 'fallback') return;
      const todo = [...live].filter((t) => !index.hints.has(t) && t.length <= 1024);
      if (!todo.length && state.engine === 'loading') publish({ engine: 'rules' });
      for (let i = 0; i < todo.length; i += 32) {
        const batch = todo.slice(i, i + 32);
        try {
          const replies = await invoke<Hint[][]>('recognize', { lines: batch });
          if (run !== generation || vault !== S.vault) return;
          batch.forEach((t, j) => index.hints.set(t, replies[j]));
          if (i === 0) publish({ rows: index.collect(vault, state.memory, lines), engine: 'local' });
        } catch {
          if (run === generation) publish({ engine: 'fallback' });
          return;
        }
      }
      if (todo.length > 32) publish({ rows: index.collect(vault, state.memory, lines) });
    }
    const schedule = () => {
      if (path !== (S.backend?.kind ?? '') + ':' + S.vaultPath) {
        clearTimeout(timer);
        void scan();
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void scan(), 420);
    };
    const begin = () => {
      composing = true;
    };
    const end = () => {
      composing = false;
      schedule();
    };
    document.addEventListener('compositionstart', begin);
    document.addEventListener('compositionend', end);
    const off = subscribe(schedule);
    void scan();
    return () => {
      generation++;
      clearTimeout(timer);
      off();
      document.removeEventListener('compositionstart', begin);
      document.removeEventListener('compositionend', end);
    };
  }, []);
}
