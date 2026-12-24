import { describe, expect, it } from 'vitest';
import { loadVault, parseKeeps, serializeKeeps, vaultFiles, KEEPS_PATH } from './files';
import { cleanKeepName, isStale, says, threadOf, tracesOf, slotOf, STALE_DAYS } from './keeps';
import { parseDay } from './day';
import type { Day, Keep } from './model';

const day = (date: string, body: string): Day => parseDay(`# ${date}\n\n${body}`, date);

describe('lists/ongoing.md', () => {
  const md = [
    '# 惦记',
    '',
    '- [/] 学日语 · 每周两节课 · aliases: 日语, Japanese <!--inkday:since=2026-10-01-->',
    '  从五十音开始',
    '* [x]   装修 <!--inkday:since=2026-03-02;done=2026-11-20;color=sky-->',
    '- 跑一次半马',
    '- [ ] <!--inkday:since=2026-01-01-->',
    '',
    '随手的一句话',
  ].join('\n') + '\n';

  it('reads every field and round-trips byte for byte', () => {
    const { keeps, layout } = parseKeeps(md);
    expect(keeps.map(k => [k.name, k.st, k.note, k.aliases, k.since, k.done, k.meta])).toEqual([
      ['学日语', 1, '每周两节课', ['日语', 'Japanese'], '2026-10-01', undefined, undefined],
      ['装修', 2, undefined, [], '2026-03-02', '2026-11-20', ['color=sky']],
      ['跑一次半马', 0, undefined, [], undefined, undefined, undefined],
      ['', 0, undefined, [], '2026-01-01', undefined, undefined],
    ]);
    expect(serializeKeeps(keeps, layout)).toBe(md);
  });

  it('rewrites only the edited line and keeps unknown metadata', () => {
    const { keeps, layout } = parseKeeps(md);
    keeps[1].st = 0;
    keeps[1].done = undefined;
    keeps.push({ name: '学吉他', st: 0, aliases: [], since: '2026-12-18' });
    const out = serializeKeeps(keeps, layout);
    expect(out).toContain('- [ ] 装修 <!--inkday:since=2026-03-02;color=sky-->\n');
    expect(out).toContain('- [/] 学日语 · 每周两节课 · aliases: 日语, Japanese <!--inkday:since=2026-10-01-->\n  从五十音开始\n');
    expect(out).toContain('# 惦记\n');
    expect(out).toContain('随手的一句话\n- [ ] 学吉他 <!--inkday:since=2026-12-18-->\n');
  });

  it('treats a broken date as unknown metadata instead of losing it', () => {
    const { keeps, layout } = parseKeeps('- [ ] a <!--inkday:since=2026-02-30-->\n');
    expect(keeps[0].since).toBeUndefined();
    expect(keeps[0].meta).toEqual(['since=2026-02-30']);
    keeps[0].st = 2;
    expect(serializeKeeps(keeps, layout)).toBe('- [x] a <!--inkday:since=2026-02-30-->\n');
  });

  it('keeps CRLF-free plain lists and a missing trailing newline', () => {
    const { keeps, layout } = parseKeeps('- 一\n- 二');
    expect(serializeKeeps(keeps, layout)).toBe('- 一\n- 二');
  });

  it('is part of the vault', () => {
    const v = loadVault({ [KEEPS_PATH]: '- [ ] 学日语\n' });
    expect(v.keeps?.map(k => k.name)).toEqual(['学日语']);
    expect(vaultFiles(v)[KEEPS_PATH]).toBe('- [ ] 学日语\n');
    expect(vaultFiles(loadVault({}))[KEEPS_PATH]).toBeUndefined();
  });
});

