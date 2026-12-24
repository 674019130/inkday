/* In-memory vault with a fake Git, for the browser demo (`npm run dev` without Tauri) and tests.
   Commits are real snapshots; sync pushes instantly and brings nothing in unless `clash` says the remote holds something else.
   Binary files (avatars) live outside the fake Git. */
import type { Backend, Commit, CommitFile, FileChange, GitStatus } from './types';
import { fnv, lineDiff } from '../core/lines';

export interface MemoryOptions {
  /** Remote URL shown by status; null means no remote. */
  remote?: string | null;
  path?: string;
  author?: string;
  /** Message of the commit that records the seed. */
  initialMessage?: string;
  /** Saves made before the seed, oldest first, each with the files it wrote. */
  past?: Save[];
}

export interface Save { time: number; message: string; files: Record<string, string> }

export type MemoryBackend = Backend & {
  /** Current working tree. */
  snapshot(): Record<string, string>;
  /** Simulates an edit made outside the app (another editor, a pull) and notifies `onChange` listeners. */
  externalWrite(rel: string, content: string | null): void;
  /** Simulates a remote that was written to: the next sync finds this in `rel` and cannot put it together with what is here. */
  clash(rel: string, theirs: string | null, time?: number): void;
  /** Simulates a remote that answers every request with this problem, or `offline`. null puts it right. */
  remoteSays(problem: string | null): void;
};

interface Snap {
  commit: Commit;
  files: Map<string, string>;
}

const toLines = (s: string | undefined) => (s ? s.replace(/\n$/, '').split('\n') : []);

