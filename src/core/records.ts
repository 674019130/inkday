import type { Lexicon } from './inline';
import { tokenize } from './inline';

export const categories = {
  person: ['人物', 'People'],
  work: ['书影', 'Books & film'],
  music: ['音乐', 'Music'],
  game: ['游戏', 'Games'],
  place: ['地点', 'Places'],
  exercise: ['运动', 'Exercise'],
  food: ['饮食', 'Meals'],
  expense: ['支出', 'Spending'],
  refund: ['退款', 'Refunds'],
  repayment: ['还款', 'Repayments'],
  budget: ['预算', 'Budgets'],
  income: ['收入', 'Income'],
  activity: ['活动', 'Activities'],
  time: ['时间', 'Time'],
  organization: ['机构', 'Organizations'],
} as const;
export type Category = keyof typeof categories;
export const states = {
  mentioned: ['提及', 'Mention'],
  want: ['想去', 'Wish'],
  plan: ['计划', 'Planned'],
  visit: ['去过', 'Visited'],
  later: ['想看', 'Watchlist'],
  active: ['进行中', 'Started'],
  finished: ['已完成', 'Finished'],
  paused: ['暂停', 'Paused'],
  recommended: ['推荐', 'Recommended'],
  happened: ['已发生', 'Recorded'],
} as const;
export type Phase = keyof typeof states;
export interface Hint {
  candidates?: string[] | null;
  span: string;
  label: string;
  score: number | null;
  decision: string;
  source: string;
}
export interface Fact {
  kind: Category;
  name: string;
  phase: Phase;
  detail: string;
  via: 'rule' | 'model' | 'personal';
}
export interface Entry extends Fact {
  date: string;
  text: string;
  id: string;
}
export type Memory = {
  aliases: { kind: Category; from: string; to: string }[];
  edits: Record<string, Partial<Fact> | null>;
  muted: Category[];
};
/** Everything found in one line of one day, in the order the lines come. */
export interface Found {
  date: string;
  text: string;
  items: Entry[];
}
export function byLine(rows: Entry[]): Found[] {
  const lines = new Map<string, Found>();
  for (const r of rows) {
    const key = r.date + r.text;
    const line = lines.get(key);
    if (line) line.items.push(r);
    else lines.set(key, { date: r.date, text: r.text, items: [r] });
  }
  return [...lines.values()];
}
export const fresh = (): Memory => ({ aliases: [], edits: {}, muted: [] });
/** Memory saved by an older version may use a category that no longer exists. A row filed there stays hidden
    instead of falling back to the guess the user had already corrected; it can be restored from the page. */
export function adopt(m: Memory): Memory {
  const known = (kind?: string) => !kind || kind in categories;
  return {
    aliases: m.aliases.filter((a) => known(a.kind)),
    edits: Object.fromEntries(Object.entries(m.edits).map(([id, e]) => [id, e && known(e.kind) ? e : null])),
    muted: m.muted.filter(known),
  };
}
const cities =
  '深圳湾 香港 深圳 京都 东京 北京 上海 台北 南山 福田 铜锣湾 西九龙 广州 成都 重庆 西安 杭州 澳门 南京 首尔 新加坡 伦敦 巴黎 大阪 台中 曼谷 香港岛 罗湖 沙田 维多利亚港 尖沙咀 香港公园 北京大学'.split(
    ' ',
  );
const escaped = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const contains = (s: string, n: string) =>
  n && new RegExp((/^\w/.test(n) ? '\\b' : '') + escaped(n) + (/\w$/.test(n) ? '\\b' : ''), 'i').test(s);
