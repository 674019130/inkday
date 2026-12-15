import { useState } from 'react';
import { S, L, saveSettings, useApp, type Pal, type Theme, type SyncMode } from '../../app/store';
import { setMode, setRemote } from '../../app/sync';
import { openUrl } from '../open';
import { Seg } from './Git';
import { Head } from './Today';
import { cx } from '../bits';

const isTauri = () => '__TAURI_INTERNALS__' in window;

export function SettingsPage() {
  const s = useApp();
  const st = s.settings;
  const [remote, setRemoteVal] = useState(s.sync.remote ?? '');
  const themes: Theme[] = ['system', 'light', 'dark'];
  const pals: Pal[] = ['base', 'summer', 'rain'];
  const palName = (p: Pal) => ({ base: L('默认', 'Plain'), summer: L('盛夏', 'Midsummer'), rain: L('雨后', 'After rain') })[p];
  const change = async () => {
    const { switchVault } = await import('../../main-boot');
    await switchVault();
  };
  const reveal = async () => {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('reveal_vault').catch(() => undefined);
  };
  return (
    <>
      <Head title={L('设置', 'Settings')} sub="Inkday 1.0.0" />
      <div className="settings">
        <section className="set-row" data-enter="">
          <div className="set-l"><b>{L('语言', 'Language')}</b><small>{L('界面与新日记的标题', 'Interface and headings of new days')}</small></div>
          <Seg items={['中文', 'English']} value={st.lang === 'en' ? 1 : 0} onPick={i => saveSettings({ lang: i ? 'en' : 'zh' })} />
        </section>
        <section className="set-row" data-enter="">
          <div className="set-l"><b>{L('外观', 'Appearance')}</b></div>
          <Seg items={[L('跟随系统', 'System'), L('浅色', 'Light'), L('深色', 'Dark')]} value={themes.indexOf(st.theme)} onPick={i => saveSettings({ theme: themes[i] })} />
        </section>
        <section className="set-row" data-enter="">
          <div className="set-l"><b>{L('天气', 'Weather')}</b><small>{L('做完最重要的事，天会变', 'Finishing what matters most changes the sky')}</small></div>
          <div className="pal-pick">
            {pals.map(p => (
              <button key={p} className={cx(p === st.pal && 'on')} data-pal={p} onClick={() => saveSettings({ pal: p })}><i />{palName(p)}</button>
            ))}
          </div>
        </section>
        <section className="set-row" data-enter="">
          <div className="set-l"><b>{L('自动同步', 'Auto sync')}</b><small>{L('改动会自动提交到 Git', 'Changes are committed to Git automatically')}</small></div>
          <Seg items={[L('保存后', 'On save'), L('每 5 分钟', 'Every 5 min'), L('仅手动', 'Manual')]} value={st.mode} onPick={i => setMode(i as SyncMode)} />
        </section>
        <section className="set-row stack" data-enter="">
          <div className="set-l"><b>{L('远端仓库', 'Remote')}</b><small>{L('GitHub、Gitea 或任何 Git 服务器；用你电脑上已有的 SSH 钥匙', 'GitHub, Gitea or any Git server, using the SSH keys already on this Mac')}</small></div>
          <div className="g-remote">
            <i className="mgc_link_line" />
            <input value={remote} onChange={e => setRemoteVal(e.target.value)} placeholder="git@github.com:you/journal.git" spellCheck={false} disabled={!S.backend}
              onKeyDown={e => { if (e.key === 'Enter') void setRemote(remote.trim() || null); }} />
            <button className="btn ghost" disabled={remote.trim() === (s.sync.remote ?? '')} onClick={() => void setRemote(remote.trim() || null)}>{remote.trim() ? L('保存', 'Save') : L('断开', 'Disconnect')}</button>
          </div>
        </section>
        <section className="set-row stack" data-enter="">
          <div className="set-l"><b>{L('日记库', 'Vault')}</b><small className="mono">{s.vaultPath ?? '—'}</small></div>
          <div className="set-acts">
            {isTauri() && <button className="btn ghost" onClick={() => void reveal()}><i className="mgc_folder_open_line" />{L('在访达中显示', 'Show in Finder')}</button>}
            {isTauri() && <button className="btn ghost" onClick={() => void change()}><i className="mgc_transfer_line" />{L('换一个文件夹', 'Choose another folder')}</button>}
          </div>
        </section>
        <section className="set-row about" data-enter="">
          <div className="set-l"><b>Inkday 1.0.0</b><small>{L('MIT 开源 · 你的日记只是一堆 Markdown 文件', 'MIT licensed · your journal is just Markdown files')}</small></div>
          <button className="btn ghost" onClick={() => void openUrl('https://github.com/674019130/inkday')}><i className="mgc_github_line" />GitHub</button>
        </section>
      </div>
    </>
  );
}
