/* A believable sample vault for the browser demo and tests: about five months of light journaling
   ending on `today`, plus people, works, places and projects. Deterministic for a given `today`. */
import type { Lang, St, Task } from '../core/model';
import { emptyDay, newTask, serializeDay } from '../core/day';
import { addDays, fmtShort } from '../core/dates';
import { dayPath, PLACES_PATH, PROJECTS_PATH, WORKS_PATH } from '../core/files';
import { fnv } from '../core/lines';

/** Bundled avatars, served from public/demo/avatars/ by the memory backend. */
export const DEMO_AVATARS = ['leo.jpg', 'mia.jpg', 'zhou.jpg', 'mom.jpg', 'xiaoyu.jpg', 'ajie.jpg'];

/** How many days back the generated history reaches. */
export const DEMO_HISTORY_DAYS = 150;

type Txt = readonly [zh: string, en: string];
/** [state, text, sub-tasks] */
type T = readonly [St, Txt, (readonly [St, Txt])[]?];
interface DaySpec {
  first: T[];
  second: T[];
  notes?: Txt[];
}

const PEOPLE: Record<Lang, Record<string, string>> = {
  zh: {
    leo: '---\nname: Leo\naliases: [李昂]\norg: Inkday · 设计\nbirthday: 03-21\ntags: [同事]\navatar: avatars/leo.jpg\n---\n喜欢是枝裕和，冬天总推荐电影。\n',
    mia: '---\nname: Mia\naliases: [米娅]\norg: Inkday · 前端\ntags: [同事]\navatar: avatars/mia.jpg\n---\n',
    zhou: '---\nname: 老周\naliases: [周叔, 周建国]\norg: 鸟鸣书店 店主\ntags: [朋友]\navatar: avatars/zhou.jpg\n---\n店里周三进旧书。\n',
    xiaoyu: '---\nname: 小雨\naliases: [林小雨]\norg: 大学同学\ntags: [朋友]\n---\n',
    mom: '---\nname: 妈妈\naliases: [妈, 老妈]\nbirthday: 08-02\ntags: [家人]\navatar: avatars/mom.jpg\n---\n每周日晚上打电话。\n',
  },
  en: {
    leo: '---\nname: Leo\naliases: [Leon]\norg: Inkday · Design\nbirthday: 03-21\ntags: [colleague]\navatar: avatars/leo.jpg\n---\nLoves Kore-eda; recommends a film every winter.\n',
    mia: '---\nname: Mia\norg: Inkday · Frontend\ntags: [colleague]\navatar: avatars/mia.jpg\n---\n',
    zhou: '---\nname: Zhou\naliases: [Old Zhou]\norg: Owner of Birdsong Books\ntags: [friend]\navatar: avatars/zhou.jpg\n---\nGets a box of second-hand books every Wednesday.\n',
    xiaoyu: '---\nname: Xiaoyu\naliases: [Lin Xiaoyu]\norg: University friend\ntags: [friend]\n---\n',
    mom: '---\nname: Mom\naliases: [Mum]\nbirthday: 08-02\ntags: [family]\navatar: avatars/mom.jpg\n---\nCall every Sunday evening.\n',
  },
};

