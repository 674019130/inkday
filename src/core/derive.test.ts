import { describe, expect, it } from 'vitest';
import { loadVault } from './files';
import {
  activeTasks,
  allTasks,
  dayDigest,
  dayProgress,
  findTask,
  heatLevel,
  heatStats,
  heatVal,
  lexicon,
  mentionsOf,
  nextBirthday,
  personOf,
  placeItems,
  projData,
  recentDays,
  formatShopLine,
  openShopGroups,
  shopItems,
  tagLists,
  worksByKind,
} from './derive';
import { emptyDay } from './day';
import { hue } from './files';
import { plainText } from './inline';
import { addDays } from './dates';
import { demoVault, DEMO_HISTORY_DAYS } from '../demo/vault';

const TODAY = '2026-12-14';
const v = loadVault(demoVault(TODAY, 'zh'));
const today = v.days[TODAY];

describe('demo vault', () => {
  it('has the six designed days and a light history', () => {
    for (let n = 0; n < 6; n++) expect(v.days[addDays(TODAY, -n)]).toBeDefined();
    const n = Object.keys(v.days).length;
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(DEMO_HISTORY_DAYS);
    expect(Object.keys(v.days).sort()[0] >= addDays(TODAY, -DEMO_HISTORY_DAYS)).toBe(true);
  });

  it('writes today as designed', () => {
    expect(today.first.map(t => t.text)).toEqual(['发布 Inkday 0.3 #工作', '和 @Leo @Mia 过一遍 Q1 计划 14:00', '跑步 5 公里 #健康 ↩12-13']);
    expect(today.first[0].subs.map(s => s.st)).toEqual([2, 2, 0]);
    expect(today.first[0].subs[2].text).toContain('https://github.com/674019130/inkday');
    expect(today.second.map(t => t.text)).toEqual(['预约牙医 周三', '读《置身事内》20 页', '买咖啡豆 ¥98']);
    expect(today.notes.split('\n\n')).toHaveLength(4);
  });

  it('shifts to any today and is deterministic', () => {
    const a = demoVault('2027-03-01', 'zh');
    expect(a['journal/2027-03-01.md']).toContain('↩02-28');
    expect(demoVault('2027-03-01', 'zh')).toEqual(a);
    const en = loadVault(demoVault(TODAY, 'en'), 'en');
    expect(en.days[TODAY].lang).toBe('en');
    expect(en.days[TODAY].first[0].text).toBe('Ship Inkday 0.3 #work');
  });
});

