/* The sync page says how things stand in one sentence whose words can be pressed, hangs a cord to pull, and under
   that keeps every earlier day of the journal. The journal is only ever sent out from here; nothing is fetched. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { S, L, useApp, type SyncMode, type SyncState } from '../../app/store';
import { fmtWhen } from '../../core/dates';
import { placeOf } from '../../core/trouble';
import { disconnect, setMode, syncNow } from '../../app/sync';
import { tell } from '../../app/trouble';
import { Icon, Kbd } from '../bits';
import type { Mood } from '../Brand';
import { Cord } from '../Cord';
import { openUrl } from '../open';
import { Past } from '../Past';
import { RemoteForm, RunLine } from '../Remote';
import { Opt, Word } from '../Word';

const MODES: { icon: 'quill' | 'time' | 'command'; zh: string; en: string; kbd?: string }[] = [
  { icon: 'quill', zh: '一停笔就存', en: 'Whenever I pause' },
  { icon: 'time', zh: '每 5 分钟', en: 'Every 5 minutes' },
  { icon: 'command', zh: '只在我按下时', en: 'Only when I ask', kbd: '⌘S' },
];
export const modeNames = () => MODES.map(m => L(m.zh, m.en));

/** How often, in the words of the sentence it stands in. */
function Often({ zh, en }: { zh: [string, string, string]; en: [string, string, string] }) {
  const { mode } = useApp().settings;
  return (
    <Word label={L('改多久存一次', 'Change how often it saves')} pop={close => MODES.map((m, i) => (
      <Opt key={m.icon} icon={m.icon} on={i === mode} kbd={m.kbd} onPick={() => { setMode(i as SyncMode); close(); }}>{L(m.zh, m.en)}</Opt>
    ))}>{L(zh[mode], en[mode])}</Word>
  );
}
const Whenever = () => <Often zh={['一停笔就存', '每 5 分钟存一次', '按一下才存']} en={['It saves when you pause', 'It saves every 5 minutes', 'It saves when you ask']} />;

function RemoteMenu({ url, close }: { url: string; close: () => void }) {
  const [other, setOther] = useState(false);
  const { host, repo, web } = placeOf(url);
  if (other) return <RemoteForm onDone={close} />;
  return (
    <>
      <p className="g-at">{repo || url}</p>
      {web && <Opt icon="share" onPick={() => { void openUrl(web); close(); }}>{L(`在 ${host} 上打开`, `Open on ${host}`)}</Opt>}
      <Opt icon="edit" onPick={() => setOther(true)}>{L('换一个地址', 'Use another address')}</Opt>
      <Opt icon="close" onPick={() => { void disconnect(); close(); }}>{L('断开', 'Disconnect')}</Opt>
    </>
  );
}
function Remote({ url, children }: { url: string | null; children: ReactNode }) {
  return <Word className="g-place" label={url ? L('看看或换掉远端', 'See or change where the copy lives') : L('连一个仓库', 'Connect a repository')} pop={close => (url ? <RemoteMenu url={url} close={close} /> : <RemoteForm onDone={close} />)}>{children}</Word>;
}

/** What the page last knew for certain; while a save is running it keeps saying the rest of it. */
interface Known { phase: SyncState['phase']; error: SyncState['error']; n: number; ahead: number }
const knownOf = (sy: SyncState): Known => ({ phase: sy.phase, error: sy.error, n: sy.changes.length, ahead: sy.ahead });
const alike = (a: Known, b: Known) => a.phase === b.phase && a.error === b.error && a.n === b.n && a.ahead === b.ahead;

/** A save that takes less than this is over before it needs announcing. */
const SLOW_MS = 350;

function useKnown(sy: SyncState) {
  const [known, setKnown] = useState(() => knownOf(sy)), [slow, setSlow] = useState(false);
  const busy = sy.phase === 'syncing', now = knownOf(sy);
  if (!busy && !alike(known, now)) setKnown(now);
  if (!busy && slow) setSlow(false);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [busy]);
  return { known: busy ? known : now, slow: busy && slow };
}

/** Chinese breaks between any two characters; a sentence this large should only break where it takes a breath. */
function Breaths({ text }: { text: string }) {
  const parts = text.split(/(?<=[，。])/);
  if (S.settings.lang !== 'zh' || parts.some(p => p.length > 16)) return text;
  return parts.map((p, i) => <span key={i} className="g-nb">{p}</span>);
}

