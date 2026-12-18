import { useEffect, useSyncExternalStore } from 'react';
import { S, subscribe } from './store';
import { cached, detect, enabled, warmup } from './entities';
import { JournalIndex } from '../core/journalIndex';
import { fresh, type Entry, type Hint, type Memory } from '../core/records';
import type { Entity } from '../core/guess';

type Snapshot = {
  recent?: Set<string>;
  rows: Entry[];
  memory: Memory;
};
let state: Snapshot = { rows: [], memory: fresh() };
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
export function originalEntry(id: string): Entry | undefined {
  for (const list of index.cache.values()) {
    const found = list.find((f) => f.id === id);
    if (found) return found;
  }
  return undefined;
}
const toHint = (e: Entity): Hint => ({ span: e.text, label: e.label, score: e.score, decision: e.decision, source: e.source });
/** Lines are sent in slices so the first records show up before the whole journal is read. */
const SLICE = 256;
export function useJournalIndex() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>,
      generation = 0,
      composing = false;
    async function scan() {
      if (!S.ready || composing) return;
      const run = ++generation;
      const vault = S.vault;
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
        publish({ rows: [], memory, recent: undefined });
      }
      const lines = index.sentences(vault);
      const texts = lines.map((l) => l.text);
      const sync = () => {
        index.hints.clear();
        for (const t of texts) {
          const found = cached(t);
          if (found) index.hints.set(t, found.map(toHint));
        }
        return index.collect(vault, state.memory, lines);
      };
      const rows = sync();
      const known = new Set(state.rows.map((r) => r.id));
      const added = state.rows.length ? rows.filter((r) => !known.has(r.id)) : [];
      const recent = added.length ? new Set(added.map((r) => r.date + r.text)) : state.recent;
      if (rows.length !== state.rows.length || rows.some((r, i) => r !== state.rows[i])) publish({ rows, recent });
      if (!enabled()) return;
      warmup();
      const missing = texts.filter((t) => !cached(t));
      const current = () => run === generation && vault === S.vault;
      for (let i = 0; i < missing.length; i += SLICE) {
        if (!(await detect(missing.slice(i, i + SLICE), current)) || !current()) return;
        publish({ rows: sync() });
      }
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