export const clean = (text: string) =>
  text.replace(/`[^`]*`|https?:\/\/\S+|\[[^\]]*\]\([^)]+\)|\$\$.*?\$\$/g, ' ').trim();

export function recognize(raw: string, lex: Lexicon, hints: Hint[] = [], pending = false): Fact[] {
  const text = clean(raw);
  const out: Fact[] = [];
  function put(kind: Category, name: string, phase: Phase = 'mentioned', detail = '', via: Fact['via'] = 'rule') {
    name = name.trim();
    if (!name || out.some((x) => x.kind === kind && x.name === name && x.phase === phase && x.detail === detail))
      return;
    out.push({ kind, name, phase, detail, via });
  }
  const named = (s: string) =>
    lex.people.find((p) => [p.name, ...p.aliases].some((n) => n.toLowerCase() === s.toLowerCase()));
  const quiet = (s: string) => !!lex.quiet?.some((n) => n.toLowerCase() === s.toLowerCase());
  for (const token of tokenize(text, lex)) {
    if (token.t === 'who') put('person', named(token.v)?.name ?? token.v);
  }
  for (const p of lex.people) if ([p.name, ...p.aliases].some((n) => contains(text, n))) put('person', p.name);
  const places = [...new Set([...lex.places.map((x) => x.name), ...cities])].sort((a, b) => b.length - a.length);
  // A cancelled plan is still a mention, never a visit or a completed activity.
  const cancelled = /去不成|没去成|取消了|泡汤了|最终没去|作罢|没能成行/.test(text);
  let scheduled = false;
  for (const phrase of text.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').split(/([。！？!?；;，,\n])/)) {
    if (/^[。！？!?；;\n]$/.test(phrase)) {
      scheduled = false;
      continue;
    }
    if (phrase === ',' || phrase === '，') continue;
    const s = phrase.trim().replace(/^(?:\d+[.)、]|[-*+]\s)(?:\s*\[[ xX]\])?\s*/, '');
    if (!s) continue;
    const candidates = hints.filter((h) => s.includes(h.span));
    for (const h of candidates) {
      if (
        h.label === 'person' &&
        (h.score ?? 1) >= 0.97 &&
        !quiet(h.span) &&
        /和|跟|找|约|给|联系|一起|推荐|发来|打电话|见到|请教|说|问|通知|回复|讨论|对齐|发给|with /i.test(s)
      )
        put('person', named(h.span)?.name ?? h.span, 'mentioned', '', 'model');
      if (h.label === 'organization' && /客服|发票|咨询|预约|账单|投诉/.test(s))
        put('organization', h.span, 'mentioned', '', 'model');
    }
    const subject = s.match(
      /^([A-Z][a-z]{1,16}|[老小阿][\u4e00-\u9fff]|[\u4e00-\u9fff](?:老师|姐|哥)|妈妈|爸爸|哥哥|姐姐|妹妹|弟弟)\s*(?=想去|推荐|去了|看完|约我|告诉我|发来|打来|联系我|说要)/,
    );
    if (
      subject &&
      !/^(Cursor|Notion|Apple|Google|Claude|Slack|Zen)$/.test(subject[1]) &&
      !quiet(subject[1])
    )
      put('person', named(subject[1])?.name ?? subject[1]);
    const friend = s.match(
      /(?:和|跟|约了?|给|联系|with )\s*@?([A-Z][a-z]{1,16}(?: [A-Z][a-z]+)?|[老小阿][\u4e00-\u9fff]|[\u4e00-\u9fff](?:老师|姐|哥)|妈妈|爸爸|哥哥|姐姐|妹妹|弟弟)(?=一起|去|在|聊|吃|打|开|讨论|见|跑|发|说|\s|$)/,
    );
    if (
      friend &&
      !/^(?:Cursor|Notion|Apple|Google|Claude|Chatgpt|Slack|Zen)$/.test(friend[1]) &&
      !quiet(friend[1])
    )
      put('person', named(friend[1])?.name ?? friend[1]);
    const safe = s.replace(/《[^》]+》/g, ' ');
    if (
      /(?:有谁|有人|谁在|谁去|多少人|什么好|没吃|不吃|没上课|不在|没到|没看|没能去|没去成|你们|他们|如果|哪天|吗(?:$|\[)|么(?:$|\[)|是否|能不能|要不要|没法|不是我|并未|不曾|未去|不打算|不能去|不准备|从未|放弃了去|不买|没钱|没去|没能|没打算|没有|没看|没读|没买|不想|未曾|取消|不去|没跑|没还|没花|没付|不会去|假如|如果|报价|假设|打算放弃|难道|didn't|did not)/i.test(
        safe,
      )
    )
      continue;
    if (
      cancelled ||
      /怎么能|像.{1,5}一样|吃不上|难以|收拾.{0,4}行李|像是|比喻|网友说|今后|都说|据传|受影响|想念|最适宜|看过.{1,25}的(?:人|朋友|达人)|本来是|每天.{0,10}都会/.test(
        safe,
      )
    )
      continue;
    if (
      /托人|帮人带|带着微博|即将抵达|得知|听说|传闻|杜撰|只是举例|比如说|抽奖|发布会|广告|举行|套票|门票|发票|主办|新闻|小编|活动详情|转发微博|中奖|报名|代表团|【|】|开往|客服热线|地址[:：]|:\/\//.test(
        safe,
      )
    )
      continue;
    const other =
      !!subject ||
      /^(?:朋友|他|她|同事|[A-Z][a-z]+|妈妈|爸爸|小.|老.)\s*(?:昨天|今天|昨晚)?(?:想|去|看|读|跑|买|花|到了|准备|完成|在)/.test(
        s,
      ) ||
      lex.people.some((p) =>
        [p.name, ...p.aliases].some((n) => n && s.startsWith(n) && !s.slice(n.length).trim().startsWith('和我')),
      );
    if (/昨[晚天]|刚才|刚刚|今天|已经|结束了|后来/.test(s)) scheduled = false;
    if (/明天|后天|下周|明早|明晚|明儿|下个月|下月|tomorrow/i.test(s)) scheduled = true;
    const plan =
      pending ||
      scheduled ||
      /^(?:去|前往)[^了过]+$/.test(s) ||
      /约好|面临|明儿|月底去|我要|迟到|一会|马上要|打算|想要|待办|待定|想在|想吃|要吃|要去|期待|将去|即将|希望去|未来要|等下|待会|计划|准备|想去|next week/i.test(
        s,
      );
    const phase = plan ? 'plan' : 'happened';
    const clock = s.match(
      /(?:明天|后天|下周[一二三四五六日天]?|周[一二三四五六日天末]|月底|下个月|明晚|今晚|明早)(?:上午|下午|晚上|早上|中午)?(?:[一二三四五六七八九十\d]+点半?|\d{1,2}:\d{2})?|(?:上午|下午|晚上|早上)[一二三四五六七八九十\d]+点半?|\b(?:[01]?\d|2[0-3]):[0-5]\d\b|\btomorrow\b/i,
    );
    const modelTime = candidates.find((h) => h.label === 'time' && /点|分|周|月|上午|下午|晚上|明早/.test(h.span));
    if (!other && clock) put('time', modelTime?.span.includes(clock[0]) ? modelTime.span : clock[0]);
    else if (!other && /(?:晚上|早上|下午|上午|中午)/.test(s) && /开会|上课|复诊|去|约|跑步/.test(s))
      put('time', s.match(/晚上|早上|下午|上午|中午/)![0]);
    else if (!other && modelTime && /点|分钟|小时/.test(modelTime.span) && !/[跑骑步游]/.test(s))
      put('time', modelTime.span, 'mentioned', '', 'model');
    if (other && !s.includes('推荐')) continue;
    for (const n of places) {
      const i = safe.indexOf(n);
      if (i < 0 || !/(?:去过?|去了|在|到了?|从|抵达|飞往|前往|来到了|游览|visited |in )\s*$/i.test(safe.slice(0, i)))
        continue;
      const before = safe.slice(0, i);
      const after = safe.slice(i + n.length);
      if (
        /(?:影响|涉及|想到|看到|看不|听|吸引|提|联系|买|读|送|寄|生长|出生|定位|快递|期待|提及|发送)到$/.test(before) ||
        /(?:何时|可不可以|网友说|即将|据了解|有望|店名|地方名|抵达时间|转机|预计|电视台|漂移|上任|总部|票价|运费)/.test(
          safe,
        ) ||
        /^(?:小吃|火锅|烤鸭|美食|料理|拉面|菜馆|卫视|台|电视台|频道|大学|银行|日报|航空|公司|饭店|餐厅|快线)/.test(
          after,
        )
      )
        continue;
      // A location next to a verb isn't proof of the diarist's presence.
      // Accept first-person, joint travel, arrival and concrete local activities.
      const subjective = /我(?:们)?(?:刚刚?|已经|今天|昨天|最近|现在|终于|也)?(?:去过?|到了?|在|从|回到|抵达)\s*$/.test(
        before,
      );
      const together = /(?:跟|和)\s*@?[^\s,，。]{1,18}\s*(?:一起)?(?:去过?|去了|在|到了?)\s*$/.test(before);
      const arrival =
        /(?:^|今天|昨天|终于|刚刚?|已经|昨晚|现在|今早|早晨)(?:回到|去了|到达|抵达|到了|去过|来到了|刚从|从)\s*$/.test(
          before,
        );
      const localAction = /^(?:跑了|吃了|吃完|散步|骑行|徒步|打卡|晨跑|跑步|入住|喝了|走了|游泳|回来|玩了)/.test(after);
      if (!plan && !subjective && !together && !arrival && !localAction) continue;
      if (/某人|家人|爸|妈|妹妹|哥哥|他人|公司|年会|举办|召开|安排在/.test(safe) && !subjective && !together) continue;
      put('place', n, /想去|希望去/.test(safe) ? 'want' : plan ? 'plan' : 'visit');
      break;
    }
    const title = s.match(/《([^》]{1,80})》/);
    const work = candidates.find((h) => ['book', 'film', 'music', 'game'].includes(h.label));
    const registered = lex.works
      .filter((w) => w.title && contains(s, w.title))
      .sort((a, b) => b.title.length - a.title.length)[0];
    // A classifier may give an everyday noun a confident genre. Require a catalogue
    // match or explicit medium cue, plus evidence of engagement by the author.
    const mediaCue = /电影|美剧|剧集|小说|读书|专辑|歌曲|游戏|第.{1,3}集|看完|追完|读完|通关|重温/.test(s);
    const consumption =
      /看完|看了|在看|读完|在读|读了|追完|听了|在听|通关|重温|重看|追了|想看|想读|看美剧|看电影|剧集|小说《/.test(s);
    const supported =
      work &&
      !/^(?:[234]D|IMAX|HD|VR|DVD|4K|8K)$/i.test(work.span) &&
      (work.candidates?.length || mediaCue) &&
      (pending || consumption || plan || mediaCue || (work.span.length >= 4 && /^看/.test(s))) &&
      (work.score ?? 0) >= 0.45 &&
      !/^(?:游戏|现在|烟花|星星|推理小说|我们|他们|你们|自己|夕阳|日出|日落|风景|樱花|蝴蝶|少女|初[一二三]|高[一二三]|电影|电视|照片|朋友|孩子|新闻|视频|广告|节目|手机|世界|人生|[A-Za-z]{1,2})$/.test(
        work.span,
      ) &&
      !/看到|看见|只听|玩得|有人在看|听到|看起来/.test(s);
    const name = title?.[1] ?? registered?.title ?? (supported ? work.span : undefined);
    const lead = name ? s.slice(0, s.indexOf(name)).slice(-12) : '';
    const clue = lead.match(/(?:看|读|听|追|通关|重温|玩|推荐|刷|阅读)[^，。]{0,8}$/)?.[0];
    if (
      name &&
      clue &&
      (title || registered || mediaCue || /(?:想看|在看|看了|读了|追了|正在|今晚|看$|读$|听了|玩了)/.test(clue)) &&
      !/^(?:ing|旅游|超级贵|电影|电视|书|球|新闻|视频|比赛|手机|小说)$/i.test(name) &&
      !/^[“”‘’]/.test(name) &&
      !/者|教程|价格|链接/.test(s.slice(s.indexOf(name) + name.length, s.indexOf(name) + name.length + 2))
    ) {
      const kind = /听|专辑/.test(clue) ? 'music' : /玩|通关/.test(clue) ? 'game' : 'work';
      const status: Phase = /推荐/.test(s)
        ? 'recommended'
        : /暂停|弃剧|读不下|看不下/.test(s)
          ? 'paused'
          : plan || /想看|想读|想听|想玩/.test(s)
            ? 'later'
            : /看完|读完|通关|看过|读过|追完/.test(s)
              ? 'finished'
              : 'active';
      put(
        kind,
        name,
        status,
        s.match(/半小时|[一二三四五六七八九十两\d]+(?:集|章|页|分钟|小时)/)?.[0] ?? '',
        !title && work?.span === name ? 'model' : 'rule',
      );
    }
    if (other) continue;
    const sport = safe.match(/跑步|慢跑|晨跑|夜跑|跑了|骑行|骑车|游泳|徒步|散步|瑜伽|健身|\bran\b|\bcycled\b/i);
    const amount = safe.match(
      /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十]+)\s*(?:公里|分钟|千米|小时|km\b|miles?\b|mins?\b)/i,
    );
    if (
      sport &&
      !/欢迎|光临|好像|想要|想去|不是|训练营|比赛|票|项目|课程|你|他|她/.test(safe) &&
      (amount ||
        /^(?:晨跑|夜跑)$|去(?:了)?(?:游泳|健身|散步|跑步)|(?:跑步|游泳|健身|骑行|散步|瑜伽)(?:了|打卡|中|第)|刚(?:刚)?(?:跑步|游泳|健身|散步)|跑步机上/.test(
          safe,
        ) ||
        plan)
    )
      put('exercise', /跑|ran/i.test(sport[0]) ? '跑步' : sport[0], phase, amount?.[0] ?? '');
    const food = safe.match(/火锅|日料|早餐|早饭|午餐|午饭|晚饭|晚餐|夜宵|早茶|下午茶/);
    if (
      food &&
      !/使命|一定要好好吃|友友|来说|时间啦|还是吃|爷爷|孙子|他吃|她吃|如果|季节|每天|吃啥|要过|还没|没吃|不吃|吃什么|该吃|要不要吃|艾特|没赶上|好吃的|好时机|很少|好天气|推荐|时间了|好想|想吃/.test(
        safe,
      ) &&
      /吃|喝|花|付|点了|订了/.test(safe)
    )
      put('food', food[0], phase);
    const received = safe.match(
      /(?:收到|到账|退了)(?:了)?\s*((?:HK\$|US\$|¥|￥|\$)?\s*\d+(?:\.\d{1,2})?\s*(?:元|块|港币|美元)?)\s*(退款|退费|工资|奖金|薪水)/,
    );
    if (received && !plan) put(/^退/.test(received[2]) ? 'refund' : 'income', received[1].trim(), 'happened');
    const purchase = safe.match(
      /买了\s*(?:一|两|1)\s*(?:双|台|件|本|张|个|杯)\s*((?:HK\$|US\$|¥|￥|\$)?\s*\d+(?:\.\d{1,2})?\s*(?:元|块|港币|美元)?)\s*的[^\s]+/,
    );
    if (purchase && !plan && !/花|支付|付款/.test(safe)) put('expense', purchase[1].trim(), 'happened');
    const repayment = safe.match(/(?:还了?|还给|借的)\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块)\s*(?:还)?给/);
    if (repayment && !plan) put('repayment', repayment[1] + '元', 'happened');
    const money = safe.match(
      /(预算|退款|退回|收入|工资到账|报销到账|还给|还款|花了?|支付了?|付了?|买了|spent|paid|refund)\s*(?:是|了)?\s*(HK\$|US\$|¥|￥|\$)?\s*(\d+(?:\.\d{1,2})?)(?![\d.])(?!\s*(?:公里|小时|分钟|天|个|本|件|双|张|次|年|km|%|折|秒|米|万|千))/i,
    );
    if (money && !/需要支付|应付|预计支付|要付|需付|需要付|还得付|应支付/.test(safe)) {
      const kind: Category = /预算/.test(money[1])
        ? 'budget'
        : /退|refund/i.test(money[1])
          ? 'refund'
          : /收入|到账/.test(money[1])
            ? 'income'
            : /还/.test(money[1])
              ? 'repayment'
              : 'expense';
      const rest = safe.slice((money.index ?? 0) + money[0].length).trimStart();
      const unit = rest.match(/^(元|块|港币|美元|港元|人民币)/)?.[0];
      const monetary =
        money[2] ||
        unit ||
        (!rest && /^(花了|支付了|付了|预算|收入|退款|还款|spent|paid|refund)$/i.test(money[1])) ||
        /^(?:买|吃|喝|打车|坐车|给|请客|！|啦|了|啊|吧|呢|\[)/.test(rest);
      if (
        monetary &&
        !received &&
        !repayment &&
        (kind === 'budget' || (!plan && !/想买|可能|预计|大概需要|没付款|没下单/.test(safe)))
      )
        put(
          kind,
          (money[2] ?? '') + money[3] + (money[2] ? '' : (unit ?? '')),
          kind === 'budget' ? 'plan' : 'happened',
          food?.[0] ?? '',
        );
    }
    const action = safe.match(
      /开会|复诊|复查|办理续签|续签|搬家|培训|聚餐|上课|学车|面试|英语课|预约牙医|打疫苗|体检|出差/,
    );
    if (
      action &&
      !/电脑|设备|系统体检|车辆|出差前|体检中心|体检表|体检结果|培训中心|你上课|经培训|聚餐娱乐/.test(safe) &&
      (plan || /今天|刚|我|正在|了|完|中|去|到|参加|在|期间|开始|ing|点|明早|月底|昨|晚上|下午|上午|周/.test(safe))
    )
      put('activity', action[0], phase);
    else {
      const event = candidates.find(
        (h) =>
          !action &&
          h.label === 'activity' &&
          /(?:英语|口语|钢琴|瑜伽|游泳|健身)课|预约|复查|办理|聚餐|复诊/.test(h.span),
      );
      if (event) put('activity', event.span, phase, '', 'model');
    }
  }
  return out;
}
