import { useState } from 'react';
import { L } from '../../app/store';
import { go } from '../../app/actions';
import { REPO, VERSION } from '../../app/version';
import { Doll, Wordmark, type Mood } from '../Brand';
import { Icon } from '../bits';
import { restart } from '../fx';
import { openUrl } from '../open';

const CREDITS: [name: string, href: string, license: string][] = [
  ['Tauri', 'https://tauri.app', 'MIT / Apache 2.0'],
  ['React', 'https://react.dev', 'MIT'],
  ['ProseMirror', 'https://prosemirror.net', 'MIT'],
  ['markdown-it', 'https://github.com/markdown-it/markdown-it', 'MIT'],
  ['KaTeX', 'https://katex.org', 'MIT'],
  ['ONNX Runtime', 'https://onnxruntime.ai', 'MIT'],
  ['bge-small-zh', 'https://huggingface.co/BAAI/bge-small-zh-v1.5', 'MIT'],
];

export function AboutPage() {
  const [mood, setMood] = useState<Mood>(0);
  const next = [L('开始做', 'Start it'), L('做完它', 'Finish it'), L('再来一次', 'Start over')][mood];
  return (
    <div className="about">
      <button type="button" className={'ab-sky' + (mood === 2 ? ' is-clear' : '')} data-enter="" aria-label={next}
        onClick={e => { setMood(m => ((m + 1) % 3) as Mood); restart(e.currentTarget.querySelector('.doll'), 'swinging', 1300); }}>
        <i /><i className="clear" />
        <span className="hang"><Doll mood={mood} /></span>
        <span className="ab-tap">{next}</span>
      </button>
      <header className="ab-head" data-enter="">
        <h1><Wordmark /></h1>
        <p>{L('写下今天，天会放晴。', 'Write it down. Let it clear.')}</p>
      </header>

      <section className="ab-name" data-enter="">
        <div className="ab-parts" aria-hidden="true">
          <svg viewBox="8 34 48 28" width="48" height="28"><g transform="rotate(-6 32 0)"><path className="cloth" d="M24.5 36.3q7.5 3.6 15 0C41 44 45.5 50.5 54 55.5c-6.5.2-10.5 1.7-14.5 3.5-5.5 2.4-10 2.2-14.5 0-4.5-2.1-8.5-2.3-14 .5C18.5 53 22.8 44.5 24.5 36.3z" /></g></svg>
          <span>ink</span><b>+</b>
          <svg viewBox="16 16 32 32" width="32" height="32"><circle className="head" cx="32" cy="32" r="14.5" /></svg>
          <span>day</span><b>=</b>
          <Doll />
        </div>
        <p>{L(
          'ink 是一滴墨，day 是一轮太阳。太阳叠在墨上，是字母 i，也是一只晴天娃娃。从前的人把它挂在窗边，盼明天放晴。',
          'Ink is a drop, day is a sun. Put the sun over the drop and you get the letter i, and a teru teru bozu: the little cloth doll people hang by the window to ask for a clear tomorrow.')}</p>
        <p>{L(
          '在设置里选一种天气，窗外的天色就跟着钟点走。每做完一件重点，远处就亮起一盏灯。',
          'Pick a weather in Settings and the light outside follows the clock. Finish a priority, and a lamp comes on in the distance.')}</p>
      </section>

      <section data-enter="">
        <h2>{L('几条原则', 'A few promises')}</h2>
        <dl className="ab-rules">
          <div><dt>{L('一天只有一页', 'One page a day')}</dt><dd>{L('最重要的事、次重要的事、随记，就这三块。', 'What matters most, what else, and notes. That is all.')}</dd></div>
          <div><dt>{L('文件是你的', 'The files are yours')}</dt><dd>{L('都是 Markdown，存在你选的文件夹里，换哪个编辑器都能打开。', 'Plain Markdown in a folder you pick, readable in any editor.')}</dd></div>
          <div><dt>{L('识别只在本机', 'Reading stays on this Mac')}</dt><dd>{L('认人名、理句子的模型跑在你的电脑上，日记不会为此上传。', 'The model that finds names and sorts sentences runs here. Nothing is uploaded for it.')}</dd></div>
          <div><dt>{L('同步由你决定', 'Sync is up to you')}</dt><dd>{L('填了自己的 Git 远端才会同步，不填就只留在这台电脑上。', 'It syncs only to a Git remote you add. Without one, it stays on this computer.')}</dd></div>
        </dl>
      </section>

      <section data-enter="">
        <h2>{L('感谢', 'Built with')}</h2>
        <ul className="ab-credits">
          {CREDITS.map(([name, href, license]) => <li key={name}><button type="button" onClick={() => void openUrl(href)}>{name}</button><small>{license}</small></li>)}
        </ul>
      </section>

      <footer className="ab-foot" data-enter="">
        <span>{L(`版本 ${VERSION}，以 MIT 许可开源`, `Version ${VERSION}, open source under MIT`)}</span>
        <button type="button" className="btn ghost" onClick={() => void openUrl(REPO)}><Icon n="github" />{L('源码', 'Source')}</button>
        <button type="button" className="btn ghost" onClick={() => void openUrl(REPO + '/issues')}><Icon n="quill" />{L('提建议', 'Send feedback')}</button>
        <button type="button" className="btn ghost" onClick={() => go('settings')}><Icon n="settings" />{L('设置', 'Settings')}</button>
      </footer>
    </div>
  );
}
