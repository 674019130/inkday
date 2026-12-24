import { Fragment, useEffect, useRef, useState } from 'react';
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
    { value: 'default', label: L('未完成，和今天做完的', 'Open, and done today'), icon: 'calendar' },
    { value: 'today', label: L('仅看今天', 'Today only'), icon: 'sun' },
    { value: '7d', label: L('近 7 天', 'Past 7 days'), icon: 'history' },
    { value: '30d', label: L('近 30 天', 'Past 30 days'), icon: 'calendar-month' },
    { value:'wait',label:L('等待','Waiting'),icon:'time' },
    { value:'pause',label:L('搁置','Paused'),icon:'history' },
    { value: 'older', label: L('7 天前未完成', 'Open > 7 days ago'), icon: 'time' },
    { value: 'all', label: L('全部历史', 'All history'), icon: 'file' },
  ];

  const topicOptions: SelectOption<string>[] = [
    { value: '', label: L('全部标签', 'All tags'), icon: 'bookmark' },
    ...topics.map(t => ({
      value: t.value,
      label: `${t.label} (${t.count})`,
      icon: 'bookmark' as IconName,
    })),
  ];
  if (topic && !topicOptions.some(o => o.value === topic)) {
    topicOptions.push({ value: topic, label: `${topic.replace(/^tag:/, '#')} (0)`, icon: 'bookmark' });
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
          {shown.map(({ t, k, sec }, i) => (
            <Fragment key={t.id}>
              {k !== (shown[i - 1]?.k ?? s.today) && (
                <li className="col-day">
                  <button type="button" data-tip={L('打开这天', 'Open this day')} onClick={() => go('today', { day: k })}>
                    {k === s.today ? L('今天', 'Today') : fmtMonthDay(k, lang)}
                  </button>
                </li>
              )}
              <TaskRow t={t} date={k} card sec={sec} />
            </Fragment>
          ))}
          {!shown.length && <li className="col-empty"><Icon n={st === 2 ? 'celebrate' : 'inbox'} className="draw" /></li>}
          {more > 0 && (
            <li className="col-more">
              <button
                type="button"
                className="col-more-btn"
                onClick={() => setLimits(prev => ({ ...prev, [st]: prev[st] + STEP_LIMIT }))}
              >
                {L(`还有 ${more} 件`, `${more} more`)}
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
        right={
          <div className="board-search">
            <Icon n="search" />
            <input
              ref={searchRef}
              className="board-query"
              type="search"
              aria-label={L('搜索看板事项', 'Search board tasks')}
              value={q}
              placeholder={L('搜索', 'Search')}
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
            ) : null}
          </div>
        }
      />

      <div className="board-bar" role="toolbar" aria-label={L('看板筛选', 'Board filters')} data-enter="">
        <SelectField
          ariaLabel={L('时间范围', 'Time range')}
          idle={L('时间', 'Time')}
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
            ariaLabel={L('标签', 'Tag')}
            idle={L('标签', 'Tag')}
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
            idle={L('联系人', 'Person')}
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
            {L('未来', 'Future')}
          </button>
        )}
        {isFiltered && (
          <button type="button" className="board-reset" onClick={resetFilters}>
            <Icon n="undo" />{L('重置', 'Reset')}
          </button>
        )}
      </div>

      {isFiltered && items.length === 0 && (
        <div className="board-empty-match" data-enter="">
          <span>{L('筛得太狠了，一件都没剩', 'Filtered a bit too hard, nothing left')}</span>
          <button type="button" className="btn ghost" onClick={resetFilters}>
            <Icon n="undo" />{L('清除筛选', 'Clear filters')}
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
