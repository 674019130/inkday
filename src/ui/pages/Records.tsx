import { dayLines } from '../../core/derive';
import { toast } from '../toast';
import { addDays } from '../../core/dates';
import { useState } from 'react';
import { categories, states, type Category, type Entry, type Phase } from '../../core/records';
import { remember, useRecords } from '../../app/records';
import { useEngine } from '../../app/entities';
import type { EngineStatus } from '../../core/guess';
import { go } from '../../app/actions';
import { S, L } from '../../app/store';
import { Head } from './Today';
import { Icon } from '../bits';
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
        <button key={row.id} onClick={() => openRecords(row)} data-tip={label(row.kind) + ' / ' + phase(row.phase)}>
          <Mark row={row} />
        </button>
      ))}
      <button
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
  return (
    <form
      className="rec-form"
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
        toast({ type: 'ok', title: L('已更新记录', 'Record updated'), life: 1800 });
        close();
      }}
    >
      <input aria-label={L('名称', 'Name')} value={name} onChange={(e) => setName(e.target.value)} required />
      <select aria-label={L('类别', 'Category')} value={kind} onChange={(e) => setKind(e.target.value as Category)}>
        {kinds.map((k) => (
          <option key={k} value={k}>
            {label(k)}
          </option>
        ))}
      </select>
      <select aria-label={L('状态', 'State')} value={status} onChange={(e) => setStatus(e.target.value as Phase)}>
        {(Object.keys(states) as Phase[]).map((p) => (
          <option key={p} value={p}>
            {phase(p)}
          </option>
        ))}
      </select>
      <input
        aria-label={L('详情', 'Detail')}
        placeholder={L('详情', 'Detail')}
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
      />
      {canAlias && (
        <label>
          <input type="checkbox" checked={alias} onChange={(e) => setAlias(e.target.checked)} />
          {L('同时合并同类别的同名记录', 'Merge this name across this category')}
        </label>
      )}
      <div className="rec-actions">
        <button className="rec-primary">{L('保存', 'Save')}</button>
        <button type="button" onClick={close}>
          {L('取消', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={() => {
            remember({ ...memory, edits: { ...memory.edits, [row.id]: null } });
            toast({ title: L('已忽略这条记录', 'Record hidden'), life: 2000 });
            close();
          }}
        >
          {L('忽略这条', 'Ignore this record')}
        </button>
      </div>
    </form>
  );
}

export function RecordsPage() {
  const { rows, memory } = useRecords();
  const engine = useEngine();
  const [filter, setFilter] = useState(S.ui.recordFilter ?? {});
  const [q, search] = useState(''),
    [edit, setEdit] = useState(''),
    [limit, setLimit] = useState(40);
  const [week, setWeek] = useState(false);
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
          <input
            className="rec-query"
            type="search"
            value={q}
            placeholder={L('搜索记录', 'Search records')}
            onChange={(e) => search(e.target.value)}
          />
        }
      />
      <div className="records">
        <div className="rec-filters">
          <button aria-pressed={week} onClick={() => { setWeek(!week); reset(); }}>
            {L('近七天', 'Past week')}
          </button>
          <button aria-pressed={!week && !filter.kind && !filter.date} onClick={() => { setWeek(false); reset(); }}>
            {L('全部', 'All')}
          </button>
          {kinds
            .filter((k) => counts.has(k))
            .map((k) => (
              <button key={k} aria-pressed={filter.kind === k} onClick={() => reset({ kind: k })}>
                {label(k)} <small>{counts.get(k)}</small>
              </button>
            ))}
        </div>
        <details className="rec-settings">
          <summary>{L('整理偏好', 'Preferences')}</summary>
          <p>{engineText(engine)}</p>
          <div>
            {kinds.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={!memory.muted.includes(k)}
                  onChange={(e) =>
                    remember({
                      ...memory,
                      muted: e.target.checked ? memory.muted.filter((x) => x !== k) : [...memory.muted, k],
                    })
                  }
                />
                {label(k)}
              </label>
            ))}
          </div>
          {memory.aliases.map((a, i) => (
            <button key={i} onClick={() => remember({ ...memory, aliases: memory.aliases.filter((x) => x !== a) })}>
              {a.from} → {a.to} {L('解除合并', 'Unmerge')}
            </button>
          ))}
          {Object.entries(memory.edits).map(([id, edit]) => (
            <button
              key={id}
              onClick={() => {
                const edits = { ...memory.edits };
                delete edits[id];
                remember({ ...memory, edits });
              }}
            >
              {id.slice(0, 10)} / {label(id.split(':')[3] as Category)} / {edit?.name ?? L('已忽略', 'Hidden')}{' '}
              {L('恢复', 'Restore')}
            </button>
          ))}
        </details>
        {!selected.length && <p>{L('没有匹配的记录', 'No matching records')}</p>}
        {selected.slice(0, limit).map((row, i) => {
          const first = selected[i - 1]?.date !== row.date;
          return (
            <div key={row.id} className={'rec-row' + (first ? ' first-day' : '')}>
              {first ? <button className="rec-day" onClick={() => go('today', { day: row.date })}>
                {row.date}
              </button> : <span />}
              <div>
                <div className="rec-main">
                  <button className="rec-item" onClick={() => reset({ kind: row.kind, name: row.name })}>
                    <Mark row={row} />
                  </button>
                  <small>
                    {label(row.kind)}
                    {row.phase !== 'mentioned' && row.phase !== 'happened' && ' / ' + phase(row.phase)}
                  </small>
                  <button className="rec-edit" onClick={() => setEdit(edit === row.id ? '' : row.id)}>
                    {L('纠正', 'Edit')}
                  </button>
                </div>
                {(first || selected[i - 1]?.text !== row.text) && (
                  <button className="rec-source" onClick={() => go('today', { day: row.date })}>
                    {row.text}
                  </button>
                )}
                {edit === row.id && <Correct row={row} close={() => setEdit('')} />}
              </div>
            </div>
          );
        })}
        {selected.length > limit && (
          <button className="rec-more" onClick={() => setLimit(limit + 40)}>
            {L('显示更多', 'Show more')}
          </button>
        )}
      </div>
    </>
  );
}
