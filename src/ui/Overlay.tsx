import { openRecords } from './pages/Records';
import { useRecords } from '../app/records';
import { shelves } from '../core/journalIndex';
import type { Entry } from '../core/records';
import type { Lang, Vault } from '../core/model';
import { useEffect, useMemo, useRef, useState } from 'react';
import { allTasks } from '../core/derive';
import { fmtShort, fmtWeekday } from '../core/dates';
import { S, L, emit, saveSettings, useApp, type Pal } from '../app/store';
import { addTask, go, jumpList, openPerson, plainOf, setFocus, toggleHeat } from '../app/actions';
import { syncNow } from '../app/sync';
import { toggleTheme } from './App';
import { $, $$, afterPaint, reduced, restart } from './fx';
import { Kbd, cx, vars, Icon } from './bits';
import { KINDS } from './Tok';
import type { IconName } from './icons';

interface Item { type: 1 | 2 | 3 | 4; name: string; meta?: string; icon: IconName; h: number; kbd?: string; cite?: boolean; st?: number; list?: string; run: () => void }

export function closeOverlay() {
  if (!S.ui.overlay) return;
  if (reduced()) { S.ui.overlay = null; emit(); return; }
  $$('#overlay .scrim, #overlay .sheet').forEach(e => e.classList.add('out'));
  setTimeout(() => { S.ui.overlay = null; emit(); }, 140);
}

function items(v: Vault, lang: Lang, today: string, rows: Entry[]): Item[] {
  const tr = (zh: string, en: string) => (lang === 'en' ? en : zh);
  const tasks: Item[] = Object.keys(v.days).sort().reverse().flatMap(k => allTasks(v.days[k]).map(t => ({
    type: 1 as const, name: plainOf(t), st: t.st, h: 250,
    icon: (['todo', 'doing', 'check-circle'] as const)[t.st],
    meta: k === today ? tr('今天', 'Today') : `${fmtWeekday(k, lang)} ${fmtShort(k)}`,
    run: () => { go('today', { day: k }); afterPaint(() => { setFocus(t.id); restart($(`[data-id="${t.id}"]`), 'flash', 1400); }); },
  })));
  const library = shelves(v, rows);
  const things: Item[] = [
    ...v.people.map(p => ({ type: 2 as const, name: p.name, meta: p.org || p.aliases.join(' · '), icon: 'user' as const, h: 220, list: tr('联系人', 'People'), run: () => openPerson(p.id) })),
    ...v.projects.map(p => ({ type: 2 as const, name: p.name, meta: p.note, icon: 'folder' as const, h: p.h, list: tr('项目', 'Project'), run: () => go('project', { proj: p.id }) })),
    ...library.works.map(w => ({ type: 2 as const, name: w.title, cite: true, meta: w.by, icon: KINDS[w.kind].icon, h: KINDS[w.kind].h, list: tr('作品', 'Works'), run: () => { if (library.observed.has(w.title)) return openRecords(library.observed.get(w.title)); S.ui.workKind = w.kind; jumpList('l-works'); } })),
  ];
  const pal = (p: Pal, n: string) => ({ name: tr(`天气 · ${n}`, `Weather · ${p === 'base' ? 'Plain' : p === 'summer' ? 'Midsummer' : 'After rain'}`), icon: 'sun' as const, kbd: '', run: () => saveSettings({ pal: p }) });
  const cmds: Item[] = ([
    { name: tr('立即同步', 'Sync now'), icon: 'refresh', kbd: '⌘ S', run: () => void syncNow(true) },
    { name: tr('新建任务', 'New task'), icon: 'add', kbd: 'N', run: () => { go('today', { day: S.today }); S.ui.adding = { sec: 'first', date: S.today }; emit(); } },
    { name: tr('今天', 'Today'), icon: 'sunrise', kbd: '⌘ 1', run: () => go('today', { day: S.today, force: true }) },
    { name: tr('看板', 'Board'), icon: 'board', kbd: '⌘ 2', run: () => go('board') },
    { name: tr('联系人', 'People'), icon: 'contacts', kbd: '⌘ 3', run: () => go('people') },
    { name: tr('记录', 'Records'), icon: 'bookmark', kbd: '⌘ 4', run: () => openRecords() },
    { name: tr('清单', 'Lists'), icon: 'grid', kbd: '⌘ 5', run: () => go('lists') },
    { name: tr('同步与历史', 'Sync & history'), icon: 'git-branch', kbd: '⌘ 6', run: () => go('git') },
    { name: tr('选择日期…', 'Jump to date…'), icon: 'calendar', kbd: 'G', run: () => { go('today'); afterPaint(() => { S.ui.dayPicker = true; emit(); }); } },
    { name: tr('半年格子', 'Half-year grid'), icon: 'calendar-month', kbd: 'Y', run: () => toggleHeat(true) },
    { name: tr('设置', 'Settings'), icon: 'settings', kbd: '⌘ ,', run: () => go('settings') },
    { name: tr('切换深色模式', 'Toggle dark mode'), icon: 'moon', kbd: '⌘ ⇧ L', run: toggleTheme },
    { name: tr('Switch to English', '切换到中文'), icon: 'translate', kbd: '', run: () => saveSettings({ lang: S.settings.lang === 'en' ? 'zh' : 'en' }) },
    pal('base', '默认'), pal('summer', '盛夏'), pal('rain', '雨后'),
    { name: tr('快捷键', 'Keyboard shortcuts'), icon: 'keyboard', kbd: '?', run: () => setTimeout(() => { S.ui.overlay = 'cheat'; emit(); }, 160) },
  ] satisfies Omit<Item, 'type' | 'h'>[]).map(c => ({ ...c, type: 3 as const, h: 220 }));
  return [...tasks, ...things, ...cmds];
}

