import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { monthDays, readWindows, seenOn, shiftMonth } from './windows';

const year = Array.from({ length: 365 }, (_, i) => addDays('2026-01-01', i));

describe('days that were never noted', () => {
  it('look the same every time', () => {
    expect(year.map(k => seenOn({}, k))).toEqual(year.map(k => seenOn({}, k)));
  });

  it('come in spells of weather, with all three skies about as common', () => {
    const skies = year.map(k => seenOn({}, k)[0]);
    const count = (w: string) => skies.filter(s => s === w).length;
    for (const w of ['rain', 'summer', 'storm']) expect(count(w)).toBeGreaterThan(70);
    const same = skies.filter((s, i) => i && s === skies[i - 1]).length;
    expect(same).toBeGreaterThan(200);
  });

  it('are seen at every hour', () => {
    const nights = year.map(k => seenOn({}, k)[1]);
    expect(nights.filter(n => n < 0.2).length).toBeGreaterThan(50);
    expect(nights.filter(n => n > 0.4).length).toBeGreaterThan(180);
  });
});

it('a noted day keeps its own view', () => {
  expect(seenOn({ '2026-12-23': ['storm', 0.5] }, '2026-12-23')).toEqual(['storm', 0.5]);
});

it('ignores anything stored that is not a view', () => {
  const kept = { '2026-12-23': ['rain', 0.4] };
  expect(readWindows(JSON.stringify({ ...kept, nope: ['rain', 1], '2026-12-22': ['base', 1], '2026-12-21': ['rain', 4], '2026-12-20': 3 }))).toEqual(kept);
  for (const raw of [null, '', '[', '3', 'null']) expect(readWindows(raw)).toEqual({});
});

it('moves by months across years', () => {
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2026-05', -17)).toBe('2024-12');
});

it('lays a month out in weeks from Monday', () => {
  expect(monthDays('2026-12')).toMatchObject({ lead: 1 });
  expect(monthDays('2026-12').days).toHaveLength(31);
  expect(monthDays('2026-02')).toEqual({ lead: 6, days: Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, '0')}`) });
  expect(monthDays('2028-02').days.at(-1)).toBe('2028-02-29');
});
