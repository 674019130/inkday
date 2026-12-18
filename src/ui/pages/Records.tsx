import { dayLines } from '../../core/derive';
import { toast } from '../toast';
import { addDays, fmtShort } from '../../core/dates';
import { useEffect, useState } from 'react';
import { categories, states, type Category, type Entry, type Phase } from '../../core/records';
import { originalEntry, remember, useRecords } from '../../app/records';
import { useEngine } from '../../app/entities';
import type { EngineStatus } from '../../core/guess';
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
  project: 'folder',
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
export const engineText = (e: EngineStatus) =>
  ({
    ready: e.model ? L('本机模型与规则', 'On-device model and rules') : L('本机规则', 'On-device rules'),
    rules_only: L('模型未加载，已使用本机规则', 'Model not loaded, using on-device rules'),
    loading: L('正在加载本机模型', 'Loading the on-device model'),
    idle: L('本机模型待命', 'On-device model on standby'),
    error: L('识别引擎不可用，只用基础规则', 'Recognizer unavailable, using basic rules'),
    off: L('识别建议已关闭，只用基础规则', 'Suggestions off, using basic rules'),
  })[e.state];
const phase = (p: Phase) => L(states[p][0], states[p][1]);
function Mark({ row }: { row: Entry }) {
  return (
    <>
      <Icon n={icons[row.kind]} />
      <span>
        {row.name}
        {row.detail && ' ' + row.detail}
      </span>
    </>
  );
}

export function openRecords(row?: Entry) {
  S.ui.recordFilter = row ? { kind: row.kind, name: row.name } : undefined;
  go('records', { force: true });
}
export function Footnotes({ date }: { date: string }) {
  const { rows, recent } = useRecords();
  const unique = new Map<string, Entry>();
  const day = S.vault.days[date];
  const visible = new Set(day ? dayLines(day).map(l => l.text) : []);
  for (const r of rows) if (r.date === date && visible.has(r.text)) unique.set(r.kind + ':' + r.name, r);
  const rank = (r: Entry) =>
    (recent?.has(date + r.text) ? 0 : 10) +
    (r.kind === 'time' ? 5 : r.kind === 'project' || r.kind === 'food' ? 3 : r.kind === 'place' ? 2 : 0);
  const shown = [...unique.values()].sort((a, b) => rank(a) - rank(b));
  if (!shown.length) return null;
  return (
    <nav className="footnotes" aria-label={L('当天记录', 'Daily records')}>
      {shown.slice(0, 3).map((row) => (
        <button key={row.id} type="button" onClick={() => openRecords(row)} data-tip={label(row.kind) + ' / ' + phase(row.phase)}>
          <Mark row={row} />
        </button>
      ))}
      <button
        type="button"
        className="all-notes"
        aria-label={L('查看当天记录', 'Show daily records')}
        onClick={() => {
          S.ui.recordFilter = { date };
          go('records', { force: true });
        }}
      >
        {L('当天', 'Day')}
        <Icon n="chevron-right" />
      </button>
    </nav>
  );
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
    ['person', 'project', 'place', 'work', 'organization', 'music', 'game'].includes(kind) &&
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
              title: L('已忽略这条记录', 'Record hidden'),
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
  const engine = useEngine();
  const [filter, setFilter] = useState(() => S.ui.recordFilter ?? {});
  const [q, search] = useState(''),
    [edit, setEdit] = useState(''),
    [limit, setLimit] = useState(40);
  const [week, setWeek] = useState(false);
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
      (!filter.date || r.date === filter.date) &&
      [r.text, r.name, r.date, r.detail, label(r.kind)].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  const counts = new Map<Category, number>();
  for (const r of rows) if (!week || (r.date >= since && r.date <= S.today)) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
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
        sub={
          filter.name
            ? filter.name + ' / ' + L(`${selected.length} 次`, `${selected.length} entries`)
            : (filter.date ??
              L(
                `${new Set(selected.map((r) => r.date)).size} 天，${selected.length} 条记录`,
                `${new Set(selected.map((r) => r.date)).size} days, ${selected.length} records`,
              ))
        }
        right={
          <div className="rec-search">
            <Icon n="search" />
            <input
              className="rec-query"
              type="search"
              aria-label={L('搜索记录', 'Search records')}
              value={q}
              placeholder={L('搜索记录', 'Search records')}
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
          <button type="button" aria-pressed={week} onClick={() => { setWeek(!week); reset(); }}>
            {L('近七天', 'Past week')}
          </button>
          <button type="button" aria-pressed={!week && !filter.kind && !filter.date && !filter.name} onClick={() => { setWeek(false); reset(); }}>
            {L('全部', 'All')}
          </button>
          {filter.name && (
            <button type="button" className="rec-chip" aria-label={L(`清除筛选 ${filter.name}`, `Clear filter ${filter.name}`)} onClick={() => reset(filter.kind ? { kind: filter.kind } : {})}>
              {filter.name}<Icon n="close" />
            </button>
          )}
          {filter.date && (
            <button type="button" className="rec-chip" aria-label={L(`清除日期 ${filter.date}`, `Clear date ${filter.date}`)} onClick={() => reset({})}>
              {filter.date}<Icon n="close" />
            </button>
          )}
          {kinds
            .filter((k) => counts.has(k))
            .map((k) => (
              <button key={k} type="button" aria-pressed={filter.kind === k && !filter.name} onClick={() => reset({ kind: k })}>
                {label(k)} <small>{counts.get(k)}</small>
              </button>
            ))}
        </div>
        <details className="rec-settings">
          <summary><Icon n="settings" />{L('整理偏好', 'Preferences')}</summary>
          <p>{engineText(engine)}</p>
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
        </details>
        {!selected.length && <p className="pj-empty">{L('没有匹配的记录', 'No matching records')}</p>}
        {selected.slice(0, limit).map((row, i) => {
          const first = selected[i - 1]?.date !== row.date;
          return (
            <div key={row.id} className={'rec-row' + (first ? ' first-day' : '')}>
              {first ? <button type="button" className="rec-day" onClick={() => go('today', { day: row.date })}>
                {row.date}
              </button> : <span />}
              <div>
                <div className="rec-main">
                  <button type="button" className="rec-item" onClick={() => reset({ kind: row.kind, name: row.name })}>
                    <Mark row={row} />
                  </button>
                  <small>
                    {label(row.kind)}
                    {row.phase !== 'mentioned' && row.phase !== 'happened' && ' / ' + phase(row.phase)}
                  </small>
                  <button type="button" className="rec-edit" aria-expanded={edit === row.id} onClick={() => setEdit(edit === row.id ? '' : row.id)}>
                    {L('纠正', 'Edit')}
                  </button>
                </div>
                {(first || selected[i - 1]?.text !== row.text) && (
                  <button type="button" className="rec-source" onClick={() => go('today', { day: row.date })}>
                    <Quiet text={row.text} date={row.date} />
                  </button>
                )}
                {edit === row.id && <Correct row={row} close={() => setEdit('')} />}
              </div>
            </div>
          );
        })}
        {selected.length > limit && (
          <div className="rec-more-wrap">
            <button type="button" className="btn ghost" onClick={() => setLimit(limit + 40)}>
              {L('显示更多', 'Show more')}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
