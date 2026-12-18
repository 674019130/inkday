import { useEffect, useRef, useState } from 'react';
import { filterBoard, type BoardTimeFilter } from '../../core/planning';
import { fmtMonthDay } from '../../core/dates';
import type { Task } from '../../core/model';
import { S, L, locate, useApp } from '../../app/store';
import { go, setStatus } from '../../app/actions';
import { TaskRow, getBoardDragId, clearBoardDragId } from '../Task';
import { SelectField, type SelectOption } from '../SelectPop';
import { Head } from './Today';
import { cx, Icon } from '../bits';
import type { IconName } from '../icons';

const INITIAL_LIMIT = 30;
const STEP_LIMIT = 50;

export function BoardPage() {
  const s = useApp();
  const lang = s.settings.lang;
  const searchRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState('');
  const [time, setTime] = useState<BoardTimeFilter>('default');
  const [onlyFirst, setOnlyFirst] = useState(false);
  const [future, setFuture] = useState(false);
  const [topic, setTopic] = useState('');
  const [who, setWho] = useState('');
  const [limits, setLimits] = useState<Record<Task['st'], number>>({ 0: INITIAL_LIMIT, 1: INITIAL_LIMIT, 2: INITIAL_LIMIT });
  const [dropCol, setDropCol] = useState<Task['st'] | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (S.ui.overlay || S.ui.view !== 'board') return;
      const mod = e.metaKey || e.ctrlKey;
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]');
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (!mod && !e.altKey && !typing && e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const resetLimits = () => setLimits({ 0: INITIAL_LIMIT, 1: INITIAL_LIMIT, 2: INITIAL_LIMIT });

  const resetFilters = () => {
    setQ('');
    setTime('default');
    setOnlyFirst(false);
    setFuture(false);
    setTopic('');
    setWho('');
    resetLimits();
  };

  const { items, upcoming, topics, people } = filterBoard(s.vault, s.today, {
    q,
    time,
    onlyFirst,
    future,
    topic,
    who,
  });

  const isFiltered = Boolean(q.trim() || time !== 'default' || onlyFirst || future || topic || who);

  const timeOptions: SelectOption<BoardTimeFilter>[] = [
    { value: 'default', label: L('全部未完 + 今日完成', 'All open · Done today'), icon: 'calendar' },
    { value: 'today', label: L('仅看今天', 'Today only'), icon: 'sun' },
    { value: '7d', label: L('近 7 天（含已完成）', 'Past 7 days'), icon: 'history' },
    { value: '30d', label: L('近 30 天（含已完成）', 'Past 30 days'), icon: 'calendar-month' },
    { value:'wait',label:L('等待','Waiting'),icon:'time' },
    { value:'pause',label:L('搁置','Paused'),icon:'history' },
    { value: 'older', label: L('7 天前未完成', 'Open > 7 days ago'), icon: 'time' },
    { value: 'all', label: L('全部历史', 'All history'), icon: 'file' },
  ];

  const topicOptions: SelectOption<string>[] = [
    { value: '', label: L('全部主题', 'All topics'), icon: 'folder' },
    ...topics.map(t => ({
      value: t.value,
      label: `${t.label} (${t.count})`,
      icon: (t.kind === 'proj' ? 'folder' : 'bookmark') as IconName,
    })),
  ];
  if (topic && !topicOptions.some(o => o.value === topic)) {
    const fallbackLabel = topic.startsWith('tag:')
      ? `#${topic.slice(4)}`
      : (s.vault.projects.find(p => `proj:${p.id}` === topic)?.name ?? topic.replace(/^proj:/, ''));
    topicOptions.push({
      value: topic,
      label: `${fallbackLabel} (0)`,
      icon: topic.startsWith('proj:') ? 'folder' : 'bookmark',
    });
  }

  const whoOptions: SelectOption<string>[] = [
    { value: '', label: L('全部联系人', 'Everyone'), icon: 'user' },
    ...people.map(p => ({
      value: p.value,
      label: `${p.label} (${p.count})`,
      icon: 'user' as IconName,
    })),
  ];
  if (who && !whoOptions.some(o => o.value === who)) {
    const fallbackName = s.vault.people.find(p => p.id === who)?.name ?? who;
    whoOptions.push({ value: who, label: `${fallbackName} (0)`, icon: 'user' });
  }

  const todoCount = items.filter(x => x.t.st === 0).length;
  const doingCount = items.filter(x => x.t.st === 1).length;
  const doneCount = items.filter(x => x.t.st === 2).length;

  const sub = isFiltered
    ? L(
        `筛选出 ${items.length} 项 · 待办 ${todoCount} / 进行中 ${doingCount} / 完成 ${doneCount}`,
        `${items.length} matched · ${todoCount} to do / ${doingCount} doing / ${doneCount} done`,
      )
    : L('全部未完成，以及今天完成的', 'All open tasks and completed today');

  const canToggleFuture = (upcoming > 0 || future) && time !== 'today' && time !== 'older';

  const col = (st: Task['st'], name: string, ic: IconName) => {
    const xs = items.filter(x => x.t.st === st);
    const cap = limits[st];
    const shown = xs.slice(0, cap);
    const more = xs.length - shown.length;
    return (
      <section
        className={cx('col', `st-col-${st}`, dropCol === st && 'is-drop-over')}
        data-enter=""
        data-col-st={st}
        onDragOver={e => {
          const dragId = getBoardDragId();
          if (!dragId) return;
          const found = locate(dragId);
          if (!found || found.task.st === st) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropCol !== st) setDropCol(st);
        }}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropCol === st) {
            setDropCol(null);
          }
        }}
        onDrop={e => {
          e.preventDefault();
          setDropCol(null);
          const dragId = getBoardDragId() || e.dataTransfer.getData('text/plain');
          clearBoardDragId();
          if (dragId) setStatus(dragId, st);
        }}
      >
        <h2 className="col-h"><Icon n={ic} solid />{name}<span className="num">{xs.length}</span></h2>
        <ul className="col-body">
          {shown.map(({ t, k, sec }) => (
            <TaskRow key={t.id} t={t} date={k} card meta={
              <p className="card-meta">
                <span className={sec === 'first' ? 'dot-1' : 'dot-2'} />
                <button type="button" className="card-date" data-tip={L('打开这天', 'Open this day')} onClick={e => { e.stopPropagation(); go('today', { day: k }); }}>
                  {k === S.today ? L('今天', 'Today') : fmtMonthDay(k, lang)}
                </button>
              </p>
            } />
          ))}
          {!shown.length && <li className="col-empty"><Icon n={st === 2 ? 'celebrate' : 'inbox'} className="draw" /></li>}
          {more > 0 && (
            <li className="col-more">
              <button
                type="button"
                className="col-more-btn"
                onClick={() => setLimits(prev => ({ ...prev, [st]: prev[st] + STEP_LIMIT }))}
              >
                {L(`显示更多（还有 ${more} 项）`, `Show more (${more} left)`)}
              </button>
            </li>
          )}
        </ul>
      </section>
    );
  };

  return (
    <>
      <Head
        title={L('看板', 'Board')}
        sub={sub}
        right={
          <div className="board-search">
            <Icon n="search" />
            <input
              ref={searchRef}
              className="board-query"
              type="search"
              aria-label={L('搜索看板事项', 'Search board tasks')}
              value={q}
              placeholder={L('搜索事项…', 'Filter tasks…')}
              onChange={e => {
                setQ(e.target.value);
                resetLimits();
              }}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (q) {
                    setQ('');
                    resetLimits();
                  } else {
                    e.currentTarget.blur();
                  }
                }
              }}
            />
            {q ? (
              <button
                type="button"
                className="board-clear"
                aria-label={L('清空搜索', 'Clear search')}
                onClick={() => {
                  setQ('');
                  resetLimits();
                  searchRef.current?.focus();
                }}
              >
                <Icon n="close" />
              </button>
            ) : (
              <kbd className="board-kbd" aria-hidden="true">/</kbd>
            )}
          </div>
        }
      />

      <div className="board-bar" role="toolbar" aria-label={L('看板筛选', 'Board filters')} data-enter="">
        <SelectField
          ariaLabel={L('时间范围', 'Time range')}
          value={time}
          options={timeOptions}
          className={cx('board-sel', time !== 'default' && 'is-filtered')}
          onChange={v => {
            setTime(v);
            resetLimits();
          }}
        />
        {(topics.length > 0 || Boolean(topic)) && (
          <SelectField
            ariaLabel={L('项目或标签', 'Project or tag')}
            value={topic}
            options={topicOptions}
            className={cx('board-sel', Boolean(topic) && 'is-filtered')}
            onChange={v => {
              setTopic(v);
              resetLimits();
            }}
          />
        )}
        {(people.length > 0 || Boolean(who)) && (
          <SelectField
            ariaLabel={L('联系人', 'Person')}
            value={who}
            options={whoOptions}
            className={cx('board-sel', Boolean(who) && 'is-filtered')}
            onChange={v => {
              setWho(v);
              resetLimits();
            }}
          />
        )}
        <button
          type="button"
          aria-pressed={onlyFirst}
          className={cx('board-pill', onlyFirst && 'is-on')}
          onClick={() => {
            setOnlyFirst(!onlyFirst);
            resetLimits();
          }}
        >
          <span className="dot-1" />
          {L('重点', 'Priority')}
        </button>
        {canToggleFuture && (
          <button
            type="button"
            aria-pressed={future}
            className={cx('board-pill', future && 'is-on')}
            onClick={() => {
              setFuture(!future);
              resetLimits();
            }}
          >
            <Icon n="sunrise" />
            {L(`未来 (${upcoming})`, `Future (${upcoming})`)}
          </button>
        )}
        {isFiltered && (
          <button type="button" className="board-reset" onClick={resetFilters}>
            <Icon n="close" />
            {L('重置', 'Reset')}
          </button>
        )}
      </div>

      {isFiltered && items.length === 0 && (
        <div className="board-empty-match" data-enter="">
          <span>{L('当前筛选条件下没有匹配事项', 'No tasks match the current filters')}</span>
          <button type="button" className="btn ghost" onClick={resetFilters}>
            {L('清除筛选', 'Clear filters')}
          </button>
        </div>
      )}

      <div className="board" onDragEnd={() => setDropCol(null)}>
        {col(0, L('待办', 'To do'), 'todo-dash')}
        {col(1, L('进行中', 'Doing'), 'doing')}
        {col(2, L('完成', 'Done'), 'check-circle')}
      </div>
    </>
  );
}
