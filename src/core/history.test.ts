import { describe, expect, it } from 'vitest';
import { both, canJoin, dayAt, isTorn, pageAt, said, type Row } from './history';
import { placeOf, tidyUrl, troubleOf } from './trouble';

describe('said', () => {
  const zh = (m: string) => said(m, 'zh');
  it('puts the summaries of both languages into the current one', () => {
    expect(zh('Journal 12-23 · Notes 12-23 +1 more')).toEqual({ text: '写了随记', more: 1 });
    expect(zh('日记 12-17 · 完成「中午去取快递」 等 3 处')).toEqual({ text: '做完「中午去取快递」', more: 2 });
    expect(zh('Journal 12-18 · Done「买机票」')).toEqual({ text: '做完「买机票」', more: 0 });
    expect(zh('Journal 12-22 · Added “规划行程” +2 more')).toEqual({ text: '加了「规划行程」', more: 2 });
    expect(said('日记 12-16 · 删除「asd」 等 2 处', 'en')).toEqual({ text: 'Deleted “asd”', more: 1 });
    expect(said('日记 12-16 · 调整「写周报」顺序', 'en').text).toBe('Moved “写周报”');
    expect(zh('Journal 12-18 · New contact zhou lin +1 more')).toEqual({ text: '认识了 zhou lin', more: 1 });
    expect(zh('日记 12-18 · 良渚博物院 去过').text).toBe('去了良渚博物院');
    expect(zh('Journal 12-18 · 《Dune》Done').text).toBe('看完《Dune》');
    expect(zh('日记 12-18 · 整理出「订票」等 3 件')).toEqual({ text: '加了「订票」', more: 2 });
  });
  it('knows the commits the app makes on its own', () => {
    expect(zh('Initialize Inkday vault').text).toBe('从这里开始');
    expect(zh('Inkday · 12-24 同步').text).toBe('存了一次');
    expect(zh('Merge the remote copy').text).toBe('把两份合到了一起');
    expect(zh('Merge the other device').text).toBe('把两份合到了一起');
    expect(zh('Restore a1b2c3d').text).toBe('换回以前的样子');
    expect(said('Restore journal/2026-12-20.md from a1b2c3d', 'zh', h => (h === 'a1b2c3d' ? '昨天 21:40' : null)).text).toBe('换回昨天 21:40 的样子');
    expect(said('Restore a1b2c3d', 'zh', () => '9:26').text).toBe('换回 9:26 的样子');
  });
  it('leaves other messages alone, dollar signs included', () => {
    expect(zh('fix: typo\n\nlong body')).toEqual({ text: 'fix: typo', more: 0 });
    expect(zh('日记 12-16 · 新增「花了 $& 块」').text).toBe('加了「花了 $& 块」');
  });
});

const words = (r: Row) => r.parts.map(p => (p.mark === 'gone' ? `[-${p.s}]` : p.mark === 'new' ? `[+${p.s}]` : p.s)).join('');
const show = (rows: Row[]) => rows.map(r => `${r.mark === 'new' ? '+' : r.mark === 'gone' ? '-' : ' '}${r.k}${r.st ?? ''}${r.was != null ? `<${r.was}` : ''} ${words(r)}`);

const DAY = (first: string, notes = '') => `# 2026-12-14\n\n## 最重要的事\n${first}\n\n## 次重要的事\n\n## 随记\n${notes}\n`;