const WORKS: Record<Lang, string> = {
  zh: `## 书
- [/] 置身事内 · 兰小欢
- [/] 设计中的设计 · 原研哉
- [x] 长安的荔枝 · 马伯庸
- [x] 我与地坛 · 史铁生
- [x] 三体 · 刘慈欣
- [x] 活着 · 余华
- [x] 人类简史 · 赫拉利
- [ ] 被讨厌的勇气 · 岸见一郎
- [ ] 原则 · 达利欧
- [ ] 小王子 · 圣埃克苏佩里
- [ ] 万历十五年 · 黄仁宇
- [ ] 刻意练习 · 艾利克森
- [ ] 枪炮、病菌与钢铁 · 戴蒙德

## 影
- [ ] 海街日记 · 是枝裕和 · 2015
- [x] 花样年华 · 王家卫 · 2000
- [x] 千与千寻 · 宫崎骏 · 2001
- [/] 漫长的季节 · 辛爽 · 2023

## 歌
- [x] 晴天 · 周杰伦
- [x] Blue in Green · Miles Davis
- [ ] 夜空中最亮的星 · 逃跑计划

## 游戏
- [/] 塞尔达传说 王国之泪 · 任天堂
- [x] 星露谷物语 · ConcernedApe
`,
  en: `## Books
- [/] Four Thousand Weeks · Oliver Burkeman
- [/] Designing Design · Kenya Hara
- [x] The Lychee Courier · Ma Boyong
- [x] The Temple and I · Shi Tiesheng
- [x] The Three-Body Problem · Liu Cixin
- [x] To Live · Yu Hua
- [x] Sapiens · Yuval Noah Harari
- [ ] The Courage to Be Disliked · Ichiro Kishimi
- [ ] Principles · Ray Dalio
- [ ] The Little Prince · Antoine de Saint-Exupéry
- [ ] 1587, a Year of No Significance · Ray Huang
- [ ] Peak · Anders Ericsson
- [ ] Guns, Germs, and Steel · Jared Diamond

## Films
- [ ] Our Little Sister · Hirokazu Kore-eda · 2015
- [x] In the Mood for Love · Wong Kar-wai · 2000
- [x] Spirited Away · Hayao Miyazaki · 2001
- [/] The Long Season · Xin Shuang · 2023

## Music
- [x] Sunny Day · Jay Chou
- [x] Blue in Green · Miles Davis
- [ ] The Brightest Star in the Night Sky · Escape Plan

## Games
- [/] Zelda: Tears of the Kingdom · Nintendo
- [x] Stardew Valley · ConcernedApe
`,
};

const PLACES: Record<Lang, string> = {
  zh: '- [ ] 良渚博物院\n- [ ] 鸟鸣书店 · 周三进旧书\n- [x] 西溪湿地\n',
  en: "- [ ] Liangzhu Museum\n- [ ] Birdsong Books · second-hand books on Wednesdays\n- [x] Xixi Wetland\n",
};

const PROJECTS: Record<Lang, string> = {
  zh: '- Inkday · 这个 app 本身\n- Zen · 公司的搜索产品 · aliases: 禅\n',
  en: "- Inkday · this app\n- Zen · the company's search product\n",
};

