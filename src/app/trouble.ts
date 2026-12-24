/* What to tell someone when sync does not work, and what they can do about it. */
import { placeOf, type Trouble } from '../core/trouble';
import { L } from './store';

export interface Told { why: string; how?: string; /** A line to run in Terminal that settles it. */ run?: string }

export function tell({ kind, text }: Trouble, url: string | null): Told {
  const { host, ssh } = placeOf(url ?? ''), github = host === 'GitHub';
  switch (kind) {
    case 'offline': return { why: L(`连不上 ${host}。`, `Can’t reach ${host}.`), how: L('看看网络，再试一次。', 'Check the network, then try again.') };
    case 'auth': return ssh
      ? { why: L(`${host} 还不认识这台 Mac 的钥匙。`, `${host} doesn’t know this Mac’s key yet.`), how: L(`把公钥加到 ${host}，或者换成 https 开头的地址。`, `Add its public key on ${host}, or use an address that starts with https.`), run: 'cat ~/.ssh/*.pub' }
      : { why: L(`这台 Mac 还没登录 ${host}。`, `This Mac isn’t signed in to ${host}.`), how: github ? L('在终端里登录一次，再回来试。', 'Sign in once in Terminal, then try again.') : L('在终端里用 Git 登录一次，再回来试。', 'Sign in once with Git in Terminal, then try again.'), run: github ? 'gh auth login' : undefined };
    case 'denied': return { why: L('这个仓库不让这台 Mac 写。', 'This Mac isn’t allowed to write there.'), how: L('换一个你自己的仓库，或者换个账号登录。', 'Use a repository of your own, or sign in with another account.') };
    case 'missing': return { why: L(`${host} 上没找到这个仓库。`, `There’s no such repository on ${host}.`), how: L('看看地址对不对。私密的仓库，要先登录过才看得见。', 'Check the address. A private one only shows once you’re signed in.') };
    case 'hostkey': return { why: L(`这台 Mac 第一次和 ${host} 说话，得你先点个头。`, `This Mac has never talked to ${host}, so it needs your word first.`), how: L('在终端运行这一句，回答 yes，再回来试。', 'Run this in Terminal, answer yes, then try again.'), run: `ssh -T ${sshHost(url)}` };
    case 'rejected': return { why: L(`${host} 上那份刚刚变过。`, `The copy on ${host} just changed.`), how: L('再试一次就好。', 'Try again and it should go through.') };
    case 'busy': return { why: L('别的程序正在用这本日记。', 'Another program is using this journal.'), how: L('等它忙完，再试一次。', 'Wait for it to finish, then try again.') };
    default: return { why: text.split('\n')[0].slice(0, 160) || L('没说原因。', 'It gave no reason.') };
  }
}

const sshHost = (url: string | null) => {
  const m = /^(?:ssh:\/\/)?((?:[^@/\s]+@)?[^/:\s]+)/.exec((url ?? '').trim());
  return m?.[1] ?? 'git@github.com';
};
