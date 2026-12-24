import { describe, expect, it } from 'vitest';
import CASES from './organize.cases.json';
import RULES from './organizeRules.json';
import CATALOG from './iconsCatalog.json';
import { MAX_INPUT, TOO_LONG, finish, organizeRules, registryEntities, segment, type OrganizeRequest, type OrganizedItem } from './organize';
import { resolveTime, num } from './organizeTime';
import { FALLBACK_ICON, ICON_IDS, classifyIcons, emojiOf, iconOf, isIconId, pickOf } from './iconsCatalog';
import { FIRST_CAP, appendNotes, arrange, lineOf, place } from './organizePlace';
import { parseDay, serializeDay } from './day';
import type { Registry } from './guess';
import type { Vault } from './model';

const TODAY = '2026-12-18'; // a Friday
const REG: Registry = { people: [{ name: '丽娜', aliases: [] }, { name: 'Sarah', aliases: ['Sal'] }], ignored: [] };
const req = (text: string, registry = REG): OrganizeRequest => ({ text, today: TODAY, registry, lang: 'zh' });
const run = (text: string) => finish(organizeRules(req(text)), req(text)).items;
const layer1 = (i: OrganizedItem) => ({ bucket: i.bucket, text: i.text, ...(i.subs ? { subs: i.subs } : {}), timeExpr: i.timeExpr, hold: i.hold, icon: i.icon, sourceSpan: i.sourceSpan });

describe('segment (shared with Rust through organize.cases.json)', () => {
  it.each(CASES.cases.map((c) => [c.text, c.items] as const))('%s', (text, items) => {
    expect(segment(text).map(layer1)).toEqual(items);
  });
});

describe('splitting', () => {
  it('splits the example dump into tasks and a note', () => {
    const items = run('今天想先把幻灯片收尾，给妈妈打个电话，顺便去跑步，哦对别忘了给丽娜买礼物，还有下午三点看牙医，晚上挺累的但还挺开心');
    expect(items.map((i) => [i.bucket, i.text, i.icon])).toEqual([
      ['first', '幻灯片收尾', 'doc'],
      ['second', '给妈妈打电话', 'family'],
      ['second', '去跑步', 'run'],
      ['second', '给丽娜买礼物', 'gift'],
      ['second', '看牙医', 'dentist'],
      ['note', '晚上挺累的但还挺开心', 'mood'],
    ]);
    expect(items[4]).toMatchObject({ alarm: '15:00', targetDate: null });
    expect(items[0].targetDate).toBe(TODAY);
    expect(items[3].entities?.[0]).toMatchObject({ text: '丽娜', label: 'person', start: 1, end: 3, decision: 'auto' });
  });

  it('English: commas, "then", "and then", priority words and a trailing time', () => {
    const items = run('Finish the slides first, call mom, then go for a run. Dentist at 3pm tomorrow. Feeling tired but happy.');
    expect(items.map((i) => [i.bucket, i.text])).toEqual([
      ['first', 'Finish the slides'],
      ['second', 'call mom'],
      ['second', 'go for a run'],
      ['second', 'Dentist'],
      ['note', 'Feeling tired but happy'],
    ]);
    expect(items[3]).toMatchObject({ targetDate: '2026-12-19', alarm: '15:00' });
  });

  it('"and" splits two phrases but keeps "salt and pepper"', () => {
    expect(run('Buy salt and pepper and then email Sarah about the budget').map((i) => i.text)).toEqual(['Buy salt and pepper', 'email Sarah about the budget']);
    expect(run('book the hotel and pack the bags').map((i) => i.text)).toEqual(['book the hotel', 'pack the bags']);
  });

  it('mixed Chinese and English in one breath', () => {
    const items = run('明天 call mom，然后 review 一下 PR');
    expect(items.map((i) => [i.text, i.targetDate])).toEqual([
      ['call mom', '2026-12-19'],
      ['review PR', null],
    ]);
  });

  it('lists: 、 splits only real things, a colon makes sub-tasks', () => {
    expect(run('跑步、读书、写日记').map((i) => i.text)).toEqual(['跑步', '读书', '写日记']);
    expect(run('给丽娜、小王买礼物').map((i) => i.text)).toEqual(['给丽娜、小王买礼物']);
    expect(run('买菜：西红柿、鸡蛋、牛奶')[0]).toMatchObject({ text: '买菜', subs: ['西红柿', '鸡蛋', '牛奶'] });
  });

  it('a lone time goes to the next thing said, or back to the last task', () => {
    expect(run('明天，给妈妈打电话')[0]).toMatchObject({ text: '给妈妈打电话', targetDate: '2026-12-19' });
    expect(run('最重要的是交房租，每月15号')[0]).toMatchObject({ bucket: 'first', text: '交房租', repeat: 'month', every: 1, targetDate: '2027-01-15' });
  });

  it('waiting and paused things keep their hold, the pause words leave the text', () => {
    expect(run('等王总回复报价，护照续签先放着').map((i) => [i.text, i.hold])).toEqual([
      ['等王总回复报价', 'wait'],
      ['护照续签', 'pause'],
    ]);
  });

  it('keeps words that only look like filler', () => {
    expect(run('去酒吧')[0].text).toBe('去酒吧');
    expect(run('还有点累')[0]).toMatchObject({ bucket: 'note', text: '还有点累' });
    expect(run('在一点点做')[0]).toMatchObject({ text: '在一点点做', alarm: null });
  });

  it('empty, blank and too long', () => {
    expect(segment('')).toEqual([]);
    expect(segment(' ，。\n ')).toEqual([]);
    expect(() => segment('跑'.repeat(MAX_INPUT))).not.toThrow();
    expect(() => segment('跑'.repeat(MAX_INPUT + 1))).toThrow(TOO_LONG);
  });

  it('spans are UTF-16 offsets into the request', () => {
    const text = '😀 call Sal, 跑步';
    const items = segment(text);
    expect(items.map((i) => text.slice(...i.sourceSpan!))).toEqual(['😀 call Sal', '跑步']);
  });
});

