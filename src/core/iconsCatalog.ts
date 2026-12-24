/* The fixed icon vocabulary shared by the frontend, the Rust rules (`src-tauri/src/ml/organize.rs` reads the
   same JSON) and the model that will later pick icons by meaning. Ids are stable: they may be stored, so an id
   is never renamed or reused; retire one by leaving it unused. */
import CATALOG from './iconsCatalog.json';

export interface IconDef {
  id: string;
  emoji: string;
  /** The family it belongs to. When a thing's family is clear but the exact picture is not, the family's own stands in. */
  kind: string;
  zh: string[];
  en: string[];
}

export const ICONS: readonly IconDef[] = CATALOG.icons;
export const FALLBACK_ICON: string = CATALOG.fallback;
export const ICON_IDS: readonly string[] = ICONS.map((i) => i.id);
const BY_ID = new Map(ICONS.map((i) => [i.id, i]));

export const emojiOf = (id: string | null | undefined) => (BY_ID.get(id ?? '') ?? BY_ID.get(FALLBACK_ICON)!).emoji;
export const isIconId = (id: string) => BY_ID.has(id);

const WORD = /[a-z0-9']/;
/** ASCII-only lowercase keeps every offset stable (Rust uses `to_ascii_lowercase` for the same reason). */
export const low = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** Where `kw` occurs in `hay` (already lowercased) as a whole word, no ASCII letter or digit on either side; or -1. */
function wordAt(hay: string, kw: string): number {
  for (let i = hay.indexOf(kw); i >= 0; i = hay.indexOf(kw, i + 1)) {
    if (!WORD.test(hay[i - 1] ?? ' ') && !WORD.test(hay[i + kw.length] ?? ' ')) return i;
  }
  return -1;
}
export const hasWord = (hay: string, kw: string) => wordAt(hay, kw) >= 0;

/** A picture and the place for it: the UTF-16 offset of the word it stands in front of. */
export interface IconPick {
  icon: string;
  at: number;
  stops?: Stop[];
  /** The rules' first guess; the model has not answered yet. */
  pending?: boolean;
}
/** A pause the writer left out: `mark` stands before the character at `at` and takes the place of any space there. */
export interface Stop { at: number; mark: string }

/** The icon whose longest keyword occurs in `text`; ties go to the earlier icon in the catalog.
    Chinese keywords match anywhere, English keywords only as whole words. */
export function pickOf(text: string): IconPick {
  const hay = low(text);
  let best: IconPick = { icon: FALLBACK_ICON, at: 0 };
  let len = 0;
  const seen = (icon: string, kw: string, at: number) => { if (at >= 0) [best, len] = [{ icon, at }, kw.length]; };
  for (const icon of ICONS) {
    for (const kw of icon.zh) if (kw.length > len) seen(icon.id, kw, hay.indexOf(low(kw)));
    for (const kw of icon.en) if (kw.length > len) seen(icon.id, kw, wordAt(hay, kw));
  }
  return { icon: best.icon, at: outsideQuotes(text, best.at) };
}

const QUOTES: Record<string, string> = { '《': '》', '“': '”', '「': '」', '『': '』', '〈': '〉' };
/** A picture never opens up a title: inside 《…》 or “…” it moves in front of the mark. */
function outsideQuotes(text: string, at: number): number {
  for (let i = 0; i < at; i++) if (QUOTES[text[i]] && text.indexOf(QUOTES[text[i]], i) >= at) return i;
  return at;
}

export const iconOf = (text: string) => pickOf(text).icon;
export const classifyIcons = (texts: string[]) => texts.map(iconOf);
