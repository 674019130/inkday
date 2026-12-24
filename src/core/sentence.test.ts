import { describe, expect, it } from 'vitest';
import { tokenize, type Lexicon } from './inline';
import { asEmoji, asHtml, asText, compose, recount, spoken, thingText, withStops, type Thing } from './sentence';
import type { Lang, St } from './model';

const TODAY = '2025-12-22';
const leo = { id: 'leo', name: 'Leo', aliases: [] };
const mia = { id: 'mia', name: 'Mia', aliases: [] };
const mum = { id: 'mum', name: '妈妈', aliases: [] };
const lex = { people: [leo, mia, mum], works: [{ title: '置身事内', kind: 'book' }], places: [] } as unknown as Lexicon;
const say = (s: string, lang: Lang = 'zh') =>
  thingText(tokenize(s, lex, { today: TODAY }), (t) => [leo, mia, mum].find((p) => p.id === t.id)?.name ?? t.v, lang);
const T = (text: string, st: St = 0, top = true, icon?: string): Thing => ({ id: text, text, st, top, icon });
const day = (xs: Thing[], date = TODAY, lang: Lang = 'zh') => asText(compose(xs, date, TODAY, lang));

describe('what one task says', () => {
  it('drops filing labels and moves a trailing time to where it is spoken', () => {
    expect(say('和 @Leo @Mia 过一遍 Q1 计划 14:00 #工作')).toBe('14:00 和 Leo、Mia 过一遍 Q1 计划');
    expect(say('预约牙医 周三')).toBe('周三预约牙医');
    expect(say('预约牙医 周三 14:00')).toBe('周三 14:00 预约牙医');
    expect(say('跑步 5 公里 #健康 ↩12-21')).toBe('跑步 5 公里');
    expect(say('买咖啡豆 ¥98')).toBe('买咖啡豆');
    expect(say('读《置身事内》20 页。')).toBe('读《置身事内》20 页');
  });
  it('closes the spaces an @name needed, and only those', () => {
    expect(say('给 @妈妈 打电话')).toBe('给妈妈打电话');
    expect(say('和 @Leo 吃饭')).toBe('和 Leo 吃饭');
    expect(say('和 @妈妈 @Leo 吃饭')).toBe('和妈妈、Leo 吃饭');
    expect(say('洗车 买菜')).toBe('洗车 买菜');
  });
  it('leaves a time alone when it is part of the words', () => {
    expect(say('做到周三')).toBe('做到周三');
    expect(say('14:00 开会')).toBe('14:00 开会');
    expect(say('周三')).toBe('周三');
  });
  it('speaks times in English', () => {
    expect(say('Call mom 14:00', 'en')).toBe('Call mom at 14:00');
    expect(say('Dentist Wed', 'en')).toBe('Dentist on Wed');
    expect(say('Ship it by Friday', 'en')).toBe('Ship it by Friday');
    expect(say('Ship it tomorrow', 'en')).toBe('Ship it tomorrow');
    expect(say('Read 《Dune》', 'en')).toBe('Read “Dune”');
    expect(say('Read 《置身事内》', 'en')).toBe('Read 《置身事内》');
  });
});

describe('pauses the writer left out', () => {
  const read = (text: string, stops: Array<[string, string]>, pic = '') => {
    const x = withStops(text, stops.map(([word, mark]) => ({ at: text.indexOf(word), mark })), text.indexOf(pic));
    return pic ? `${x.text.slice(0, x.at)}|${x.text.slice(x.at)}` : x.text;
  };
  it('puts a mark in place of the space, or between two words that ran together', () => {
    expect(read('订机票 酒店', [['酒店', '、']])).toBe('订机票、酒店');
    expect(read('竞品调研先看三家', [['先', '，']])).toBe('竞品调研，先看三家');
    expect(read('fix login bug check safari too', [['check', ', ']])).toBe('fix login bug, check safari too');
    expect(read('看看 模型', [['模型', '']])).toBe('看看模型');
    expect(read('跑步 5 公里', [])).toBe('跑步 5 公里');
  });
  it('keeps the picture in front of its word', () => {
    expect(read('报销打车费 发票贴好', [['发票', '，']], '打车')).toBe('报销|打车费，发票贴好');
    expect(read('报销打车费 发票贴好', [['发票', '，']], '发票')).toBe('报销打车费，|发票贴好');
    expect(read('去超市 葱姜蒜 洗洁精', [['葱', '：'], ['洗', '、']], '洗洁精')).toBe('去超市：葱姜蒜、|洗洁精');
  });
});