describe('resolveTime', () => {
  const cases: Array<[string, Partial<ReturnType<typeof resolveTime>>]> = [
    ['明天 下午三点', { targetDate: '2026-12-19', alarm: '15:00' }],
    ['下午3-4点', { alarm: '15:00', endTime: '16:00' }],
    ['三点到四点', { alarm: '15:00', endTime: '16:00' }],
    ['上午十点', { alarm: '10:00' }],
    ['晚上8点半', { alarm: '20:30' }],
    ['8点一刻', { alarm: '08:15' }],
    ['九点二十', { alarm: '09:20' }],
    ['中午12点', { alarm: '12:00' }],
    ['中午1点', { alarm: '13:00' }],
    ['凌晨1点', { alarm: '01:00' }],
    ['晚上12点', { alarm: '00:00' }],
    ['今晚 8点', { targetDate: TODAY, alarm: '20:00' }],
    ['明早 8点', { targetDate: '2026-12-19', alarm: '08:00' }],
    ['15:30', { alarm: '15:30' }],
    ['每周三 下午三点到四点', { repeat: 'week', every: 1, targetDate: '2026-12-23', alarm: '15:00', endTime: '16:00' }],
    ['每天', { repeat: 'day', every: 1, targetDate: null }],
    ['天天', { repeat: 'day', every: 1 }],
    ['每隔一天', { repeat: 'day', every: 2 }],
    ['每隔三天', { repeat: 'day', every: 4 }],
    ['每两周', { repeat: 'week', every: 2 }],
    ['每隔两周', { repeat: 'week', every: 2 }],
    ['每月15号', { repeat: 'month', targetDate: '2027-01-15' }],
    ['每月20号', { repeat: 'month', targetDate: '2026-12-20' }],
    ['每年', { repeat: 'year', every: 1 }],
    ['周五', { targetDate: TODAY }],
    ['周四', { targetDate: '2026-12-24' }],
    ['这周日', { targetDate: '2026-12-20' }],
    ['下周一', { targetDate: '2026-12-21' }],
    ['下下周三', { targetDate: '2026-12-30' }],
    ['大后天', { targetDate: '2026-12-21' }],
    ['12月25日', { targetDate: '2026-12-25' }],
    ['1月3号', { targetDate: '2027-01-03' }],
    ['20号', { targetDate: '2026-12-20' }],
    ['下个月', { targetDate: '2027-01-01' }],
    ['月底', { targetDate: '2026-12-31' }],
    ['周末', { targetDate: '2026-12-19' }],
    ['at 3pm tomorrow', { targetDate: '2026-12-19', alarm: '15:00' }],
    ['3-4pm', { alarm: '15:00', endTime: '16:00' }],
    ['10am', { alarm: '10:00' }],
    ['12am', { alarm: '00:00' }],
    ['12pm', { alarm: '12:00' }],
    ['noon', { alarm: '12:00' }],
    ['9:30', { alarm: '09:30' }],
    ['tonight at 8', { targetDate: TODAY, alarm: '20:00' }],
    ['every other monday 9:30', { repeat: 'week', every: 2, targetDate: '2026-12-21', alarm: '09:30' }],
    ['every 3 days', { repeat: 'day', every: 3 }],
    ['daily', { repeat: 'day', every: 1 }],
    ['weekly', { repeat: 'week', every: 1 }],
    ['next friday', { targetDate: '2026-12-25' }],
    ['this friday', { targetDate: TODAY }],
    ['by friday', { targetDate: TODAY }],
    ['next week', { targetDate: '2026-12-21' }],
    ['this weekend', { targetDate: '2026-12-19' }],
  ];
  it.each(cases)('%s', (expr, want) => {
    expect(resolveTime(expr, TODAY)).toMatchObject(want);
  });
  it('ignores what it cannot read', () => {
    const none = { targetDate: null, alarm: null, endTime: null, repeat: null, every: null };
    for (const x of ['', null, '一点', 'soon', '25点', '每周一次 hmm'.slice(4)]) expect(resolveTime(x, TODAY)).toEqual(none);
  });
  it('reads Chinese numerals', () => {
    expect([num('十'), num('十二'), num('二十'), num('二十三'), num('两'), num('零'), num('一十二三')]).toEqual([10, 12, 20, 23, 2, null, null]);
  });
});

