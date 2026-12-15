import { describe, expect, it } from 'vitest';
import { loadVault } from './files';
import {
  allTasks,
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
  shopItems,
  tagLists,
  worksByKind,
} from './derive';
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
});