describe('a day in one sentence', () => {
  it('grows as things are added and always ends once', () => {
    expect(day([])).toBe('');
    expect(day([T('写周报')])).toBe('今天想做：写周报。');
    expect(day([T('写周报'), T('发布 Inkday 0.3', 1)])).toBe('今天想做：写周报、发布 Inkday 0.3（进行中）。');
    expect(day([T('写周报'), T('预约牙医', 0, false)])).toBe('今天想做：写周报；别忘了预约牙医。');
    expect(day([T('写周报'), T('预约牙医', 0, false), T('买 PS5', 2, false)])).toBe('今天想做：写周报；别忘了预约牙医；买 PS5 已经做完。');
    expect(day([T('预约牙医', 0, false)])).toBe('今天别忘了预约牙医。');
  });
  it('clears when all is done', () => {
    expect(day([T('写周报', 2)])).toBe('今天把写周报做完了，放晴了。');
    expect(day([T('写周报', 2), T('跑步 5 公里', 2, false)])).toBe('今天把写周报、跑步 5 公里都做完了，放晴了。');
  });
  it('looks back and ahead', () => {
    expect(day([T('洗车'), T('整理书架', 2)], '2025-12-21')).toBe('昨天把整理书架做完了，没顾上洗车。');
    expect(day([T('洗车', 1)], '2025-12-19')).toBe('12月19日没顾上洗车。');
    expect(day([T('洗车')], '2025-12-23')).toBe('明天想做：洗车。');
  });
  it('widens the separator when a thing carries its own comma', () => {
    expect(day([T('和 Leo、Mia 开会'), T('跑步')])).toBe('今天想做：和 Leo、Mia 开会，跑步。');
  });
  it('gives each thing a line when they are long or carry commas', () => {
    expect(day([T('买菜，做饭'), T('跑步'), T('洗车', 0, false)])).toBe('今天想做：\n买菜，做饭；\n跑步。\n别忘了：\n洗车。');
    expect(day([T('买菜，做饭', 2), T('跑步', 1)])).toBe('今天想做：\n跑步（进行中）。\n已经做完：\n买菜，做饭。');
    expect(day([T('买菜，做饭', 2), T('跑步', 2)])).toBe('今天做完了：\n买菜，做饭；\n跑步。\n放晴了。');
    expect(day([T('买菜，做饭', 2), T('跑步', 1)], '2025-12-21')).toBe('昨天做完了：\n买菜，做饭。\n没顾上：\n跑步。');
    expect(day([T('Reimbursement, two parts'), T('Run')], TODAY, 'en')).toBe('Today. To do:\nReimbursement, two parts;\nRun.');
    expect(day([T('买菜，做饭')])).toBe('今天想做：买菜，做饭。');
  });
  it('speaks the language of the things around them', () => {
    expect(spoken(['寄快递，分两批', 'Martha 的 packaging 需求'], 'en')).toBe('zh');
    expect(spoken(['Ship 0.3', '买菜'], 'en')).toBe('en');
    expect(spoken(['Ship 0.3'], 'zh')).toBe('zh');
  });
  it('reads naturally in English', () => {
    expect(day([T('Ship 0.3', 1), T('Write the report'), T('Dentist', 0, false), T('Buy beans', 2)], TODAY, 'en')).toBe(
      'On today’s list: Ship 0.3 (in progress) and Write the report; don’t forget Dentist; Buy beans is done.',
    );
    expect(day([T('A', 2), T('B', 2), T('C', 2)], '2025-12-21', 'en')).toBe('Yesterday I finished A, B, and C, and it cleared.');
    expect(day([T('A')], '2025-12-25', 'en')).toBe('On the list for Dec 25: A.');
  });
});

describe('a day told once it is on paper', () => {
  const told = (xs: Thing[], date: string, lang: Lang = 'zh') => recount(xs, date, TODAY, lang).map((l) => asText(l));
  const xs = [T('写周报', 2), T('跑步', 1), T('买菜', 2), T('洗车')];

  it('says what got done, then what did not', () => {
    expect(told(xs, '2025-12-20')).toEqual(['写周报、买菜。没顾上跑步、洗车。']);
    expect(told([T('Run', 2), T('Groceries', 2)], '2025-12-20', 'en')).toEqual(['Run and Groceries.']);
    expect(told([T('Run')], '2025-12-20', 'en')).toEqual(['Didn’t get to Run.']);
  });
  it('leaves today and later open', () => {
    expect(told(xs, TODAY)).toEqual(['写周报、买菜。还想做跑步（进行中）、洗车。']);
    expect(told([T('洗车')], '2025-12-25')).toEqual(['想做洗车。']);
  });
  it('gives long things a line each', () => {
    const long = 'Go through the whole archive, box by box';
    expect(told([T(long, 2), T('Run')], '2025-12-20', 'en')).toEqual([long, 'Didn’t get to:', 'Run']);
  });
  it('says nothing of nothing', () => expect(told([T('')], TODAY)).toEqual([]));
});

describe('two ways out', () => {
  const xs = [T('发布 <Inkday>', 1), T('预约牙医', 0, false), T('买咖啡豆', 2, false)];
  it('formats', () => {
    expect(asHtml(compose(xs, TODAY, TODAY, 'zh'))).toBe(
      '<p>今天想做：<b>发布 &lt;Inkday&gt;</b>（进行中）；别忘了预约牙医；<s>买咖啡豆</s>已经做完。</p>',
    );
  });
  it('puts a picture in front of the word it shows', () => {
    const at = (text: string, i: number, st: St = 0): Thing => ({ ...T(text, st), at: i });
    expect(asEmoji(compose([at('约牙医', 1), at('call Sam', 0)], TODAY, TODAY, 'zh'), () => '📌')).toBe('☁️ 今天想做：约 📌 牙医、📌 call Sam。');
    expect(asEmoji(compose([at('Martha 的 packaging 需求', 9), at('约牙医', 1, 2)], TODAY, TODAY, 'zh'), () => '📌')).toBe('🌤️ 今天想做：Martha 的 📌 packaging 需求；✅ 约牙医已经做完。');
  });
  it('puts a picture before everything', () => {
    expect(asEmoji(compose(xs, TODAY, TODAY, 'zh'), () => '📌')).toBe('🌤️ 今天想做：📌 发布 <Inkday>（进行中）；别忘了 📌 预约牙医；✅ 买咖啡豆已经做完。');
    expect(asEmoji(compose([T('跑步', 2)], TODAY, TODAY, 'zh'), () => '👟')).toBe('☀️ 今天把 👟 跑步做完了，放晴了。');
    expect(asEmoji([], () => '📌')).toBe('');
  });
});
