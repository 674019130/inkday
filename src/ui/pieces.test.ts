import { describe, expect, it } from 'vitest';
import { pair, runs, type Glyph } from './pieces';

/** `s` set on lines of `wide` letters, each 10 across and 20 down. */
const set = (s: string, wide = 99, over: Partial<Glyph> = {}): Glyph[] => [...s].flatMap((ch, i) =>
  ch === ' ' ? [] : [{ ch, x: (i % wide) * 10, y: Math.floor(i / wide) * 20, w: 10, h: 20, size: 14, css: '', color: '', gap: '', mark: '', text: s, at: i, own: true, ...over }]);
const said = (gs: Glyph[]) => gs.map(g => g.ch).join('');

describe('pair', () => {
  it('follows each letter, twice the same one too', () => {
    const list = pair(set('看看牙'), set('看看牙'));
    expect(list.map(p => p.a?.at)).toEqual([0, 1, 2]);
    expect(list.some(p => p.born)).toBe(false);
  });

  it('lets letters that are new come out beside the last one that was there', () => {
    const list = pair(set('给妈妈挑'), set('给我妈妈挑'));
    expect(list.map(p => p.born)).toEqual([false, true, false, false, false]);
    expect(list[1].a?.at).toBe(0);
  });

  it('has nowhere to start from when nothing was written there', () => {
    expect(pair([], set('洗车'))).toMatchObject([{ a: undefined, born: true }, { a: undefined, born: true }]);
  });
});

describe('runs', () => {
  it('carries a line that keeps its shape as one, spaces and all', () => {
    const out = runs(set('buy milk'), set('buy milk').map(g => ({ ...g, y: 40 })));
    expect(out).toHaveLength(1);
    expect(said(out[0].to)).toBe('buymilk');
    expect(out[0].from?.x).toBe(0);
  });

  it('splits where either the old line or the new one broke', () => {
    expect(runs(set('一二三四五六', 4), set('一二三四五六', 3)).map(r => said(r.to))).toEqual(['一二三', '四', '五六']);
  });

  it('follows the thing when the words that lead into it change', () => {
    const lead = set('想做：', 99, { own: false });
    const out = runs(set('洗车'), [...lead, ...set('洗车').map(g => ({ ...g, x: g.x + 30 }))]);
    expect(out.map(r => [said(r.to), !!r.from])).toEqual([['想做：', false], ['洗车', true]]);
  });
});
