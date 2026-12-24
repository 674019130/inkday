import { toast } from '../toast';
import { addDays, fmtMonthDay, fmtShort } from '../../core/dates';
import { useEffect, useState } from 'react';
import { byLine, categories, states, type Category, type Entry, type Phase } from '../../core/records';
import { originalEntry, remember, useRecords } from '../../app/records';
import { go } from '../../app/actions';
import { S, L, useApp } from '../../app/store';
import { Head } from './Today';
import { SelectField } from '../SelectPop';
import { cx, Icon } from '../bits';
import { Quiet } from '../Tok';
import type { IconName } from '../icons';

const kinds = Object.keys(categories) as Category[];
const icons: Record<Category, IconName> = {
  person: 'user',
  work: 'book',
  music: 'music',
  game: 'game',
  place: 'place',
  exercise: 'walk',
  food: 'food',
  expense: 'wallet',
  refund: 'bill',
  repayment: 'bill',
  income: 'wallet',
  budget: 'bill',
  time: 'time',
  organization: 'building',
  activity: 'notebook',
};
const label = (k: Category) => L(categories[k][0], categories[k][1]);
const phase = (p: Phase) => L(states[p][0], states[p][1]);
const dayName = (k: string) =>
  k === S.today ? L('今天', 'Today') : k.slice(0, 4) === S.today.slice(0, 4) ? fmtMonthDay(k, S.settings.lang) : k.replaceAll('-', '/');
/** What was made of a line, for the pointer: its kind, and the state or detail when they add something. */
const gloss = (r: Entry) =>
  [label(r.kind), r.phase !== 'mentioned' && r.phase !== 'happened' && phase(r.phase), r.detail].filter(Boolean).join(L('，', ', '));

export function openRecords(row?: Entry) {
  S.ui.recordFilter = row ? { kind: row.kind, name: row.name } : undefined;
  go('records', { force: true });
}
function Correct({ row, close }: { row: Entry; close: () => void }) {
  const { memory } = useRecords();
  const [name, setName] = useState(row.name),
    [kind, setKind] = useState(row.kind),
    [status, setStatus] = useState(row.phase);
  const [alias, setAlias] = useState(false);
  const [detail, setDetail] = useState(row.detail);
  const canAlias =
    kind === row.kind &&
    ['person', 'place', 'work', 'organization', 'music', 'game'].includes(kind) &&
    name.trim() !== row.name;
  const kindOptions = kinds.map((k) => ({ value: k, label: label(k), icon: icons[k] }));
  const phaseOptions = (Object.keys(states) as Phase[]).map((p) => ({ value: p, label: phase(p) }));
  return (
    <form
      className="rec-form"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const aliases =
          canAlias && alias
            ? [
                ...memory.aliases.filter((a) => a.kind !== kind || a.from !== row.name),
                { kind, from: row.name, to: name.trim() },
              ]
            : memory.aliases;
        const edits = { ...memory.edits };
        if (!canAlias || !alias || row.phase !== status || row.detail !== detail.trim())
          edits[row.id] = { name: name.trim(), kind, phase: status, detail: detail.trim(), via: 'personal' };
        remember({ ...memory, edits, aliases });
        toast({ type: 'ok', icon: 'check-circle', title: L('已更新记录', 'Record updated'), life: 2200 });
        close();
      }}
    >
      <input aria-label={L('名称', 'Name')} value={name} onChange={(e) => setName(e.target.value)} required />
      <SelectField ariaLabel={L('类别', 'Category')} value={kind} options={kindOptions} onChange={setKind} />
      <SelectField ariaLabel={L('状态', 'State')} value={status} options={phaseOptions} onChange={setStatus} />
      <input
        aria-label={L('详情', 'Detail')}
        placeholder={L('详情', 'Detail')}
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
      />
      {canAlias && (
        <div className="rec-scope">
          <button type="button" aria-pressed={alias} className={cx('rec-toggle', alias && 'is-on')} onClick={() => setAlias(!alias)}>
            <Icon n={alias ? 'check' : 'add'} />
            {L('同时合并同类别的同名记录', 'Merge this name across this category')}
          </button>
        </div>
      )}
      <div className="rec-actions">
        <button type="submit" className="btn primary">{L('保存', 'Save')}</button>
        <button type="button" className="btn ghost" onClick={close}>
          {L('取消', 'Cancel')}
        </button>
        <button
          type="button"
          className="btn ghost danger rec-ignore"
          onClick={() => {
            const prev = memory;
            remember({ ...memory, edits: { ...memory.edits, [row.id]: null } });
            toast({
              type: 'info',
              icon: 'undo',
              title: L('这条先藏起来了', 'Tucked away'),
              action: { label: L('撤销', 'Undo'), fn: () => remember(prev) },
              life: 3600,
            });
            close();
          }}
        >
          <Icon n="trash" />
          {L('忽略这条', 'Ignore this record')}
        </button>
      </div>
    </form>
  );
}