describe('derive', () => {
  it('computes day progress over top-level tasks', () => {
    expect(allTasks(today)).toHaveLength(6);
    expect(dayProgress(today)).toBeCloseTo((0.5 + 0.5 + 1) / 6);
    expect(dayProgress(undefined)).toBe(0);
  });

  it('finds tasks and sub-tasks by id', () => {
    const sub = today.first[0].subs[1];
    expect(findTask(v, sub.id)).toMatchObject({ task: sub, parent: today.first[0], date: TODAY, sec: 'first', index: 0, subIndex: 1 });
    expect(findTask(v, today.second[2].id)).toMatchObject({ date: TODAY, sec: 'second', index: 2 });
    expect(findTask(v, 'nope')).toBeNull();
  });

  it('lists shopping items from tasks with money', () => {
    const shop = shopItems(v);
    expect(shop).toContainEqual({ id: today.second[2].id, date: TODAY, name: '买咖啡豆', price: 98, st: 2 });
    expect(shop.find(s => s.name === '买跑鞋')).toMatchObject({ price: 699, st: 0, date: addDays(TODAY, -1) });
    expect(shop.every(s => s.price > 0)).toBe(true);
  });

  it('builds a list for every tag in use', () => {
    const tags = tagLists(v);
    const work = tags.find(t => t.name === '工作')!;
    expect(work.h).toBe(hue('工作'));
    expect(work.items.length).toBeGreaterThan(5);
    expect(work.items.at(-1)).toMatchObject({ date: TODAY, plain: '发布 Inkday 0.3', st: 1 });
    expect(tags.map(t => t.name)).toEqual(expect.arrayContaining(['健康', '礼物', '家']));
    for (let i = 1; i < tags.length; i++) expect(tags[i - 1].items.length).toBeGreaterThanOrEqual(tags[i].items.length);
  });

  it('collects project lines, open tasks and people', () => {
    const d = projData(v, 'inkday')!;
    expect(d.last).toBe(TODAY);
    expect(d.open.map(l => l.text)).toContain('发布 Inkday 0.3 #工作');
    expect(d.open.every(l => l.task && l.task.st !== 2)).toBe(true);
    const zen = projData(v, 'zen')!;
    expect(zen.lines[0]).toMatchObject({ date: TODAY, text: '@Mia 说 Zen 的搜索页周五要给 demo，排序得先调好。' });
    expect(zen.people.map(p => p.id)).toEqual(expect.arrayContaining(['mia', 'leo']));
    expect(projData(v, 'missing')).toBeNull();
  });

  it('tracks places from the list and the journal', () => {
    const places = placeItems(v);
    expect(places.find(p => p.name === '西溪湿地')).toMatchObject({ st: 2 });
    expect(places.find(p => p.name === '良渚博物院')).toMatchObject({ st: 0, date: addDays(TODAY, -1) });
    expect(places.at(-1)!.st).toBe(2);
  });

  it('finds people and their mentions', () => {
    expect(personOf(v, '老妈')?.id).toBe('mom');
    expect(personOf(v, 'leo')?.name).toBe('Leo');
    const m = mentionsOf(v, 'leo');
    expect(m[0].date).toBe(TODAY);
    expect(m.map(l => l.date)).toEqual([...m.map(l => l.date)].sort().reverse());
    expect(plainText(m[0].text, lexicon(v))).toContain('Leo');
  });

  it('computes the heat grid and streaks', () => {
    expect(heatVal(v, addDays(TODAY, 1), TODAY)).toBeUndefined();
    expect(heatVal(v, '2000-01-01', TODAY)).toBeNull();
    expect(heatLevel(undefined)).toBe('f');
    expect(heatLevel(null)).toBe(0);
    expect(heatLevel(0.2)).toBe(1);
    expect(heatLevel(1)).toBe(4);
    const s = heatStats(v, TODAY);
    expect(s.streak.length).toBeGreaterThanOrEqual(3);
    expect(s.streak.at(-1)).toBe(TODAY);
    expect(s.best.length).toBeGreaterThanOrEqual(s.streak.length);
    expect(s.all.length).toBeGreaterThan(s.best.length);
    // A blank today does not break yesterday's streak.
    const w = loadVault(demoVault(TODAY, 'zh'));
    delete w.days[TODAY];
    expect(heatStats(w, TODAY).streak.at(-1)).toBe(addDays(TODAY, -1));
  });

  it('lists recent days, birthdays and works', () => {
    expect(recentDays(v, TODAY)).toEqual([1, 2, 3].map(n => addDays(TODAY, -n)));
    expect(nextBirthday('03-21', TODAY)).toEqual({ key: '2027-03-21', days: 97 });
    expect(nextBirthday('12-14', TODAY)).toEqual({ key: TODAY, days: 0 });
    expect(nextBirthday('02-29', '2027-01-01').key).toBe('2027-03-01');
    const w = worksByKind(v);
    expect(w.film.map(x => x.title)).toContain('海街日记');
    expect(w.book.length).toBe(13);
  });

  it('groups duplicate open shopping items and normalizes quick-add lines', () => {
    const groups = openShopGroups([
      { id: 'd4', date: '2026-12-17', name: '买洗衣液', price: 39, st: 0 },
      { id: 'd3', date: '2026-12-16', name: '买洗衣液', price: 39, st: 1 },
      { id: 'd2', date: '2026-12-15', name: '买洗衣液', price: 39, st: 0 },
      { id: 'd1', date: '2026-12-14', name: '买洗衣液', price: 45, st: 0 },
      { id: 'done', date: '2026-12-14', name: '买洗衣液', price: 39, st: 2 },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      name: '买洗衣液',
      price: 39,
      st: 1,
      ids: ['d4', 'd3', 'd2'],
      dates: ['2026-12-17', '2026-12-16', '2026-12-15'],
    });
    expect(groups[1]).toMatchObject({ name: '买洗衣液', price: 45, ids: ['d1'] });
    expect(formatShopLine('买咖啡豆 98', 'zh')).toBe('买咖啡豆 ¥98');
    expect(formatShopLine('AirPods¥1299', 'zh')).toBe('AirPods ¥1299');
    expect(formatShopLine('Coffee beans 18.5', 'en')).toBe('Coffee beans $18.5');
    expect(formatShopLine('USB-C cable $12', 'en')).toBe('USB-C cable $12');
  });

  it('excludes forwarded tasks from activeTasks, dayProgress, dayDigest, heatVal and recentDays', () => {
    const custom = loadVault(demoVault(TODAY, 'zh'));
    const d1 = addDays(TODAY, -1);
    const d2 = addDays(TODAY, -2);
    custom.days[d1] = {
      ...emptyDay(d1, 'zh'),
      first: [
        { id: 'f1', text: '中午去取快递', st: 0, forwarded: TODAY, subs: [] },
        { id: 'f2', text: '整理书架 #家', st: 2, subs: [] },
      ],
      second: [{ id: 's1', text: '买跑鞋 ¥699', st: 1, forwarded: TODAY, subs: [] }],
    };
    custom.days[d2] = {
      ...emptyDay(d2, 'zh'),
      first: [{ id: 'g1', text: '看复仇者联盟', st: 0, forwarded: d1, subs: [] }],
    };
    expect(allTasks(custom.days[d1])).toHaveLength(3);
    expect(activeTasks(custom.days[d1]).map(t => t.id)).toEqual(['f2']);
    expect(dayProgress(custom.days[d1])).toBe(1);
    expect(dayDigest(custom.days[d1], lexicon(custom))).toEqual({
      headline: '整理书架',
      done: 1,
      total: 1,
      progress: 1,
      hasNotes: false,
    });
    // Day whose sole task was carried forward and has no notes is not treated as an unfinished entry.
    expect(heatVal(custom, d2, TODAY)).toBeNull();
    expect(recentDays(custom, TODAY)).not.toContain(d2);
    expect(recentDays(custom, TODAY)[0]).toBe(d1);

    // Notes-only day keeps heat presence with headline from notes and zero task count.
    custom.days[d2].notes = '# 随想\n去西溪湿地散步';
    expect(heatVal(custom, d2, TODAY)).toBe(0);
    expect(dayDigest(custom.days[d2], lexicon(custom))).toEqual({
      headline: '随想',
      done: 0,
      total: 0,
      progress: 0,
      hasNotes: true,
    });
  });
});
