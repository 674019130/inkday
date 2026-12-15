import { useRecords } from '../app/records';
import { shelves } from '../core/journalIndex';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { openRecords } from './pages/Records';
import { allTasks, dayProgress, placeItems, projData, shopItems, tagLists } from '../core/derive';
import { dayNum, fmtWeekday, addDays } from '../core/dates';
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
  return (
    <section className={cx('sec', collapsed && 'collapsed')} data-sec={id}>
      <div className="sec-h" onClick={() => {
        const c = S.ui.collapsed;
        S.ui.collapsed = collapsed ? c.filter(x => x !== id) : [...c, id];
        emit();
        followPill(360);
      }}>
        <span>{title}</span><Icon n="chevron-down" className="chev" /><span className="sp" />{act}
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
  useLayoutEffect(() => { placePill(first.current); first.current = false; });

  const todayDay = v.days[today];
  const open = todayDay ? allTasks(todayDay).filter(t => !t.forwarded && t.st !== 2).length : 0;
  const doing = Object.keys(v.days).filter(k => k <= today).flatMap(k => allTasks(v.days[k])).filter(t => !t.forwarded && t.st === 1).length;
  const written = Object.keys(v.days).filter(k => k <= today && allTasks(v.days[k]).length + (v.days[k].notes.trim() ? 1 : 0) > 0).sort().reverse();
  const recent = written.filter(k => k < today).slice(0, 3);
  const shop = shopItems(v).filter(x => x.st !== 2).length;
  const library=shelves(v,useRecords().rows);
  const places = placeItems(v).filter(x => x.st !== 2).length + [...library.places.values()].filter(x=>x.phase!=='visit'&&!v.places.some(p=>p.name===x.name)).length;
  const tags = tagLists(v);
  const active = (cond: boolean) => cond && 'is-active';
  const isList = (j: string) => ui.view === 'lists' && (ui.jump || 'l-works') === j;

  const upcoming = [
    ...(todayDay ? allTasks(todayDay) : []).filter(t => !t.forwarded && t.st !== 2).flatMap(t => {
      const tm = tokenize(t.text, lex(), { today }).find(x => x.t === 'time');
      return tm && tm.t === 'time' ? [{ id: t.id, label: plainOf(t), when: tm.v, sort: '0' + tm.v.padStart(5, '0'), h: 250, ic: 'time' as const, day: today }] : [];
    }),
    ...Object.keys(v.days).filter(k => k > today && k <= addDays(today, 7)).sort().flatMap(k => allTasks(v.days[k]).filter(t => !t.forwarded && t.st !== 2).map(t => ({ id: t.id, label: plainOf(t), when: k === addDays(today, 1) ? L('明天', 'Tmrw') : fmtWeekday(k, s.settings.lang), sort: '1' + k, h: 175, ic: 'calendar' as const, day: k }))),
  ].sort((a, b) => a.sort.localeCompare(b.sort)).slice(0, 2);

  const c = syncCopy();
  return (
    <aside className="sidebar" id="sidebar">
      <div className="sb-head" data-tauri-drag-region />
      <button className="sb-search" onClick={() => { S.ui.overlay = 'palette'; emit(); }}>
        <Icon n="search" /><span>{L('搜索', 'Search')}</span><span className="kbd-group"><kbd>⌘</kbd><kbd>K</kbd></span>
      </button>
      <nav className="sb-scroll" id="sbScroll">
        <i className="nav-pill" id="pill" />
        <div className="nav-top">
          <a className={cx('row', active(ui.view === 'today' && ui.day === today))} onClick={() => go('today', { day: today, force: true })}>
            <span className="ic"><span className="date-ic">{dayNum(today)}</span></span><span className="lbl">{L('今天', 'Today')}</span><span className="cnt">{open || ''}</span>
          </a>
          <a className={cx('row', active(ui.view === 'board'))} onClick={() => go('board')}>
            <span className="ic"><Icon n="board" solid /></span><span className="lbl">{L('看板', 'Board')}</span><span className="cnt">{doing || ''}</span>
          </a>
          <a className={cx('row', active(ui.view === 'people'))} onClick={() => go('people')}>
            <span className="ic"><Icon n="contacts" solid /></span><span className="lbl">{L('联系人', 'People')}</span><span className="cnt">{v.people.length || ''}</span>
          </a>
          <button className={cx('row',active(ui.view==='records'))} onClick={()=>openRecords()}>
            <span className="ic"><Icon n="bookmark" solid /></span><span className="lbl">{L('记录','Records')}</span>
          </button>
        </div>
        <Sec id="recent" title={L('最近', 'Recent')}>
          {recent.map(k => (
            <a key={k} className={cx('row day', active(ui.view === 'today' && ui.day === k))} data-day={k} onClick={() => go('today', { day: k })}>
              <span className="d">{dayNum(k)}</span>
              <span className="lbl">{v.days[k].first[0] ? plainOf(v.days[k].first[0]) : fmtWeekday(k, s.settings.lang)}</span>
              <Pie p={dayProgress(v.days[k])} />
            </a>
          ))}
          <a className="row more" onClick={() => toggleHeat(true)}>
            <span className="ic"><Icon n="calendar-month" /></span><span className="lbl">{L('全部日记', 'All days')}</span><span className="cnt">{written.length}</span>
          </a>
        </Sec>
        {!v.projects.length && !newProj ? <button className="row" onClick={() => { ui.collapsed = ui.collapsed.filter(id => id !== 'projects'); setNewProj(true); }}>
          <Icon n="add" className="ic" />{L('新建项目', 'New project')}
        </button> : <Sec id="projects" title={L('项目', 'Projects')} act={<button className={cx('act', newProj && 'is-on')} data-tip={L('登记一个项目名，日记里写到它就会归到这里', 'Register a name; lines that say it collect here')} onClick={e => { e.stopPropagation(); setNewProj(true); }}><Icon n="add" /></button>}>
          {v.projects.map(p => (
            <a key={p.id} className={cx('row proj', active(ui.view === 'project' && ui.proj === p.id))} style={vars({ '--h': p.h })} onClick={() => go('project', { proj: p.id })}>
              <span className="ic"><b className="pj">{[...p.name][0]}</b></span><span className="lbl">{p.name}</span><span className="cnt">{projData(v, p.id)?.open.length || ''}</span>
            </a>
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
          <a className={cx('row kind', active(isList('l-works')))} style={vars({ '--h': 70 })} onClick={() => jumpList('l-works')}>
            <span className="ic"><Icon n="book" solid /></span><span className="lbl">{L('作品', 'Works')}</span><span className="cnt">{library.works.length || ''}</span>
          </a>
          <a className={cx('row kind', active(isList('l-shop')))} style={vars({ '--h': 175 })} onClick={() => jumpList('l-shop')}>
            <span className="ic"><Icon n="bag" solid /></span><span className="lbl">{L('购物', 'Shopping')}</span><span className="cnt">{shop || ''}</span>
          </a>
          <a className={cx('row kind', active(isList('l-place')))} style={vars({ '--h': 160 })} onClick={() => jumpList('l-place')}>
            <span className="ic"><Icon n="place" solid /></span><span className="lbl">{L('想去', 'Places')}</span><span className="cnt">{places || ''}</span>
          </a>
        </Sec>
        {tags.length > 0 && (
          <Sec id="tags" title={L('标签', 'Tags')} act={<button className="act" data-tip={L('写 #任意词 就会多一个标签清单', 'Write #anything to start a tag list')}><Icon n="question" /></button>}>
            {tags.map(t => (
              <a key={t.name} className={cx('row', active(isList('tag:' + t.name)))} onClick={() => jumpList('l-tags')}>
                <span className="ic"><span className="hash" style={vars({ '--h': tagHue(t.name) })}>#</span></span><span className="lbl">{t.name}</span><span className="cnt">{t.items.length}</span>
              </a>
            ))}
          </Sec>
        )}
      </nav>
      <div className="sb-foot">
        {upcoming.length > 0 && (
          <div className="upcoming">
            {upcoming.map(u => (
              <div key={u.id} className="up" style={vars({ '--h': u.h })} onClick={() => go('today', { day: u.day })}>
                <span className="ic"><Icon n={u.ic} solid /></span><span className="lbl">{u.label}</span><span className="when">{u.when}</span>
              </div>
            ))}
          </div>
        )}
        <button className="sync-card" id="syncCard" onClick={e => { if (!(e.target as HTMLElement).closest('.go')) go('git'); }}>
          <span className="st">{c.ic}</span>
          <span className="tx"><b>{c.b}</b><small>{c.s}</small></span>
          <span className="go" data-tip={L('立即同步', 'Sync now')} data-kbd="⌘ S" onClick={e => { e.stopPropagation(); void syncNow(true); }}><Icon n="refresh" /></span>
          <i className="bar" />
        </button>
      </div>
    </aside>
  );
}