export function RecordsPage() {
  const s = useApp();
  const { rows, memory } = useRecords();
  const [filter, setFilter] = useState(() => S.ui.recordFilter ?? {});
  const [q, search] = useState(''),
    [edit, setEdit] = useState(''),
    [limit, setLimit] = useState(40);
  const [week, setWeek] = useState(false);
  const [prefs, setPrefs] = useState(false);
  useEffect(() => {
    if (s.ui.recordFilter) {
      setFilter(s.ui.recordFilter);
      S.ui.recordFilter = undefined;
    }
  }, [s.ui.nav, s.ui.recordFilter]);
  useEffect(() => () => { S.ui.recordFilter = undefined; }, []);
  const since = addDays(S.today, -6);
  const selected = rows.filter(
    (r) =>
      (!week || (r.date >= since && r.date <= S.today)) &&
      (!filter.kind || r.kind === filter.kind) &&
      (!filter.name || r.name === filter.name) &&
      [r.text, r.name, r.date, r.detail, label(r.kind)].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  const present = new Set(rows.map((r) => r.kind));
  // a clock time is noise next to a name; it shows when asked for
  const lines = byLine(filter.kind || filter.name || q.trim() ? selected : selected.filter((r) => r.kind !== 'time'));
  const reset = (next: typeof filter = {}) => {
    S.ui.recordFilter = undefined;
    setFilter(next);
    setEdit('');
    search('');
    setLimit(40);
  };
  return (
    <>
      <Head
        title={L('记录', 'Records')}
        right={
          <div className="rec-search">
            <Icon n="search" />
            <input
              className="rec-query"
              type="search"
              aria-label={L('搜索记录', 'Search records')}
              value={q}
              placeholder={L('搜索', 'Search')}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && q) {
                  e.preventDefault();
                  e.stopPropagation();
                  search('');
                }
              }}
            />
            {q && <button type="button" className="rec-clear" aria-label={L('清空搜索', 'Clear search')} onClick={() => search('')}><Icon n="close" /></button>}
          </div>
        }
      />
      <div className="records">
        <div className="rec-filters">
          <button type="button" aria-pressed={!filter.kind && !filter.name} onClick={() => reset()}>
            {L('全部', 'All')}
          </button>
          {kinds
            .filter((k) => present.has(k))
            .map((k) => (
              <button key={k} type="button" aria-pressed={filter.kind === k && !filter.name} onClick={() => reset({ kind: k })}>
                {label(k)}
              </button>
            ))}
          {filter.name && (
            <button type="button" className="rec-chip" aria-label={L(`清除筛选 ${filter.name}`, `Clear filter ${filter.name}`)} onClick={() => reset(filter.kind ? { kind: filter.kind } : {})}>
              {filter.name} {lines.length}<Icon n="close" />
            </button>
          )}
          <button type="button" className="rec-week" aria-pressed={week} onClick={() => { setWeek(!week); setEdit(''); setLimit(40); }}>
            {L('近七天', 'Past week')}
          </button>
          <button type="button" className="rec-gear" aria-expanded={prefs} aria-label={L('整理偏好', 'Preferences')} data-tip={L('整理偏好', 'Preferences')} onClick={() => setPrefs(!prefs)}>
            <Icon n="settings" />
          </button>
        </div>
        {prefs && <div className="rec-settings">
          <p>{L('只整理这些', 'Look for')}</p>
          <div className="rec-toggles">
            {kinds.map((k) => {
              const on = !memory.muted.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  className={cx('rec-toggle', on && 'is-on')}
                  onClick={() =>
                    remember({
                      ...memory,
                      muted: on ? [...memory.muted, k] : memory.muted.filter((x) => x !== k),
                    })
                  }
                >
                  <Icon n={on ? 'check' : 'close'} />
                  {label(k)}
                </button>
              );
            })}
          </div>
          {(memory.aliases.length > 0 || Object.keys(memory.edits).length > 0) && (
            <div className="rec-mem-group">
              {memory.aliases.map((a, i) => (
                <button key={i} type="button" className="rec-mem-chip" onClick={() => remember({ ...memory, aliases: memory.aliases.filter((x) => x !== a) })}>
                  {a.from} → {a.to} · {L('解除合并', 'Unmerge')}<Icon n="close" />
                </button>
              ))}
              {Object.entries(memory.edits).map(([id, ed]) => {
                const orig = originalEntry(id);
                const dateLabel = fmtShort(orig?.date ?? id.slice(0, 10));
                const rawKind = (ed?.kind ?? orig?.kind ?? id.split(':')[3]) as Category;
                const kindLabel = categories[rawKind] ? label(rawKind) : '';
                const summary = ed === null
                  ? (orig ? `${orig.name}（${dateLabel} · ${kindLabel} · ${L('已忽略', 'Hidden')}）` : `${dateLabel} · ${kindLabel} · ${L('已忽略', 'Hidden')}`)
                  : (orig && ed.name && orig.name !== ed.name
                    ? `${orig.name} → ${ed.name}（${dateLabel}）`
                    : `${ed.name ?? orig?.name ?? ''}（${dateLabel} · ${kindLabel}）`);
                return (
                  <button
                    key={id}
                    type="button"
                    className="rec-mem-chip"
                    onClick={() => {
                      const edits = { ...memory.edits };
                      delete edits[id];
                      remember({ ...memory, edits });
                    }}
                  >
                    {summary} · {L('恢复', 'Restore')}<Icon n="undo" />
                  </button>
                );
              })}
            </div>
          )}
        </div>}
        {!lines.length && <p className="rec-empty">{L('什么也没翻到', 'Nothing turned up')}</p>}
        {lines.slice(0, limit).map((line, i) => {
          const first = lines[i - 1]?.date !== line.date;
          const fixing = line.items.find((r) => r.id === edit);
          // the margin only says what the line and the filter do not: its kinds, then the names in one kind
          const uniq = (by: (r: Entry) => string) => line.items.filter((r, n) => line.items.findIndex((x) => by(x) === by(r)) === n);
          const names = fixing ? line.items : filter.name ? [] : filter.kind ? uniq((r) => r.name) : uniq((r) => r.kind);
          return (
            <div key={line.date + line.text} className={cx('rec-row', first && 'first-day', fixing && 'is-fixing')}>
              {first ? <button type="button" className="rec-day" onClick={() => go('today', { day: line.date })}>
                {dayName(line.date)}
              </button> : <span />}
              <button type="button" className="rec-source" data-tip={L('打开这天', 'Open this day')} onClick={() => go('today', { day: line.date })}>
                <Quiet text={line.text} date={line.date} />
              </button>
              <span className="rec-names">
                {names.map((r) => (
                  <button key={r.id} type="button" className="rec-item" data-tip={fixing || filter.kind ? gloss(r) : undefined} aria-pressed={fixing ? r === fixing : undefined}
                    onClick={() => (fixing ? setEdit(r.id) : reset(filter.kind ? { kind: r.kind, name: r.name } : { kind: r.kind }))}>
                    {fixing || filter.kind ? r.name : label(r.kind)}
                  </button>
                ))}
              </span>
              <button type="button" className="rec-edit" aria-label={L('纠正', 'Edit')} data-tip={L('纠正', 'Edit')} aria-expanded={!!fixing}
                onClick={() => setEdit(fixing ? '' : line.items[0].id)}>
                <Icon n={fixing ? 'close' : 'edit'} />
              </button>
              {fixing && <Correct key={edit} row={fixing} close={() => setEdit('')} />}
            </div>
          );
        })}
        {lines.length > limit && (
          <div className="rec-more-wrap">
            <button type="button" className="btn ghost" onClick={() => setLimit(limit + 40)}>
              <Icon n="chevron-down" />{L('显示更多', 'Show more')}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