function useSentence(sy: SyncState, known: Known, onSave: () => void): { key: string; say: ReactNode; then: ReactNode; how?: string; run?: string; act?: ReactNode } {
  const { lang } = S.settings, zh = lang === 'zh', { host } = placeOf(sy.remote ?? '');
  const { phase, error, n, ahead } = known;
  const place = <Remote url={sy.remote}>{host}</Remote>;
  const save = (text: string, icon: 'check' | 'arrow-up' | 'refresh') => (
    <button type="button" className="btn primary" disabled={sy.phase === 'syncing'} onClick={onSave}>
      {sy.phase === 'syncing' ? <i className="spin" /> : <Icon n={icon} />}{text}<Kbd k="⌘ S" />
    </button>
  );
  if (phase === 'offline') return {
    key: 'offline',
    say: L('网断了，先存在这台 Mac 上。', 'You’re offline, so it’s kept on this Mac.'),
    then: zh ? <>一回网就补到 {place}。</> : <>It goes to {place} once you’re back.</>,
    act: save(L('再试一次', 'Try again'), 'refresh'),
  };
  if (error) {
    const told = tell(error, sy.remote);
    return {
      key: `error ${error.kind}`,
      say: !error.saved ? L('这次没存上。', 'That didn’t save.') : zh ? <>存在这台 Mac 了，没传到 {place}。</> : <>It’s saved on this Mac, but not on {place}.</>,
      then: told.why,
      how: told.how,
      run: told.run,
      act: save(L('再试一次', 'Try again'), 'refresh'),
    };
  }
  if (phase === 'dirty' && !n && ahead > 0) return {
    key: 'ahead',
    say: zh ? <>有 {ahead} 次还没传到 {place}。</> : <>{ahead} {ahead > 1 ? 'saves haven’t' : 'save hasn’t'} reached {place} yet.</>,
    then: zh ? <><Whenever />，到时一起传。</> : <><Whenever />, and sends {ahead > 1 ? 'them' : 'it'} then.</>,
    act: save(L('现在传', 'Send now'), 'arrow-up'),
  };
  if (phase === 'dirty') return {
    key: 'dirty',
    say: n ? (zh ? `有 ${n} 处还没存。` : `${n} ${n > 1 ? 'things aren’t' : 'thing isn’t'} saved yet.`) : L('有些改动还没存。', 'Some changes aren’t saved yet.'),
    then: <><Often zh={['一停笔就存', '5 分钟内就存', '等你按一下']} en={['They’re saved once you pause', 'They’re saved within 5 minutes', 'They wait for you']} />{L('。', '.')}</>,
    act: save(L('现在存', 'Save now'), 'check'),
  };
  if (!sy.remote) return {
    key: 'local',
    say: L('都存好了，在这台 Mac 上。', 'All saved, on this Mac.'),
    then: zh ? <><Whenever />，也可以<Remote url={null}>放一份到别处</Remote>。</> : <><Whenever />. You can also <Remote url={null}>keep a copy elsewhere</Remote>.</>,
  };
  const ago = sy.last ? minutes(sy.last.time) : '';
  return {
    key: 'synced',
    say: zh ? <>都存好了，{place} 上也有一份。</> : <>All saved, and {place} has a copy.</>,
    then: <><Whenever />{ago && L(`，${ago}`, `, ${ago}`)}{L('。', '.')}</>,
  };
}

function minutes(ms: number) {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return L('刚存过', 'and just did');
  if (m < 60) return L(`${m} 分钟前存过`, `last ${m} min ago`);
  const at = fmtWhen(ms, S.today, S.settings.lang);
  return L(`上次是${/^\d/.test(at) ? ' ' : ''}${at}`, `last ${/^\d+:/.test(at) ? 'at ' : ''}${at}`);
}

export function GitPage() {
  const { sync: sy, today } = useApp();
  const { known, slow } = useKnown(sy);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(t); }, []);

  // only what was asked for by hand gets a cheer; saving by itself stays quiet
  const [cheers, setCheers] = useState(0);
  const pulled = useRef(false);
  const settled = sy.phase === 'synced' || sy.phase === 'local';
  const busy = sy.phase === 'syncing';
  useEffect(() => {
    if (busy) return;
    if (pulled.current && settled) setCheers(n => n + 1);
    pulled.current = false;
  }, [busy, settled, sy.last?.hash]);
  const pull = () => {
    void syncNow(true);
    pulled.current = S.sync.phase === 'syncing';
  };
  const { key, say, then, how, run, act } = useSentence(sy, known, pull);
  const said = (x: ReactNode) => (typeof x === 'string' ? <Breaths text={x} /> : x);
  const mood: Mood = sy.phase === 'offline' || (!!sy.error && !busy) ? 0 : settled ? 2 : 1;

  return (
    <div className="g">
      <div className="g-top">
        <div className="g-say pg-title" data-enter="">
          <h1 aria-live="polite">
            <span key={slow ? 'busy' : key} className="g-now">{slow ? `${sy.step}…` : said(say)}</span>
            <span className="g-then">{said(then)}</span>
          </h1>
          {how && <p className="g-how">{how}</p>}
          {(act || run) && <div className="g-acts">{run && <RunLine run={run} />}{act}</div>}
        </div>
        <Cord mood={mood} cheers={cheers} onPull={pull} />
      </div>
      <Past key={today} />
    </div>
  );
}
