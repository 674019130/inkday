import { BackupSetting, DesktopSettings } from '../DeskTools';
import { L, PALS, saveSettings, useApp, type Pal, type Theme, type SyncMode } from '../../app/store';
import { choosePal, chooseTheme } from '../../app/look';
import { disconnect, setMode } from '../../app/sync';
import { placeOf } from '../../core/trouble';
import { go, openExport } from '../../app/actions';
import { Doll } from '../Brand';
import { Seg } from '../Seg';
import { RemoteForm } from '../Remote';
import { openUrl } from '../open';
import { modeNames } from './Git';
import { Head } from './Today';
import { Icon } from '../bits';
import { available, retry, useEngine } from '../../app/entities';

const isTauri = () => '__TAURI_INTERNALS__' in window;

export function SettingsPage() {
  const s = useApp();
  const st = s.settings;
  const engine = useEngine();
  const trouble = engine.state === 'rules_only' ? L('模型没加载上，先用规则认', 'The model did not load; using rules for now')
    : engine.state === 'error' ? L('识别暂时用不了', 'Not available right now') : undefined;
  const { remote } = s.sync, place = placeOf(remote ?? '');
  const themes: Theme[] = ['sky', 'system', 'light', 'dark'];
  const palName = (p: Pal) => ({ base: L('留白', 'Plain'), summer: L('盛夏', 'Midsummer'), storm: L('风暴', 'Storm'), shade: L('树影', 'Leaf light'), lake: L('水边', 'Lakeside'), snow: L('落雪', 'Snowfall') })[p];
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
      <Head title={L('设置', 'Settings')} />
      <div className="settings">
        <div className="set-group">
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="translate" /><b>{L('语言', 'Language')}</b></div>
            <Seg label={L('语言', 'Language')} items={['中文', 'English']} value={st.lang === 'en' ? 1 : 0} onPick={i => saveSettings({ lang: i ? 'en' : 'zh' })} />
          </section>
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="moon" /><b>{L('外观', 'Appearance')}</b></div>
            <Seg label={L('外观', 'Appearance')} items={[L('跟着天色', 'With the sky'), L('跟随系统', 'System'), L('浅色', 'Light'), L('深色', 'Dark')]} value={themes.indexOf(st.theme)} onPick={i => chooseTheme(themes[i])} />
          </section>
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="cloud" /><b>{L('天气', 'Weather')}</b><small>{L('每做完一件重点，窗外就亮一点', 'Every priority you finish brings a little more light')}</small></div>
            <Seg label={L('天气主题', 'Weather palette')} value={PALS.indexOf(st.pal)} onPick={i => choosePal(PALS[i])}
              items={PALS.map(p => ({ label: palName(p), node: <><i className={`pal-i ${p}`} />{palName(p)}</> }))} />
          </section>
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="notebook" /><b>{L('随记放在', 'Notes go')}</b></div>
            <Seg label={L('随记放在', 'Notes go')} items={[L('下面', 'Below'), L('旁边', 'Beside')]} value={st.beside ? 1 : 0} onPick={i => saveSettings({ beside: i === 1 })} />
          </section>
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="sentence" /><b>{L('停下来时', 'When you pause')}</b><small>{L('两分钟没动，今天就变成一句话，清单也是', 'After two still minutes, today becomes one sentence. So does a list')}</small></div>
            <input type="checkbox" role="switch" className="switch" aria-label={L('停下来时，今天变成一句话', 'Today becomes one sentence when you pause')} checked={st.rest !== false} onChange={e => saveSettings({ rest: e.target.checked })} />
          </section>
        </div>
        <div className="set-group">
          <DesktopSettings />
          <section className="set-row" data-enter="">
            <div className="set-l">
              <Icon n="user-check" />
              <b>{L('识别建议', 'Suggestions')}</b>
              <small>{!available() ? L('仅桌面版可用', 'Desktop app only') : trouble ?? L('认出日记里的人名，点一下就能 @', 'Spots names as you write; one click turns them into @mentions')}</small>
            </div>
            <input type="checkbox" role="switch" className="switch" aria-label={L('识别建议', 'Suggestions')} checked={!!st.guess}
              onChange={e => { const on = e.target.checked; saveSettings({ guess: on }); if (on) retry(); }} />
          </section>
        </div>
        <div className="set-group">
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="refresh" /><b>{L('多久存一次', 'How often it saves')}</b></div>
            <Seg label={L('多久存一次', 'How often it saves')} items={modeNames()} value={st.mode} onPick={i => setMode(i as SyncMode)} />
          </section>
          {remote ? (
            <section className="set-row" data-enter="">
              <div className="set-l"><Icon n="link" /><b>{L('另一份存在', 'A copy lives on')} {place.host}</b><small>{place.repo || remote}</small></div>
              <div className="set-end">
                {place.web && <button type="button" className="btn ghost" onClick={() => void openUrl(place.web!)}><Icon n="share" />{L('打开', 'Open')}</button>}
                <button type="button" className="btn ghost" onClick={() => void disconnect()}><Icon n="close" />{L('断开', 'Disconnect')}</button>
              </div>
            </section>
          ) : (
            <section className="set-row stack" data-enter="">
              <div className="set-l"><Icon n="link" /><b>{L('放一份到别处', 'Keep a copy elsewhere')}</b><small>{L('连一个 Git 仓库，电脑丢了，日记还在', 'Connect a Git repository. Lose the Mac, keep the journal')}</small></div>
              <RemoteForm />
            </section>
          )}
          <section className="set-row stack" data-enter="">
            <div className="set-l"><Icon n="folder" /><b>{L('日记库', 'Vault')}</b><small className="mono">{s.vaultPath ?? '—'}</small></div>
            <div className="set-acts">
              {isTauri() && s.backend?.kind === 'tauri' && <button type="button" className="btn ghost" onClick={() => void reveal()}><Icon n="folder-open" />{L('在访达中显示', 'Show in Finder')}</button>}
              {isTauri() && <button type="button" className="btn ghost" onClick={() => void change()}><Icon n="transfer" />{L('换一个文件夹', 'Choose another folder')}</button>}
            </div>
          </section>
          <section className="set-row" data-enter="">
            <div className="set-l"><Icon n="download" /><b>{L('导出', 'Export')}</b><small>{L('存成 PDF 或 Markdown', 'As a PDF or Markdown')}</small></div>
            <button type="button" className="btn ghost" onClick={() => openExport()}>{L('打开', 'Open')}<Icon n="chevron-right" /></button>
          </section>
          <BackupSetting />
        </div>
        <section className="set-row to-about" data-enter="">
          <Doll />
          <div className="set-l"><b>{L('关于 Inkday', 'About Inkday')}</b></div>
          <button type="button" className="btn ghost" onClick={() => go('about')}>{L('打开', 'Open')}<Icon n="chevron-right" /></button>
        </section>
      </div>
    </>
  );
}
