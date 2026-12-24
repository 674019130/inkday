import {DeskTools} from './DeskTools';
import { useJournalIndex } from '../app/records';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { fmtMonthDay } from '../core/dates';
import { DUSK, type Outside } from '../core/daylight';
import { S, L, blankDay, emit, locate, useApp, type Pal } from '../app/store';
import { lookFor, noteTurns, toggleTheme } from '../app/look';
import { FOCUSABLE, go, moveFocus, moveTomorrow, openDays, openExport, removeTask, runUndo, setFocus, setStatus, stepDay, stepMonth, stepTaskOrder, toggleHeat, toggleList } from '../app/actions';
import { catchUp, syncNow } from '../app/sync';
import { Backdrop, showSky, syncVeil, warmSky } from './Backdrop';
import { drift, restyle } from './scene';
import { Sidebar } from './Sidebar';
import { Overlay } from './Overlay';
import { Page } from './Page';
import { monthTitle } from './pages/Days';
import { Motes } from './Motes';
import { Rest } from './Rest';
import { pin, useAwake, usePeek } from './peek';
import { Melt, markEdges } from './edges';
import { $, $$, shake } from './fx';
import { cx, Icon } from './bits';

const TITLES = () => ({
  today: fmtMonthDay(S.ui.day, S.settings.lang),
  records: L('记录', 'Records'),
  board: L('看板', 'Board'),
  lists: L('清单', 'Lists'),
  keeps: L('惦记', 'On my mind'),
  git: L('同步', 'Sync'),
  people: L('联系人', 'People'),
  days: monthTitle(S.ui.month),
  settings: L('设置', 'Settings'),
  about: L('关于', 'About'),
});

/** What ‹ and › turn over: days, or months of them. */
const step = (n: number) => (S.ui.view === 'days' ? stepMonth : stepDay)(n);

/** What the window is being used for, which decides how much of the view it leaves open (styles/shell.css). */
const roomNow = () => {
  const { view, day, rest, exporting } = S.ui;
  return exporting ? 'export' : rest ? 'rest' : view === 'days' ? 'month' : view !== 'today' ? 'page' : blankDay(day) ? 'blank' : 'day';
};

/** Where the title's lower edge is lost in the blur at the top. */
const TITLE_GONE = 44;

function Toolbar() {
  const { ui, today } = S;
  const isToday = ui.view === 'today', isDays = ui.view === 'days';
  const back = isDays ? L('上个月', 'Previous month') : L('前一天', 'Previous day'), on = isDays ? L('下个月', 'Next month') : L('后一天', 'Next day');
  const sbTip = ui.sidebar ? L('收起侧栏', 'Hide sidebar') : L('固定侧栏', 'Keep sidebar open');
  return (
    <header className="toolbar" id="toolbar" data-tauri-drag-region>
      <button type="button" className="tb-btn" aria-label={sbTip} aria-pressed={ui.sidebar} onClick={pin} data-tip={sbTip} data-kbd="⌘ \"><Icon n="sidebar" /></button>
      {(isToday || isDays) && (
        <div className="tb-seg">
          <button type="button" className="tb-btn" aria-label={back} onClick={() => step(-1)} data-tip={back} data-kbd="⌘ ["><Icon n="chevron-left" /></button>
          <button type="button" className="tb-btn" aria-label={on} onClick={() => step(1)} data-tip={on} data-kbd="⌘ ]"><Icon n="chevron-right" /></button>
        </div>
      )}
      <span className="tb-title" data-tauri-drag-region>{TITLES()[ui.view]}</span>
      <span className="sp" data-tauri-drag-region />
      {S.backend?.kind === 'memory' && '__TAURI_INTERNALS__' in window && <button type="button" className="today-chip demo-start" onClick={() => void import('../main-boot').then(({ switchVault }) => switchVault())}>{L('示例不保存 · 选个文件夹开始', 'Sample only · Choose a folder to start')}</button>}
      {isToday && <button type="button" className="today-chip" hidden={ui.day === today} onClick={() => go('today', { day: today })} data-tip={L('回到今天', 'Back to today')} data-kbd="T">{L('今天', 'Today')}</button>}
      {isDays && <button type="button" className="today-chip" hidden={ui.month === today.slice(0, 7)} onClick={() => openDays(today.slice(0, 7))}>{L('本月', 'This month')}</button>}
      <DeskTools />
      {isToday && <button type="button" className={cx('tb-btn', ui.overlay === 'share' && 'on')} aria-label={L('分享这一天', 'Share this day')} aria-pressed={ui.overlay === 'share'} onClick={() => { ui.overlay = 'share'; emit(); }} data-tip={L('分享这一天', 'Share this day')} data-kbd="⌘ ⇧ C"><Icon n="share" /></button>}
      {!ui.sidebar && <button type="button" className="tb-btn" aria-label={L('搜索', 'Search')} onClick={() => { ui.overlay = 'palette'; emit(); }} data-tip={L('搜索', 'Search')} data-kbd="⌘ K"><Icon n="search" /></button>}
      <button type="button" className={cx('tb-btn', ui.overlay === 'cheat' && 'on')} aria-label={L('快捷键', 'Shortcuts')} aria-pressed={ui.overlay === 'cheat'} onClick={() => { ui.overlay = 'cheat'; emit(); }} data-tip={L('快捷键', 'Shortcuts')} data-kbd="?"><Icon n="keyboard" /></button>
      <button type="button" className={cx('tb-btn', ui.view === 'settings' && 'on')} aria-label={L('设置', 'Settings')} aria-pressed={ui.view === 'settings'} onClick={() => go('settings')} data-tip={L('设置', 'Settings')} data-kbd="⌘ ,"><Icon n="settings" /></button>
    </header>
  );
}