describe('icon catalog', () => {
  it('is a fixed, well-formed vocabulary', () => {
    expect(ICON_IDS.length).toBe(73);
    expect(new Set(ICON_IDS).size).toBe(ICON_IDS.length);
    expect(ICON_IDS).toContain(FALLBACK_ICON);
    for (const icon of CATALOG.icons) {
      expect(icon.id).toMatch(/^[a-z]+$/);
      expect(icon.emoji.length).toBeGreaterThan(0);
      if (icon.kind !== 'none') expect(isIconId((CATALOG.kinds as Record<string, string>)[icon.kind])).toBe(true);
      for (const kw of [...icon.zh, ...icon.en]) expect(kw.trim()).toBe(kw);
      for (const kw of icon.en) expect(kw).toBe(kw.toLowerCase());
    }
  });
  it('classifies by keyword, English as whole words', () => {
    expect(classifyIcons(['看牙医', 'Call mom', 'recall it', '随便想想', 'Pay rent'])).toEqual(['dentist', 'call', 'default', 'default', 'bill']);
    expect(isIconId('nope')).toBe(false);
    expect(emojiOf('nope')).toBe(emojiOf(FALLBACK_ICON));
    expect(iconOf('')).toBe(FALLBACK_ICON);
  });
  it('finds the word a picture stands in front of', () => {
    const at = (t: string) => { const p = pickOf(t); return `${t.slice(0, p.at)}|${t.slice(p.at)} ${p.icon}`; };
    expect(at('约牙医')).toBe('约|牙医 dentist');
    expect(at('明天去银行换卡')).toBe('明天去|银行换卡 bank');
    expect(at('😀 call Sal')).toBe('😀 |call Sal call');
    expect(at('Zen 的反馈')).toBe('Zen 的|反馈 feedback');
    expect(at('看《跑步圣经》')).toBe('看|《跑步圣经》 run');
    expect(at('随便想想')).toBe('|随便想想 default');
  });
  it('rules stay portable to the Rust regex engine', () => {
    for (const p of [...RULES.time, RULES.hold.wait, RULES.hold.pause]) {
      expect(() => new RegExp(p, 'giu')).not.toThrow();
      expect(p).not.toMatch(/\\d|\(\?[=!<]/);
    }
  });
});

describe('finish', () => {
  it('repairs what a model might get wrong', () => {
    const bad = { bucket: 'urgent', text: '  给 Sarah 发邮件 ', icon: 'unicorn', confidence: 7, source: 'model', timeExpr: null, targetDate: '2026-13-40', alarm: '25:00', repeat: 'hourly', every: 3, hold: 'later', entities: [{ start: 0, end: 4, text: 'nope', label: 'person', source: 'model', score: 0.9, decision: 'ask' }] } as unknown as OrganizedItem;
    const empty = { ...bad, text: '   ' };
    const [it] = finish({ items: [bad, empty], mode: 'model', elapsedMs: 1 }, req('')).items;
    expect(it).toMatchObject({ bucket: 'second', text: '给 Sarah 发邮件', icon: 'mail', confidence: 1, source: 'model', targetDate: null, alarm: null, repeat: null, every: null, hold: null });
    expect(it.entities).toEqual([expect.objectContaining({ text: 'Sarah', start: 2, source: 'user_override' })]);
  });
  it('registry names: longest first, whole Latin words, ignored names skipped', () => {
    const reg: Registry = { people: [{ name: 'Al', aliases: [] }, { name: 'Alice', aliases: ['小艾'] }], ignored: ['Al'] };
    expect(registryEntities('Alice, Albert, Al and 小艾', reg).map((e) => e.text)).toEqual(['Alice', '小艾']);
  });
});

describe('arrange and place', () => {
  const vault = (first: number): Vault => ({ days: { [TODAY]: { date: TODAY, first: Array.from({ length: first }, (_, i) => ({ id: 'f' + i, st: 0, text: 'x', subs: [] })), second: [], notes: '', lang: 'zh', preamble: '', extra: '' } }, people: [], works: [], places: [] });
  it('promotes the first task on a day without priorities', () => {
    expect(arrange(run('跑步，读书'), vault(0), TODAY).map((i) => i.bucket)).toEqual(['first', 'second']);
    expect(arrange(run('跑步，读书'), vault(1), TODAY).map((i) => i.bucket)).toEqual(['second', 'second']);
    expect(arrange(run('明天跑步'), vault(0), TODAY)[0].bucket).toBe('second');
  });
  it(`keeps at most ${FIRST_CAP} open priorities per day`, () => {
    expect(arrange(run('必须跑步，必须读书'), vault(2), TODAY).map((i) => i.bucket)).toEqual(['first', 'second']);
  });
  it('writes mentions, inline time and a plan that reads back', () => {
    const items = run('明天，给丽娜买礼物，每周三下午三点到四点游泳，等王总回复报价，好开心');
    const rows = place(items, TODAY, () => 's1');
    expect(rows).toEqual([
      { kind: 'task', date: '2026-12-19', sec: 'second', text: '给@丽娜买礼物', subs: [] },
      { kind: 'task', date: '2026-12-23', sec: 'second', text: '游泳 15:00–16:00', subs: [], plan: { hold: undefined, repeat: 'week', every: 1, alarm: '15:00', anchor: '2026-12-23', series: 's1', delays: [] } },
      { kind: 'task', date: TODAY, sec: 'second', text: '等王总回复报价', subs: [], plan: expect.objectContaining({ hold: 'wait', every: 1, series: undefined }) },
      { kind: 'note', date: TODAY, text: '好开心' },
    ]);
    const swim = rows[1] as Extract<(typeof rows)[number], { kind: 'task' }>;
    const day = parseDay('', swim.date);
    day.second.push({ id: 'n', st: 0, text: swim.text, subs: [], plan: swim.plan });
    const md = serializeDay(day);
    expect(md).toContain('- [ ] 游泳 15:00–16:00 <!--inkday:plan=|week|1|15:00|2026-12-23|s1|-->');
    expect(parseDay(md, swim.date).second[0]).toMatchObject({ text: '游泳 15:00–16:00', plan: { repeat: 'week', alarm: '15:00', series: 's1' } });
  });
  it('mentions are written once and only for registered people', () => {
    expect(lineOf({ ...run('给丽娜和小王买礼物')[0] })).toBe('给@丽娜和小王买礼物');
    expect(lineOf({ ...run('给@丽娜买礼物')[0] })).toBe('给@丽娜买礼物');
  });
  it('appends notes as one paragraph', () => {
    expect(appendNotes('早上下雨\n', ['好开心', '有点累'])).toBe('早上下雨\n\n好开心\n有点累');
    expect(appendNotes('', ['好开心'])).toBe('好开心');
  });
});
