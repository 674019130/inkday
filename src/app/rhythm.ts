import { invoke } from '@tauri-apps/api/core';
import { keyOf } from '../core/dates';
import { alerts, due, type Plan } from '../core/rhythm';
import { dayPath } from '../core/files';
import { newTask, newTaskId } from '../core/day';
import { S, L, emit, locate, subscribe } from './store';
import { flush, record, undoable, ensureDay } from './actions';
import { toast } from '../ui/toast';

export const native = () => S.backend?.kind === 'tauri';
export const localKey = (name: string) => 'inkday:' + S.vaultPath + ':' + name;
export const report = (err: unknown) => toast({ type: 'bad', title: String(err) });
export function changePlan(id: string, p: Plan) {
  const f = locate(id);
  if (!f) return;
  const before = f.task.plan;
  f.task.plan = p;
  record(dayPath(f.date), id, L('调整任务安排', 'Update schedule'));
  undoable(L('任务安排', 'Schedule'), () => {
    f.task.plan = before;
    record(dayPath(f.date), id, L('撤销安排', 'Undo schedule'));
    emit();
  });
  emit();
}
export function generate() {
  const rows = due(S.vault.days, S.today);
  for (const { when, t, sec, date } of rows) {
    const copy = {
      ...newTask(t.text),
      plan: { ...t.plan, delays: [] },
      subs: t.subs.map((s) => ({ ...s, id: newTaskId(), st: 0 as const })),
    };
    // Only the latest occurrence controls the series. Removing it must stop generation.
    t.plan = { delays: t.plan?.delays };
    record(dayPath(date), t.id, L('转移重复安排', 'Advance recurrence'));
    ensureDay(when)[sec].push(copy);
    record(dayPath(when), copy.id, L('重复任务', 'Repeating task'));
  }
  if (rows.length) emit();
}
export async function backup() {
  const key = localKey('lastBackup');
  await flush();
  await invoke('backup', { reveal: false });
  localStorage.setItem(key, new Date().toISOString());
  emit();
}
let queued = Promise.resolve();
export function startRhythm() {
  let timer: number,
    signature = '',
    lastDay = '',
    active = true;
  const tick = () => {
    if (!active) return;
    generate();
    if (!native()) return;
    if (lastDay !== S.today) {
      lastDay = S.today;
      const last = localStorage.getItem(localKey('lastBackup'));
      if (localStorage.getItem(localKey('daily')) && (!last || keyOf(new Date(last)) !== S.today))
        void backup().catch(report);
    }
    const times = alerts(S.vault.days, Date.now());
    const key = JSON.stringify(times);
    if (key !== signature) {
      signature = key;
      queued = queued
        .then(() => invoke<void>('reminders', { times }))
        .catch((e) => {
          report(e);
        });
    }
  };
  const update = () => {
    clearTimeout(timer);
    timer = window.setTimeout(tick, 600);
  };
  const off = subscribe(update);
  update();
  const interval = setInterval(tick, 60000);
  return () => {
    active = false;
    off();
    clearTimeout(timer);
    clearInterval(interval);
  };
}
