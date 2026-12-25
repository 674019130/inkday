/* "Say it all, I'll sort it": calls the on-device organizer (Rust `organize_input`), falls back to the
   TypeScript rules in the browser or when the native call fails, and writes only what the user accepts. */
import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { S, L, emit } from './store';
import { ensureDay, record, touch, undoable, runUndo, adoptMentions, plainOf } from './actions';
import { native } from './rhythm';
import { dayPath } from '../core/files';
import { isEmptyDay, newTask } from '../core/day';
import { registryOf } from '../core/guess';
import { finish, organizeRules, type OrganizeRequest, type OrganizeResult, type OrganizedItem } from '../core/organize';
import { appendNotes, arrange, place } from '../core/organizePlace';
import { pickOf, type IconPick } from '../core/iconsCatalog';
import type { Task } from '../core/model';
import { toast } from '../ui/toast';
import { $, $$, afterPaint } from '../ui/fx';
import { landed, travel, type Job } from '../ui/move';

let seq = 0;

/** Organized, finished and arranged for `viewDay`. Resolves null when a newer call started meanwhile. */
export async function organize(text: string, viewDay: string): Promise<OrganizeResult | null> {
  const mine = ++seq;
  const request: OrganizeRequest = { text, today: S.today, registry: registryOf(S.vault), lang: S.settings.lang };
  let res: OrganizeResult;
  try {
    res = native() ? await invoke<OrganizeResult>('organize_input', { request }) : organizeRules(request);
  } catch {
    res = organizeRules(request);
  }
  if (mine !== seq) return null;
  const done = finish(res, request);
  return { ...done, items: arrange(done.items, S.vault, viewDay) };
}

/** Writes the accepted items. One undo step takes every day back to how it was. `close` puts the preview away, in the same
    redraw that writes them out. Taken out of a note, `from.notes` is what that said before and `from.lines` is where they
    stood in it. */
export function adopt(items: OrganizedItem[], viewDay: string, close?: () => void, from?: { notes: string; lines: HTMLElement[] }): number {
  const rows = place(items, viewDay, () => crypto.randomUUID());
  if (!rows.length) { close?.(); return 0; }
  const added: Array<[Task[], Task]> = [], jobs: Job[] = [];
  const lines = from?.lines ?? (typeof document === 'undefined' ? [] : $$('.org-main'));
  const notesBefore = new Map<string, string>(from ? [[viewDay, from.notes]] : []);
  const dates = [...new Set(rows.map((r) => r.date))];
  const fresh = dates.filter((date) => !S.vault.days[date]);
  for (const date of dates) {
    const d = ensureDay(date);
    const notes = rows.flatMap((r) => (r.kind === 'note' && r.date === date ? [r.text] : []));
    if (notes.length) {
      notesBefore.set(date, d.notes);
      d.notes = appendNotes(d.notes, notes);
    }
    for (const [i, r] of rows.entries()) {
      if (r.kind !== 'task' || r.date !== date) continue;
      const t: Task = { ...newTask(r.text), subs: r.subs.map((s) => newTask(s)), ...(r.plan ? { plan: r.plan } : {}) };
      d[r.sec].push(t);
      added.push([d[r.sec], t]);
      const line = lines.find((e) => e.dataset.i === String(i));
      if (line) jobs.push({ from: line, to: t.id, day: date });
    }
    const tasks = rows.filter((r) => r.kind === 'task' && r.date === date);
    const head = tasks[0] ? plainOf(tasks[0].text) : '';
    record(
      dayPath(date),
      `organize:${seq}:${date}`,
      tasks.length > 1
        ? L(`整理出「${head}」等 ${tasks.length} 件`, `Sorted “${head}” and ${tasks.length - 1} more`)
        : tasks.length
          ? L(`整理出「${head}」`, `Sorted “${head}”`)
          : L(`随记 ${date.slice(5)}`, `Notes ${date.slice(5)}`),
    );
  }
  const up = travel(jobs, () => { close?.(); emit(); });
  afterPaint(() => added.forEach(([, t]) => !up.has(t.id) && $(`#page [data-id="${t.id}"]`)?.classList.add('born')));
  undoable(L('整理', 'Sort'), () => {
    for (const [list, t] of added.reverse()) {
      const i = list.indexOf(t);
      if (i >= 0) list.splice(i, 1);
    }
    for (const [date, notes] of notesBefore) ensureDay(date).notes = notes;
    // A day this created goes away again, file included, instead of staying behind as an empty template.
    for (const date of fresh) if (isEmptyDay(S.vault.days[date])) delete S.vault.days[date];
    emit();
    new Set([...dates, ...notesBefore.keys()]).forEach((date) => touch(dayPath(date)));
  });
  adoptMentions(dates);
  const away = dates.filter((d) => d !== viewDay).length;
  toast({
    type: 'ok',
    icon: 'check-circle',
    title: L(`收好了 · ${rows.length} 条`, `Sorted · ${rows.length}`),
    sub: away ? L(`有 ${away} 天在别的日子`, `${away} on other days`) : undefined,
    action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo },
  });
  return rows.length;
}

/* ---------- live icons ---------- */

const cache = new Map<string, IconPick>();
const wanted = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
const MAX_TEXTS = 256;

const classify = (texts: string[]) =>
  invoke<IconPick[]>('classify_icons', { texts })
    .then((ids) => texts.forEach((t, i) => ids[i] && cache.set(t, ids[i])))
    .catch(() => texts.forEach((t) => cache.set(t, pickOf(t))));

function ask() {
  const texts = [...wanted].slice(0, MAX_TEXTS);
  texts.forEach((t) => wanted.delete(t));
  if (!texts.length) return;
  void classify(texts).then(landed).then(() => {
    emit();
    ask();
  });
}

/** The same picks for a whole stretch of days, once all of them are in. */
export async function iconsFor(texts: string[]): Promise<IconPick[]> {
  const todo = native() ? [...new Set(texts)].filter((t) => !cache.has(t)) : [];
  for (let i = 0; i < todo.length; i += MAX_TEXTS) await classify(todo.slice(i, i + MAX_TEXTS));
  return texts.map((t) => cache.get(t) ?? pickOf(t));
}

/** Icons for these texts and where each one goes, never stored: the rules answer at once, the native classifier refines later
    (its answer arrives through `emit`, which re-renders every page). */
export function useIcons(texts: string[]): IconPick[] {
  useEffect(() => {
    if (!native()) return;
    const todo = texts.filter((t) => !cache.has(t) && !wanted.has(t));
    if (!todo.length) return;
    todo.forEach((t) => wanted.add(t));
    clearTimeout(timer);
    timer = setTimeout(ask, 120);
  });
  return texts.map((t) => cache.get(t) ?? { ...pickOf(t), pending: native() });
}
