import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Commit, DiffLine } from '../../backend/types';
import { addDays, fmtMonthDay, todayKey } from '../../core/dates';
import { S, L, useApp, type SyncMode, type SyncPhase } from '../../app/store';
import { runUndo, undoable } from '../../app/actions';
import { commitMessage, resolveConflict, restoreTo, setMode, setRemote, syncNow } from '../../app/sync';
import { ago } from '../Sidebar';
import { toast } from '../toast';
import { cx, Kbd, vars, Icon } from '../bits';
import { Head } from './Today';

function fmtPath(p: string) {
  const i = p.lastIndexOf('/');
  return i >= 0 ? <><em>{p.slice(0, i + 1)}</em>{p.slice(i + 1)}</> : <>{p}</>;
}

function MdSyntax({ s }: { s: string }) {
  const h = s.match(/^(#+ )(.*)$/);
  if (h) return <><em>{h[1]}</em>{h[2]}</>;
  const c = s.match(/^(\s*- )\[(.)\](.*)$/);
  if (c) return <><em>{c[1]}[</em><u className="mk">{c[2] === ' ' ? '\u2002' : c[2]}</u><em>]</em>{c[3]}</>;
  return <>{s}</>;
}

function Diff({ lines, paths }: { lines: DiffLine[]; paths: string[] }) {
  const shown = paths.length === 1 ? lines.filter(([sg, tx]) => !(sg === '@' && tx === paths[0])) : lines;
  return (
    <div className="diff">
      {shown.map(([sg, tx], i) => {
        const cls = sg === '+' ? 'add' : sg === '-' ? 'del' : sg === '@' ? 'hunk' : 'ctx';
        return <div key={i} className={`dl ${cls}`}><span className="sg">{sg === '-' ? '−' : sg === '+' ? '+' : ''}</span><span className="tx"><MdSyntax s={tx} /></span></div>;
      })}
    </div>
  );
}

const ARC = { a: [120, 112], c1: [236, 24], c2: [404, 24], b: [520, 112] } as const;
const ARC_D = `M${ARC.a} C${ARC.c1} ${ARC.c2} ${ARC.b}`;
const bz = (t: number) => {
  const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const pts = [ARC.a, ARC.c1, ARC.c2, ARC.b];
  return [0, 1].map(j => pts.reduce((s, p, i) => s + p[j] * k[i], 0)) as [number, number];
};
const MID = bz(0.5);

function Packet({ dur, delay, back }: { dur: number; delay: number; back?: boolean }) {
  const b = `${-delay}s`;
  return (
    <g className="packet">
      <circle r="3.2" />
      <animateMotion dur={`${dur}s`} begin={b} repeatCount="indefinite" keyPoints={back ? '1;0' : '0;1'} keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1">
        <mpath href="#relay-arc" />
      </animateMotion>
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.18;0.82;1" dur={`${dur}s`} begin={b} repeatCount="indefinite" />
    </g>
  );
}

/* This Mac on the left, the remote on the right, a thread of dots between them that shows what sync is doing. */
function Relay({ phase, pending, host, onGhost, onMid }: { phase: SyncPhase; pending: number; host: string; onGhost: () => void; onMid: () => void }) {
  const queue = phase === 'dirty' ? Math.min(Math.max(pending, 1), 5) : 0;
  const mid = phase === 'offline' ? 'offline' : phase === 'conflict' ? 'warning' : '';
  return (
    <div className="relay" data-enter="">
      <i className="relay-glow" />
      <svg className="relay-arc" viewBox="0 0 640 200" aria-hidden>
        <path id="relay-arc" className="track" d={ARC_D} />
        <path className="flow" d={ARC_D} pathLength={1} />
        {phase === 'syncing' && [0, 1, 2, 3].map(i => <Packet key={i} dur={1.6} delay={i * 0.4} />)}
        {Array.from({ length: queue }, (_, i) => { const [x, y] = bz(0.08 + i * 0.055); return <circle key={i} className="queued" cx={x} cy={y} r="3.4" style={{ animationDelay: `${i * 0.18}s` }} />; })}
      </svg>
      <div className="node mac">
        <span className="disc"><Icon n="laptop" /></span>
        <b>{L('这台 Mac', 'This Mac')}</b>
        <small>{pending ? L(`${pending} 处待推送`, `${pending} to push`) : L('本地历史', 'Local history')}</small>
      </div>
      {phase === 'local' ? (
        <button type="button" className="node cloud ghost" onClick={onGhost}>
          <span className="disc"><Icon n="add" /></span>
          <b>{L('连接远端', 'Add a remote')}</b>
          <small>{L('GitHub、Gitea…', 'GitHub, Gitea…')}</small>
        </button>
      ) : (
        <div className="node cloud">
          <span className="disc"><Icon n={host.includes('github') ? 'github' : 'cloud'} /></span>
          <b>{host.split('/')[0]}</b>
          <small>{host.split('/').slice(1).join('/') || L('远端仓库', 'Remote')}</small>
        </div>
      )}
      {mid && <button type="button" className="relay-mid" aria-label={phase === 'conflict' ? L('查看冲突', 'View conflicts') : L('同步状态', 'Sync status')} style={{ left: `${(MID[0] / 640) * 100}%`, top: `${(MID[1] / 200) * 100}%` }} onClick={onMid}><Icon n={mid} /></button>}
    </div>
  );
}

/* Commits per day over the last four weeks. */
function Rhythm({ log, lang }: { log: Commit[]; lang: Parameters<typeof fmtMonthDay>[1] }) {
  const days = Array.from({ length: 28 }, (_, i) => addDays(S.today, i - 27));
  const per = new Map<string, number>();
  log.forEach(c => { const k = todayKey(new Date(c.time)); per.set(k, (per.get(k) ?? 0) + 1); });
  const max = Math.max(1, ...days.map(d => per.get(d) ?? 0));
  const week = log.filter(c => Date.now() - c.time < 7 * 864e5);
  const lines = week.reduce((a, c) => a + c.files.reduce((s, f) => s + f.add + f.del, 0), 0);
  const active = days.filter(d => per.get(d)).length;
  return (
    <section className="block rhythm" data-enter="">
      <h2 className="sec-label">{L('节奏', 'Rhythm')}</h2>
      <div className="rh-stats">
        <span><b className="num">{week.length}</b><small>{L('近 7 天的提交', 'commits this week')}</small></span>
        <span><b className="num">{lines}</b><small>{L('近 7 天改动的行', 'lines changed this week')}</small></span>
        <span><b className="num">{active}<em>/28</em></b><small>{L('有同步的日子', 'days with a sync')}</small></span>
      </div>
      <div className="rh-bars">
        {days.map(d => {
          const n = per.get(d) ?? 0;
          return <i key={d} className={cx(n > 0 && 'on', d === S.today && 'today')} style={vars({ '--h': n / max })} data-tip={`${fmtMonthDay(d, lang)} · ${L(`${n} 次`, `${n}`)}`} />;
        })}
      </div>
    </section>
  );
}

function CommitRow({ c, fresh, onRestore }: { c: Commit; fresh: boolean; onRestore: (c: Commit) => void }) {
  const [open, setOpen] = useState(false);
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const toggle = () => {
    setOpen(!open);
    if (!diff) void S.backend?.git.diff(c.hash).then(setDiff).catch(() => setDiff([]));
  };
  const add = c.files.reduce((a, f) => a + f.add, 0), del = c.files.reduce((a, f) => a + f.del, 0);
  const t = new Date(c.time);
  return (
    <li className={cx('commit', fresh && 'fresh', open && 'open')}>
      <div className="c-row-wrap">
        <button type="button" className="c-row" aria-expanded={open} onClick={toggle}>
          <span className="c-dot" />
          <span className="c-main"><b>{c.message.split('\n')[0]}</b><small><Icon n="user" />{c.author}<code>{c.short}</code>{Date.now() - c.time < 36e5 ? ago(c.time) : `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`}</small></span>
          <span className="c-stat"><span className="num plus">+{add}</span><span className="num minus">−{del}</span></span>
        </button>
        <button type="button" className="c-restore" aria-label={L('恢复到这个版本', 'Restore this version')} data-tip={L('恢复到这个版本', 'Restore this version')} onClick={() => onRestore(c)}><Icon n="undo" /></button>
      </div>
      <div className="fold"><div>
        <div className="c-files">{c.files.map(f => <span key={f.path} className="chip"><Icon n="file" />{f.path}</span>)}</div>
        {diff && <Diff lines={diff} paths={c.files.map(x => x.path)} />}
      </div></div>
    </li>
  );
}

export function GitPage() {
  const s = useApp();
  const sy = s.sync;
  const [log, setLog] = useState<Commit[]>([]);
  const [remote, setRemoteVal] = useState('');
  const [seen] = useState(() => sy.last?.hash);
  const remoteRef = useRef<HTMLInputElement>(null);
  const host = (sy.remote ?? '').replace(/^https?:\/\/|^git@|\.git$/g, '').replace(':', '/');
  useEffect(() => { void S.backend?.git.log(300).then(setLog).catch(() => setLog([])); }, [sy.last?.hash]);
  const hero = {
    synced: ['check', L('一切都已同步', 'Everything is synced'), sy.last ? L(`最近一次 ${sy.last.short} · ${ago(sy.last.time)}`, `Last ${sy.last.short} · ${ago(sy.last.time)}`) : ''],
    local: ['laptop', L('都存在这台 Mac 上', 'Everything is on this Mac'), L('连上一个 Git 远端，就能在别的设备上看到', 'Connect a Git remote to see it on other devices')],
    dirty: ['arrow-up', L(`${sy.changes.length || ''} 处改动等待保存`, `${sy.changes.length || ''} changes waiting`), s.settings.mode === 2 ? L('手动同步模式', 'Manual sync') : L('停止编辑几秒后自动保存', 'Saved a few seconds after you stop typing')],
    syncing: ['', L('正在同步…', 'Syncing…'), sy.step],
    conflict: ['warning', L('两台设备改了同一处', 'Two devices changed the same lines'), L('选一个版本，Inkday 会替你合并', 'Pick a version and Inkday finishes the merge')],
    offline: ['offline', L('离线中', 'Offline'), L('改动保存在本地，联网后自动推送', 'Changes are kept locally and pushed when you are back online')],
  }[sy.phase];
  const modes = [L('保存后', 'On save'), L('每 5 分钟', 'Every 5 min'), L('仅手动', 'Manual')];
  const restore = async (c: Commit) => {
    const head = log[0]?.hash;
    try {
      const n = await restoreTo(c.hash);
      toast({ type: 'info', icon: 'undo', title: L(`已恢复到 ${c.short}`, `Restored ${c.short}`), sub: L('作为一次新的提交，历史不会丢', 'Recorded as a new commit; history is kept'), action: { label: L('撤销', 'Undo'), kbd: '⌘Z', fn: runUndo } });
      if (head && n) undoable(L('恢复', 'Restore'), () => void restoreTo(head));
    } catch (e) {
      toast({ type: 'bad', icon: 'warning', title: L('没能恢复', 'Could not restore'), sub: String(e).slice(0, 160) });
    }
  };
  const groups = new Map<string, Commit[]>();
  log.forEach(c => { const k = todayKey(new Date(c.time)); groups.set(k, [...(groups.get(k) ?? []), c]); });
  const byFile = new Map<string, string[]>();
  sy.changes.forEach(c => byFile.set(c.path, [...(byFile.get(c.path) ?? []), c.summary]));
  return (
    <>
      <Head title={L('同步', 'Sync')} sub={<><Icon n="git-branch" /> {sy.branch}{log.length > 0 && L(` · ${log.length} 次提交`, ` · ${log.length} commit${log.length > 1 ? 's' : ''}`)}</>} />
      <section className="g-stage" data-enter="">
        <Relay phase={sy.phase} pending={sy.changes.length} host={host} onGhost={() => remoteRef.current?.focus()}
          onMid={() => document.querySelector('.g-conflict-file')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />
        <div className="g-say">
          <b>{hero[1]}</b>
          <small>{hero[2]}</small>
        </div>
        <div className="g-act">
          <button type="button" className={cx('btn', sy.phase !== 'conflict' && sy.phase !== 'offline' && 'primary')} disabled={sy.phase === 'syncing'} onClick={() => void syncNow(true)}><Icon n="refresh" />{L('立即同步', 'Sync now')}<Kbd k="⌘ S" /></button>
        </div>
        {!sy.remote && (
          <div className="g-remote">
            <Icon n="link" />
            <input ref={remoteRef} value={remote} aria-label={L('远端仓库地址', 'Remote repository URL')} onChange={e => setRemoteVal(e.target.value)} placeholder="git@github.com:you/journal.git" spellCheck={false}
              onKeyDown={e => { if (e.key === 'Enter' && remote.trim()) void setRemote(remote.trim()); }} />
            <button type="button" className="btn ghost" disabled={!remote.trim()} onClick={() => void setRemote(remote.trim())}>{L('连接', 'Connect')}</button>
          </div>
        )}
        <div className="g-set">
          <span className="g-lbl">{L('自动同步', 'Auto sync')}</span>
          <Seg items={modes} value={s.settings.mode} onPick={i => { setMode(i as SyncMode); toast({ type: 'info', icon: 'history', title: `${L('自动同步', 'Auto sync')} · ${modes[i]}`, life: 2200 }); }} />
        </div>
      </section>
      {sy.conflicts.length > 0 && (
        <section className="block" data-enter="">
          <h2 className="sec-label"><Icon n="warning" solid className="warn" />{L('冲突', 'Conflicts')}</h2>
          {sy.conflicts.map(p => (
            <div key={p} className="g-conflict-file">
              <div className="g-conflict-head">
                <p className="path">{fmtPath(p)}</p>
              </div>
              <div className="g-conflict">
                <button type="button" className="side" onClick={() => void resolveConflict(p, 'ours')}>
                  <span className="side-h"><Icon n="laptop" /><b>{L('这台 Mac', 'This Mac')}</b></span>
                  <span className="side-f">{L('保留这个', 'Keep this')}<Icon n="arrow-right" /></span>
                </button>
                <button type="button" className="side" onClick={() => void resolveConflict(p, 'theirs')}>
                  <span className="side-h"><Icon n="cloud" /><b>{L('另一台设备', 'The other device')}</b></span>
                  <span className="side-f">{L('保留这个', 'Keep this')}<Icon n="arrow-right" /></span>
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {sy.changes.length > 0 && (
        <section className="block" data-enter="">
          <h2 className="sec-label">{L('待保存', 'Pending')}<span className="sec-count num">{sy.changes.length}</span></h2>
          <div className="g-card">
            {[...byFile].map(([f, cs]) => (
              <div key={f} className="g-file open">
                <div className="g-fh"><span className="fbadge">M</span><span className="path">{fmtPath(f)}</span><span className="num plus">{cs.length}</span></div>
                <ul className="g-sums">{cs.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </div>
            ))}
            <div className="g-commit-box"><Icon n="git-commit" /><span className="msg">{commitMessage()}</span><span className="auto">{L('自动生成', 'Auto-written')}</span></div>
          </div>
        </section>
      )}
      {log.length > 0 && <Rhythm log={log} lang={s.settings.lang} />}
      <section className="block" data-enter="">
        <h2 className="sec-label">{L('历史', 'History')}<span className="sec-count num">{log.length}</span></h2>
        {[...groups].map(([k, cs]) => (
          <div key={k} className="g-day">
            <span className="g-day-h">{k === S.today ? L('今天', 'Today') : k === addDays(S.today, -1) ? L('昨天', 'Yesterday') : fmtMonthDay(k, s.settings.lang)}</span>
            <ol className="timeline">{cs.map(c => <CommitRow key={c.hash} c={c} fresh={c.hash !== seen && c === log[0]} onRestore={restore} />)}</ol>
          </div>
        ))}
      </section>
    </>
  );
}

export function Seg({ items, value, onPick }: { items: string[]; value: number; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const sync = () => {
      const host = ref.current, th = thumbRef.current;
      const b = host?.querySelectorAll<HTMLElement>('button')[value];
      if (!b || !th) return;
      th.style.setProperty('--tw', `${b.offsetWidth}px`);
      th.style.translate = `${b.offsetLeft}px 0`;
    };
    sync();
    const host = ref.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(host);
    host.querySelectorAll('button').forEach(b => ro.observe(b));
    return () => ro.disconnect();
  }, [value, items]);
  return (
    <div className="seg text" ref={ref}>
      {items.map((m, i) => <button key={i} type="button" aria-pressed={i === value} className={cx(i === value && 'is-on')} onClick={() => onPick(i)}>{m}</button>)}
      <i className="thumb" ref={thumbRef} />
    </div>
  );
}
