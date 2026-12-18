import { useState } from 'react';
import { S, L } from '../app/store';
import { useRecords } from '../app/records';
import { go, setFocus } from '../app/actions';
import { localKey } from '../app/rhythm';
import { addDays } from '../core/dates';
import { range, shiftMonth, instances } from '../core/rhythm';
import { dayHit, journal, matches, memories, type Hit } from '../core/recall';
import { categories } from '../core/records';
import { afterPaint } from './fx';
import { Icon } from './bits';
import { scheduleLabel } from './Schedule';

function useSaved<T>(name: string) {
  const key = localKey(name);
  const [items, set] = useState<T[]>(() => JSON.parse(localStorage.getItem(key) || '[]'));
  function save(next: T[]) {
    localStorage.setItem(key, JSON.stringify(next));
    set(next);
  }
  return [items, save] as const;
}
const empty = { q: '', from: '', until: '', type: '', fuzzy: false };
export function Recall({ close }: { close: () => void }) {
  const [tab, select] = useState(0);
  const [date, change] = useState(S.ui.view === 'today' ? S.ui.day : S.today);
  const [filter, set] = useState(empty);
  const [stars, save] = useSaved<Pick<Hit, 'key' | 'date' | 'text' | 'kind'>>('stars');
  const [queries, store] = useSaved<typeof empty>('queries');
  const [limit, more] = useState(40);
  const { rows } = useRecords();
  const days = S.vault.days;
  const monthly = tab === 1;
  const [from, until] = range(date, monthly);
  const inside = (d: string) => d >= from && d <= until;
  const starred = (h: Hit) => stars.some((x) => x.key === h.key);
  const star = (h: Hit) => (
    <button
      aria-label={starred(h) ? L('取消收藏', 'Unsave') : L('收藏', 'Save favorite')}
      aria-pressed={starred(h)}
      onClick={() =>
        save(
          starred(h)
            ? stars.filter((x) => x.key !== h.key)
            : [{ key: h.key, date: h.date, text: h.text, kind: h.kind }, ...stars],
        )
      }
    >
      <Icon n="bookmark" />
    </button>
  );
  function jump(h: Hit) {
    close();
    go('today', { day: h.date, force: true });
    afterPaint(() => {
      if (h.task) setFocus(h.task.id);
      const el = h.task
        ? document.querySelector('[data-id="' + h.task.id + '"]')
        : h.kind === 'note'
          ? Array.from(document.querySelectorAll('.n-doc p,.n-doc li,.n-doc h2')).find((n) =>
              n.textContent?.includes(h.text.trim()),
            ) || document.querySelector('.n-doc')
          : null;
      el?.scrollIntoView({ block: 'center' });
    });
  }
  function list(items: Hit[]) {
    return items.length ? (
      <>
        {items.slice(0, limit).map((h) => (
          <div className="rec-line" key={h.key}>
            <button onClick={() => jump(h)}>
              <time>{h.date}</time>
              <span>
                {h.task?.st === 2 ? '✓ ' : ''}
                {h.kind === 'day' ? L('整天', 'Full day') : h.text}
                {h.task && scheduleLabel(h.task)}
                {tab === 3 && h.context && <small>{h.context}</small>}
              </span>
            </button>
            {star(h)}
          </div>
        ))}
        {items.length > limit && <button onClick={() => more(limit + 40)}>{L('显示更多', 'Show more')}</button>}
      </>
    ) : (
      <p className="quiet">{L('暂无记录', 'No entries')}</p>
    );
  }
  const all = tab < 2 ? journal(days, from, until) : [];
  const top = new Set(tab < 2 ? instances(days).map((x) => x.t) : []);
  const tasks = all.filter((h) => h.task && top.has(h.task));
  const done = tasks.filter((h) => h.task?.st === 2);
  const notes = all.filter((h) => h.kind === 'note');
  const day = dayHit(date);
  const options = {
    '': L('全部内容', 'All'),
    task: L('任务', 'Tasks'),
    open: L('未完成', 'Open'),
    done: L('完成', 'Done'),
    note: L('随记', 'Notes'),
    image: L('图片', 'Images'),
    file: L('附件', 'Files'),
    link: L('链接', 'Links'),
  };
  const names = [
    L('周回顾', 'Week'),
    L('月回顾', 'Month'),
    L('往日今日', 'Memories'),
    L('高级搜索', 'Search'),
    L('收藏', 'Favorites'),
  ];
  return (
    <>
      <nav>
        {names.map((name, i) => (
          <button
            key={name}
            aria-pressed={tab === i}
            onClick={() => {
              select(i);
              more(40);
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <div className="rec-scroll" key={tab}>
        {tab < 3 && (
          <header>
            <button
              aria-label={L('上一段', 'Previous')}
              onClick={() => change(monthly ? shiftMonth(date, -1) : addDays(date, tab === 2 ? -1 : -7))}
            >
              ‹
            </button>
            <b>{tab === 2 ? date : from + ' — ' + until}</b>
            <button
              aria-label={L('下一段', 'Next')}
              onClick={() => change(monthly ? shiftMonth(date, 1) : addDays(date, tab === 2 ? 1 : 7))}
            >
              ›
            </button>
            <button onClick={() => change(S.today)}>{L('今天', 'Today')}</button>
          </header>
        )}
        {tab < 2 && (
          <>
            <h2>
              {L(
                '完成 ' + done.length + ' 件事，其中 ' + done.filter((h) => h.priority).length + ' 件重点',
                done.length + ' done, ' + done.filter((h) => h.priority).length + ' priorities',
              )}
            </h2>
            {(['person', 'work', 'music', 'game', 'place'] as const).map((kind) => {
              const names = [...new Set(rows.filter((r) => r.kind === kind && inside(r.date)).map((r) => r.name))];
              return names.length ? (
                <p key={kind}>
                  <b>{L(categories[kind][0], categories[kind][1])} </b>
                  {names.join(L('、', ', '))}
                </p>
              ) : null;
            })}
            {list(done.sort((a, b) => Number(b.priority) - Number(a.priority)))}
            <h3>{L('还未完成', 'Still open')}</h3>
            {list(tasks.filter((h) => h.task?.st !== 2))}
            <h3>{L('随记', 'Notes')}</h3>
            {list(notes)}
          </>
        )}
        {tab === 2 &&
          (memories(days, date).length ? (
            memories(days, date).map((d) => (
              <section key={d}>
                <h3>
                  {d} {star(dayHit(d))}
                </h3>
                {list(journal(days, d, d))}
              </section>
            ))
          ) : (
            <p>{L('一个月前、去年和前年的今天都没有记录', 'No entries one month, one year or two years ago')}</p>
          ))}
        {tab === 3 && (
          <>
            <div className="rec-filters">
              <input
                type="search"
                autoFocus
                placeholder={L('多个关键词用空格分开', 'Keywords separated by spaces')}
                value={filter.q}
                onChange={(e) => set({ ...filter, q: e.target.value })}
              />
              <select
                aria-label={L('内容', 'Type')}
                value={filter.type}
                onChange={(e) => set({ ...filter, type: e.target.value })}
              >
                {Object.entries(options).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label={L('开始', 'From')}
                value={filter.from}
                onChange={(e) => set({ ...filter, from: e.target.value })}
              />
              —
              <input
                type="date"
                aria-label={L('结束', 'Until')}
                value={filter.until}
                onChange={(e) => set({ ...filter, until: e.target.value })}
              />
              <label>
                <input
                  type="checkbox"
                  checked={filter.fuzzy}
                  onChange={(e) => set({ ...filter, fuzzy: e.target.checked })}
                />
                {L('模糊匹配', 'Fuzzy')}
              </label>
              <button
                onClick={() =>
                  store([filter, ...queries.filter((q) => JSON.stringify(q) !== JSON.stringify(filter))])
                }
              >
                {L('保存搜索', 'Save search')}
              </button>
              <button onClick={() => set(empty)}>{L('重置', 'Reset')}</button>
            </div>
            {queries.map((q, i) => (
              <div key={i}>
                <button onClick={() => set(q)}>
                  {[q.q, options[q.type as keyof typeof options], q.from, q.until, q.fuzzy ? '≈' : '']
                    .filter(Boolean)
                    .join(' / ')}
                </button>
                <button
                  aria-label={L('移除搜索', 'Forget search')}
                  onClick={() => store(queries.filter((x) => x !== q))}
                >
                  ×
                </button>
              </div>
            ))}
            {list(
              journal(days, filter.from, filter.until).filter((h) =>
                matches(h, filter.q, filter.type, filter.fuzzy),
              ),
            )}
          </>
        )}
        {tab === 4 && (
          <>
            <header>
              {day.date} {star(day)}
            </header>
            {list(stars.map((h) => journal(days, h.date, h.date).find((x) => x.key === h.key) || h))}
          </>
        )}
      </div>
    </>
  );
}
