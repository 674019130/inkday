import { describe, expect, it } from 'vitest';
import { DUSK, outside, sunTimes, turns } from './daylight';

const at = (m: number, d: number, hh: number, mm = 0) => new Date(2026, m - 1, d, hh, mm);

describe('daylight', () => {
  it('gives longer days in summer, on whichever side of the world the clock is', () => {
    const winter = sunTimes(at(12, 23, 12)), summer = sunTimes(at(6, 21, 12));
    const long = [winter, summer].map(x => x.set - x.rise);
    expect(Math.min(...long)).toBeGreaterThan(9.5 * 60);
    expect(Math.max(...long)).toBeLessThan(14.5 * 60);
    expect(Math.abs(long[0] - long[1])).toBeGreaterThan(3 * 60);
  });

  it('is day at noon and deep night at midnight all year, under any sky', () => {
    for (let m = 1; m <= 12; m++) for (const early of [0, 35, 70, 100]) {
      expect(outside(at(m, 15, 12, 30), early)).toEqual({ dark: false, night: 0 });
      expect(outside(at(m, 15, 0, 30), early)).toEqual({ dark: true, night: 1 });
    }
  });

  it('only gets darker from noon to midnight and only lighter from there, with no jump except the turn', () => {
    for (const early of [0, 35, 100]) {
      let last = outside(at(12, 23, 12), early);
      for (let k = 1; k <= 1440; k++) {
        const now = outside(new Date(2026, 11, 23, 12, k), early), afternoon = k < 720;
        if (afternoon) expect(now.night).toBeGreaterThanOrEqual(last.night - 1e-9);
        else expect(now.night).toBeLessThanOrEqual(last.night + 1e-9);
        if (now.dark === last.dark) expect(Math.abs(now.night - last.night)).toBeLessThan(0.02);
        else {
          const [light, dark] = [now.night, last.night].sort();
          expect(Math.abs(light - 0.15)).toBeLessThan(0.02);
          expect(Math.abs(dark - DUSK)).toBeLessThan(0.02);
        }
        last = now;
      }
    }
  });

  it('turns dark before sunset under a storm, and at sunset under no sky', () => {
    const d = at(12, 23, 12), { set, rise } = sunTimes(d);
    expect(turns(d)).toEqual({ light: rise, dark: set });
    expect(turns(d, 100).dark).toBe(set - 100);
  });
});