/** The six most recent days, newest first, as in the design prototype. `carry` is yesterday's MM-DD. */
function recent(carry: string): DaySpec[] {
  return [
    {
      first: [
        [1, ['发布 Inkday 0.3 #工作', 'Ship Inkday 0.3 #work'], [
          [2, ['整理 changelog', 'Tidy the changelog']],
          [2, ['打 tag v0.3.0', 'Tag v0.3.0']],
          [0, ['推到 [inkday/inkday](https://github.com/674019130/inkday)', 'Push to [inkday/inkday](https://github.com/674019130/inkday)']],
        ]],
        [0, ['和 @Leo @Mia 过一遍 Q1 计划 14:00', 'Go over the Q1 plan with @Leo @Mia 14:00']],
        [0, [`跑步 5 公里 #健康 ↩${carry}`, `Run 5 km #health ↩${carry}`]],
      ],
      second: [
        [0, ['预约牙医 周三', 'Book the dentist Wed']],
        [1, ['读《置身事内》20 页', 'Read 20 pages of 《Four Thousand Weeks》']],
        [2, ['买咖啡豆 ¥98', 'Buy coffee beans ¥98']],
      ],
      notes: [
        ['晚上下雨，没去跑步，改到明天 07:00。', 'Rain in the evening, so no run. Moved it to tomorrow 07:00.'],
        ['@Leo 推荐了《海街日记》，说适合冬天的周末看。', '@Leo recommended 《Our Little Sister》, a film for a winter weekend.'],
        ['路过鸟鸣书店，@老周 说周三会进一批旧书，下次带上《置身事内》的笔记去坐一下午。', 'Walked past Birdsong Books. @Zhou says a box of old books arrives on Wednesday; I will bring my notes on 《Four Thousand Weeks》 and stay the afternoon.'],
        ['@Mia 说 Zen 的搜索页周五要给 demo，排序得先调好。', '@Mia says the Zen search page needs a demo on Friday, so ranking has to be tuned first.'],
      ],
    },
    {
      first: [
        [2, ['整理书架 #家', 'Sort the bookshelf #home']],
        [2, ['写周报 #工作', 'Write the weekly report #work']],
        [2, ['给 @妈妈 打电话', 'Call @Mom']],
      ],
      second: [
        [0, ['洗车', 'Wash the car']],
        [2, ['听《晴天》', 'Listen to 《Sunny Day》']],
        [0, ['买跑鞋 ¥699', 'Buy running shoes ¥699']],
        [0, ['给 @妈妈 挑一条围巾 #礼物', 'Pick a scarf for @Mom #gift']],
        [0, ['和 @Mia review Zen 首页改版 #工作', 'Review the Zen home page redesign with @Mia #work']],
        [0, ['跑步 5 公里 #健康', 'Run 5 km #health']],
      ],
      notes: [
        ['书架终于清出一层，留给明年想读的。', 'Finally cleared a whole shelf for next year’s reading.'],
        ['想周末去良渚博物院看新展。', 'Want to see the new exhibition at Liangzhu Museum this weekend.'],
      ],
    },
    {
      first: [
        [2, ['修 Inkday 同步冲突的提示 #工作', 'Fix the Inkday sync-conflict prompt #work']],
        [0, ['看《海街日记》', 'Watch 《Our Little Sister》']],
      ],
      second: [
        [2, ['买菜', 'Groceries']],
        [1, ['查 Zen 搜索页为什么慢 #工作', 'Find out why the Zen search page is slow #work']],
        [2, ['拉伸 15 分钟 #健康', 'Stretch for 15 minutes #health']],
      ],
    },
    {
      first: [
        [2, ['Inkday 看板原型 #工作', 'Inkday board prototype #work']],
        [1, ['骑行 20 公里', 'Cycle 20 km']],
      ],
      second: [
        [2, ['订机票', 'Book flights']],
        [2, ['和 @Leo 对齐 Zen 的搜索排序', 'Align with @Leo on Zen search ranking']],
        [0, ['买台灯 ¥259', 'Buy a desk lamp ¥259']],
      ],
    },
    {
      first: [
        [2, ['写 Inkday 同步设计', 'Write the Inkday sync design']],
        [2, ['跑步 3 公里', 'Run 3 km']],
        [0, ['回邮件', 'Answer email']],
      ],
      second: [
        [2, ['取快递', 'Pick up a parcel']],
        [2, ['买猫粮 ¥136', 'Buy cat food ¥136']],
      ],
    },
    {
      first: [
        [2, ['读完《长安的荔枝》', 'Finish 《The Lychee Courier》']],
        [2, ['周会', 'Weekly meeting']],
      ],
      second: [
        [2, ['交水电费', 'Pay the utility bills']],
        [2, ['买 @Leo 的生日礼物 #礼物', 'Buy a birthday present for @Leo #gift']],
      ],
      notes: [['和 @小雨 去了西溪湿地，芦苇都白了。', 'Went to Xixi Wetland with @Xiaoyu. The reeds have turned white.']],
    },
  ];
}

