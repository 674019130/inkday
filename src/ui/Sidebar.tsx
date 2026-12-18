import { useRecords } from '../app/records';
import { shelves } from '../core/journalIndex';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { openRecords } from './pages/Records';
import { agenda } from '../core/planning';
import { activeTasks, dayDigest, recentDays, tagLists } from '../core/derive';
import { dayNum, fmtMonthDay, fmtShort, fmtWeekday, addDays } from '../core/dates';
import { tokenize } from '../core/inline';
import { S, L, emit, useApp } from '../app/store';
import { go, jumpList, lex, plainOf, toggleHeat, addProject } from '../app/actions';
import { syncNow } from '../app/sync';
import { Pie, cx, vars, Icon } from './bits';
import { tagHue } from './Tok';
import { $ } from './fx';

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return L('刚刚', 'just now');
  if (m < 60) return L(`${m} 分钟前`, `${m} min ago`);
  const d = new Date(ms);
  if (Date.now() - ms < 864e5) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')}`;
};
export { ago };

export function syncCopy() {
  const sy = S.sync, n = sy.changes.length;
  switch (sy.phase) {
    case 'syncing': return { ic: <i className="spin" />, b: L('正在同步', 'Syncing'), s: <span>{sy.step}</span> };
    case 'dirty': return { ic: <Icon n="arrow-up" />, b: n ? L(`${n} 处改动`, `${n} change${n > 1 ? 's' : ''}`) : L('有改动', 'Changes'), s: S.settings.mode === 2 ? L('手动同步', 'Sync manually') : S.settings.mode === 1 ? L('每 5 分钟推送', 'Pushes every 5 min') : L('稍后自动保存', 'Saving shortly') };
    case 'conflict': return { ic: <Icon n="warning" solid />, b: L('需要你选一下', 'Needs a choice'), s: L(`${sy.conflicts.length} 个文件两边都改了`, `${sy.conflicts.length} file${sy.conflicts.length > 1 ? 's' : ''} changed on both sides`) };
    case 'offline': return { ic: <Icon n="offline" />, b: L('离线', 'Offline'), s: n ? L(`${n} 处改动在本地`, `${n} changes kept locally`) : L('改动会先存在本地', 'Changes stay local for now') };
    case 'local': return { ic: <Icon n="check" />, b: L('已存在本机', 'Saved on this Mac'), s: sy.last ? <><code>{sy.last.short}</code><span>{ago(sy.last.time)}</span></> : L('还没有远端仓库', 'No remote yet') };
    default: return { ic: <Icon n="check" />, b: L('已同步', 'Synced'), s: sy.last ? <><code>{sy.last.short}</code><span>{ago(sy.last.time)}</span></> : `origin/${sy.branch}` };
  }
}

function Sec({ id, title, children, act }: { id: string; title: string; children: ReactNode; act?: ReactNode }) {
  const collapsed = S.ui.collapsed.includes(id);
  const toggle = () => {
    const c = S.ui.collapsed;
    S.ui.collapsed = collapsed ? c.filter(x => x !== id) : [...c, id];
    emit();
    followPill(360);
  };
  return (
    <section className={cx('sec', collapsed && 'collapsed')} data-sec={id}>
      <div className="sec-h">
        <button type="button" className="sec-toggle" aria-expanded={!collapsed} onClick={toggle}>
          <span>{title}</span><Icon n="chevron-down" className="chev" />
        </button>
        {act}
      </div>
      <div className="sec-body"><div>{children}</div></div>
    </section>
  );
}

function placePill(instant: boolean) {
  const pill = $('#pill');
  if (!pill) return;
  const row = $('#sidebar .row.is-active');
  if (!row) { pill.style.opacity = '0'; return; }
  pill.style.opacity = row.closest('.sec.collapsed') ? '0' : '1';
  if (instant) pill.style.transition = 'none';
  pill.style.translate = `0 ${row.offsetTop}px`;
  if (instant) { void pill.offsetWidth; pill.style.transition = ''; }
}
function followPill(ms: number) {
  const end = performance.now() + ms;
  const loop = () => { placePill(true); if (performance.now() < end) requestAnimationFrame(loop); };
  loop();
}

