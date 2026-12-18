import { useRef, useState } from 'react';
import { S, L } from '../app/store';
import { useRecords } from '../app/records';
import { go, setFocus } from '../app/actions';
import { localKey } from '../app/rhythm';
import { addDays, fmtMonthDay, fmtShort, fmtWeekday } from '../core/dates';
import { range, shiftMonth, instances } from '../core/rhythm';
import { dayHit, journal, matches, memories, type Hit } from '../core/recall';
import { categories } from '../core/records';
import { afterPaint } from './fx';
import { cx, Icon } from './bits';
import { SelectField } from './SelectPop';
import { DatePop } from './DatePop';
import { Quiet } from './Tok';

const when = (k: string) => fmtMonthDay(k, S.settings.lang);
const monthName = (k: string) =>
  new Date(k + 'T12:00').toLocaleDateString(S.settings.lang === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'long' });
import { scheduleLabel } from './Schedule';

function DateChip({ value, label, onChange }: { value: string; label: string; onChange: (date: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <span className={cx('rf-chip', value && 'on')}>
      <button ref={ref} type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon n="calendar" />
        {value ? when(value) : label}
      </button>
      {value && (
        <button type="button" className="rf-x" aria-label={L('清除', 'Clear') + ' ' + label} onClick={() => onChange('')}>
          <Icon n="close" />
        </button>
      )}
      {open && (
        <DatePop
          value={value || S.today}
          anchor={ref}
          align="start"
          onPick={(k) => {
            setOpen(false);
            onChange(k);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  );
}
function ago(d: string, from: string) {
  const months = (Number(from.slice(0, 4)) - Number(d.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(d.slice(5, 7));
  const years = Math.round(months / 12);
  return years > 0 ? L(years + ' 年前', years === 1 ? 'A year ago' : years + ' years ago') : L('一个月前', 'A month ago');
}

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
        {items.slice(0, limit).map((h, i, shown) => {
          const lead = shown[i - 1]?.date !== h.date;
          return (
            <div className={cx('rec-line', lead && 'lead')} key={h.key}>
              <button type="button" onClick={() => jump(h)}>
                <time dateTime={h.date}>
                  {lead && (
                    <>
                      {fmtShort(h.date)}
                      <small>{fmtWeekday(h.date, S.settings.lang)}</small>
                    </>
                  )}
                </time>
                <span className={cx('rl-text', h.priority && 'prio', h.task && 'st-' + h.task.st, 'k-' + h.kind)}>
                  <i className="mk" aria-hidden="true" />
                  <span>
                    {h.kind === 'day' ? L('整天', 'Full day') : <Quiet text={h.text} date={h.date} />}
                    {h.task && scheduleLabel(h.task)}
                    {tab === 3 && h.context && (
                      <small>
                        <Quiet text={h.context} date={h.date} />
                      </small>
                    )}
                  </span>
                </span>
              </button>
              {star(h)}
            </div>
          );
        })}
        {items.length > limit && (
          <button type="button" className="more-hits" onClick={() => more(limit + 40)}>
            {L('显示更多', 'Show more')}
          </button>
        )}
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
      <nav className="sheet-tabs">
        {names.map((name, i) => (
          <button
            key={name}
            type="button"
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
            <b>{tab === 2 ? when(date) : monthly ? monthName(from) : when(from) + ' – ' + when(until)}</b>
            <span className="rec-steps">
              <button
                type="button"
                className="tb-btn"
                aria-label={L('上一段', 'Previous')}
                onClick={() => change(monthly ? shiftMonth(date, -1) : addDays(date, tab === 2 ? -1 : -7))}
              >
                <Icon n="chevron-left" />
              </button>
              <button type="button" className="today-chip" disabled={tab === 2 ? date === S.today : inside(S.today)} onClick={() => change(S.today)}>
                {L('今天', 'Today')}
              </button>
              <button
                type="button"
                className="tb-btn"
                aria-label={L('下一段', 'Next')}
                onClick={() => change(monthly ? shiftMonth(date, 1) : addDays(date, tab === 2 ? 1 : 7))}
              >
                <Icon n="chevron-right" />
              </button>
            </span>
          </header>
        )}
        {tab < 2 && (
          <>
            <div className="rec-sum">
              <span>
                <b>{done.length}</b>
                {L('件完成', 'done')}
              </span>
              <span>
                <b>{done.filter((h) => h.priority).length}</b>
                {L('件最重要的事', 'that mattered most')}
              </span>
              <span>
                <b>{tasks.length - done.length}</b>
                {L('件还开着', 'still open')}
              </span>
            </div>
            {(['person', 'work', 'music', 'game', 'place'] as const).map((kind) => {
              const names = [...new Set(rows.filter((r) => r.kind === kind && inside(r.date)).map((r) => r.name))];
              return names.length ? (
                <p key={kind}>
                  <b>{L(categories[kind][0], categories[kind][1])} </b>
                  {names.join(L('、', ', '))}
                </p>
              ) : null;
            })}
            {list(done.sort((a, b) => b.date.localeCompare(a.date) || Number(b.priority) - Number(a.priority)))}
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
                  {ago(d, date)}
                  <small>{when(d)}</small>
                  {star(dayHit(d))}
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
              <SelectField
                ariaLabel={L('内容', 'Type')}
                value={filter.type}
                options={Object.entries(options).map(([value, label]) => ({ value, label }))}
                onChange={(type) => set({ ...filter, type })}
              />
              <DateChip label={L('开始', 'From')} value={filter.from} onChange={(from) => set({ ...filter, from })} />
              <DateChip label={L('结束', 'Until')} value={filter.until} onChange={(until) => set({ ...filter, until })} />
              <button
                type="button"
                className="rf-chip rf-toggle"
                aria-pressed={filter.fuzzy}
                onClick={() => set({ ...filter, fuzzy: !filter.fuzzy })}
              >
                {L('模糊匹配', 'Fuzzy')}
              </button>
              <span className="rf-gap" />
              <button
                type="button"
                onClick={() =>
                  store([filter, ...queries.filter((q) => JSON.stringify(q) !== JSON.stringify(filter))])
                }
              >
                {L('保存搜索', 'Save search')}
              </button>
              <button type="button" onClick={() => set(empty)}>
                {L('重置', 'Reset')}
              </button>
            </div>
            {queries.length > 0 && (
              <div className="rf-saved">
                {queries.map((q, i) => (
                  <span className="rf-chip" key={i}>
                    <button type="button" onClick={() => set(q)}>
                      <Icon n="history" />
                      {[q.q, options[q.type as keyof typeof options], q.from && when(q.from), q.until && when(q.until), q.fuzzy ? '≈' : '']
                        .filter(Boolean)
                        .join(' · ') || L('全部', 'Everything')}
                    </button>
                    <button
                      type="button"
                      className="rf-x"
                      aria-label={L('移除搜索', 'Forget search')}
                      onClick={() => store(queries.filter((x) => x !== q))}
                    >
                      <Icon n="close" />
                    </button>
                  </span>
                ))}
              </div>
            )}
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
              <b>{when(day.date)}</b>
              <span className="rec-steps">{star(day)}</span>
            </header>
            {list(stars.map((h) => journal(days, h.date, h.date).find((x) => x.key === h.key) || h))}
          </>
        )}
      </div>
    </>
  );
}
