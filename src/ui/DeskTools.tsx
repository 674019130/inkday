import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { S, L, emit, locate, useApp } from '../app/store';
import { backup, localKey, native, report, startRhythm } from '../app/rhythm';
import { adoptMentions, flush, setNotes, addTask } from '../app/actions';
import { todayKey } from '../core/dates';
import { Recall } from './Recall';
import { Schedule } from './Schedule';
import { Icon, Kbd } from './bits';
import { $ } from './fx';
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
          <h2>Inkday</h2>
          <button
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                if (await invoke<boolean>('authenticate')) hide(false);
                else set(L('未解锁，请重试', 'Try again'));
              } catch (e) {
                set(String(e));
              } finally {
                wait(false);
              }
            }}
          >
            {L('解锁', 'Unlock')}
          </button>
          {error}
        </div>
      )}
    </>
  );
}
export function DesktopSettings() {
  const last = localStorage.getItem(localKey('lastBackup'));
  const enabled = !!localStorage.getItem(localKey('daily'));
  if (!native()) return null;
  return (
    <>
      <section className="set-row">
        <div className="set-l">
          <b>{L('快速记录', 'Quick capture')}</b>
          <small>⌥⌘I</small>
        </div>
        <input
          type="checkbox"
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
          <b>{L('应用锁', 'App lock')}</b>
          <small>
            {L(
              '启动和切换窗口时锁定，使用 Touch ID 或 Mac 密码解锁',
              'Lock at launch and on blur. Unlock with Touch ID or Mac password.',
            )}
          </small>
        </div>
        {locked() && (
          <button onClick={() => window.dispatchEvent(new Event('ink-lock'))}>{L('立即锁定', 'Lock now')}</button>
        )}
        <input
          type="checkbox"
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
      <section className="set-row">
        <div className="set-l">
          <b>{L('每日本机备份', 'Daily local backup')}</b>
          <small>{last ? new Date(last).toLocaleString() : L('尚未备份', 'No backups yet')}</small>
        </div>
        <button onClick={() => void backup().catch(report)}>{L('立即备份', 'Back up')}</button>
        <button onClick={() => void invoke('backup', { reveal: true }).catch(report)}>
          {L('在访达中查看', 'Show in Finder')}
        </button>
        <input
          type="checkbox"
          aria-label={L('每日备份', 'Daily backup')}
          checked={enabled}
          onChange={(e) => {
            toggle(localKey('daily'), e.target.checked);
            if (e.target.checked) void backup().catch(report);
          }}
        />
      </section>
    </>
  );
}
/* Same glass sheet and scrim as the ⌘K palette. Not a native modal <dialog>: the top layer would
   sit above the app's own popovers (SelectField renders into #win) and hide them. */
function Sheet({ children, close, kind }: { children: ReactNode; close: () => void; kind: string }) {
  const ref = useRef<HTMLDivElement>(null);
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
      <div className="scrim" onClick={close} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={'sheet ink-sheet ' + kind}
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
function Quick({ close }: { close: () => void }) {
  const [text, set] = useState('');
  const [task, mode] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const saved = useRef(false);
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
      <nav className="sheet-tabs">
        <button type="button" disabled={saved.current} aria-pressed={!task} onClick={() => mode(false)}>
          {L('随记', 'Note')}
        </button>
        <button type="button" disabled={saved.current} aria-pressed={task} onClick={() => mode(true)}>
          {L('待办', 'Task')}
        </button>
      </nav>
      <textarea
        autoFocus
        disabled={saved.current}
        aria-label={L('快速记录', 'Quick capture')}
        placeholder={task ? L('一件次要的事，记到今天', 'A secondary task for today') : L('想到什么，写下来', 'Write it down while it’s fresh')}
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
export function DeskTools() {
  const s = useApp();
  const [panel, open] = useState('');
  const background = useRef(false);
  useEffect(() => {
    const plan = (e: Event) => open((e as CustomEvent<string>).detail);
    window.addEventListener('ink-plan', plan);
    const listener = native()
      ? listen<boolean>('quick-note', (e) => {
          background.current = e.payload;
          open('quick');
        })
      : null;
    if (native() && shortcut()) void invoke('shortcut', { enabled: true }).catch(report);
    return () => {
      window.removeEventListener('ink-plan', plan);
      void listener?.then((off) => off());
    };
  }, [s.vaultPath]);
  const close = () => {
    open('');
    if (background.current) {
      background.current = false;
      void invoke('hide_capture');
    }
  };
  const found = panel ? locate(panel) : null;
  return (
    <>
      <button className="today-chip" onClick={() => open('recall')}>
        {L('回顾', 'Review')}
      </button>
      <button
        className="tb-btn"
        data-tip={L('快速记录', 'Quick capture')}
        aria-label={L('快速记录', 'Quick capture')}
        onClick={() => open('quick')}
      >
        <Icon n="quill" />
      </button>
      {panel && (
        <Sheet key={panel} kind={panel === 'quick' ? 'quick' : panel === 'recall' ? 'recall' : 'plan'} close={close}>
          {panel === 'quick' ? (
            <Quick close={close} />
          ) : panel === 'recall' ? (
            <Recall close={close} />
          ) : found ? (
            <Schedule task={found.task} date={found.date} close={close} />
          ) : (
            L('任务已变动', 'Task changed')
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
