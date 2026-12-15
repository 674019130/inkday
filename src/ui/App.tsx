import { useJournalIndex } from '../app/records';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { fmtMonthDay } from '../core/dates';
import { S, L, emit, locate, projOf, saveSettings, useApp } from '../app/store';
import { go, moveFocus, moveTomorrow, removeTask, runUndo, setFocus, setStatus, stepDay, toggleHeat } from '../app/actions';
import { syncNow } from '../app/sync';
import { Backdrop } from './Backdrop';
import { Sidebar } from './Sidebar';
import { Overlay } from './Overlay';
import { Page } from './Page';
import { $, $$, shake } from './fx';
import { cx, Icon } from './bits';

const TITLES = () => ({
  today: fmtMonthDay(S.ui.day, S.settings.lang),
  records: L('记录','Records'),
  board: L('看板', 'Board'),
  lists: L('清单', 'Lists'),
  git: L('同步', 'Sync'),
  people: L('联系人', 'People'),
  project: projOf(S.ui.proj)?.name || L('项目', 'Project'),
  settings: L('设置', 'Settings'),
});

function Toolbar() {
  const { ui, today } = S;
  const isToday = ui.view === 'today';
  const setSb = () => { ui.sidebar = !ui.sidebar; emit(); };
  return (
    <header className="toolbar" id="toolbar" data-tauri-drag-region>
      <button className="tb-btn" onClick={setSb} data-tip={ui.sidebar ? L('收起侧栏', 'Hide sidebar') : L('展开侧栏', 'Show sidebar')} data-kbd="⌘ \"><Icon n="sidebar" /></button>
      {isToday && (
        <div className="tb-seg">
          <button className="tb-btn" onClick={() => stepDay(-1)} data-tip={L('前一天', 'Previous day')} data-kbd="⌘ ["><Icon n="chevron-left" /></button>
          <button className="tb-btn" onClick={() => stepDay(1)} data-tip={L('后一天', 'Next day')} data-kbd="⌘ ]"><Icon n="chevron-right" /></button>
        </div>
      )}
      <span className="tb-title" data-tauri-drag-region>{TITLES()[ui.view]}</span>
      <span className="sp" data-tauri-drag-region />
      {S.backend?.kind === "memory" && "__TAURI_INTERNALS__" in window && <button className="today-chip demo-start" onClick={() => void import('../main-boot').then(({switchVault}) => switchVault())}>{L('示例不保存，选择日记文件夹', 'Unsaved sample, choose journal folder')}</button>}
      {isToday && <button className="today-chip" hidden={ui.day === today} onClick={() => go('today', { day: today })} data-tip={L('回到今天', 'Back to today')} data-kbd="T">{L('今天', 'Today')}</button>}
      {!ui.sidebar && <button className="tb-btn" onClick={() => { ui.overlay = 'palette'; emit(); }} data-tip={L('搜索', 'Search')} data-kbd="⌘ K"><Icon n="search" /></button>}
      <button className="tb-btn" onClick={() => { ui.overlay = 'cheat'; emit(); }} data-tip={L('快捷键', 'Shortcuts')} data-kbd="?"><Icon n="keyboard" /></button>
      <button className={cx('tb-btn', ui.view === 'settings' && 'on')} onClick={() => go('settings')} data-tip={L('设置', 'Settings')} data-kbd="⌘ ,"><Icon n="settings" /></button>
    </header>
  );
}

function useTooltip() {
  useEffect(() => {
    const tip = $('#tip')!;
    let t: ReturnType<typeof setTimeout> | undefined, warm = 0;
    const over = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>('[data-tip]');
      clearTimeout(t);
      if (!el) { tip.classList.remove('on'); return; }
      const show = () => {
        tip.replaceChildren(el.dataset.tip || '');
        if (el.dataset.kbd) {
          const g = document.createElement('span');
          g.className = 'kbd-group';
          el.dataset.kbd.split(' ').forEach(k => { const kb = document.createElement('kbd'); kb.textContent = k; g.append(kb); });
          tip.append(g);
        }
        const r = el.getBoundingClientRect();
        tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
        tip.style.top = (r.bottom + 8 + tip.offsetHeight > innerHeight ? r.top - 8 - tip.offsetHeight : r.bottom + 8) + 'px';
        tip.classList.add('on');
        warm = Date.now();
      };
      t = setTimeout(show, Date.now() - warm < 900 ? 0 : 550);
    };
    const down = () => { clearTimeout(t); tip.classList.remove('on'); };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', down);
    return () => { document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', down); };
  }, []);
}