describe('pageAt', () => {
  it('leaves out the title, blank lines, empty sections and hidden marks', () => {
    expect(show(pageAt(DAY('- [x] 订票 <!--inkday:plan=|week|1||2026-12-14|s1|-->\n  - [ ] 选座', '下雨了'), null))).toEqual([
      ' h 最重要的事', ' t2 订票', ' t0 选座', ' h 随记', ' p 下雨了',
    ]);
  });
  it('marks what came and what went, and tells a tick from an edit', () => {
    const was = DAY('- [ ] 订票\n- [ ] 洗车', '下雨了'), now = DAY('- [x] 订票\n- [ ] 买猫粮', '下雨了，没出门');
    expect(show(pageAt(now, was))).toEqual([
      ' h 最重要的事', ' t2<0 订票', '-t0 洗车', '+t0 买猫粮', ' h 随记', ' p 下雨了[+，没出门]',
    ]);
  });
  it('shows an edit inside the line, both ways', () => {
    expect(show(pageAt(DAY('- [ ] 周五下午去看牙医'), DAY('- [ ] 周四下午去看牙医')))).toContain(' t0 周[-四][+五]下午去看牙医');
  });
  it('treats a heading in another language as the same section', () => {
    expect(show(pageAt('## Most important\n- [ ] a\n', '## 最重要的事\n- [ ] a\n', 'zh'))).toEqual([' h 最重要的事', ' t0 a']);
  });
  it('shows a deleted page as gone and an empty one as nothing', () => {
    expect(show(pageAt(null, DAY('- [ ] a')))).toEqual(['-t0 a']);
    expect(pageAt(null, null)).toEqual([]);
  });
  it('does not split a character in two', () => {
    expect(show(pageAt('a👍c\n', 'a👎c\n'))).toEqual([' p a[-👎][+👍]c']);
  });
  it('reads the front matter of a contact in the words of the contact page', () => {
    const leo = (more = '') => `---\nname: Leo\naliases: [李昂, "Leon"]\norg:\navatar: avatars/leo.jpg\n${more}---\n爱喝咖啡\n`;
    expect(show(pageAt(leo(), null))).toEqual([' p 名字  Leo', ' p 也叫  李昂、Leon', ' p 头像  leo.jpg', ' p 爱喝咖啡']);
    expect(show(pageAt(leo('birthday: 03-21\nx-own: 1\n'), leo(), 'en'))).toEqual([' p Name  Leo', ' p Also  李昂, Leon', ' p Photo  leo.jpg', '+p Birthday  03-21', '+p x-own: 1', ' p 爱喝咖啡']);
  });
  it('puts what was taken out before what took its place, around a line that carries on', () => {
    expect(show(pageAt('甲乙丙\n下雨了，没出门\n买伞\n', '子丑寅\n下雨了\n洗车\n'))).toEqual(['-p 子丑寅', '+p 甲乙丙', ' p 下雨了[+，没出门]', '-p 洗车', '+p 买伞']);
  });
});

describe('dayAt', () => {
  const D = '2026-12-14', at = (now: string, was: string | null) => {
    const { day, fresh, gone, rows } = dayAt(now, was, D, 'zh'), all = [...day.top, ...day.rest].map(t => t.task);
    return { all: all.map(t => `${fresh.has(t.id) ? '+' : ''}${t.st} ${t.text}`), gone: gone.map(t => t.task.text), rows: show(rows) };
  };
  it('tells what was written or finished just then, and what was taken out', () => {
    expect(at(DAY('- [x] 订票\n- [ ] 买猫粮\n- [ ] 写周报', '下雨了，没出门'), DAY('- [ ] 订票\n- [ ] 洗车\n- [ ] 写周报', '下雨了'))).toEqual({
      all: ['+2 订票', '+0 买猫粮', '0 写周报'], gone: ['洗车'], rows: [' p 下雨了[+，没出门]'],
    });
  });
  it('takes a reworded thing for the same one', () => {
    expect(at(DAY('- [ ] 周五下午去看牙医'), DAY('- [ ] 周四下午去看牙医'))).toMatchObject({ all: ['+0 周五下午去看牙医'], gone: [] });
  });
  it('marks nothing on a page with no before, and strikes all of one that was thrown away', () => {
    expect(at(DAY('- [ ] a', 'b'), null)).toEqual({ all: ['0 a'], gone: [], rows: [' p b'] });
    expect(at('', DAY('- [ ] a', 'b'))).toEqual({ all: [], gone: ['a'], rows: ['-p b'] });
  });
});

