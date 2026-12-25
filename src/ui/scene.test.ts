import { describe, expect, it } from 'vitest';
import { BLOOM, SWEEP, passDown, passUp, sceneFor, timeAt } from './scene';

describe('sceneFor', () => {
  it('plays night or morning when only the appearance changes', () => {
    expect(sceneFor({ dark: false, pal: 'base' }, { dark: true, pal: 'base' })).toBe('dusk');
    expect(sceneFor({ dark: true, pal: 'storm' }, { dark: false, pal: 'storm' })).toBe('dawn');
  });
  it('plays the weather that arrives', () => {
    expect(sceneFor({ dark: false, pal: 'base' }, { dark: false, pal: 'storm' })).toBe('rain');
    expect(sceneFor({ dark: false, pal: 'summer' }, { dark: false, pal: 'storm' })).toBe('rain');
    expect(sceneFor({ dark: true, pal: 'storm' }, { dark: true, pal: 'summer' })).toBe('summer');
    expect(sceneFor({ dark: false, pal: 'summer' }, { dark: false, pal: 'base' })).toBe('ink');
  });
  it('brings the quiet places in with a bank of mist', () => {
    for (const pal of ['shade', 'lake', 'snow'] as const) expect(sceneFor({ dark: false, pal: 'storm' }, { dark: false, pal })).toBe('mist');
  });
  it('plays nothing when the look is unchanged', () => {
    expect(sceneFor({ dark: true, pal: 'summer' }, { dark: true, pal: 'summer' })).toBeNull();
  });
});

describe('timeAt', () => {
  it('is the identity for a linear curve', () => {
    for (const p of [0, 0.1, 0.5, 0.9, 1]) expect(timeAt([0, 0, 1, 1], p)).toBeCloseTo(p, 4);
  });
  it('rises from 0 to 1 for the reveal curves', () => {
    for (const c of [SWEEP, BLOOM]) {
      let last = -1;
      for (let p = 0; p <= 1.0001; p += 0.05) { const t = timeAt(c, p); expect(t).toBeGreaterThanOrEqual(last); last = t; }
      expect(timeAt(c, 0)).toBe(0);
      expect(timeAt(c, 1)).toBe(1);
    }
  });
  it('times the sweep edge from the top down and from the bottom up', () => {
    expect(passDown(0)).toBeLessThan(passDown(0.5));
    expect(passDown(0.5)).toBeLessThan(passDown(1));
    expect(passUp(1)).toBeLessThan(passUp(0));
    // the middle of the window is crossed at the middle of the eased progress
    expect(passDown(0.5)).toBeCloseTo(timeAt(SWEEP, 0.5), 6);
  });
});
