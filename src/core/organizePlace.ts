/* From organized items to lines in day files. Pure: the vault is read, never changed, so the preview can
   show exactly what accepting will write. */
import type { SecKey, Vault } from './model';
import type { Plan } from './rhythm';
import type { OrganizedItem } from './organize';
import { writeMention } from './guess';

/** At most this many open "most important" tasks per day (DESIGN_BRIEF: three or fewer). */
export const FIRST_CAP = 3;

const openFirst = (v: Vault, date: string) => (v.days[date]?.first ?? []).filter((t) => !t.forwarded && t.st !== 2).length;

/** Buckets as the preview should first show them. On the day being viewed, when nothing was said to matter
    most and it has no open priority yet, the first task said becomes it. Past the cap, on any day, the rest
    drop to second. */
export function arrange(items: OrganizedItem[], v: Vault, viewDay: string): OrganizedItem[] {
  const out = items.map((it) => ({ ...it }));
  const dates = [...new Set(out.filter((it) => it.bucket !== 'note').map((it) => it.targetDate ?? viewDay))];
  for (const date of dates) {
    const tasks = out.filter((it) => it.bucket !== 'note' && (it.targetDate ?? viewDay) === date);
    let room = FIRST_CAP - openFirst(v, date);
    if (date === viewDay && !tasks.some((it) => it.bucket === 'first') && room === FIRST_CAP) tasks[0].bucket = 'first';
    for (const it of tasks) {
      if (it.bucket !== 'first') continue;
      if (room > 0) room--;
      else it.bucket = 'second';
    }
  }
  return out;
}

export type Placement =
  | { kind: 'task'; date: string; sec: SecKey; text: string; subs: string[]; plan?: Plan }
  | { kind: 'note'; date: string; text: string };

/** The phrase with registered people written as `@name` (never a new contact: only names already known). */
export function withMentions(it: OrganizedItem): string {
  let text = it.text;
  const people = (it.entities ?? []).filter((e) => e.label === 'person' && e.source === 'user_override').sort((a, b) => b.start - a.start);
  for (const e of people) {
    if (text[e.start - 1] === '@') continue;
    text = writeMention(text, e.start, e.text) ?? text;
  }
  return text;
}

/** The task line without its checkbox: mentions, then the time inline ("15:00–16:00"). */
export const lineOf = (it: OrganizedItem) => withMentions(it) + (it.alarm ? ' ' + it.alarm + (it.endTime ? '–' + it.endTime : '') : '');

/** What accepting writes. `series` names a new repeat series (Schedule uses `crypto.randomUUID`). */
export function place(items: OrganizedItem[], viewDay: string, series: () => string): Placement[] {
  return items.map((it): Placement => {
    const date = it.targetDate ?? viewDay;
    if (it.bucket === 'note') return { kind: 'note', date, text: it.text };
    const repeat = it.repeat ?? undefined;
    const hold = it.hold ?? undefined;
    const alarm = it.alarm ?? undefined;
    const plan: Plan | undefined =
      repeat || hold || alarm
        ? { hold, repeat, every: it.every || 1, alarm, anchor: repeat ? date : undefined, series: repeat ? series() : undefined, delays: [] }
        : undefined;
    return { kind: 'task', date, sec: it.bucket, text: lineOf(it), subs: it.subs ?? [], ...(plan ? { plan } : {}) };
  });
}

/** Notes said in one go become one paragraph after the day's notes (`Day.notes` keeps no trailing newline). */
export const appendNotes = (notes: string, add: string[]) => [notes.trimEnd(), add.join('\n')].filter(Boolean).join('\n\n');
