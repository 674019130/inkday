import { useState } from 'react';
import { L } from '../app/store';
import { chooseVault, startDemo } from '../main-boot';
import { shake, $ } from './fx';

export function Welcome() {
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    setBusy(true);
    try { if (!(await chooseVault())) setBusy(false); }
    catch { setBusy(false); shake($('.welcome .btn.primary')); }
  };
  return (
    <div className="desk">
      <div className="window welcome" id="win">
        <div className="wl-drag" data-tauri-drag-region />
        <div className="wl-in">
          <h1 data-enter="">Inkday</h1>
          <p className="wl-lead" data-enter="">{L('每天写下最重要的三件事。', 'Write down the three things that matter most, every day.')}</p>
          <p className="wl-sub" data-enter="">{L('日记就是一个文件夹里的 Markdown 文件，用 Git 自动保存和同步。选一个文件夹，空的也行。', 'Your journal is plain Markdown in a folder, saved and synced with Git. Pick a folder; an empty one is fine.')}</p>
          <div className="wl-acts" data-enter="">
            <button className="btn primary" disabled={busy} onClick={() => void pick()}><i className="mgc_folder_open_line" />{L('选择文件夹', 'Choose a folder')}</button>
            <button className="btn ghost" disabled={busy} onClick={() => void startDemo()}>{L('先看看示例', 'Look at a sample first')}</button>
          </div>
        </div>
      </div>
      <div className="tip" id="tip" />
    </div>
  );
}
