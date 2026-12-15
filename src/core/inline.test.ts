import { describe, expect, it } from 'vitest';
import type { Person, Project } from './model';
import { mentions, plainText, tokenize, untokenize, type Lexicon, type Tok } from './inline';
import { newProject } from './files';

const person = (id: string, name: string, aliases: string[] = []): Person => ({ id, name, aliases, tags: [], note: '' });
const zen: Project = { ...newProject('Zen'), aliases: ['禅'] };
const LEX: Lexicon = {
  people: [person('leo', 'Leo', ['李昂']), person('mia', 'Mia'), person('zhou', '老周', ['周叔']), person('mom', '妈妈', ['妈'])],
  projects: [newProject('Inkday'), zen],
  works: [
    { title: '海街日记', kind: 'film', st: 0 },
    { title: '晴天', kind: 'music', st: 2 },
  ],
  places: [{ name: '鸟鸣书店', st: 0 }, { name: 'Xixi Wetland', st: 2 }],
};
const TODAY = '2026-12-14'; // a Monday

const kinds = (s: string, o = {}) => tokenize(s, LEX, o).map(k => k.t);
const only = (s: string, t: Tok['t'], o = {}) => tokenize(s, LEX, o).filter(k => k.t === t);

describe('tokenize', () => {
  it('reads the spec example line', () => {
    expect(tokenize('和 @Leo @Mia 过一遍 Q1 计划 14:00', LEX)).toEqual([
      { t: 'text', v: '和 ' },
      { t: 'who', v: 'Leo', id: 'leo' },
      { t: 'text', v: ' ' },
      { t: 'who', v: 'Mia', id: 'mia' },
      { t: 'text', v: ' 过一遍 Q1 计划 ' },
      { t: 'time', v: '14:00' },
    ]);
  });

  it('reads tags, works, money and carry marks', () => {
    expect(tokenize('跑步 #健康 ↩12-13', LEX).filter(k => k.t !== 'text')).toEqual([
      { t: 'tag', v: '健康' },
      { t: 'carry', v: '12-13' },
    ]);
    expect(only('看《海街日记》和《置身事内》', 'work')).toEqual([
      { t: 'work', v: '海街日记', kind: 'film' },
      { t: 'work', v: '置身事内', kind: 'book' },
    ]);
    expect(only('买咖啡豆 ¥98', 'money')).toEqual([{ t: 'money', v: '¥98', amount: 98 }]);
    expect(only('price ¥1,299.50', 'money')[0]).toMatchObject({ amount: 1299.5 });
  });

  it('matches people by alias, CJK names without a trailing space, and unknown handles', () => {
    expect(only('给@妈妈打电话', 'who')).toEqual([{ t: 'who', v: '妈妈', id: 'mom' }]);
    expect(only('问 @周叔', 'who')).toEqual([{ t: 'who', v: '周叔', id: 'zhou' }]);
    expect(only('@leo hi', 'who')).toEqual([{ t: 'who', v: 'leo', id: 'leo' }]);
    expect(only('@Nobody hi', 'who')).toEqual([{ t: 'who', v: 'Nobody', id: null }]);
  });

  it('matches projects on word boundaries, case-insensitively, and by alias', () => {
    expect(only('修 Zen 搜索', 'proj')).toEqual([{ t: 'proj', v: 'Zen', id: 'zen' }]);
    expect(only('zen search', 'proj')).toHaveLength(1);
    expect(only('Zenith and citizen', 'proj')).toHaveLength(0);
    expect(only('禅的首页', 'proj')).toEqual([{ t: 'proj', v: '禅', id: 'zen' }]);
    expect(only('Inkday看板', 'proj')).toHaveLength(1);
  });

  it('matches listed places only', () => {
    expect(only('路过鸟鸣书店，', 'place')).toEqual([{ t: 'place', v: '鸟鸣书店' }]);
    expect(only('went to Xixi Wetland', 'place')).toHaveLength(1);
    expect(only('路过某家书店', 'place')).toHaveLength(0);
  });

  it('resolves relative dates against today', () => {
    const keys = (s: string) => only(s, 'date', { today: TODAY }).map(k => (k.t === 'date' ? k.key : null));
    expect(keys('周三')).toEqual(['2026-12-16']);
    expect(keys('周一')).toEqual(['2026-12-14']);
    expect(keys('明天 后天 昨天')).toEqual(['2026-12-15', '2026-12-16', '2026-12-13']);
    expect(keys('12/16')).toEqual(['2026-12-16']);
    expect(keys('01/03')).toEqual(['2027-01-03']);
    expect(keys('Wed')).toEqual(['2026-12-16']);
    expect(keys('2027-02-30')).toEqual([]);
    expect(keys('Wednesday tomorrow')).toEqual(['2026-12-16', '2026-12-15']);
  });

  it('reads urls, markdown links and inline styles', () => {
    expect(only('推到 [inkday/inkday](https://github.com/674019130/inkday)', 'link')).toEqual([
      { t: 'link', v: 'inkday/inkday', href: 'https://github.com/674019130/inkday' },
    ]);
    expect(only('see https://example.com/a.', 'url')).toEqual([{ t: 'url', v: 'https://example.com/a', href: 'https://example.com/a' }]);
    expect(kinds('**b** *i* `c`').filter(t => t !== 'text')).toEqual(['bold', 'em', 'code']);
  });

  it('reads $…$ as math only when asked', () => {
    expect(only('$e^{i\\pi}+1=0$', 'math', { math: true })).toEqual([{ t: 'math', v: 'e^{i\\pi}+1=0' }]);
    expect(only('$e^{i\\pi}+1=0$', 'math')).toHaveLength(0);
    expect(only('costs $5 and $6', 'money', { math: true }).map(k => k.v)).toEqual(['$5', '$6']);
  });

  describe('false positives', () => {
    it('ignores e-mail addresses', () => expect(only('mail leo@example.com', 'who')).toHaveLength(0));
    it('ignores # inside urls', () => {
      expect(kinds('https://example.com/page#section')).toEqual(['url']);
      expect(only('see example.com/page#section', 'tag')).toHaveLength(0);
    });
    it('ignores C#, F# and issue numbers', () => {
      expect(only('learn C# and F#', 'tag')).toHaveLength(0);
      expect(only('fix #123', 'tag')).toHaveLength(0);
      expect(only('a&#39;b', 'tag')).toHaveLength(0);
    });
    it('ignores times inside urls and version numbers', () => {
      expect(kinds('http://localhost:5199/a/10:30')).toEqual(['url']);
      expect(only('v1.12:30', 'time')).toHaveLength(0);
      expect(only('build 0.3.0', 'date')).toHaveLength(0);
    });
    it('does not read latex dollars as money in notes', () => {
      expect(only('$x_1 + 2$', 'money', { math: true })).toHaveLength(0);
      expect(only('$2x$', 'math', { math: true })).toHaveLength(1);
    });
    it('does not read weekday-like words inside latin words', () => {
      expect(only('Monsoon and Satisfy', 'date', { today: TODAY })).toHaveLength(0);
      expect(only('一周三次', 'date', { today: TODAY })).toHaveLength(0);
    });
    it('ignores unclosed markers', () => {
      expect(kinds('a * b * c')).toEqual(['text']);
      expect(kinds('《未闭合')).toEqual(['text']);
    });
  });

  it('round-trips every line through untokenize', () => {
    const lines = [
      '和 @Leo @Mia 过一遍 Q1 计划 14:00',
      '跑步 5 公里 #健康 ↩12-13',
      '推到 [inkday/inkday](https://github.com/674019130/inkday)',
      '路过鸟鸣书店，@老周 说周三会进一批旧书，《置身事内》',
      'mail leo@example.com about C# at https://x.com/#a 10:30',
      '**bold** *em* `code` $e^x$ ¥ 98 ￥12',
    ];
    for (const l of lines) {
      expect(untokenize(tokenize(l, LEX))).toBe(l);
      expect(untokenize(tokenize(l, LEX, { math: true, today: TODAY }))).toBe(l);
    }
  });
});