const WORK_POOL: Txt[] = [
  ['Inkday 编辑器的撤销 #工作', 'Undo for the Inkday editor #work'],
  ['和 @Leo 对一下 Zen 的排序 #工作', 'Go over Zen ranking with @Leo #work'],
  ['写 Zen 周报 #工作', 'Write the Zen weekly report #work'],
  ['写 Inkday 的同步说明', 'Write the Inkday sync notes'],
  ['和 @Mia review 首页 #工作', 'Review the home page with @Mia #work'],
  ['Zen 的搜索日志分析 #工作', 'Analyse Zen search logs #work'],
  ['Inkday 热力图 #工作', 'Inkday heat map #work'],
  ['周会', 'Weekly meeting'],
];
const LIFE_POOL: Txt[] = [
  ['跑步 5 公里 #健康', 'Run 5 km #health'],
  ['拉伸 15 分钟 #健康', 'Stretch for 15 minutes #health'],
  ['给 @妈妈 打电话', 'Call @Mom'],
  ['整理房间 #家', 'Tidy the flat #home'],
  ['读《设计中的设计》', 'Read 《Designing Design》'],
  ['听《Blue in Green》', 'Listen to 《Blue in Green》'],
  ['买菜', 'Groceries'],
  ['骑行 20 公里 #健康', 'Cycle 20 km #health'],
  ['玩《塞尔达传说 王国之泪》', 'Play 《Zelda: Tears of the Kingdom》'],
  ['去 @老周 的书店坐坐', 'Visit @Zhou at the bookshop'],
];
const SHOP_POOL: Txt[] = [
  ['买洗衣液 ¥39', 'Buy detergent ¥39'],
  ['买绿植 ¥45', 'Buy a house plant ¥45'],
  ['买书签 ¥12', 'Buy bookmarks ¥12'],
  ['买耳机 ¥399', 'Buy headphones ¥399'],
  ['买猫砂 ¥68', 'Buy cat litter ¥68'],
];
const NOTE_POOL: Txt[] = [
  ['今天很安静，什么都按计划来了。', 'A quiet day; everything went to plan.'],
  ['晚上重看了《千与千寻》。', 'Rewatched 《Spirited Away》 in the evening.'],
  ['@小雨 发来照片，说下次一起去西溪湿地。', '@Xiaoyu sent photos and wants to go to Xixi Wetland again.'],
  ['和 @Leo 吃了顿饭，聊了很多 Inkday 的想法。', 'Dinner with @Leo; lots of Inkday ideas.'],
  ['有点累，早点睡。', 'A bit tired. Early night.'],
];

/** Deterministic pseudo-random sequence for day `n` (days before today). */
function rng(n: number) {
  let i = 0;
  return () => fnv(`inkday-demo-${n}-${i++}`) / 0xffffffff;
}

function generated(n: number): DaySpec | null {
  const r = rng(n);
  if (r() > 0.68) return null;
  const pick = (xs: Txt[]) => xs[Math.floor(r() * xs.length)];
  // Older days are mostly finished; the occasional open task shows up as a lighter heat cell.
  const st = (): St => {
    const x = r();
    return x < 0.78 ? 2 : x < 0.88 ? 1 : 0;
  };
  const unique = (xs: Txt[]) => xs.filter((x, i) => xs.indexOf(x) === i);
  const first = unique(Array.from({ length: 1 + Math.floor(r() * 3) }, () => pick(r() < 0.6 ? WORK_POOL : LIFE_POOL)));
  const second = unique(Array.from({ length: Math.floor(r() * 3) }, () => pick(LIFE_POOL)));
  if (r() < 0.15) second.push(pick(SHOP_POOL));
  return {
    first: first.map(t => [st(), t] as const),
    second: second.filter(t => !first.includes(t)).map(t => [st(), t] as const),
    notes: r() < 0.25 ? [pick(NOTE_POOL)] : [],
  };
}

function dayFile(date: string, spec: DaySpec, lang: Lang): string {
  const li = lang === 'zh' ? 0 : 1;
  const task = ([st, txt, subs]: T): Task => ({ ...newTask(txt[li], st), subs: (subs ?? []).map(([s, x]) => newTask(x[li], s)) });
  const d = emptyDay(date, lang);
  d.first = spec.first.map(task);
  d.second = spec.second.map(task);
  d.notes = (spec.notes ?? []).map(x => x[li]).join('\n\n');
  return serializeDay(d);
}

/** Vault-relative path → content. Avatar images are not included (see DEMO_AVATARS). */
export function demoVault(today: string, lang: Lang = 'zh'): Record<string, string> {
  const files: Record<string, string> = {};
  recent(fmtShort(addDays(today, -1))).forEach((spec, n) => {
    const k = addDays(today, -n);
    files[dayPath(k)] = dayFile(k, spec, lang);
  });
  for (let n = 6; n <= DEMO_HISTORY_DAYS; n++) {
    const spec = generated(n);
    const k = addDays(today, -n);
    if (spec) files[dayPath(k)] = dayFile(k, spec, lang);
  }
  for (const [id, md] of Object.entries(PEOPLE[lang])) files[`people/${id}.md`] = md;
  files[WORKS_PATH] = WORKS[lang];
  files[PLACES_PATH] = PLACES[lang];
  files[PROJECTS_PATH] = PROJECTS[lang];
  return files;
}