function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = S.ui;
      const mod = e.metaKey || e.ctrlKey, k = e.key;
      if (ui.overlay) return;
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if (mod && k === 'k') { e.preventDefault(); ui.overlay = 'palette'; emit(); return; }
      if (mod && k === ',') { e.preventDefault(); go('settings'); return; }
      if (mod && k === 's') { e.preventDefault(); void syncNow(true); return; }
      if (typing) return;
      const views = ['today', 'board', 'lists', 'people', 'git'] as const;
      if (mod && /^[1-5]$/.test(k)) { e.preventDefault(); const v = views[+k - 1]; if (v === 'today') go('today', { day: S.today, force: true }); else go(v); return; }
      if (mod && k === '[') { e.preventDefault(); stepDay(-1); return; }
      if (mod && k === ']') { e.preventDefault(); stepDay(1); return; }
      if (mod && k === 'z') { e.preventDefault(); runUndo(); return; }
      if (mod && k === '\\') { e.preventDefault(); ui.sidebar = !ui.sidebar; emit(); return; }
      if (mod && e.shiftKey && k.toLowerCase() === 'l') { e.preventDefault(); toggleTheme(); return; }
      if (mod && k === 'ArrowRight' && ui.focus) { e.preventDefault(); moveTomorrow(ui.focus); return; }
      if (mod) return;
      if (k === '?') { e.preventDefault(); ui.overlay = 'cheat'; emit(); return; }
      if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); moveFocus(1); return; }
      if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); moveFocus(-1); return; }
      if (k === 't') { go('today', { day: S.today }); return; }
      if (k === 'y') { toggleHeat(); return; }
      if (k === 'm') {
        e.preventDefault();
        if (ui.view !== 'today') go('today', { day: S.today });
        requestAnimationFrame(() => document.querySelector<HTMLElement>('.notes-ed .n-doc')?.focus());
        return;
      }
      if (k === 'n') {
        e.preventDefault();
        const sec = (document.activeElement?.closest?.('[data-sec]') as HTMLElement | null)?.dataset.sec === 'second' ? 'second' : 'first';
        if (ui.view !== 'today') go('today', { day: S.today });
        ui.adding = { sec, date: ui.day };
        emit();
        return;
      }
      if (k === 'Escape') { setFocus(null); return; }
      if (!ui.focus) {
        if (k === ' ' || k === 'x') { e.preventDefault(); const f = $$('#page .task[data-id]:not(.add-input), #page .card')[0]; if (f) { setFocus(f.dataset.id || null); shake(f); } }
        return;
      }
      const f = locate(ui.focus);
      if (!f) return;
      if (k === ' ') { e.preventDefault(); setStatus(ui.focus, ((f.task.st + 1) % 3) as 0 | 1 | 2); }
      if (k === 'x') { e.preventDefault(); setStatus(ui.focus, f.task.st === 2 ? 0 : 2); }
      if (k === 'Enter' || k === 'e') { e.preventDefault(); ui.editing = ui.focus; emit(); }
      if (k === 'Backspace' || k === 'Delete') {
        e.preventDefault();
        const fs = $$('#page .task[data-id]:not(.add-input), #page .card'), i = fs.findIndex(x => x.dataset.id === ui.focus);
        const next = fs[i + 1] || fs[i - 1];
        removeTask(ui.focus);
        setTimeout(() => setFocus(next?.dataset.id || null, false), 300);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

export function toggleTheme() {
  saveSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' });
}

/** A new theme or weather lands in one step. Left to themselves, hundreds of elements would fade
    on their own durations while the sky photos swap at once, which reads as flicker; instead every
    transition is held for the switch, and where the webview can, the whole window crossfades. */
function restyle(apply: () => void) {
  const root = document.documentElement;
  const run = () => {
    root.classList.add('theming');
    apply();
    void root.offsetWidth;
    requestAnimationFrame(() => root.classList.remove('theming'));
  };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) run();
  else document.startViewTransition(run);
}

export function useTheme() {
  const { theme, pal, lang } = S.settings;
  const shown = useRef(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { root.dataset.theme = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme; };
    const want = () => theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme;
    if (!shown.current || root.dataset.theme === want()) apply(); else restyle(apply);
    const change = () => restyle(apply);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, [theme]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = () => { root.dataset.pal = pal; };
    if (!shown.current || root.dataset.pal === pal) apply(); else restyle(apply);
    shown.current = true;
  }, [pal]);
  useLayoutEffect(() => { document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'; }, [lang]);
}

export function App() {
  const s = useApp();
  useJournalIndex();
  useTooltip();
  useKeys();
  const scroller = useRef<HTMLDivElement>(null);
  const toolbarScrolled = (el: HTMLDivElement) => $('#toolbar')?.classList.toggle('scrolled', el.scrollTop > 28);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = 0;
    toolbarScrolled(el);
  }, [s.ui.nav]);
  useEffect(() => {
    document.body.classList.add('booting');
    const t = setTimeout(() => document.body.classList.remove('booting'), 1300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="desk">
      <div className={cx('window', !s.ui.sidebar && 'no-sb')} id="win" data-sync={s.sync.phase}>
        <Backdrop />
        <Sidebar />
        <main className="main" id="main">
          <Toolbar />
          <div className="scroller" id="scroller" ref={scroller} onScroll={e => toolbarScrolled(e.currentTarget)}>
            <Page />
          </div>
          <div className="toasts" id="toasts" aria-live="polite" />
        </main>
        <Overlay />
      </div>
      <div className="tip" id="tip" />
    </div>
  );
}
