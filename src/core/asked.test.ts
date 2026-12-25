import { describe, expect, it } from 'vitest';
import { asked, cuts } from './asked';
import { finish, organizeRules } from './organize';
import type { Registry } from './guess';

const registry = { people: [], ignored: [] } as unknown as Registry;
const hear = (text: string) => {
  const req = { text, today: '2026-12-24', registry, lang: 'zh' as const };
  const items = finish(organizeRules(req), req).items.filter(i => asked(text.slice(...i.sourceSpan!), i));
  const left = cuts(text, items.map(i => i.sourceSpan!)).reduceRight((s, [a, b]) => s.slice(0, a) + s.slice(b), text);
  return { items, said: items.map(i => i.text), left };
};

describe('things to do in a note', () => {
  it('takes what was asked for and leaves every other letter alone', () => {
    const h = hear('今天有点累。明天下午记得给妈妈打电话，再买点牛奶');
    expect(h.said).toEqual(['下午给妈妈打电话', '买点牛奶']);
    expect(h.items[0].targetDate).toBe('2026-12-25');
    expect(h.left).toBe('今天有点累。');
    expect(hear('书看到一半睡着了，记得买牛奶。晚上好冷')).toMatchObject({ said: ['买牛奶'], left: '书看到一半睡着了。晚上好冷' });
    expect(hear('记得买牛奶，给妈妈打电话。书看到一半睡着了')).toMatchObject({ said: ['买牛奶', '给妈妈打电话'], left: '书看到一半睡着了' });
    expect(hear('Long day. Call mom tomorrow at 3pm, buy milk')).toMatchObject({ said: ['Call mom', 'buy milk'], left: 'Long day. ' });
  });
  it.each([
    '晚上下雨，没去跑步，改到明天 07:00。',
    '路过鸟鸣书店，老周说周三会进一批旧书，下次带上笔记去坐一下午。',
    'Leo 推荐了《海街日记》，说适合冬天的周末看。',
    '今天写到很晚，还是有点困。买了咖啡豆，发现少了一包。',
    '要是明天不下雨就好了',
    '今天想明白一件事',
    'Went for a walk, bought bread. Mia said it will snow on Friday.',
  ])('stays quiet: %s', text => expect(hear(text).said).toEqual([]));
  it.each(['周五要交报告', '明天下午三点开会', '周四上午有家长会议', '为了旅行，记得办签证', '约牙医', '还书', '每周三晚上游泳', '得给房东回个电话', 'need to renew passport'])('hears: %s', text => expect(hear(text).said).toHaveLength(1));
});