export function Sidebar() {
  const s = useApp();
  const { vault: v, today, ui } = s;
  const first = useRef(true);
  const [newProj, setNewProj] = useState(false);
  useRecords();
  useLayoutEffect(() => { placePill(first.current); first.current = false; });

  const todayDay = v.days[today];
  const open = todayDay ? activeTasks(todayDay).filter(t => t.st !== 2).length : 0;
  const boardOpen = agenda(v.days, today).filter(x => x.k <= today && x.t.st !== 2).length;
  const recent = recentDays(v, today);
  const tags = tagLists(v);
  void shelves;
  const active = (cond: boolean) => cond && 'is-active';
  const isList = (j: string) => ui.view === 'lists' && (ui.jump || 'l-works') === j;

  const upcoming = [
    ...(todayDay ? activeTasks(todayDay) : []).filter(t => t.st !== 2).flatMap(t => {
      const tm = tokenize(t.text, lex(), { today }).find(x => x.t === 'time');
      return tm && tm.t === 'time' ? [{ id: t.id, label: plainOf(t), when: tm.v, sort: '0' + tm.v.padStart(5, '0'), h: 250, ic: 'time' as const, day: today }] : [];
    }),
    ...Object.keys(v.days).filter(k => k > today && k <= addDays(today, 7)).sort().flatMap(k => activeTasks(v.days[k]).filter(t => t.st !== 2).map(t => ({ id: t.id, label: plainOf(t), when: k === addDays(today, 1) ? L('明天', 'Tmrw') : fmtWeekday(k, s.settings.lang), sort: '1' + k, h: 175, ic: 'calendar' as const, day: k }))),
  ].sort((a, b) => a.sort.localeCompare(b.sort)).slice(0, 2);

  const c = syncCopy();
  return (
    <aside className="sidebar" id="sidebar">
      <div className="sb-head" data-tauri-drag-region />
      <button type="button" className="sb-search" onClick={() => { S.ui.overlay = 'palette'; emit(); }}>
        <Icon n="search" /><span>{L('搜索', 'Search')}</span><span className="kbd-group"><kbd>⌘</kbd><kbd>K</kbd></span>
      </button>
      <nav className="sb-scroll" id="sbScroll" aria-label={L('主导航', 'Primary navigation')}>
        <i className="nav-pill" id="pill" aria-hidden="true" />
        <div className="nav-top">
          <button type="button" className={cx('row', active(ui.view === 'today' && ui.day === today))} onClick={() => go('today', { day: today, force: true })}>
            <span className="ic"><span className="date-ic">{dayNum(today)}</span></span><span className="lbl">{L('今天', 'Today')}</span><span className="cnt">{open || ''}</span>
          </button>
          <button type="button" className={cx('row', active(ui.view === 'board'))} onClick={() => go('board')}>
            <span className="ic"><Icon n="board" solid /></span><span className="lbl">{L('看板', 'Board')}</span><span className="cnt">{boardOpen || ''}</span>
          </button>
          <button type="button" className={cx('row', active(ui.view === 'people'))} onClick={() => go('people')}>
            <span className="ic"><Icon n="contacts" solid /></span><span className="lbl">{L('联系人', 'People')}</span>
          </button>
          <button type="button" className={cx('row', active(ui.view === 'records'))} onClick={() => openRecords()}>
            <span className="ic"><Icon n="bookmark" solid /></span><span className="lbl">{L('记录', 'Records')}</span>
          </button>
        </div>
        <Sec id="recent" title={L('最近', 'Recent')}>
          {recent.map(k => {
            const dg = dayDigest(v.days[k], lex());
            const stat = dg.total > 0
              ? L(`完成 ${dg.done}/${dg.total}`, `${dg.done}/${dg.total} done`)
              : L('写了随记', 'Notes written');
            const tip = `${fmtMonthDay(k, s.settings.lang)} ${fmtWeekday(k, s.settings.lang)} · ${stat}`;
            return (
              <button key={k} type="button" className={cx('row day', active(ui.view === 'today' && ui.day === k))} data-day={k} data-tip={tip} onClick={() => go('today', { day: k })}>
                <span className="d">{fmtShort(k)}</span>
                <span className="lbl">{dg.headline || fmtWeekday(k, s.settings.lang)}</span>
                {dg.total > 0 ? (
                  <>
                    <span className="d-cnt">{dg.done}/{dg.total}</span>
                    <Pie p={dg.progress} />
                  </>
                ) : (
                  <Icon n="quill" className="d-note" />
                )}
              </button>
            );
          })}
          <button type="button" className="row more" onClick={() => toggleHeat(true)}>
            <span className="ic"><Icon n="calendar-month" /></span><span className="lbl">{L('全部日记', 'All days')}</span>
          </button>
        </Sec>
        {!v.projects.length && !newProj ? <button type="button" className="row" onClick={() => { ui.collapsed = ui.collapsed.filter(id => id !== 'projects'); setNewProj(true); }}>
          <Icon n="add" className="ic" />{L('新建项目', 'New project')}
        </button> : <Sec id="projects" title={L('项目', 'Projects')} act={<button type="button" className={cx('act', newProj && 'is-on')} aria-label={L('新建项目', 'New project')} data-tip={L('登记一个项目名，日记里写到它就会归到这里', 'Register a name; lines that say it collect here')} onClick={() => { ui.collapsed = ui.collapsed.filter(id => id !== 'projects'); setNewProj(true); }}><Icon n="add" /></button>}>
          {v.projects.map(p => (
            <button key={p.id} type="button" className={cx('row proj', active(ui.view === 'project' && ui.proj === p.id))} style={vars({ '--h': p.h })} onClick={() => go('project', { proj: p.id })}>
              <span className="ic"><b className="pj">{[...p.name][0]}</b></span><span className="lbl">{p.name}</span>
            </button>
          ))}
          {newProj && (
            <div className="row proj new">
              <span className="ic"><b className="pj">+</b></span>
              <input autoFocus className="lbl" placeholder={L('项目名，回车保存', 'Project name, ↵ to save')} spellCheck={false}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Escape') { e.currentTarget.value = ''; setNewProj(false); }
                  if (e.key === 'Enter') { const p = addProject(e.currentTarget.value); e.currentTarget.value = ''; setNewProj(false); if (p) go('project', { proj: p.id }); }
                }}
                onBlur={e => { if (e.currentTarget.value.trim()) addProject(e.currentTarget.value); setNewProj(false); }} />
            </div>
          )}
        </Sec>}
        <Sec id="lists" title={L('清单', 'Lists')}>
          <button type="button" className={cx('row kind', active(isList('l-works')))} style={vars({ '--h': 70 })} onClick={() => jumpList('l-works')}>
            <span className="ic"><Icon n="book" solid /></span><span className="lbl">{L('作品', 'Works')}</span>
          </button>
          <button type="button" className={cx('row kind', active(isList('l-shop')))} style={vars({ '--h': 175 })} onClick={() => jumpList('l-shop')}>
            <span className="ic"><Icon n="bag" solid /></span><span className="lbl">{L('购物', 'Shopping')}</span>
          </button>
          <button type="button" className={cx('row kind', active(isList('l-place')))} style={vars({ '--h': 160 })} onClick={() => jumpList('l-place')}>
            <span className="ic"><Icon n="place" solid /></span><span className="lbl">{L('想去', 'Places')}</span>
          </button>
        </Sec>
        {tags.length > 0 && (
          <Sec id="tags" title={L('标签', 'Tags')} act={<button type="button" className="act" aria-label={L('标签说明', 'About tags')} onClick={() => jumpList('l-tags')} data-tip={L('写 #任意词 就会多一个标签清单', 'Write #anything to start a tag list')}><Icon n="question" /></button>}>
            {tags.map(t => (
              <button key={t.name} type="button" className={cx('row', active(isList('tag:' + t.name)))} onClick={() => jumpList('tag:' + t.name)}>
                <span className="ic"><span className="hash" style={vars({ '--h': tagHue(t.name) })}>#</span></span><span className="lbl">{t.name}</span>
              </button>
            ))}
          </Sec>
        )}
      </nav>
      <div className="sb-foot">
        {upcoming.length > 0 && (
          <div className="upcoming">
            {upcoming.map(u => (
              <button key={u.id} type="button" className="up" style={vars({ '--h': u.h })} onClick={() => go('today', { day: u.day })}>
                <span className="ic"><Icon n={u.ic} solid /></span><span className="lbl">{u.label}</span><span className="when">{u.when}</span>
              </button>
            ))}
          </div>
        )}
        <div className="sync-card" id="syncCard">
          <button type="button" className="sync-main" onClick={() => go('git')}>
            <span className="st">{c.ic}</span>
            <span className="tx"><b>{c.b}</b><small>{c.s}</small></span>
          </button>
          <button type="button" className="go" aria-label={L('立即同步', 'Sync now')} data-tip={L('立即同步', 'Sync now')} data-kbd="⌘ S" onClick={() => void syncNow(true)}><Icon n="refresh" /></button>
          <i className="bar" />
        </div>
      </div>
    </aside>
  );
}
