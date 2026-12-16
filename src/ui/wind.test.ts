import { describe, expect, it } from 'vitest';
import { WIRE, gust, sagAt, swayAt, wireGive, wirePath, wireY } from './wind';

describe('wind', () => {
  it('keeps the gust within 0–1 over a long stretch', () => {
    for (let t = 0; t < 600; t += 0.37) {
      const g = gust(t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
    }
  });
  it('keeps the swing and lift gentle', () => {
    for (let t = 0; t < 600; t += 0.29) {
      for (let i = 0; i < 3; i++) expect(Math.abs(swayAt(t, i))).toBeLessThan(15);
      expect(sagAt(t)).toBeLessThanOrEqual(0);
      expect(sagAt(t)).toBeGreaterThan(-7.1);
    }
  });
  it('moves a charm with the wire point it hangs from', () => {
    const x = 62, sag = -5;
    const t = x / 100;
    const moved = (1 - t) ** 2 * WIRE[0] + 2 * (1 - t) * t * (WIRE[1] + sag) + t * t * WIRE[2];
    expect(wireY(x) + wireGive(x) * sag).toBeCloseTo(moved, 10);
    expect(wirePath()).toBe('M0 34Q50 74 100 26');
  });
});
