/* Keeps the view each day was last written under (core/windows.ts). */
import { readWindows, type Seen, type Windows } from '../core/windows';

const KEY = 'inkday.windows';
let all: Windows | null = null;

export const windows = (): Windows => {
  try { all ??= readWindows(localStorage.getItem(KEY)); } catch { all = {}; }
  return all;
};

export function noteWindow(k: string, seen: Seen) {
  all = { ...windows(), [k]: seen };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private window */ }
}
