/* Shared data model. Markdown files are the truth; these are their parsed form. */

export type St = 0 | 1 | 2;
export type Lang = 'zh' | 'en';
export type SecKey = 'first' | 'second';
/** Every section a day file knows about. */
export type SecName = SecKey | 'notes';
export type WorkKind = 'book' | 'film' | 'music' | 'game';

/** How a task line was written, so untouched lines are saved back byte-for-byte. */
export interface TaskFmt {
  indent: string;
  bullet: string;
  /** Whitespace between the bullet and `[`. */
  gap: string;
  /** Checkbox character as written (`x` and `X` both mean done). */
  mark: string;
  /** Whitespace between `]` and the text. */
  pad: string;
}

export interface Task {
  plan?: import('./rhythm').Plan;
  forwarded?: string;
  id: string;
  st: St;
  /** Raw markdown after the checkbox, e.g. "和 @Leo 过一遍 Q1 计划 14:00". */
  text: string;
  subs: Task[];
  /** Present on parsed tasks; new tasks get the canonical `- [ ] ` form. */
  fmt?: TaskFmt;
  /** Non-task lines that followed this task in the file (continuations, comments, blank lines). */
  after?: string[];
}

/** Where things sat in the original file. Absent on new days, which use the canonical template. */
export interface DayLayout {
  /** Section order; a number is an unknown section, the count of its lines (heading included) in `Day.extra`. */
  order: Array<SecName | number>;
  /** Heading lines as written. */
  heads: Partial<Record<SecName, string>>;
  /** Lines between a heading and the first task (or the notes body). */
  lead: Partial<Record<SecName, string[]>>;
  /** Trailing blank lines of a section. */
  tail: Partial<Record<SecName, string[]>>;
  /** File ended with a newline. */
  eol: boolean;
  /** File used CRLF line endings. */
  crlf: boolean;
}

export interface Day {
  date: string; // YYYY-MM-DD
  first: Task[];
  second: Task[];
  /** Raw markdown of the 随记 section, without its heading or surrounding blank lines. */
  notes: string;
  /** Heading language this file uses. */
  lang: Lang;
  /** Verbatim text before the first `##` section (usually the `# date` heading), one `\n` per line. */
  preamble: string;
  /** Verbatim unknown `##` sections, in file order, one `\n` per line. */
  extra: string;
  layout?: DayLayout;
}

/** Original form of a list item (works, places). */
export interface ItemSrc {
  line: string;
  /** Field signature at parse time; the raw line is reused while it still matches. */
  sig: string;
  /** Index of the section the item came from. */
  sec: number;
  after?: string[];
}

export interface PersonSrc {
  /** Front-matter lines between the `---` fences, or null when the file had none. */
  fm: string[] | null;
  lead: string[];
  tail: string[];
  eol: boolean;
}

export interface Person {
  id: string;
  name: string;
  aliases: string[];
  org?: string;
  birthday?: string; // MM-DD
  tags: string[];
  avatar?: string; // path relative to people/
  note: string;
  src?: PersonSrc;
}

export interface Work {
  title: string;
  kind: WorkKind;
  by?: string;
  st: St;
  src?: ItemSrc;
}

export interface Place {
  name: string;
  st: St;
  note?: string;
  src?: ItemSrc;
}

/** Something kept in mind for longer than a day (`lists/ongoing.md`). */
export interface Keep {
  name: string;
  st: St;
  note?: string;
  /** Other ways the journal says it; a rename keeps the old name here so its history stays attached. */
  aliases: string[];
  /** Day it was first kept (YYYY-MM-DD). */
  since?: string;
  /** Day it was finished. */
  done?: string;
  /** `key=value` pairs of the reserved comment this version does not know, kept as written. */
  meta?: string[];
  src?: ItemSrc;
}

export interface ListSec {
  /** Section key (a WorkKind for works, '' for flat lists) or null for an unknown section kept verbatim. */
  key: string | null;
  head: string | null;
  lead: string[];
  tail: string[];
  raw?: string[];
}

/** Layout of a list file (works, places) for lossless saving. */
export interface ListLayout {
  pre: string[];
  secs: ListSec[];
  eol: boolean;
  lang: Lang;
}

export interface Vault {
  days: Record<string, Day>;
  people: Person[];
  works: Work[];
  places: Place[];
  /** Names the user told the recognizer to stop suggesting (`.inkday/ignored.md`). */
  ignored?: string[];
  /** Names an older version registered as projects. Read only: they keep the recognizer from calling them people. */
  quiet?: string[];
  keeps?: Keep[];
  docs?: { works?: ListLayout; places?: ListLayout; keeps?: ListLayout };
}

/** Everything inline rendering needs to resolve names. */
export interface RenderCtx {
  vault: Vault;
  today: string;
  /** The day the line belongs to (time tokens on today are highlighted). */
  date?: string;
  lang: Lang;
}
