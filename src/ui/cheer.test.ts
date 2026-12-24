import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('location', { search: '?lang=zh' });
const { raysAround, streak } = await import('./cheer');

describe('raysAround', () => {
  it('sends a stroke and a dot by turns, all of them away from the mark', () => {
    const rays = raysAround(10, 1);
    expect(rays.map(r => r.dot)).toEqual(rays.map((_, i) => i % 2 === 1));
    for (const r of rays) {
      expect(r.from).toBeGreaterThan(10);
      expect(r.to).toBeGreaterThan(r.from);
    }
  });

  it('gives more light to what mattered more, up to a point', () => {
    const reach = (force: number) => Math.max(...raysAround(10, force, () => 0.5).map(r => r.to));
    expect(raysAround(10, 0)).toHaveLength(10);
    expect(raysAround(10, 2)).toHaveLength(14);
    expect(raysAround(10, 9)).toHaveLength(18);
    expect(reach(0)).toBeLessThan(reach(1));
    expect(reach(1)).toBeLessThan(reach(5));
  });
});

describe('streak', () => {
  it('builds over things done one after another, stops at three and starts again after a pause', () => {
    const at = [0, 900, 2000, 6500, 9000, 9100, 20000, 21000];
    expect(at.map(t => streak(t + 1e6))).toEqual([0, 1, 2, 3, 3, 3, 0, 1]);
  });
});
