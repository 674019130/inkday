import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { S, L, emit, locate, useApp } from '../app/store';
import { backup, localKey, native, report, startRhythm } from '../app/rhythm';
import { adoptMentions, flush, setNotes, addTask } from '../app/actions';
import { todayKey } from '../core/dates';
import { Recall } from './Recall';
import { Schedule } from './Schedule';
import { OrganizeBox } from './Organize';
import { Icon, Kbd, cx } from './bits';
import { Doll, Wordmark } from './Brand';
import { $, OUT_MS, reduced } from './fx';
import { useTrap } from './pop';
import { Seg } from './Seg';
import '../styles/desk-tools.css';

const Locked = createContext(false);
const locked = () => !!localStorage.getItem('inkday.lock') && '__TAURI_INTERNALS__' in window;
const shortcut = () => !!localStorage.getItem('inkday.quick');
function toggle(key: string, on: boolean) {
  if (on) localStorage.setItem(key, '1');
  else localStorage.removeItem(key);
  emit();
}
export function Privacy({ children }: { children: ReactNode }) {
  const [hidden, hide] = useState(locked);
  const [busy, wait] = useState(false);
  const [error, set] = useState('');
  useEffect(() => {
    const lock = () => {
      if (locked()) hide(true);
    };
    window.addEventListener('blur', lock);
    window.addEventListener('ink-lock', lock);
    return () => {
      window.removeEventListener('blur', lock);
      window.removeEventListener('ink-lock', lock);
    };
  }, []);
  return (
    <>
      <div className="ink-private" hidden={hidden} inert={hidden}>
        <Locked.Provider value={hidden}>{children}</Locked.Provider>
      </div>
      {hidden && (
        <div className="ink-lock" onKeyDown={(e) => e.stopPropagation()}>
          <div className="hang"><Doll mood={0} /></div>
          <h2><Wordmark /></h2>
          <button
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                if (await invoke<boolean>('authenticate')) hide(false);
                else set(L('没认出你，再试一次', 'Didn’t recognise you, try again'));
              } catch (e) {
                set(String(e));
              } finally {
                wait(false);
              }
            }}
          >
            <Icon n="lock" />{L('解锁', 'Unlock')}
          </button>
          {error}
        </div>
      )}
    </>
  );
}
export function DesktopSettings() {
  if (!native()) return null;
  return (
    <>
      <section className="set-row">
        <div className="set-l">
          <Icon n="quill" />
          <b>{L('快速记录', 'Quick capture')}</b>
          <small>⌥⌘I</small>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-label="⌥⌘I"
          checked={shortcut()}
          onChange={(e) => {
            const on = e.target.checked;
            void invoke('shortcut', { enabled: on })
              .then(() => toggle('inkday.quick', on))
              .catch(report);
          }}
        />
      </section>
      <section className="set-row">
        <div className="set-l">
          <Icon n="lock" />
          <b>{L('应用锁', 'App lock')}</b>
          <small>{L('切到别的窗口就锁上', 'Locks when you switch away')}</small>
        </div>
        {locked() && (
          <button type="button" className="btn ghost" onClick={() => window.dispatchEvent(new Event('ink-lock'))}>
            <Icon n="lock" />{L('立即锁定', 'Lock now')}
          </button>
        )}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-label={L('应用锁', 'App lock')}
          checked={locked()}
          onChange={(e) => {
            const on = e.target.checked;
            void invoke<boolean>('authenticate')
              .then((ok) => {
                if (ok) toggle('inkday.lock', on);
              })
              .catch(report);
          }}
        />
      </section>
    </>
  );
}
export function BackupSetting() {
  if (!native()) return null;
  const last = localStorage.getItem(localKey('lastBackup'));
  const enabled = !!localStorage.getItem(localKey('daily'));
  return (
    <section className="set-row">
      <div className="set-l">
        <Icon n="history" />
        <b>{L('每日本机备份', 'Daily local backup')}</b>
        <small>{last ? new Date(last).toLocaleString() : L('还没备份过', 'No backups yet')}</small>
      </div>
      <button type="button" className="btn ghost" onClick={() => void backup().catch(report)}>
        <Icon n="copy" />{L('立即备份', 'Back up')}
      </button>
      <button type="button" className="btn ghost" onClick={() => void invoke('backup', { reveal: true }).catch(report)}>
        <Icon n="folder-open" />{L('在访达中查看', 'Show in Finder')}
      </button>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-label={L('每日备份', 'Daily backup')}
        checked={enabled}
        onChange={(e) => {
          toggle(localKey('daily'), e.target.checked);
          if (e.target.checked) void backup().catch(report);
        }}
      />
    </section>
  );
}
/* Same glass sheet and scrim as the ⌘K palette. Not a native modal <dialog>: the top layer would
   sit above the app's own popovers (SelectField renders into #win) and hide them. */