function changesBetween(from: Map<string, string>, to: Map<string, string>): FileChange[] {
  const out: FileChange[] = [];
  for (const [path, text] of to) {
    if (!from.has(path)) out.push({ path, status: 'added' });
    else if (from.get(path) !== text) out.push({ path, status: 'modified' });
  }
  for (const path of from.keys()) if (!to.has(path)) out.push({ path, status: 'deleted' });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

function dataUrl(rel: string, bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${MIME[rel.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'};base64,${btoa(bin)}`;
}

export function createMemoryBackend(seed: Record<string, string>, opts: MemoryOptions = {}): MemoryBackend {
  const files = new Map(Object.entries(seed));
  const bins = new Map<string, Uint8Array>();
  const history: Snap[] = [];
  const listeners = new Set<(rels: string[]) => void>();
  const author = opts.author ?? 'You';
  let remote = opts.remote === undefined ? 'https://github.com/you/journal.git' : opts.remote;
  let pushed = 0;
  let counter = 0;

  let problem: string | null = null;
  const coming = new Map<string, { theirs: string | null; time: number }>();
  const torn = new Map<string, { theirs: string | null; time: number }>();
  const settle = (rel: string) => {
    if (!torn.delete(rel)) throw new Error(`${rel} is not in conflict`);
    if (torn.size) return;
    record('Merge the remote copy', true);
    pushed = history.length;
  };

  const head = () => history[history.length - 1]?.files ?? new Map<string, string>();

  function record(message: string, force = false, now = files, time = Date.now()): Commit | null {
    const prev = head();
    const changes = changesBetween(prev, now);
    if (!changes.length && !force) return null;
    const seedStr = `${++counter}\n${message}\n${time}\n${changes.map(c => c.path).join('\n')}`;
    const hash = [0, 1, 2, 3, 4].map(i => fnv(seedStr, 0x811c9dc5 + i * 7919).toString(16).padStart(8, '0')).join('');
    const stats: CommitFile[] = changes.map(c => {
      const ops = lineDiff(toLines(prev.get(c.path)), toLines(now.get(c.path)));
      return { path: c.path, add: ops.filter(o => o[0] === '+').length, del: ops.filter(o => o[0] === '-').length };
    });
    const commit: Commit = { hash, short: hash.slice(0, 7), message, time, author, files: stats };
    history.push({ commit, files: new Map(now) });
    return commit;
  }

  for (const p of opts.past ?? []) record(p.message, false, new Map([...head(), ...Object.entries(p.files)]), p.time);
  record(opts.initialMessage ?? 'Initial vault', !history.length);
  pushed = history.length;

  const find = (hash: string) => history.findIndex(s => s.commit.hash === hash || s.commit.short === hash);
  const base = import.meta.env?.BASE_URL ?? '/';

  return {
    kind: 'memory',
    pickVault: async () => opts.path ?? '/demo',
    openVault: async path => ({ path, name: path.split('/').filter(Boolean).pop() ?? 'Inkday', created: false }),
    listFiles: async () => [...files.keys()].filter(p => /\.(md|json)$/.test(p)).sort(),
    readFile: async rel => files.get(rel) ?? null,
    writeFile: async (rel, content) => void files.set(rel, content),
    writeBinary: async (rel, bytes) => void bins.set(rel, bytes),
    removeFile: async (rel) => { files.delete(rel); bins.delete(rel); },
    // Bundled demo avatars are served from public/demo/avatars/.
    fileUrl: rel => (bins.has(rel) ? dataUrl(rel, bins.get(rel)!) : `${base}demo/${rel.replace(/^people\//, '')}`),
    onChange(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    snapshot: () => Object.fromEntries(files),
    externalWrite(rel, content) {
      if (content === null) files.delete(rel);
      else files.set(rel, content);
      listeners.forEach(cb => cb([rel]));
    },
    clash: (rel, theirs, time = Date.now()) => void coming.set(rel, { theirs, time }),
    remoteSays(p) { problem = p; },
    git: {
      async status(): Promise<GitStatus> {
        return {
          repo: true,
          branch: 'main',
          remote,
          ahead: remote ? history.length - pushed : 0,
          behind: 0,
          changes: changesBetween(head(), files),
          conflicts: [...torn.keys()],
        };
      },
      async commit(message) {
        if (torn.size) throw new Error('A sync is waiting for conflicts to be resolved.');
        return record(message);
      },
      async sync() {
        if (!remote) return { ok: false, pulled: 0, pushed: 0, error: 'No remote configured' };
        if (problem) return { ok: false, pulled: 0, pushed: 0, ...(problem === 'offline' && { offline: true }), error: problem };
        coming.forEach((v, k) => torn.set(k, v));
        coming.clear();
        if (torn.size) return { ok: false, pulled: 0, pushed: 0, conflicts: [...torn.keys()] };
        const n = history.length - pushed;
        pushed = history.length;
        return { ok: true, pulled: 0, pushed: n };
      },
      log: async limit => [...history].reverse().slice(0, limit).map(s => s.commit),
      async version(hash, path) {
        const i = hash === 'HEAD' ? history.length - 1 : find(hash);
        if (i < 0) throw new Error(`Unknown commit ${hash}`);
        return { now: history[i].files.get(path) ?? null, was: history[i - 1]?.files.get(path) ?? null };
      },
      async sides(path) {
        const t = torn.get(path);
        if (!t) throw new Error(`${path} is not in conflict`);
        const mine = [...history].reverse().find(s => s.commit.files.some(f => f.path === path));
        return { mine: files.get(path) ?? null, theirs: t.theirs, mineTime: mine?.commit.time ?? null, theirsTime: t.time, binary: false };
      },
      async resolve(path, side) {
        const t = torn.get(path);
        if (t && side === 'theirs') {
          if (t.theirs == null) files.delete(path);
          else files.set(path, t.theirs);
        }
        settle(path);
      },
      async resolveWith(path, content) {
        if (torn.has(path)) files.set(path, content);
        settle(path);
      },
      async restore(hash) {
        const i = find(hash);
        if (i < 0) throw new Error(`Unknown commit ${hash}`);
        files.clear();
        for (const [p, s] of history[i].files) files.set(p, s);
        return record(`Restore ${history[i].commit.short}`, true)!;
      },
      async probe(url) {
        if (problem) return { ok: false, offline: problem === 'offline', public: false, error: problem };
        return { ok: true, offline: false, public: /\bpublic\b/.test(url) };
      },
      async setRemote(url) {
        remote = url;
      },
    },
  };
}
