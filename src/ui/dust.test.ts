import { describe, expect, it } from 'vitest';
import { grainsOn } from './dust';
import { GUTTER, scatter } from './Motes';

const line = (w: number, y = 10) => ({ x: 100, y, w });

describe('grainsOn', () => {
  it('lifts nothing when there is no line', () => {
    expect(grainsOn([])).toEqual([]);
    expect(grainsOn([line(0)])).toEqual([]);
  });

  it('keeps a word lively and a paragraph calm', () => {
    expect(grainsOn([line(20)])).toHaveLength(8);
    expect(grainsOn([line(180)])).toHaveLength(20);
    expect(grainsOn([line(4000), line(4000, 40)])).toHaveLength(44);
  });

  it('starts every grain on one of the lines', () => {
    const lines = [line(300, 10), line(120, 50)];
    for (const r of [0, 0.5, 0.999]) {
      for (const g of grainsOn(lines, () => r)) {
        const l = lines.find(k => Math.abs(k.y - g.y) <= 1.5);
        expect(l).toBeDefined();
        expect(g.x).toBeGreaterThanOrEqual(l!.x);
        expect(g.x).toBeLessThanOrEqual(l!.x + l!.w);
      }
    }
  });

  it('follows the pen from left to right on each line', () => {
    const at = grainsOn([line(300)], () => 0.5).map(g => g.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
});

describe('scatter', () => {
  it('is the same every time', () => expect(scatter(16)).toEqual(scatter(16)));

  it('never drifts out of the gutter and over the words', () => {
    for (const m of scatter(16)) {
      for (const x of [m.x, m.x + m.dx]) {
        expect(x).toBeGreaterThanOrEqual(GUTTER[0] - 1);
        expect(x + m.size).toBeLessThanOrEqual(GUTTER[1] + 1);
      }
    }
  });
});