const SEGS = [['grid', () => L('全部', 'All')], ['check-circle', () => L('任务', 'Tasks')], ['bookmark', () => L('人和作品', 'People & works')], ['command', () => L('命令', 'Commands')], ['quill', () => L('随记', 'Notes')]] as const;

function Mark({ s, q }: { s: string; q: string }) {
  const i = q ? s.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{s}</>;
  return <>{s.slice(0, i)}<mark>{s.slice(i, i + q.length)}</mark>{s.slice(i + q.length)}</>;
}

function noteMatches(days: Vault['days'], q: string): Item[] {
  const hits: Item[] = [];
  for (const date of Object.keys(days).sort().reverse()) {
    let occurrence = 0;
    for (const line of days[date].notes.split(/\r?\n/)) {
      const at = line.toLowerCase().indexOf(q);
      if (at < 0 || !line.trim()) continue;
      const matchIndex = occurrence++;
      const start = at > 22 ? at - 14 : 0;
      hits.push({
        type: 4, name: (start ? '…' : '') + line.slice(start).trim(), meta: date,
        icon: 'quill', h: 220,
        run: () => {
          go('today', { day: date, force: true });
          afterPaint(() => {
            const doc = $('.n-doc');
            if (!doc) return;
            const blocks = $$('p,h1,h2,h3,h4,h5,h6,pre', doc);
            const matches = blocks.filter(el => el.textContent?.toLowerCase().includes(q));
            const target = matches[matchIndex] ?? matches[0] ?? doc;
            target.scrollIntoView({ block: 'center', behavior: 'instant' });
            const tint = getComputedStyle(target).getPropertyValue('--pick').trim();
            target.animate([{ backgroundColor: tint }, { backgroundColor: tint, offset: reduced() ? 1 : .5 },
              { backgroundColor: 'transparent' }], { duration: 1150, easing: 'ease-out' });
          });
        },
      });
    }
  }
  return hits;
}

