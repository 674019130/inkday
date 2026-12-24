import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Backend, Commit, GitStatus, Probe, Sides, SyncResult, VaultInfo, Version } from './types';

/** Emitted by the Rust watcher with vault-relative paths changed by other programs. */
export const VAULT_CHANGED_EVENT = 'vault-changed';

export function createTauriBackend(): Backend {
  let root: string | null = null;

  return {
    kind: 'tauri',
    pickVault: () => invoke<string | null>('pick_vault'),
    async openVault(path) {
      const info = await invoke<VaultInfo>('open_vault', { path });
      root = info.path;
      return info;
    },
    listFiles: () => invoke<string[]>('list_files'),
    readFile: (rel) => invoke<string | null>('read_file', { rel }),
    writeFile: (rel, content) => invoke<void>('write_file', { rel, content }),
    // A Uint8Array would be serialised as an object, so send a plain number array.
    writeBinary: (rel, bytes) => invoke<void>('write_binary', { rel, bytes: Array.from(bytes) }),
    removeFile: (rel) => invoke<void>('remove_file', { rel }),
    fileUrl(rel) {
      if (root === null) return '';
      return convertFileSrc(`${root}/${rel.replace(/^\/+/, '')}`);
    },
    onChange(cb) {
      let disposed = false;
      let unlisten: (() => void) | null = null;
      void listen<string[]>(VAULT_CHANGED_EVENT, (event) => cb(event.payload)).then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
      return () => {
        disposed = true;
        unlisten?.();
        unlisten = null;
      };
    },
    git: {
      status: () => invoke<GitStatus>('git_status'),
      commit: (message) => invoke<Commit | null>('git_commit', { message }),
      sync: () => invoke<SyncResult>('git_sync'),
      log: (limit) => invoke<Commit[]>('git_log', { limit }),
      version: (hash, path) => invoke<Version>('git_version', { hash, path }),
      sides: (path) => invoke<Sides>('git_sides', { path }),
      resolve: (path, side) => invoke<void>('git_resolve', { path, side }),
      resolveWith: (path, content) => invoke<void>('git_resolve_with', { path, content }),
      restore: (hash) => invoke<Commit>('git_restore', { hash }),
      probe: (url) => invoke<Probe>('git_probe', { url }),
      setRemote: (url) => invoke<void>('git_set_remote', { url }),
    },
  };
}
