/* Giving the journal a second home: an address, one try, and plain words when it does not work. The sync page
   opens it from a word of its sentence, Settings has it in a row. */
import { useRef, useState } from 'react';
import { L, useApp } from '../app/store';
import { connect } from '../app/sync';
import { copyText } from '../app/export';
import { tell, type Told } from '../app/trouble';
import { tidyUrl, type Trouble } from '../core/trouble';
import { cx, Icon } from './bits';
import { openUrl } from './open';
import { shake } from './fx';

/** A line for Terminal that a press puts on the clipboard. */
export function RunLine({ run }: { run: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copy = async () => {
    await copyText(run);
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1600);
  };
  return (
    <button type="button" className={cx('g-run', done && 'is-done')} aria-label={L(`复制 ${run}`, `Copy ${run}`)} data-tip={done ? L('复制好了', 'Copied') : L('复制，粘到终端里运行', 'Copy, then run it in Terminal')} onClick={() => void copy()}>
      <code>{run}</code>
      <span className="g-swap" aria-hidden><Icon n="copy" /><Icon n="check" /></span>
    </button>
  );
}

export function Why({ told }: { told: Told }) {
  return (
    <div className="g-why" role="alert">
      <p><b>{told.why}</b>{told.how && <> {told.how}</>}</p>
      {told.run && <RunLine run={told.run} />}
    </div>
  );
}

type Step = 'idle' | 'asking' | 'public' | Trouble;

export function RemoteForm({ onDone }: { onDone?: () => void }) {
  const { backend } = useApp();
  const [url, setUrl] = useState('');
  const [step, setStep] = useState<Step>('idle');
  const field = useRef<HTMLInputElement>(null);
  const asking = step === 'asking';
  const join = async (sure = false) => {
    if (asking) return;
    if (!url.trim()) { shake(field.current?.parentElement); field.current?.focus(); return; }
    setStep('asking');
    const r = await connect(url, sure);
    if (r !== 'ok') { setStep(r); return; }
    setStep('idle');
    setUrl('');
    onDone?.();
  };
  return (
    <form className="g-form" onSubmit={e => { e.preventDefault(); void join(); }}>
      <div className="g-remote">
        <Icon n="link" />
        <input ref={field} value={url} aria-label={L('仓库地址', 'Repository address')} placeholder="github.com/you/journal" spellCheck={false} autoCapitalize="off" autoCorrect="off" readOnly={asking} disabled={!backend}
          onChange={e => { setUrl(e.target.value); setStep('idle'); }} />
        {step !== 'public' && (
          <button type="submit" className="btn primary" disabled={asking || !backend} aria-busy={asking}>
            {asking ? <i className="spin" /> : <Icon n="arrow-right" />}{asking ? L('在试', 'Trying') : L('连上', 'Connect')}
          </button>
        )}
      </div>
      {step === 'public' ? (
        <div className="g-why" role="alert">
          <p><b>{L('这个仓库是公开的，谁都能看到你写的。', 'This repository is public. Anyone could read what you write.')}</b></p>
          <div className="g-acts">
            <button type="button" className="btn" onClick={() => { setUrl(''); setStep('idle'); field.current?.focus(); }}><Icon n="undo" />{L('换一个', 'Use another')}</button>
            <button type="button" className="btn ghost danger" onClick={() => void join(true)}>{L('仍然用它', 'Use it anyway')}</button>
          </div>
        </div>
      ) : typeof step === 'object' ? <Why told={tell(step, tidyUrl(url))} /> : (
        <button type="button" className="g-new" onClick={() => void openUrl('https://github.com/new?name=journal&visibility=private')}>
          {L('还没有？在 GitHub 新建一个私密的', 'None yet? Make a private one on GitHub')}<Icon n="arrow-right" />
        </button>
      )}
    </form>
  );
}