function Palette() {
  const s = useApp();
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState(0);
  const [sel, setSel] = useState(0);
  const { rows } = useRecords();
  const inputRef = useRef<HTMLInputElement>(null);
  const all = useMemo(() => items(s.vault, s.settings.lang, s.today, rows), [s.vault, s.settings.lang, s.today, rows]);
  const qq = q.trim().toLowerCase();
  let xs = all.filter(x => !seg || x.type === seg);
  if (qq) xs = xs.filter(x => x.name.toLowerCase().includes(qq) || (x.meta || '').toLowerCase().includes(qq));
  else if (!seg) { const seen = { 1: 0, 2: 0, 3: 0, 4: 0 }, cap = { 1: 4, 2: 3, 3: 4, 4: 0 }; xs = xs.filter(x => seen[x.type]++ < cap[x.type]); }
  const notes = useMemo(() => seg === 4 || (qq && !seg) ? noteMatches(s.vault.days, qq) : [], [s.vault.days, qq, seg]);
  xs = notes.concat(xs);
  const [limit, setLimit] = useState(40);
  const total = xs.length;
  const counts = [0, 0, 0, 0, 0];
  for (const hit of xs) counts[hit.type]++;
  xs = xs.slice(0, limit);
  useEffect(() => { setLimit(40); }, [qq, seg]);
  const cur = Math.min(sel, Math.max(0, xs.length - 1));
  const run = (x?: Item) => { if (!x) return; closeOverlay(); x.run(); };
  const res = useRef<HTMLDivElement>(null);
  useEffect(() => { $('.p-row.is-on', res.current!)?.scrollIntoView({ block: 'nearest' }); }, [cur, q, seg]);
  const names = { 1: L('任务', 'Tasks'), 2: L('人和作品', 'People & works'), 3: L('命令', 'Commands'), 4: L('随记', 'Notes') };
  return (
    <div className="sheet pal" role="dialog" aria-modal="true" aria-label={L('搜索与命令', 'Search & commands')}>
      <div className="p-in" onClick={e => { if (!(e.target as HTMLElement).closest('button')) inputRef.current?.focus(); }}>
        <Icon n="search" />
        <input ref={inputRef} autoFocus value={q} aria-label={L('搜索随记、任务、人物', 'Search notes, tasks, people')} placeholder={L('搜索随记、任务、人物…', 'Search notes, tasks, people…')} autoComplete="off" spellCheck={false}
          onChange={e => { setQ(e.target.value); setSel(0); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            const n = xs.length;
            if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); }
            else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); if (cur + 1 === n && total > n) { setLimit(n + 40); setSel(n); } else if (n) setSel((cur + 1) % n); }
            else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); if (n) setSel((cur - 1 + n) % n); }
            else if (e.key === 'Tab') { e.preventDefault(); setSeg((seg + (e.shiftKey ? SEGS.length - 1 : 1)) % SEGS.length); setSel(0); }
            else if (e.key === 'Enter') { e.preventDefault(); if (n) run(xs[cur]); else if (q.trim()) addHere(); }
            else if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); closeOverlay(); }
          }} />
        <div className="seg" role="group" aria-label={L('筛选类型', 'Filter category')}>
          {SEGS.map(([ic, name], i) => (
            <button key={i} type="button" className={cx(i === seg && 'is-on')} data-tip={name()} data-kbd={i === 0 ? 'Tab' : undefined} aria-label={name()} aria-pressed={i === seg} onMouseDown={e => e.preventDefault()} onClick={() => { setSeg(i); setSel(0); }}>
              <Icon n={ic} solid={i === seg} />
            </button>
          ))}
          <i className="thumb" style={{ translate: `${seg * 36}px 0` }} />
        </div>
      </div>
      <div className="p-res" ref={res} role="listbox" aria-label={L('搜索结果', 'Search results')}>
        {!xs.length ? (
          <div className="p-none">
            <Icon n="search" /><span>{L(`没有找到「${q}」`, `Nothing for “${q}”`)}</span>
            {q.trim() && <button type="button" className="btn ghost" onClick={addHere}><Icon n="add" />{L('作为任务添加到今天', 'Add as a task for today')}</button>}
          </div>
        ) : ([4, 1, 2, 3] as const).map(type => {
          const g = xs.filter(x => x.type === type);
          if (!g.length) return null;
          return (
            <div className="p-group" key={type}>
              <div className="p-head">{names[type]}<span className="cnt num">{counts[type]}</span></div>
              {g.map(x => {
                const idx = xs.indexOf(x);
                return (
                  <div key={idx} role="option" aria-selected={idx === cur} className={cx('p-row', idx === cur && 'is-on', x.st != null && `st-${x.st}`)} onClick={() => run(x)} onPointerMove={() => idx !== cur && setSel(idx)}>
                    <span className="wi" style={vars({ '--h': x.h })}><Icon n={x.icon} solid={x.type === 2} /></span>
                    {x.cite ? <cite><Mark s={x.name} q={q.trim()} /></cite> : <span className="txt"><Mark s={x.name} q={q.trim()} /></span>}
                    {x.meta && <span className="meta"><Mark s={x.meta} q={q.trim()} /></span>}
                    <span className="end">{x.list && <span className="in-list">{x.list}</span>}{x.kbd && <Kbd k={x.kbd} />}{idx === cur && <Icon n="enter" className="enter" />}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
        {total > limit && <button type="button" className="more-hits" onClick={() => setLimit(n => n + 40)}>{L('显示更多', 'Show more')}</button>}
      </div>
      <div className="p-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd>{L('选择', 'Select')}</span><span><kbd>↵</kbd>{L('打开', 'Open')}</span><span><kbd>Tab</kbd>{L('分类', 'Filter')}</span><span><kbd>esc</kbd>{L('关闭', 'Close')}</span>
      </div>
    </div>
  );
  function addHere() {
    const v = q.trim();
    closeOverlay();
    go('today', { day: S.today });
    setTimeout(() => addTask(S.today, 'first', v), 80);
  }
}

function Cheat() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); closeOverlay(); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const g = (title: string, rows: [string, string][]) => (
    <div><h3>{title}</h3><ul>{rows.map(([l, k]) => <li key={l}><span>{l}</span><Kbd k={k} /></li>)}</ul></div>
  );
  return (
    <div ref={ref} tabIndex={-1} className="sheet cheat" role="dialog" aria-modal="true" aria-label={L('快捷键', 'Keyboard shortcuts')}><div className="cols">
      {g(L('全局', 'Everywhere'), [[L('搜索与命令', 'Search & commands'), '⌘ K'], [L('快捷键', 'Shortcuts'), '?'], [L('收起侧栏', 'Toggle sidebar'), '⌘ \\'], [L('深色模式', 'Dark mode'), '⌘ ⇧ L'], [L('撤销', 'Undo'), '⌘ Z'], [L('设置', 'Settings'), '⌘ ,']])}
      {g(L('导航', 'Go to'), [[L('今天 / 看板 / 联系人', 'Today / Board / People'), '⌘ 1 2 3'], [L('记录 / 清单 / 同步', 'Records / Lists / Sync'), '⌘ 4 5 6'], [L('前一天 / 后一天', 'Previous / next day'), '⌘ [ ]'], [L('回到今天 / 选择日期', 'Today / Jump to date'), 'T G'], [L('半年格子', 'Half-year grid'), 'Y']])}
      {g(L('任务', 'Tasks'), [[L('上一条 / 下一条', 'Previous / next'), 'K J'], [L('上下调整顺序', 'Move up / down'), '⌥ ↑ ↓'], [L('完成 / 重开', 'Done / reopen'), 'X'], [L('依次切换三种状态', 'Cycle three states'), 'Space'], [L('标为进行中', 'Mark in progress'), '⌥ Click'], [L('新建', 'New'), 'N'], [L('随记', 'Notes'), 'M'], [L('选中文字另建任务', 'Task from selection'), '⌘ ⇧ ↵'], [L('编辑', 'Edit'), '↵'], [L('子任务', 'Sub-task'), 'Tab'], [L('移到明天', 'Move to tomorrow'), '⌘ →'], [L('删除', 'Delete'), '⌫']])}
      {g(L('同步', 'Sync'), [[L('立即同步', 'Sync now'), '⌘ S'], [L('同步与历史', 'Sync & history'), '⌘ 6']])}
    </div></div>
  );
}

export function Overlay() {
  const { ui } = useApp();
  return (
    <div id="overlay">
      {ui.overlay && <div className="scrim" onClick={closeOverlay} />}
      {ui.overlay === 'palette' && <Palette />}
      {ui.overlay === 'cheat' && <Cheat />}
    </div>
  );
}