function Sheet({
  children,
  close,
  kind,
  leaving,
}: {
  children: ReactNode;
  close: () => void;
  kind: string;
  leaving: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useTrap(ref);
  const hidden = useContext(Locked);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const back = document.activeElement as HTMLElement | null;
    (el.querySelector<HTMLElement>('textarea, input[type="search"]') ?? el).focus({ preventScroll: true });
    return () => back?.focus?.({ preventScroll: true });
  }, [hidden]);
  const win = $('#win');
  if (hidden || !win) return null;
  return createPortal(
    <>
      <div className={cx('scrim', leaving && 'out')} onClick={close} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={cx('sheet ink-sheet', kind, leaving && 'out')}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
      >
        <button type="button" className="dismiss" aria-label={L('关闭', 'Close')} onClick={close}>
          <Icon n="close" />
        </button>
        {children}
      </div>
    </>,
    win,
  );
}
type QuickMode = 'note' | 'task' | 'sort';
const MODES: QuickMode[] = ['note', 'task', 'sort'];
const QUICK_MODE = 'inkday.quickMode';
function Quick({ close }: { close: () => void }) {
  const [text, set] = useState('');
  const [kind, setKind] = useState<QuickMode>(() => {
    const m = localStorage.getItem(QUICK_MODE);
    return m === 'task' || m === 'sort' ? m : 'note';
  });
  const task = kind === 'task';
  const mode = (m: QuickMode) => {
    setKind(m);
    localStorage.setItem(QUICK_MODE, m);
  };
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const saved = useRef(false);
  const tabs = (
    <div className="sheet-tabs">
      <Seg
        label={L('记到哪里', 'Save as')}
        disabled={saved.current}
        items={[L('随记', 'Note'), L('待办', 'Task'), L('一句话', 'Sort it')]}
        value={MODES.indexOf(kind)}
        onPick={(i) => mode(MODES[i])}
      />
    </div>
  );
  if (kind === 'sort')
    return (
      <>
        {tabs}
        <OrganizeBox day={todayKey()} variant="sheet" onDone={close} />
      </>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim() || busy) return;
        wait(true);
        const date = todayKey();
        if (!saved.current) {
          if (task) addTask(date, 'second', text.trim().replace(/\n/g, ' '));
          else
            setNotes(
              date,
              [(S.vault.days[date]?.notes || '').trimEnd(), text.trim()].filter(Boolean).join('\n\n') + '\n',
            );
          if (!task) adoptMentions([date]);
          saved.current = true;
        }
        try {
          await flush();
          close();
        } catch (err) {
          warn(String(err));
          wait(false);
        }
      }}
    >
      {tabs}
      <textarea
        autoFocus
        disabled={saved.current}
        aria-label={L('快速记录', 'Quick capture')}
        placeholder={task ? L('顺手的小事，丢进今天', 'A small thing for today') : L('趁热写下来', 'Catch it before it flies away')}
        value={text}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.metaKey && !e.nativeEvent.isComposing) e.currentTarget.form?.requestSubmit();
        }}
      />
      <footer>
        {error && <small className="sheet-error">{error}</small>}
        <button className="btn primary" disabled={busy || !text.trim()}>
          {L('保存', 'Save')}
          <Kbd k="⌘ ↵" />
        </button>
      </footer>
    </form>
  );
}
export function openQuickCapture() {
  window.dispatchEvent(new Event('ink-quick'));
}

export function DeskTools() {
  const s = useApp();
  // `run` gives each opening a fresh sheet; asking again for the one already open keeps what was typed
  const [{ id: panel, run }, set] = useState({ id: '', run: 0 });
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const open = useCallback((id: string) => {
    const wasLeaving = timer.current !== undefined;
    clearTimeout(timer.current);
    timer.current = undefined;
    setLeaving(false);
    set((p) => (p.id === id && !wasLeaving ? p : { id, run: p.run + 1 }));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const background = useRef(false);
  useEffect(() => {
    const plan = (e: Event) => open((e as CustomEvent<string>).detail);
    const quick = () => {
      background.current = false;
      open('quick');
    };
    window.addEventListener('ink-plan', plan);
    window.addEventListener('ink-quick', quick);
    const listener = native()
      ? listen<boolean>('quick-note', (e) => {
          background.current = e.payload;
          open('quick');
        })
      : null;
    if (native() && shortcut()) void invoke('shortcut', { enabled: true }).catch(report);
    return () => {
      window.removeEventListener('ink-plan', plan);
      window.removeEventListener('ink-quick', quick);
      void listener?.then((off) => off());
    };
  }, [s.vaultPath, open]);
  const close = () => {
    if (timer.current !== undefined) return;
    if (background.current) {
      // the whole window goes away with it, so there is nothing to watch leave
      background.current = false;
      open('');
      void invoke('hide_capture');
      return;
    }
    if (reduced()) return open('');
    setLeaving(true);
    timer.current = setTimeout(() => open(''), OUT_MS);
  };
  const found = panel ? locate(panel) : null;
  return (
    <>
      <button className="today-chip" onClick={() => open('recall')}>
        <Icon n="book" />{L('回顾', 'Review')}
      </button>
      {panel && (
        <Sheet
          key={run}
          kind={panel === 'quick' ? 'quick' : panel === 'recall' ? 'recall' : 'plan'}
          close={close}
          leaving={leaving}
        >
          {panel === 'quick' ? (
            <Quick close={close} />
          ) : panel === 'recall' ? (
            <Recall close={close} />
          ) : found ? (
            <Schedule task={found.task} date={found.date} close={close} />
          ) : (
            L('这件事刚刚变了样', 'That task just changed')
          )}
        </Sheet>
      )}
    </>
  );
}
export function Rhythm() {
  const { ready, vaultPath } = useApp();
  useEffect(() => {
    if (ready) return startRhythm();
  }, [ready, vaultPath]);
  return null;
}