function useTooltip() {
  useEffect(() => {
    const tip = $('#tip')!;
    let t: ReturnType<typeof setTimeout> | undefined, warm = 0;
    const hide = () => { clearTimeout(t); tip.classList.remove('on'); };
    const placeFor = (el: HTMLElement) => {
      if (!el.isConnected || !el.dataset.tip) { hide(); return; }
      tip.replaceChildren(el.dataset.tip);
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
    const over = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>('[data-tip]');
      clearTimeout(t);
      if (!el) { tip.classList.remove('on'); return; }
      t = setTimeout(() => placeFor(el), Date.now() - warm < 900 ? 0 : 520);
    };
    const focusIn = (e: FocusEvent) => {
      const target = e.target as Element | null;
      if (!target?.matches?.(':focus-visible')) return;
      const el = target.closest?.<HTMLElement>('[data-tip]');
      if (!el) return;
      clearTimeout(t);
      t = setTimeout(() => placeFor(el), 320);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', hide);
    window.addEventListener('blur', hide);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);
}

function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = S.ui;
      const mod = e.metaKey || e.ctrlKey, k = e.key;
      if (ui.overlay || document.querySelector('.ink-lock, .ink-sheet')) return;
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if (mod && k === 'k') { e.preventDefault(); ui.overlay = 'palette'; emit(); return; }
      if (mod && k === ',') { e.preventDefault(); go('settings'); return; }
      if (mod && k === 's') { e.preventDefault(); void syncNow(true); return; }
      if (mod && k === '\\') { e.preventDefault(); pin(); return; }
      if (mod && e.shiftKey && k.toLowerCase() === 'l') { e.preventDefault(); toggleTheme(); return; }
      if (mod && e.shiftKey && k.toLowerCase() === 'c') { e.preventDefault(); ui.overlay = 'share'; emit(); return; }
      if (mod && e.shiftKey && k.toLowerCase() === 'e') { e.preventDefault(); openExport(); return; }
      const views = ['today', 'board', 'people', 'records', 'lists', 'git'] as const;
      if (mod && !e.shiftKey && !e.altKey && /^[1-6]$/.test(k)) {
        e.preventDefault();
        const v = views[+k - 1];
        if (v === 'today') go('today', { day: S.today, force: true });
        else if (v === 'records') { ui.recordFilter = undefined; go('records', { force: true }); }
        else go(v);
        return;
      }
      if (typing) return;
      if (mod && k === '[') { e.preventDefault(); step(-1); return; }
      if (mod && k === ']') { e.preventDefault(); step(1); return; }
      if (mod && k === 'z') { e.preventDefault(); runUndo(); return; }
      if (mod && k === 'ArrowRight' && ui.focus) { e.preventDefault(); moveTomorrow(ui.focus); return; }
      if (mod) return;
      if (e.altKey && ui.focus && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); stepTaskOrder(ui.focus, k === 'ArrowUp' ? -1 : 1); return; }
      if (e.altKey) return;
      if (k === '?') { e.preventDefault(); ui.overlay = 'cheat'; emit(); return; }
      if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); moveFocus(1); return; }
      if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); moveFocus(-1); return; }
      if (k === 't') { go('today', { day: S.today }); return; }
      if (k === 'g') { e.preventDefault(); if (ui.view !== 'today') go('today'); requestAnimationFrame(() => { ui.dayPicker = !ui.dayPicker; emit(); }); return; }
      if (k === 'y') { toggleHeat(); return; }
      if (k === 'l' && ui.view === 'today') { toggleList(); return; }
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
      const interactiveTarget = (e.target as HTMLElement).closest?.('button, a, summary, [role="button"]');
      if (!ui.focus) {
        if (!interactiveTarget && (k === ' ' || k === 'x')) { e.preventDefault(); const f = $$(FOCUSABLE)[0]; if (f) { setFocus(f.dataset.id || null); shake(f); } }
        return;
      }
      if (interactiveTarget && (k === ' ' || k === 'Enter')) return;
      const f = locate(ui.focus);
      if (!f) return;
      if (k === ' ') { e.preventDefault(); setStatus(ui.focus, ((f.task.st + 1) % 3) as 0 | 1 | 2); }
      if (k === 'x') { e.preventDefault(); setStatus(ui.focus, f.task.st === 2 ? 0 : 2); }
      if (k === 'Enter' || k === 'e') { e.preventDefault(); ui.editing = ui.focus; emit(); }
      if (k === 'Tab' && !e.shiftKey && ui.view === 'today') {
        e.preventDefault();
        ui.editing = null;
        ui.adding = null;
        ui.addingSub = f.parent ? f.parent.id : f.task.id;
        emit();
        return;
      }
      if (k === 'Backspace' || k === 'Delete') {
        e.preventDefault();
        const fs = $$(FOCUSABLE), i = fs.findIndex(x => x.dataset.id === ui.focus);
        const nextId = (fs[i + 1] || fs[i - 1])?.dataset.id || null;
        removeTask(ui.focus);
        requestAnimationFrame(() => setFocus(nextId, false));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** How far this moment is from deep night, which is what styles/tokens.css mixes its evening colours by. Most of the way
    there happens early, as it does outside. */
const duskOf = ({ dark, night }: Outside) => dark ? ((1 - night) / (1 - DUSK)) ** 1.5 : 0;
/** Anything smaller passes unnoticed and needs no transition. */
const LEAP = 0.1;

export function useTheme() {
  const { theme, pal, lang } = S.settings;
  const on = useRef<{ pal: Pal } & Outside>(undefined);
  useLayoutEffect(() => {
    const root = document.documentElement;
    let next = '';
    const turn = (by: 'hand' | 'clock') => {
      const to = lookFor(theme, pal), was = on.current;
      if (next === `${to.dark} ${to.night}`) return;
      next = `${to.dark} ${to.night}`;
      const apply = () => {
        on.current = { pal, ...to };
        root.dataset.theme = to.dark ? 'dark' : 'light';
        root.dataset.pal = pal;
        root.style.setProperty('--dusk', duskOf(to).toFixed(3));
        showSky({ pal, night: to.night });
      };
      noteTurns(pal);
      const same = was && was.pal === pal && was.dark === to.dark && Math.abs(was.night - to.night) <= LEAP;
      if (!was || same) apply();
      else (by === 'hand' ? restyle : drift)(apply, () => warmSky({ pal, night: to.night }));
    };
    turn('hand');
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const system = () => turn('hand'), tick = () => turn('clock');
    mq.addEventListener('change', system);
    const timer = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      mq.removeEventListener('change', system);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [theme, pal]);
  useLayoutEffect(() => { document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'; }, [lang]);
}

export function App() {
  const s = useApp();
  useJournalIndex();
  useTooltip();
  useKeys();
  usePeek();
  useAwake();
  useEffect(() => {
    window.addEventListener('focus', catchUp);
    window.addEventListener('online', catchUp);
    return () => {
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('online', catchUp);
    };
  }, []);
  const scroller = useRef<HTMLDivElement>(null);
  const syncScroll = (el: HTMLDivElement) => {
    // the small title takes over once the large one is gone, so the two are never read together
    const title = $('#page .pg-title');
    const passed = title ? title.getBoundingClientRect().bottom - el.getBoundingClientRect().top < TITLE_GONE : el.scrollTop > 28;
    $('#toolbar')?.classList.toggle('scrolled', passed);
    markEdges(el, el.parentElement);
    syncVeil();
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const jumpId = S.ui.view === 'lists' && S.ui.jump && S.ui.jump !== 'l-works' ? S.ui.jump : '';
    const target = jumpId ? document.getElementById(jumpId) : null;
    el.scrollTop = target ? Math.max(0, target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 68) : 0;
    syncScroll(el);
  }, [s.ui.nav]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncScroll(el));
    ro.observe(el);
    const page = $('#page', el);
    if (page) ro.observe(page);
    return () => ro.disconnect();
  }, [s.ui.nav]);
  useEffect(() => {
    document.body.classList.add('booting');
    const t = setTimeout(() => document.body.classList.remove('booting'), 1300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="desk">
      <div className={cx('window', !s.ui.sidebar && 'no-sb', s.ui.peek && !s.ui.sidebar && 'peek')} id="win" data-room={roomNow()} data-sync={s.sync.phase}>
        <Backdrop />
        <Motes />
        <Sidebar />
        <main className="main" id="main">
          <Toolbar />
          <div className="scroller" id="scroller" ref={scroller} onScroll={e => syncScroll(e.currentTarget)}>
            <Page />
          </div>
          <Melt at="top" />
          <Melt at="bottom" />
          <div className="toasts" id="toasts" aria-live="polite" />
        </main>
        <Rest />
        <Overlay />
      </div>
      <div className="tip" id="tip" role="tooltip" />
    </div>
  );
}
