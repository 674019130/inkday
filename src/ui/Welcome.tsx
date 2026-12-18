import { useState } from 'react';
import { L, S } from '../app/store';
import { chooseVault, isTauri, reopenFailed, startDemo } from '../main-boot';
import { recognize } from '../core/records';
import { lexicon } from '../core/derive';
import { Icon } from './bits';

function Signature() {
  return <svg className="signature" viewBox="0 0 94 42" aria-hidden="true">
    <path pathLength="1" d="M4 33C23 29 47 3 38 5C29 7 13 40 27 36C36 34 49 17 46 22L40 32Q57 15 54 24C48 40 67 24 74 24Q80 23 89 26" />
  </svg>;
}

export function Launch() {
  return <div className="launch" role="status" data-tauri-drag-region>
    <Signature />{L('正在打开日记…', 'Opening your journal…')}
  </div>;
}

export function Welcome() {
  const [setup, setSetup] = useState(reopenFailed);
  const [other, setOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(reopenFailed ? L('上次的日记暂时无法打开，请重新选择文件夹。', 'Your last journal is unavailable. Choose its folder again.') : '');
  const native = isTauri();
  const sample = other
    ? L('下雨了，窝在家里读完了《海边的卡夫卡》。', 'A rainy day at home. I finished reading Kafka on the Shore.')
    : L('傍晚跑了 5 公里，晚饭花了 38 元。', 'I ran 5 km at sunset and spent $12 on dinner.');
  const facts = recognize(sample, lexicon(S.vault)).filter(f => ['work','expense','exercise'].includes(f.kind));
  const open = async (demo: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (demo) await startDemo();
      else await chooseVault();
    } catch {
      setError(demo ? L('示例未能打开，请重试。', 'Could not open the sample. Try again.')
        : L('无法打开这个文件夹，请检查读写权限或换一个文件夹。', 'Check folder permissions or choose a different folder.'));
    } finally { setBusy(false); }
  };
  return (
    <div className="desk">
      <div className="window welcome" id="win">
        <div className="wl-landscape" aria-hidden="true" />
        <div className="wl-drag" data-tauri-drag-region />
        <main className="wl-in">
          <Signature />
          <h1>Inkday</h1>
          <div className="wl-step" key={String(setup)}>
            {setup ? <>
              <h2>{L('把日记放在哪里？', 'Where will your journal live?')}</h2>
              <p>{L('新日记选一个空文件夹。已有 Inkday 日记，选原来的文件夹就好。', 'Choose an empty folder to start, or select your existing Inkday folder.')}</p>
              <p>{L('每一天都会保存为本机上的 Markdown 文件。', 'Each day is saved as a Markdown file on your Mac.')}</p>
            </> : <>
              <h2>{L('随手写下，慢慢成册。', 'Small notes, a life in pages.')}</h2>
              <button className="wl-sample" onClick={() => setOther(!other)} aria-label={L('换一句示例', 'Show another example')}>
                <span key={sample}>{sample}</span><Icon n="refresh" />
              </button>
              <div key={String(other)} className="wl-facts" aria-live="polite">
                {S.settings.lang === 'zh' ? facts.map(f => <span key={f.kind + f.name}>
                  <Icon n={f.kind === 'work' ? 'book' : f.kind === 'exercise' ? 'walk' : 'wallet'} />
                  {f.name} {f.detail}
                </span>) : other ? <span><Icon n="book" />Kafka on the Shore</span> : <><span><Icon n="walk" />Run 5 km</span><span><Icon n="wallet" />Dinner $12</span></>}
              </div>
            </>}
          </div>
          <div className="wl-acts">
            <button className="btn primary" disabled={busy} onClick={() => {
              if (!native || setup) void open(!native);
              else setSetup(true);
            }}>{busy ? L('正在打开…', 'Opening…') : !native ? L('体验示例日记', 'Explore sample journal') : setup ? L('选择文件夹', 'Choose folder') : L('开始写日记', 'Start journaling')}<Icon n="arrow-right" /></button>
            {native && <button className="btn ghost" disabled={busy} onClick={() => {
              if (setup) { setError(''); setSetup(false); }
              else void open(true);
            }}>{setup ? L('返回', 'Back') : L('先看示例', 'Explore a sample')}</button>}
          </div>
          {error && <p role="alert">{error}</p>}
        </main>
        <div className="toasts" id="toasts" aria-live="polite" />
      </div>
    </div>
  );
}
