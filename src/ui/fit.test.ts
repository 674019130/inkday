import { describe, expect, it } from 'vitest';
import { zoomFor } from './fit';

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
