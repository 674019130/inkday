import { describe, expect, it } from 'vitest';
import { keyOf, lampsOf, lately, momentOf, outlookOf } from './sky';
import type { Task } from '../core/model';

const tasks = (...st: Task['st'][]): Task[] => st.map((s, i) => ({ id: String(i), st: s, text: 'x', subs: [] }));
const day = (first: Task[], second: Task[] = []) => ({ first, second }) as never;

describe('lamps', () => {
  it('lights one stretch for each thing done, from the left', () => {
    expect(lampsOf(tasks(0, 0, 0))).toEqual([0, 0, 0]);
    expect(lampsOf(tasks(0, 2, 0))).toEqual([1, 0, 0]);
    expect(lampsOf(tasks(2, 2, 2))).toEqual([1, 1, 1]);
  });

  it('warms the next lamp while something is in hand, once however many there are', () => {
    expect(lampsOf(tasks(2, 1, 0))).toEqual([1, 0.35, 0]);
    expect(lampsOf(tasks(2, 1, 1))).toEqual([1, 0.35, 0]);
  });

  it('shares the lamps out when there are more things than lamps, and is fully lit only at the end', () => {
    expect(lampsOf(tasks(...Array<2>(5).fill(2), ...Array<0>(5).fill(0)))).toEqual([1, 1, 1, 0, 0, 0]);
    expect(lampsOf(tasks(...Array<2>(2).fill(2), ...Array<0>(6).fill(0)))).toEqual([1, 0.5, 0, 0, 0, 0]);
    expect(lampsOf(tasks(2, 2, 2, 2, 2, 1)).at(-1)).toBeLessThan(1);
    expect(lampsOf(tasks(...Array<2>(9).fill(2)))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('stays dark on an empty day, and leaves out what was carried to another one', () => {
    expect(lampsOf([])).toEqual([]);
    expect(lampsOf([{ st: 0, forwarded: '12-24' }, { st: 2 }])).toEqual([1]);
  });
});

describe('the view', () => {
  it('counts the lesser things only when nothing was marked important', () => {
    expect(outlookOf(day(tasks(0), tasks(2, 2)), 'storm', 1).lit).toEqual([0]);
    expect(outlookOf(day([], tasks(2, 0)), 'storm', 1).lit).toEqual([1, 0]);
  });

  it('clears after rain when everything is done; a storm does not', () => {
    expect(outlookOf(day(tasks(2, 2)), 'rain', 0).clear).toBe(true);
    expect(outlookOf(day(tasks(2, 0)), 'rain', 0).clear).toBe(false);
    expect(outlookOf(day(tasks(2, 2)), 'storm', 0).clear).toBe(false);
    expect(outlookOf(undefined, 'rain', 0).clear).toBe(false);
  });

  it('finds the two moments a time of day lies between', () => {
    expect(momentOf(0)).toEqual([0, 0]);
    expect(momentOf(0.4)).toEqual([1, 0]);
    expect(momentOf(1)).toEqual([2, 1]);
    const [i, f] = momentOf(0.55);
    expect(i).toBe(1);
    expect(f).toBeCloseTo(0.5);
  });

  it('has a different name for every different picture', () => {
    const o = outlookOf(day(tasks(2, 0)), 'rain', 0.5);
    expect(keyOf(o)).toBe(keyOf({ ...o }));
    expect(new Set([keyOf(o), keyOf({ ...o, night: 0.51 }), keyOf({ ...o, lit: [1, 0.35] }), keyOf({ ...o, pal: 'storm' }), keyOf({ ...o, clear: true })]).size).toBe(5);
  });
});

describe('lights that have just come on', () => {
  const look = (...st: Task['st'][]) => outlookOf(day(tasks(...st)), 'rain', 0.5);

  it('are the new ones only', () => {
    expect(lately(look(0, 0, 0), look(2, 0, 0))).toEqual([0]);
    expect(lately(look(2, 0, 0), look(2, 2, 0))).toEqual([1]);
    expect(lately(look(2, 0, 0), look(2, 1, 0))).toEqual([]);
  });

  it('are all of them when the last one comes on', () => {
    expect(lately(look(2, 2, 0), look(2, 2, 2))).toEqual([0, 1, 2]);
  });

  it('are none when something is taken back, when there is more to do, or under another sky', () => {
    expect(lately(look(2, 2, 2), look(2, 2, 0))).toEqual([]);
    expect(lately(look(2, 0), look(2, 0, 0))).toEqual([]);
    expect(lately(look(0, 0), { ...look(2, 0), pal: 'storm' })).toEqual([]);
  });
});
