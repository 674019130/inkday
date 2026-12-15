import { useEffect, useRef, useState } from 'react';
import { allTasks } from '../core/derive';
import { fmtShort, fmtWeekday } from '../core/dates';
import { S, L, emit, saveSettings, useApp, type Pal } from '../app/store';
import { addTask, go, jumpList, openPerson, plainOf, setFocus, toggleHeat } from '../app/actions';
import { syncNow } from '../app/sync';
import { toggleTheme } from './App';
import { $, $$, afterPaint, restart } from './fx';
import { Kbd, cx, vars } from './bits';
import { KINDS } from './Tok';

interface Item { type: 1 | 2 | 3; name: string; meta?: string; icon: string; h: number; kbd?: string; cite?: boolean; st?: number; list?: string; run: () => void }

export function closeOverlay() {
  if (!S.ui.overlay) return;
  $$('#overlay .scrim, #overlay .sheet').forEach(e => e.classList.add('out'));
  setTimeout(() => { S.ui.overlay = null; emit(); }, 140);
}

function items(): Item[] {
  const v = S.vault, lang = S.settings.lang;
  const tasks: Item[] = Object.keys(v.days).sort().reverse().flatMap(k => allTasks(v.days[k]).map(t => ({
    type: 1 as const, name: plainOf(t), st: t.st, h: 250,
    icon: ['mgc_round', 'mgc_semicircle_dash', 'mgc_check_circle'][t.st],
    meta: k === S.today ? L('今天', 'Today') : `${fmtWeekday(k, lang)} ${fmtShort(k)}`,
    run: () => { go('today', { day: k }); afterPaint(() => { setFocus(t.id); restart($(`[data-id="${t.id}"]`), 'flash', 1400); }); },
  })));
  const things: Item[] = [
    ...v.people.map(p => ({ type: 2 as const, name: p.name, meta: p.org || p.aliases.join(' · '), icon: 'mgc_user_3', h: 220, list: L('联系人', 'People'), run: () => openPerson(p.id) })),
    ...v.projects.map(p => ({ type: 2 as const, name: p.name, meta: p.note, icon: 'mgc_folder', h: p.h, list: L('项目', 'Project'), run: () => go('project', { proj: p.id }) })),
    ...v.works.map(w => ({ type: 2 as const, name: w.title, cite: true, meta: w.by, icon: KINDS[w.kind].icon, h: KINDS[w.kind].h, list: L('作品', 'Works'), run: () => { S.ui.workKind = w.kind; jumpList('l-works'); } })),
  ];
  const pal = (p: Pal, n: string) => ({ name: L(`天气 · ${n}`, `Weather · ${p === 'base' ? 'Plain' : p === 'summer' ? 'Midsummer' : 'After rain'}`), icon: 'mgc_sun', kbd: '', run: () => saveSettings({ pal: p }) });
  const cmds: Item[] = [
    { name: L('立即同步', 'Sync now'), icon: 'mgc_refresh_2', kbd: '⌘S', run: () => void syncNow(true) },
    { name: L('新建任务', 'New task'), icon: 'mgc_add', kbd: 'N', run: () => { go('today', { day: S.today }); S.ui.adding = { sec: 'first', date: S.today }; emit(); } },
    { name: L('今天', 'Today'), icon: 'mgc_sunrise', kbd: '⌘1', run: () => go('today', { day: S.today, force: true }) },
    { name: L('看板', 'Board'), icon: 'mgc_columns_3', kbd: '⌘2', run: () => go('board') },
    { name: L('清单', 'Lists'), icon: 'mgc_grid', kbd: '⌘3', run: () => go('lists') },
    { name: L('联系人', 'People'), icon: 'mgc_contacts', kbd: '⌘4', run: () => go('people') },
    { name: L('同步与历史', 'Sync & history'), icon: 'mgc_git_branch', kbd: '⌘5', run: () => go('git') },
    { name: L('半年格子', 'Half-year grid'), icon: 'mgc_calendar_month', kbd: 'Y', run: () => toggleHeat(true) },
    { name: L('设置', 'Settings'), icon: 'mgc_settings_3', kbd: '⌘,', run: () => go('settings') },
    { name: L('切换深色模式', 'Toggle dark mode'), icon: 'mgc_moon', kbd: '⌘⇧L', run: toggleTheme },
    { name: L('Switch to English', '切换到中文'), icon: 'mgc_translate', kbd: '', run: () => saveSettings({ lang: S.settings.lang === 'en' ? 'zh' : 'en' }) },
    pal('base', '默认'), pal('summer', '盛夏'), pal('rain', '雨后'),
    { name: L('快捷键', 'Keyboard shortcuts'), icon: 'mgc_keyboard', kbd: '?', run: () => setTimeout(() => { S.ui.overlay = 'cheat'; emit(); }, 160) },
  ].map(c => ({ ...c, type: 3 as const, h: 220 }));
  return [...tasks, ...things, ...cmds];
}

const SEGS = [['mgc_grid', () => L('全部', 'All')], ['mgc_check_circle', () => L('任务', 'Tasks')], ['mgc_bookmarks', () => L('人和作品', 'People & works')], ['mgc_command', () => L('命令', 'Commands')]] as const;

function Mark({ s, q }: { s: string; q: string }) {
  const i = q ? s.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{s}</>;
  return <>{s.slice(0, i)}<mark>{s.slice(i, i + q.length)}</mark>{s.slice(i + q.length)}</>;
}

