/* The app talks to the disk and to Git only through this interface.
   tauri.ts implements it natively; memory.ts implements it in the browser for the demo and tests. */

export interface FileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflict';
}

export interface GitStatus {
  repo: boolean;
  branch: string;
  remote: string | null;
  ahead: number;
  behind: number;
  changes: FileChange[];
  conflicts: string[];
}

export interface CommitFile {
  path: string;
  add: number;
  del: number;
}

export interface Commit {
  hash: string;
  short: string;
  message: string;
  /** Unix time in milliseconds. */
  time: number;
  author: string;
  files: CommitFile[];
}

/** One line of a unified diff: '+' added, '-' removed, ' ' context, '@' hunk/section header. */
export type DiffLine = ['+' | '-' | ' ' | '@', string];

export interface SyncResult {
  ok: boolean;
  pulled: number; // commits fetched from remote and applied
  pushed: number; // commits pushed
  offline?: boolean; // remote unreachable
  conflicts?: string[]; // files left in conflict (rebase paused)
  error?: string;
}

export interface VaultInfo {
  path: string;
  name: string;
  created: boolean; // folders were created / git was initialised just now
}

export interface Backend {
  kind: 'tauri' | 'memory';
  /** Native folder picker. Returns null when cancelled. */
  pickVault(): Promise<string | null>;
  /** Ensures journal/, people/, lists/, .inkday/ exist and the folder is a Git repo. */
  openVault(path: string): Promise<VaultInfo>;
  /** Relative paths (forward slashes) of every *.md / *.json under the vault, excluding .git. */
  listFiles(): Promise<string[]>;
  readFile(rel: string): Promise<string | null>;
  /** Atomic write (temp file + rename). Creates parent folders. */
  writeFile(rel: string, content: string): Promise<void>;
  writeBinary(rel: string, bytes: Uint8Array): Promise<void>;
  removeFile?(rel: string): Promise<void>;
  /** A URL the webview can load for a file inside the vault (avatars). */
  fileUrl(rel: string): string;
  /** External changes only (writes made through this interface are not reported). Debounced. */
  onChange(cb: (rels: string[]) => void): () => void;
  git: {
    status(): Promise<GitStatus>;
    /** `git add -A && git commit -m`; null when there is nothing to commit. */
    commit(message: string): Promise<Commit | null>;
    /** fetch → pull --rebase --autostash → push. */
    sync(): Promise<SyncResult>;
    log(limit: number): Promise<Commit[]>;
    diff(hash: string): Promise<DiffLine[]>;
    /** Take one side for a conflicted file; continues the rebase when none are left. */
    resolve(path: string, side: 'ours' | 'theirs'): Promise<void>;
    /** Make the working tree match `hash` and record it as a new commit. History is never rewritten. */
    restore(hash: string): Promise<Commit>;
    setRemote(url: string | null): Promise<void>;
  };
}