describe('both', () => {
  it('keeps what either copy holds, and the ticks of both', () => {
    const mine = DAY('- [x] 订票\n- [ ] 洗车\n  - [ ] 加油', '早上下雨'), theirs = DAY('- [ ] 订票\n- [/] 买猫粮\n  - [ ] 比价', '晚上放晴');
    expect(both(mine, theirs)).toBe(DAY('- [x] 订票\n- [ ] 洗车\n  - [ ] 加油\n- [/] 买猫粮\n  - [ ] 比价', '早上下雨\n晚上放晴'));
  });
  it('puts sub-tasks of the same task together', () => {
    expect(both(DAY('- [ ] 旅行\n  - [ ] 订票\n  - [x] 签证'), DAY('- [ ] 旅行\n  - [ ] 签证\n  - [ ] 换钱'))).toBe(DAY('- [ ] 旅行\n  - [ ] 订票\n  - [x] 签证\n  - [ ] 换钱'));
  });
  it('does not say a line twice when one copy only wrote on', () => {
    expect(both(DAY('', '下雨了'), DAY('', '下雨了，没出门'))).toBe(both(DAY('', '下雨了，没出门'), DAY('', '下雨了')));
    expect(both(DAY('', '下雨了'), DAY('', '下雨了，没出门'))).toContain('\n下雨了，没出门\n');
    expect(both(DAY('', '下雨了'), DAY('', '下雨了，没出门')).match(/下雨了/g)).toHaveLength(1);
  });
  it('keeps two tasks even when one name is inside the other', () => {
    const out = both(DAY('- [ ] 买菜'), DAY('- [ ] 买菜刀'));
    expect(out).toContain('- [ ] 买菜\n');
    expect(out).toContain('- [ ] 买菜刀\n');
  });
  it('gives the page back when both are the same, and only takes on days', () => {
    const d = DAY('- [ ] a', 'b');
    expect(both(d, d)).toBe(d);
    expect(canJoin('journal/2026-12-14.md')).toBe(true);
    expect(canJoin('lists/works.md')).toBe(false);
  });
  it('knows a file Git left with both versions in it', () => {
    expect(isTorn('a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> x\n')).toBe(true);
    expect(isTorn('写 <<<<<<< 的方法\n')).toBe(false);
  });
});

describe('trouble', () => {
  it.each([
    ["could not read Username for 'https://github.com': terminal prompts disabled", 'auth'],
    ['git@github.com: Permission denied (publickey).\nCould not read from remote repository.', 'auth'],
    ['remote: Permission to a/b.git denied to c.\nunable to access: The requested URL returned error: 403', 'denied'],
    ['remote: Repository not found.\nrepository \'https://github.com/a/b/\' not found', 'missing'],
    ['ERROR: Repository not found.\nCould not read from remote repository.\nPlease make sure you have the correct access rights and the repository exists.', 'missing'],
    ["'/x/y.git' does not appear to be a git repository", 'missing'],
    ['Host key verification failed.\nCould not read from remote repository.', 'hostkey'],
    ['! [rejected] main -> main (fetch first)', 'rejected'],
    ["Unable to create '/v/.git/index.lock': File exists.", 'busy'],
    ['something new', 'other'],
  ])('%s', (text, kind) => expect(troubleOf(text).kind).toBe(kind));
  it('takes the word of the network first', () => expect(troubleOf('Error: x', true)).toEqual({ kind: 'offline', text: 'x' }));

  it('accepts an address the way it was copied', () => {
    expect(tidyUrl(' git clone https://github.com/me/journal.git ')).toBe('https://github.com/me/journal.git');
    expect(tidyUrl('github.com/me/journal')).toBe('https://github.com/me/journal');
    expect(tidyUrl('https://github.com/me/journal/tree/main?tab=readme')).toBe('https://github.com/me/journal');
    expect(tidyUrl('git@github.com:me/journal.git')).toBe('git@github.com:me/journal.git');
    expect(tidyUrl('https://gitlab.com/a/b/c.git')).toBe('https://gitlab.com/a/b/c.git');
    expect(tidyUrl('/Volumes/disk/journal.git')).toBe('/Volumes/disk/journal.git');
    expect(tidyUrl('git remote add origin git@github.com:me/journal.git')).toBe('git@github.com:me/journal.git');
  });
  it('says where an address leads', () => {
    expect(placeOf('git@github.com:me/journal.git')).toEqual({ host: 'GitHub', repo: 'me/journal', ssh: true, web: 'https://github.com/me/journal' });
    expect(placeOf('https://git.example.com:3000/me/journal')).toEqual({ host: 'git.example.com', repo: 'me/journal', ssh: false, web: 'https://git.example.com:3000/me/journal' });
    expect(placeOf('ssh://git@git.example.com:2222/me/journal.git')).toMatchObject({ host: 'git.example.com', repo: 'me/journal', web: 'https://git.example.com/me/journal' });
    expect(placeOf('/Volumes/disk/journal.git')).toEqual({ host: 'journal.git', repo: '', ssh: false, web: null });
  });
});