function Palette() {
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState(0);
  const [sel, setSel] = useState(0);
  const all = useRef(items()).current;
  const qq = q.trim().toLowerCase();
  let xs = all.filter(x => !seg || x.type === seg);
  if (qq) xs = xs.filter(x => x.name.toLowerCase().includes(qq) || (x.meta || '').toLowerCase().includes(qq));
  else if (!seg) { const seen = { 1: 0, 2: 0, 3: 0 }, cap = { 1: 4, 2: 3, 3: 4 }; xs = xs.filter(x => seen[x.type]++ < cap[x.type]); }
  xs = xs.slice(0, 40);
  const cur = Math.min(sel, Math.max(0, xs.length - 1));
  const run = (x?: Item) => { if (!x) return; closeOverlay(); x.run(); };
  const res = useRef<HTMLDivElement>(null);
  useEffect(() => { $('.p-row.is-on', res.current!)?.scrollIntoView({ block: 'nearest' }); }, [cur, q, seg]);
  const names = { 1: L('任务', 'Tasks'), 2: L('人和作品', 'People & works'), 3: L('命令', 'Commands') };
  return (
    <div className="sheet pal" role="dialog">
      <label className="p-in">
        <i className="mgc_search_line" />
        <input autoFocus value={q} placeholder={L('搜索任务、人、作品、命令', 'Search tasks, people, works, commands')} autoComplete="off" spellCheck={false}
          onChange={e => { setQ(e.target.value); setSel(0); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            const n = xs.length;
            if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); }
            else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); if (n) setSel((cur + 1) % n); }
            else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); if (n) setSel((cur - 1 + n) % n); }
            else if (e.key === 'Tab') { e.preventDefault(); setSeg((seg + (e.shiftKey ? 3 : 1)) % 4); setSel(0); }
            else if (e.key === 'Enter') { e.preventDefault(); if (n) run(xs[cur]); else if (q.trim()) addHere(); }
            else if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); closeOverlay(); }
          }} />
        <div className="seg">
          {SEGS.map(([ic, name], i) => (
            <button key={i} className={cx(i === seg && 'is-on')} data-tip={name()} data-kbd={i === 0 ? 'Tab' : undefined} onClick={() => { setSeg(i); setSel(0); }}>
              <i className={`${ic}_${i === seg ? 'fill' : 'line'}`} />
            </button>
          ))}
          <i className="thumb" style={{ translate: `${seg * 38}px 0` }} />
        </div>
      </label>
      <div className="p-res" ref={res}>
        {!xs.length ? (
          <div className="p-none">
            <i className="mgc_search_line" /><span>{L(`没有找到「${q}」`, `Nothing for “${q}”`)}</span>
            {q.trim() && <button className="btn ghost" onClick={addHere}><i className="mgc_add_line" />{L('作为任务添加到今天', 'Add as a task for today')}</button>}
          </div>
        ) : ([1, 2, 3] as const).map(type => {
          const g = xs.filter(x => x.type === type);
          if (!g.length) return null;
          return (
            <div className="p-group" key={type}>
              <div className="p-head">{names[type]}<span className="cnt num">{g.length}</span></div>
              {g.map(x => {
                const idx = xs.indexOf(x);
                return (
                  <div key={idx} className={cx('p-row', idx === cur && 'is-on', x.st != null && `st-${x.st}`)} onClick={() => run(x)} onPointerMove={() => idx !== cur && setSel(idx)}>
                    <span className="wi" style={vars({ '--h': x.h })}><i className={`${x.icon}_${x.type === 2 ? 'fill' : 'line'}`} /></span>
                    {x.cite ? <cite><Mark s={x.name} q={q.trim()} /></cite> : <span className="txt"><Mark s={x.name} q={q.trim()} /></span>}
                    {x.meta && <span className="meta"><Mark s={x.meta} q={q.trim()} /></span>}
                    <span className="end">{x.list && <span className="in-list">{x.list}</span>}{x.kbd && <kbd>{x.kbd}</kbd>}{idx === cur && <i className="mgc_corner_down_left_line enter" />}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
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
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); closeOverlay(); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const g = (title: string, rows: [string, string][]) => (
    <div><h3>{title}</h3><ul>{rows.map(([l, k]) => <li key={l}><span>{l}</span><Kbd k={k} /></li>)}</ul></div>
  );
  return (
    <div className="sheet cheat" role="dialog"><div className="cols">
      {g(L('全局', 'Everywhere'), [[L('搜索与命令', 'Search & commands'), '⌘ K'], [L('快捷键', 'Shortcuts'), '?'], [L('收起侧栏', 'Toggle sidebar'), '⌘ \\'], [L('深色模式', 'Dark mode'), '⌘ ⇧ L'], [L('撤销', 'Undo'), '⌘ Z'], [L('设置', 'Settings'), '⌘ ,']])}
      {g(L('导航', 'Go to'), [[L('今天 / 看板 / 清单', 'Today / Board / Lists'), '⌘ 1 2 3'], [L('联系人 / 同步', 'People / Sync'), '⌘ 4 5'], [L('前一天 / 后一天', 'Previous / next day'), '⌘ [ ]'], [L('回到今天', 'Back to today'), 'T'], [L('半年格子', 'Half-year grid'), 'Y']])}
      {g(L('任务', 'Tasks'), [[L('上一条 / 下一条', 'Previous / next'), 'K J'], [L('完成 / 重开', 'Done / reopen'), 'X'], [L('依次切换三种状态', 'Cycle three states'), 'Space'], [L('标为进行中', 'Mark in progress'), '⌥ Click'], [L('新建', 'New'), 'N'], [L('编辑', 'Edit'), '↵'], [L('子任务', 'Sub-task'), 'Tab'], [L('移到明天', 'Move to tomorrow'), '⌘ →'], [L('删除', 'Delete'), '⌫']])}
      {g(L('同步', 'Sync'), [[L('立即同步', 'Sync now'), '⌘ S'], [L('同步与历史', 'Sync & history'), '⌘ 5']])}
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
