/* A day told in one sentence, ready to paste anywhere. Fixed rules join it up: everything on the day is
   in it, nothing else is, and the same day always reads the same. Only the pauses inside a thing come from the model. */
import type { Lang, St } from './model';
import { addDays, fmtMonthDay } from './dates';
import type { Stop } from './iconsCatalog';
import type { Tok } from './inline';

export interface Thing {
  id: string;
  st: St;
  text: string;
  /** One of the most important ones. */
  top: boolean;
  /** Icon id from the shared catalog. */
  icon?: string;
  /** Where in `text` the picture stands: in front of the word it shows. */
  at?: number;
  /** Its pauses and picture are still being worked out. */
  pending?: boolean;
}

/** A stretch of the sentence: words of ours, or one of the user's things. `br` ends the line after it. */
export type Piece = { s: string; note?: boolean; br?: boolean } | { thing: Thing; struck: boolean };

const isWhen = (t: Tok) => t.t === 'time' || t.t === 'date';
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;
const LATIN_END = /[\w)%°]$/;
const SPOKEN = /^(today|tomorrow|yesterday)$/i;

/** The language our own words take. An English app holding a Chinese day still speaks Chinese around it. */
export function spoken(texts: string[], lang: Lang): Lang {
  const all = texts.join(' ');
  const han = all.match(/[\u3400-\u9fff]/g)?.length ?? 0;
  return han > 2 * (all.match(/[A-Za-z][\w'’-]*/g)?.length ?? 0) ? 'zh' : lang;
}

const ems = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.55 : 1), 0);

/** Things too long, or too full of commas, to be told apart in one running line. Each then takes a line of its own. */
export const crowded = (texts: string[]) =>
  texts.length > 1 && (texts.some((t) => /[，,；;。]/.test(t)) || texts.reduce((n, t) => n + ems(t), 0) / texts.length > 11);

/** What a task says when read aloud. Labels that only file it (tags, money, carry marks) are dropped, and a time
    noted at the end moves to where it would be spoken. */
export function thingText(toks: Tok[], nameOf: (t: { v: string; id: string | null }) => string, lang: Lang): string {
  const kept = toks.filter((t) => t.t !== 'tag' && t.t !== 'carry' && t.t !== 'money' && !(t.t === 'text' && !t.v));
  const blank = (t: Tok) => t.t === 'text' && !t.v.trim();
  while (kept.length && blank(kept[kept.length - 1])) kept.pop();
  let cut = kept.length;
  while (cut > 0 && (isWhen(kept[cut - 1]) || (cut < kept.length && blank(kept[cut - 1])))) cut--;
  while (cut < kept.length && blank(kept[cut])) cut++;
  const before = kept[cut - 1];
  // Only a time set apart by a space is a note on the task; "做到周三" and "by Friday" already read right.
  const apart = cut > 0 && cut < kept.length && (blank(before) || (before.t === 'text' && /\s$/.test(before.v)));
  const when = apart ? kept.splice(cut).filter(isWhen).map((t) => t.v) : [];

  let out = '';
  let who = false;
  // The spaces that end an @name are typed for the app, not the reader; between Chinese characters they close up.
  const join = (s: string) => {
    const [l, r] = [out.trimEnd(), s.trimStart()];
    out = CJK.test(l.slice(-1)) && CJK.test(r.charAt(0)) ? l + r : out + s;
  };
  for (const t of kept) {
    if (t.t === 'who') {
      if (who) out = out.trimEnd() + (lang === 'zh' ? '、' : ', ') + nameOf(t);
      else join(nameOf(t));
      who = true;
      continue;
    }
    const after = who;
    if (!blank(t)) who = false;
    if (after && t.t === 'text' && !blank(t)) join(t.v);
    else if (t.t === 'work' && t.kind !== 'game') out += lang === 'en' && !CJK.test(t.v) ? `“${t.v}”` : `《${t.v}》`;
    else if (t.t === 'url') out += t.v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    else out += t.v;
  }
  out = out.replace(/\s+/g, ' ').trim().replace(/[。；;，,、.]+$/, '');
  if (!when.length) return out;
  if (lang === 'zh') {
    const w = when.join(' ');
    return w + (LATIN_END.test(w) ? ' ' : '') + out;
  }
  if (/\b(at|on|by|until|till|before|after|from)$/i.test(out)) return `${out} ${when.join(' ')}`;
  return when.reduce((s, w) => `${s} ${SPOKEN.test(w) ? '' : /[:：]/.test(w) ? 'at ' : 'on '}${w}`, out);
}

/** The thing as it is read aloud, with the pauses its writer left out, and the picture's place moved along with its word. */
export function withStops(text: string, stops: Stop[] = [], at = 0): { text: string; at: number } {
  let [out, last, moved] = ['', 0, at];
  for (const s of stops) {
    out += text.slice(last, s.at).trimEnd() + s.mark;
    last = s.at;
    if (s.at <= at) moved = at + out.length - s.at;
  }
  return { text: out + text.slice(last), at: moved };
}

/** Joins things so that a comma inside one of them never looks like the end of it. */
function list(things: Thing[], lang: Lang, struck = false, rows = false): Piece[] {
  const all = things.map((t) => t.text).join('');
  const sep = rows
    ? lang === 'zh' ? '；' : ';'
    : lang === 'zh' ? (/[，,；]/.test(all) ? '；' : all.includes('、') ? '，' : '、') : /[,;]/.test(all) ? '; ' : ', ';
  return things.flatMap((thing, i): Piece[] => {
    const left = things.length - 1 - i;
    const and = !rows && lang === 'en' && left === 1;
    return [
      { thing, struck },
      ...(thing.st === 1 ? [{ s: lang === 'zh' ? '（进行中）' : ' (in progress)', note: true }] : []),
      ...(left ? [{ s: and ? (sep === '; ' ? '; and ' : things.length > 2 ? ', and ' : ' and ') : sep, ...(rows && { br: true }) }] : []),
    ];
  });
}

/** The same day with a line for every thing: a lead, then its things, one under another. */
function composeRows(xs: Thing[], day: string, past: boolean, zh: boolean): Piece[] {
  const lang: Lang = zh ? 'zh' : 'en';
  const done = xs.filter((t) => t.st === 2);
  const open = xs.filter((t) => t.st !== 2).map((t) => (past ? { ...t, st: 0 as St } : t));
  const groups: Array<[string, Thing[], boolean?]> = past || !open.length
    ? [[zh ? '做完了' : 'Done', done], [zh ? '没顾上' : 'Didn’t get to', open]]
    : [[zh ? '想做' : 'To do', open.filter((t) => t.top)], [zh ? '别忘了' : 'Don’t forget', open.filter((t) => !t.top)], [zh ? '已经做完' : 'Done', done, true]];
  const said = groups.filter(([, ts]) => ts.length).map(([lead, ts, struck], i): Piece[] => [
    { s: i ? `${lead}${zh ? '：' : ':'}` : zh ? `${day}${lead}：` : `${day}. ${lead}:`, br: true },
    ...list(ts, lang, struck, true),
    { s: zh ? '。' : '.', br: true },
  ]);
  const out = said.flat();
  if (!open.length) out.push({ s: zh ? '放晴了。' : 'And it cleared.' });
  else out[out.length - 1] = { s: zh ? '。' : '.' };
  return out;
}

export function dayWord(date: string, today: string, lang: Lang): string {
  if (date === today) return lang === 'zh' ? '今天' : 'Today';
  if (date === addDays(today, -1)) return lang === 'zh' ? '昨天' : 'Yesterday';
  if (date === addDays(today, 1)) return lang === 'zh' ? '明天' : 'Tomorrow';
  return fmtMonthDay(date, lang);
}

/** The whole day as one sentence. Empty when there is nothing to say. */
export function compose(things: Thing[], date: string, today: string, lang: Lang): Piece[] {
  const xs = things.filter((t) => t.text);
  if (!xs.length) return [];
  const zh = lang === 'zh';
  const day = dayWord(date, today, lang);
  const done = xs.filter((t) => t.st === 2);
  const open = xs.filter((t) => t.st !== 2);
  if (crowded(xs.map((t) => t.text))) return composeRows(xs, day, date < today, zh);
  const w = (s: string): Piece => ({ s });

  // "把…做完了" and "On the list:" hold a verb or a bare noun equally well, so nothing has to be rewritten.
  if (!open.length)
    return zh
      ? [w(`${day}把`), ...list(done, lang), w(done.length > 1 ? '都做完了，放晴了。' : '做完了，放晴了。')]
      : [w(`${day} I finished `), ...list(done, lang), w(', and it cleared.')];

  if (date < today) {
    const left = list(open.map((t) => ({ ...t, st: 0 as St })), lang);
    if (!done.length) return [w(zh ? `${day}没顾上` : `${day} I didn’t get to `), ...left, w(zh ? '。' : '.')];
    return zh
      ? [w(`${day}把`), ...list(done, lang), w('做完了，没顾上'), ...left, w('。')]
      : [w(`${day} I finished `), ...list(done, lang), w(', but didn’t get to '), ...left, w('.')];
  }

  const top = open.filter((t) => t.top);
  const rest = open.filter((t) => !t.top);
  const clauses: Piece[][] = [];
  const near = date <= addDays(today, 1);
  if (top.length) clauses.push([w(zh ? `${day}想做：` : near ? `On ${day.toLowerCase()}’s list: ` : `On the list for ${day}: `), ...list(top, lang)]);
  if (rest.length) {
    const lead = zh ? '别忘了' : 'don’t forget ';
    clauses.push([w(top.length ? lead : zh ? `${day}${lead}` : `${near ? day : `On ${day}`}, ${lead}`), ...list(rest, lang)]);
  }
  if (done.length) clauses.push([...list(done, lang, true), w(zh ? '已经做完' : done.length > 1 ? ' are done' : ' is done')]);
  const split = zh ? (clauses.some((c) => c.some((p) => 's' in p && p.s === '；')) ? '。' : '；') : '; ';
  return [...clauses.flatMap((c, i) => (i ? [w(split), ...c] : c)), w(zh ? '。' : '.')];
}

/** A day told where its date already stands beside it, so nothing in it says when: what got done, then what did not. One
    line, or one for every thing when they are too long to run on. */
export function recount(things: Thing[], date: string, today: string, lang: Lang): Piece[][] {
  const xs = things.filter((t) => t.text);
  const zh = lang === 'zh', past = date < today;
  const done = xs.filter((t) => t.st === 2);
  const open = xs.filter((t) => t.st !== 2).map((t) => (past ? { ...t, st: 0 as St } : t));
  const lead = past ? (zh ? '没顾上' : 'Didn’t get to') : done.length ? (zh ? '还想做' : 'Still to do') : zh ? '想做' : 'To do';
  if (crowded(xs.map((t) => t.text))) {
    const each = (ts: Thing[]): Piece[][] => ts.map((thing) => [{ thing, struck: false }, ...(thing.st === 1 ? [{ s: zh ? '（进行中）' : ' (in progress)', note: true }] : [])]);
    return [...each(done), ...(open.length ? [[{ s: `${lead}${zh ? '：' : ':'}` }]] : []), ...each(open)];
  }
  const stop = { s: zh ? '。' : '.' };
  const line: Piece[] = [
    ...(done.length ? [...list(done, lang), stop] : []),
    ...(open.length ? [{ s: zh || past ? lead : `${lead}:` }, ...list(open, lang), stop] : []),
  ];
  return line.length ? [line] : [];
}

const spaced = (a: string, b: string) => !CJK.test(a) || !CJK.test(b);
/** Punctuation that never takes a space before it. */
const TIGHT = /^[、，。；：）,.;:]/;

/** Every piece with the space before it settled: Chinese closes up, Latin letters, digits and pictures keep a gap. */
export function lay(pieces: Piece[], say: (t: Thing) => string = (t) => t.text): Array<{ s: string; p: Piece }> {
  let last = '';
  return pieces.map((p) => {
    const raw = 's' in p ? p.s.trim() : say(p.thing);
    const first = [...raw][0] ?? '';
    const gap = last && !TIGHT.test(raw) && !/[、，。；：（(“]/.test(last) && !/^（/.test(raw) && spaced(last, first);
    last = 's' in p && p.br ? '' : ([...raw].at(-1) ?? last);
    return { s: (gap ? ' ' : '') + raw, p };
  });
}

export const asText = (pieces: Piece[], say?: (t: Thing) => string) => lay(pieces, say).map(({ s, p }) => ('s' in p && p.br ? `${s}\n` : s)).join('');

const SKY = ['☁️', '🌤️', '☀️'] as const;
/** 0 waiting, 1 under way, 2 cleared. */
export function moodOf(things: Array<{ st: St }>): St {
  if (things.length && things.every((t) => t.st === 2)) return 2;
  return things.some((t) => t.st) ? 1 : 0;
}

/** A thing's words before and after its picture. */
export const cut = (t: Thing): [string, string] => [t.text.slice(0, t.at ?? 0).trimEnd(), t.text.slice(t.at ?? 0).trimStart()];

/** The same sentence with a picture in front of the word it shows, opened by the day's weather. */
export function asEmoji(pieces: Piece[], emojiOf: (id: string | undefined) => string): string {
  const things = pieces.flatMap((p) => ('thing' in p ? [p.thing] : []));
  if (!things.length) return '';
  const mood = moodOf(things);
  return `${SKY[mood]} ${asText(pieces, (t) => {
    if (t.st === 2 && mood < 2) return `✅ ${t.text}`;
    const [a, b] = cut(t);
    return `${a}${a && ' '}${emojiOf(t.icon)} ${b}`;
  })}`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Rich text for editors and mail: what matters most is bold, what is done is struck through. */
export const asHtml = (pieces: Piece[]) =>
  `<p>${lay(pieces)
    .map(({ s, p }) => {
      const tag = 's' in p ? '' : p.struck ? 's' : p.thing.top ? 'b' : '';
      const body = esc(s.trimStart());
      return (s.startsWith(' ') ? ' ' : '') + (tag ? `<${tag}>${body}</${tag}>` : body) + ('s' in p && p.br ? '<br>' : '');
    })
    .join('')}</p>`;
