/* In-memory vault with a fake Git, for the browser demo (`npm run dev` without Tauri) and tests.
   Commits are real snapshots with line diffs; sync pushes instantly and never pulls anything.
   Binary files (avatars) live outside the fake Git. */
import type { Backend, Commit, CommitFile, DiffLine, FileChange, GitStatus } from './types';
import { fnv } from '../core/lines';

export interface MemoryOptions {
  /** Remote URL shown by status; null means no remote. */
  remote?: string | null;
  path?: string;
  author?: string;
  /** Message of the commit that records the seed. */
  initialMessage?: string;
}

export type MemoryBackend = Backend & {
  /** Current working tree. */
  snapshot(): Record<string, string>;
  /** Simulates an edit made outside the app (another editor, a pull) and notifies `onChange` listeners. */
  externalWrite(rel: string, content: string | null): void;
};

interface Snap {
  commit: Commit;
  files: Map<string, string>;
}

type Op = ['+' | '-' | ' ', string];

const toLines = (s: string | undefined) => (s ? s.replace(/\n$/, '').split('\n') : []);

/** Line diff by LCS after trimming the common prefix and suffix. */
export function lineDiff(a: string[], b: string[]): Op[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e);
  const B = b.slice(s, b.length - e);
  const n = A.length;
  const m = B.length;
  const mid: Op[] = [];
  if (n * m > 4e6) {
    A.forEach(x => mid.push(['-', x]));
    B.forEach(x => mid.push(['+', x]));
  } else {
    const w = m + 1;
    const dp = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) dp[i * w + j] = A[i] === B[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) {
        mid.push([' ', A[i++]]);
        j++;
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) mid.push(['-', A[i++]]);
      else mid.push(['+', B[j++]]);
    }
    while (i < n) mid.push(['-', A[i++]]);
    while (j < m) mid.push(['+', B[j++]]);
  }
  const same = (x: string): Op => [' ', x];
  return [...a.slice(0, s).map(same), ...mid, ...a.slice(a.length - e).map(same)];
}

/** Changed lines with `ctx` lines of context; each hunk is introduced by the nearest heading above it. */
function hunks(ops: Op[], ctx = 2): DiffLine[] {
  const keep = ops.map(() => false);
  ops.forEach((o, i) => {
    if (o[0] === ' ') return;
    for (let k = Math.max(0, i - ctx); k <= Math.min(ops.length - 1, i + ctx); k++) keep[k] = true;
  });
  const out: DiffLine[] = [];
  let heading: string | null = null;
  let open = false;
  let first = true;
  ops.forEach((o, i) => {
    if (!keep[i]) open = false;
    else {
      if (!open) {
        if (heading) out.push(['@', heading]);
        else if (!first) out.push(['@', '…']);
        open = true;
        first = false;
      }
      out.push(o);
    }
    if (o[0] !== '-' && /^#{1,3}\s/.test(o[1])) heading = o[1];
  });
  return out;
}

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

  const head = () => history[history.length - 1]?.files ?? new Map<string, string>();

  function record(message: string, force = false): Commit | null {
    const prev = head();
    const changes = changesBetween(prev, files);
    if (!changes.length && !force) return null;
    const time = Date.now();
    const seedStr = `${++counter}\n${message}\n${time}\n${changes.map(c => c.path).join('\n')}`;
    const hash = [0, 1, 2, 3, 4].map(i => fnv(seedStr, 0x811c9dc5 + i * 7919).toString(16).padStart(8, '0')).join('');
    const stats: CommitFile[] = changes.map(c => {
      const ops = lineDiff(toLines(prev.get(c.path)), toLines(files.get(c.path)));
      return { path: c.path, add: ops.filter(o => o[0] === '+').length, del: ops.filter(o => o[0] === '-').length };
    });
    const commit: Commit = { hash, short: hash.slice(0, 7), message, time, author, files: stats };
    history.push({ commit, files: new Map(files) });
    return commit;
  }

  record(opts.initialMessage ?? 'Initial vault', true);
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
    git: {
      async status(): Promise<GitStatus> {
        return {
          repo: true,
          branch: 'main',
          remote,
          ahead: history.length - pushed,
          behind: 0,
          changes: changesBetween(head(), files),
          conflicts: [],
        };
      },
      commit: async message => record(message),
      async sync() {
        if (!remote) return { ok: false, pulled: 0, pushed: 0, error: 'No remote configured' };
        const n = history.length - pushed;
        pushed = history.length;
        return { ok: true, pulled: 0, pushed: n };
      },
      log: async limit => [...history].reverse().slice(0, limit).map(s => s.commit),
      async diff(hash) {
        const i = find(hash);
        if (i < 0) return [];
        const before = i ? history[i - 1].files : new Map<string, string>();
        const after = history[i].files;
        return changesBetween(before, after).flatMap(c => [
          ['@', c.path] as DiffLine,
          ...hunks(lineDiff(toLines(before.get(c.path)), toLines(after.get(c.path)))),
        ]);
      },
      async resolve() {},
      async restore(hash) {
        const i = find(hash);
        if (i < 0) throw new Error(`Unknown commit ${hash}`);
        files.clear();
        for (const [p, s] of history[i].files) files.set(p, s);
        return record(`Restore ${history[i].commit.short}`, true)!;
      },
      async setRemote(url) {
        remote = url;
      },
    },
  };
}