describe('plainText', () => {
  it('drops tags, times, dates, money and carry marks', () => {
    expect(plainText('和 @Leo @Mia 过一遍 Q1 计划 14:00', LEX)).toBe('和 Leo、Mia 过一遍 Q1 计划');
    expect(plainText('跑步 5 公里 #健康 ↩12-13', LEX)).toBe('跑步 5 公里');
    expect(plainText('买咖啡豆 ¥98', LEX)).toBe('买咖啡豆');
    expect(plainText('读《置身事内》20 页', LEX)).toBe('读《置身事内》20 页');
    expect(plainText('Call @Leo @Mia #work tomorrow', LEX)).toBe('Call Leo, Mia');
    expect(plainText('推到 [inkday/inkday](https://github.com/674019130/inkday)', LEX)).toBe('推到 inkday/inkday');
  });
});

describe('mentions', () => {
  it('collects ids and names once each', () => {
    expect(mentions('@Leo 和 @李昂 聊 Zen，买《晴天》¥20 ¥30 #a #a 10:00 鸟鸣书店', LEX)).toEqual({
      people: ['leo'],
      tags: ['a'],
      works: [{ v: '晴天', kind: 'music' }],
      projects: ['zen'],
      places: ['鸟鸣书店'],
      money: 20,
      time: '10:00',
    });
  });
});
