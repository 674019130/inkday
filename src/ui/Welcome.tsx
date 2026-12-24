/* Launch and first run. Three steps: clear the sky by finishing one thing, see what a plain sentence turns into,
   then choose where the files live. A journal that cannot be found again opens on the last step. */
import { useRef, useState } from 'react';
import { L, S, useApp } from '../app/store';
import { choosePal } from '../app/look';
import { chooseVault, isTauri, reopenFailed, startDemo } from '../main-boot';
import { recognize } from '../core/records';
import { lexicon } from '../core/derive';
import { Box, cx, Icon } from './bits';
import { Doll, Wordmark } from './Brand';
import { pop } from './cheer';
import { $, afterPaint, restart } from './fx';

export function Launch() {
  return <div className="launch" role="status" data-tauri-drag-region>
    <div className="hang"><Doll /></div>
    <span className="launch-word">{L('正在打开日记…', 'Opening your journal…')}</span>
  </div>;
}

function Clearing({ clear, onToggle }: { clear: boolean; onToggle: () => void }) {
  const { pal } = useApp().settings;
  return <>
    <h2>{clear ? L('放晴了。', 'And it clears.') : L('写下今天，天会放晴。', 'Write it down. Let it clear.')}</h2>
    <p>{clear
      ? L('每天只挑一两件最重要的事。做完它们，天就晴了。', 'Pick the one or two things that matter each day. Finish them and the sky clears.')
      : L('今天最重要的一件，勾掉试试。', 'Here is today’s most important thing. Tick it off.')}</p>
    <div className={cx('wl-task', clear ? 'st-2' : 'st-0')}>
      <Box st={clear ? 2 : 0} onToggle={onToggle} /><span>{L('认识一下 Inkday', 'Say hello to Inkday')}</span>
    </div>
    <label className="wl-keep" data-on={clear} inert={!clear}>
      <input type="checkbox" role="switch" className="switch" checked={pal !== 'base'} onChange={e => choosePal(e.target.checked ? 'storm' : 'base')} />
      {L('以后窗外也有一片天', 'Keep a sky outside the window')}
    </label>
  </>;
}

function Sentence() {
  const [other, setOther] = useState(false);
  const sample = other
    ? L('下雨了，窝在家里读完了《海边的卡夫卡》。', 'A rainy day at home. I finished reading Kafka on the Shore.')
    : L('傍晚跑了 5 公里，晚饭花了 38 元。', 'I ran 5 km at sunset and spent $12 on dinner.');
  const facts = recognize(sample, lexicon(S.vault)).filter(f => ['work', 'expense', 'exercise'].includes(f.kind));
  return <>
    <h2>{L('想到什么写什么，慢慢成册。', 'Small notes, a life in pages.')}</h2>
    <p>{L('不用分类。书、运动、花销，都会从句子里自己归好。', 'No filing. Books, runs and spending are picked out of what you write.')}</p>
    <button type="button" className="wl-sample" onClick={() => setOther(!other)} aria-label={L('换一句示例', 'Show another example')}>
      <span key={sample}>{sample}</span><Icon n="refresh" />
    </button>
    <div key={String(other)} className="wl-facts" aria-live="polite">
      {S.settings.lang === 'zh' ? facts.map(f => <span key={f.kind + f.name}>
        <Icon n={f.kind === 'work' ? 'book' : f.kind === 'exercise' ? 'walk' : 'wallet'} />
        {f.name} {f.detail}
      </span>) : other ? <span><Icon n="book" />Kafka on the Shore</span> : <><span><Icon n="walk" />Run 5 km</span><span><Icon n="wallet" />Dinner $12</span></>}
    </div>
  </>;
}

const Folder = () => <>
  <h2>{L('把日记放在哪里？', 'Where will your journal live?')}</h2>
  <p>{L('新日记选一个空文件夹。已有 Inkday 日记，选原来的文件夹就好。', 'Choose an empty folder to start, or select your existing Inkday folder.')}</p>
</>;

export function Welcome() {
  const native = isTauri();
  const last = native ? 2 : 1;
  const [step, setStep] = useState(reopenFailed ? last : 0);
  const [clear, setClear] = useState(reopenFailed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(reopenFailed ? L('上次那本日记找不到了，帮我重新指一下文件夹吧。', 'I lost track of your last journal. Point me to its folder again?') : '');
  const head = useRef<HTMLDivElement>(null);
  const open = async (demo: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (demo) await startDemo();
      else await chooseVault();
    } catch {
      setError(demo ? L('示例没打开，再点一次试试。', 'The sample didn’t open. Give it another go.')
        : L('这个文件夹打不开，看看读写权限，或者换一个。', 'Can’t open that folder. Check its permissions or pick another.'));
    } finally { setBusy(false); }
  };
  const to = (n: number) => {
    setError('');
    setStep(n);
    // The next step reads from its heading, wherever the pressed button ends up.
    head.current?.focus({ preventScroll: true });
  };
  const toggle = () => {
    setClear(!clear);
    if (!clear) afterPaint(() => pop($('.wl-task .box')));
    restart($('.wl-hang .doll'), 'swinging', 1300);
  };
  return (
    <div className="desk">
      <div className={cx('window welcome', clear && 'is-clear')} id="win">
        <div className="wl-sky" aria-hidden="true"><i /><i className="clear" /></div>
        <div className="wl-hang hang" aria-hidden="true"><Doll mood={clear ? 2 : 0} /></div>
        <div className="wl-drag" data-tauri-drag-region />
        <main className="wl-in">
          <h1><Wordmark /></h1>
          <div className="wl-step" key={step} ref={head} tabIndex={-1}>
            {step === 0 ? <Clearing clear={clear} onToggle={toggle} /> : step === 1 ? <Sentence /> : <Folder />}
          </div>
          <div className="wl-acts">
            {step > 0 && <button type="button" className="btn ghost" disabled={busy} onClick={() => to(step - 1)}>{L('返回', 'Back')}</button>}
            <button type="button" className="btn primary" disabled={busy} onClick={() => (step < last ? to(step + 1) : void open(!native))}>
              {busy ? L('正在打开…', 'Opening…') : step < last ? L('继续', 'Continue') : native ? L('选择文件夹', 'Choose folder') : L('体验示例日记', 'Explore sample journal')}<Icon n="arrow-right" />
            </button>
            {native && step === 0 && <button type="button" className="btn ghost" disabled={busy} onClick={() => void open(true)}>{L('先看示例', 'Explore a sample')}</button>}
          </div>
          {error && <p role="alert">{error}</p>}
          <ol className="wl-dots" aria-label={L(`第 ${step + 1} 步，共 ${last + 1} 步`, `Step ${step + 1} of ${last + 1}`)}>
            {Array.from({ length: last + 1 }, (_, i) => <li key={i} data-on={i === step} />)}
          </ol>
        </main>
        <div className="toasts" id="toasts" aria-live="polite" />
      </div>
    </div>
  );
}
