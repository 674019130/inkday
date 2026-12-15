/* Line-level helpers shared by the file parsers. */

export interface Lines {
  lines: string[];
  /** Text ended with a newline (an empty text counts as ending cleanly). */
  eol: boolean;
  crlf: boolean;
}

/** Splits text into lines. CRLF files are normalised to `\n` here and restored by `joinLines`. */
export function splitLines(text: string): Lines {
  const crlf = text.includes('\r\n');
  const s = crlf ? text.replace(/\r\n/g, '\n') : text;
  if (s === '') return { lines: [], eol: true, crlf };
  const lines = s.split('\n');
  const eol = lines[lines.length - 1] === '';
  if (eol) lines.pop();
  return { lines, eol, crlf };
}

export function joinLines(lines: string[], eol: boolean, crlf = false): string {
  if (!lines.length) return '';
  const s = lines.join('\n') + (eol ? '\n' : '');
  return crlf ? s.replace(/\n/g, '\r\n') : s;
}

/** Lines of a `\n`-terminated block (the inverse of `fromLines`). */
export const toLines = (s: string): string[] => (s === '' ? [] : (s.endsWith('\n') ? s.slice(0, -1) : s).split('\n'));
export const fromLines = (ls: string[]): string => ls.map(l => l + '\n').join('');

export const isBlank = (l: string) => !l.trim();

export function trimBlank(ls: string[]): { lead: string[]; mid: string[]; tail: string[] } {
  let a = 0;
  let b = ls.length;
  while (a < b && isBlank(ls[a])) a++;
  while (b > a && isBlank(ls[b - 1])) b--;
  return { lead: ls.slice(0, a), mid: ls.slice(a, b), tail: ls.slice(b) };
}

/** 32-bit FNV-1a. */
export function fnv(s: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
