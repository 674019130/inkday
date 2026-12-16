import { describe, expect, it } from 'vitest';
import { zoomBetween, zoomFor } from './fit';

describe('zoomFor', () => {
  it('keeps the default and medium windows at 1×', () => {
    expect(zoomFor(1200, 800)).toBe(1);
    expect(zoomFor(1440, 900)).toBe(1);
    expect(zoomFor(860, 560)).toBe(1);
  });
  it('reaches 1.2× at full screen on a 16-inch display', () => {
    expect(zoomFor(1728, 1117)).toBe(1.2);
  });
  it('follows the shorter side and never passes 1.2×', () => {
    expect(zoomFor(1728, 1050)).toBe(1.13);
    expect(zoomFor(2560, 800)).toBe(1);
    expect(zoomFor(3840, 2160)).toBe(1.2);
  });
});

describe('zoomBetween', () => {
  it('starts and ends exactly on the two zooms, both ways', () => {
    expect(zoomBetween(1, 1.2, 0)).toBe(1);
    expect(zoomBetween(1, 1.2, 1)).toBe(1.2);
    expect(zoomBetween(1, 1.2, 1.7)).toBe(1.2);
    expect(zoomBetween(1.2, 1, 1)).toBe(1);
  });
  it('eases out and stays between the two', () => {
    const mid = zoomBetween(1, 1.2, 0.5);
    expect(mid).toBeGreaterThan(1.1);
    expect(mid).toBeLessThan(1.2);
    let prev = 1;
    for (let p = 0; p <= 1; p += 0.05) { const v = zoomBetween(1, 1.2, p); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
});