describe('names', () => {
  it('fits on one list line', () => {
    expect(cleanKeepName('  学\n日语 · 每周  ')).toBe('学 日语·每周');
  });
  it('needs word edges for latin, none for CJK', () => {
    expect(says('Run 5 km', 'run')).toBe(true);
    expect(says('Brunch with Mia', 'run')).toBe(false);
    expect(says('running', 'run')).toBe(false);
    expect(says('去跑步了', '跑步')).toBe(true);
    expect(says('Call @Mom', 'mom')).toBe(true);
    expect(says('学日语N2', '日语')).toBe(true);
    expect(says('Café time', 'caf')).toBe(false);
    expect(says('anything', '  ')).toBe(false);
  });
});

describe('threads', () => {
  const keep = (k: Partial<Keep> = {}): Keep => ({ name: '跑步', st: 0, aliases: ['run'], ...k });
  const days = Object.fromEntries([
    day('2026-11-01', '## 最重要的事\n- [x] 跑步 5 公里\n'),
    day('2026-11-03', '## 次重要的事\n- [ ] 买跑步鞋\n\n## 随记\n今天没去跑步。\n'),
    day('2026-11-05', '## 随记\n```\n跑步\n```\n'),
    day('2026-11-06', '## 最重要的事\n- [ ] 写周报\n  - [x] Run with Leo\n'),
    day('2026-11-08', '## 随记\n下雨，没跑步。\n'),
  ].map(d => [d.date, d]));

  it('finds one trace per day with the strongest touch', () => {
    expect(tracesOf(keep(), days).map(t => [t.date, t.kind])).toEqual([
      ['2026-11-01', 'done'],
      ['2026-11-03', 'task'],
      ['2026-11-06', 'done'],
      ['2026-11-08', 'note'],
    ]);
  });

  it('starts at since, ends at done, and counts quiet days', () => {
    const tr = tracesOf(keep(), days);
    const open = threadOf(keep({ since: '2026-10-20' }), tr, '2026-11-30');
    expect([open.start, open.end, open.last, open.age, open.quiet, open.stale]).toEqual(['2026-10-20', '2026-11-30', '2026-11-08', 42, 22, true]);
    const fresh = threadOf(keep({ since: '2026-11-25' }), tr, '2026-11-30');
    expect([fresh.quiet, fresh.stale]).toEqual([5, false]);
    const done = threadOf(keep({ st: 2, since: '2026-10-20', done: '2026-11-08' }), tr, '2026-11-30');
    expect([done.end, done.age, done.stale]).toEqual(['2026-11-08', 20, false]);
  });

  it('survives hand-edited dates', () => {
    const tr = tracesOf(keep(), days);
    const noSince = threadOf(keep(), tr, '2026-11-30');
    expect(noSince.start).toBe('2026-11-01');
    const future = threadOf(keep({ since: '2027-05-01' }), [], '2026-11-30');
    expect([future.start, future.age, future.quiet]).toEqual(['2026-11-30', 1, 0]);
    const doneBeforeSince = threadOf(keep({ st: 2, since: '2026-11-10', done: '2026-11-01' }), [], '2026-11-30');
    expect([doneBeforeSince.end, doneBeforeSince.age]).toEqual(['2026-11-10', 1]);
    expect(threadOf(keep({ st: 2 }), tr, '2026-11-30').end).toBe('2026-11-08');
    expect(STALE_DAYS).toBeGreaterThan(7);
  });

  it('the quick staleness check agrees with the full thread', () => {
    const cases: Partial<Keep>[] = [{}, { since: '2026-10-20' }, { since: '2026-11-25' }, { since: '2027-01-01' }, { st: 2 }, { name: '游泳', aliases: [] }, { name: '游泳', aliases: [], since: '2026-01-01' }];
    for (const today of ['2026-11-08', '2026-11-21', '2026-11-22', '2026-11-30', '2027-03-01']) {
      for (const c of cases) {
        const k = keep(c);
        expect([today, c, isStale(k, days, today)]).toEqual([today, c, threadOf(k, tracesOf(k, days), today).stale]);
      }
    }
  });

  it('places dates in the window', () => {
    expect(slotOf('2026-11-30', '2026-11-30')).toBe(83);
    expect(slotOf('2026-09-08', '2026-11-30')).toBe(0);
  });
});
