/* A block of text pasted where a task is being written becomes one task per line. */
import type { St } from './model';

export interface PastedTask {
  text: string;
  st: St;
  /** Indented under the line before it. */
  sub: boolean;
}

/* Bullets and numbers people type by hand: `-`, `•`, `1.`, `1)`, `1、`, `（1）`. A digit right after
   `3.` reads as a number like 3.5, not as a list marker. */
const MARK = /^(?:[-*+•·▪◦]|\d{1,3}[.)、．]|[（(]\d{1,3}[)）])(?=\D|$)\s*/;
const BOX = /^\[([ xX/])\]\s*/;

/** The tasks in `text`, or null when it is a single line and should be typed in as it is. */
export function pastedTasks(text: string): PastedTask[] | null {
  const raw = text.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  if (raw.length < 2) return null;
  const rows = raw.map(l => {
    const indent = (l.match(/^[ \t\u3000]*/)?.[0] ?? '').replace(/\t|\u3000/g, '  ').length;
    let s = l.trim();
    let marked = false;
    let st: St = 0;
    const m = s.match(MARK);
    if (m) { s = s.slice(m[0].length); marked = true; }
    const b = s.match(BOX);
    if (b) { s = s.slice(b[0].length); st = b[1] === ' ' ? 0 : b[1] === '/' ? 1 : 2; marked = true; }
    return { indent, text: s.trim(), marked, st };
  });
  // "今天最重要的事：" above a list introduces it; it is not one of the things to do.
  if (!rows[0].marked && /[:：]$/.test(rows[0].text) && rows.slice(1).some(r => r.marked)) rows.shift();
  const base = Math.min(...rows.map(r => r.indent));
  const out: PastedTask[] = [];
  for (const r of rows) if (r.text) out.push({ text: r.text, st: r.st, sub: r.indent > base && out.length > 0 });
  return out.length ? out : null;
}
