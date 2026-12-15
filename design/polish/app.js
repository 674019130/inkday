/* Inkday · polish prototype — state-driven, no framework */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const P = new URLSearchParams(location.search);
const root = document.documentElement;
if (P.get('t') === 'dark') root.dataset.theme = 'dark';
if (P.has('still')) root.dataset.still = '';
const win = $('#win');
const wait = ms => new Promise(r => setTimeout(r, ms));
const LOAD = Date.now();

/* ---------- dates ---------- */
const TODAY = '2026-12-14';
const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const K = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return K(d); };
const WD = '日一二三四五六';
const md = s => { const d = D(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const mdShort = s => { const d = D(s); return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')}`; };
const wd = s => '周' + WD[D(s).getDay()];
const dnum = s => D(s).getDate();

/* ---------- inline tokens ---------- */
const KINDS = {
  book: { h: 70, icon: 'mgc_book_2', list: '书单' },
  film: { h: 350, icon: 'mgc_clapperboard', list: '影单' },
  music: { h: 295, icon: 'mgc_disc', list: '歌单' },
  shop: { h: 175, icon: 'mgc_shopping_bag_1', list: '购物' },
  place: { h: 160, icon: 'mgc_location', list: '想去' },
};
const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
/* A project is just a name the journal keeps repeating; its page is derived from the lines that say it. */
const PROJECTS = [
  { id: 'inkday', name: 'Inkday', h: 250, note: '这个 app 本身' },
  { id: 'zen', name: 'Zen', h: 160, note: '公司的搜索产品' },
];
const projOf = n => PROJECTS.find(p => p.id === n || p.name.toLowerCase() === String(n).toLowerCase());
const T = {
  proj: n => { const p = projOf(n); return `<a class="tok proj" data-act="proj" data-proj="${p.id}" style="--h:${p.h}"><b class="pj">${[...p.name][0]}</b>${p.name}</a>`; },
  tag: (n, h = hue(n)) => `<a class="tok tag" style="--h:${h}"><b>#</b>${n}</a>`,
  who: ns => `<a class="tok who${ns.length > 1 ? ' duo' : ''}" data-act="who" data-p="${ns[0]}">${ns.map(n => `<i class="av" data-p="${n}"></i>`).join('')}${ns.join('、')}</a>`,
  time: (t, hot) => `<span class="tok time${hot ? ' hot' : ''}"><i class="mgc_time_line"></i>${t}</span>`,
  date: t => `<span class="tok date"><i class="mgc_calendar_line"></i>${t}</span>`,
  work: (n, k) => `<a class="tok work" data-act="work" data-kind="${k}" style="--h:${KINDS[k].h}">${k === 'book' || k === 'film' || k === 'music' ? `<span class="qm">《</span>${n}<span class="qm">》</span>` : `<i class="${KINDS[k].icon}_fill"></i>${n}`}</a>`,
  link: n => `<a class="tok link"><i class="mgc_github_fill"></i>${n}</a>`,
  count: (a, b) => `<span class="tok count"><b class="pie" style="--p:${a / b}"></b>${a}/${b}</span>`,
  money: m => `<span class="tok money">${m}</span>`,
  carry: d => `<span class="tok carry" data-tip="从${d}顺延"><i class="mgc_corner_down_left_line"></i>${d}</span>`,
  live: () => `<span class="tok live"><i class="pulse"></i><span data-live>00:42:10</span></span>`,
};

/* ---------- data ---------- */
let uid = 0;
const mk = (st, text, plain, o = {}) => ({ id: 't' + (++uid), st, text, plain: plain ?? text, ...o });
const days = {
  [TODAY]: {
    first: [
      mk(1, `发布 ${T.proj('Inkday')} 0.3 ${T.tag('工作', 250)} ${T.live()}`, '发布 Inkday 0.3', {
        timer: 2530,
        subs: [mk(2, '整理 changelog'), mk(2, '打 tag v0.3.0'), mk(0, `推到 ${T.link('inkday/inkday')}`, '推到 inkday/inkday')],
      }),
      mk(0, `和 ${T.who(['Leo', 'Mia'])} 过一遍 Q1 计划 ${T.time('14:00', true)}`, '和 Leo、Mia 过一遍 Q1 计划'),
      mk(0, `跑步 5 公里 ${T.tag('健康', 150)} ${T.carry('周日')}`, '跑步 5 公里'),
    ],
    second: [
      mk(0, `预约牙医 ${T.date('周三 12/16')}`, '预约牙医'),
      mk(1, `读 ${T.work('置身事内', 'book')} 20 页 ${T.count(12, 20)}`, '读《置身事内》20 页', { p: 0.6 }),
      mk(2, `买 ${T.work('咖啡豆', 'shop')} ${T.money('¥98')}`, '买咖啡豆'),
    ],
    notes: [
      `晚上下雨，没去跑步，改到 ${T.date('明天')} ${T.time('07:00')}。`,
      `${T.who(['Leo'])} 推荐了 ${T.work('海街日记', 'film')}，说适合冬天的周末看。`,
      `路过 ${T.work('鸟鸣书店', 'place')}，${T.who(['老周'])} 说周三会进一批旧书，下次带上 ${T.work('置身事内', 'book')} 的笔记去坐一下午。`,
      `${T.who(['Mia'])} 说 ${T.proj('Zen')} 的搜索页周五要给 demo，排序得先调好。`,
    ],
  },
  '2026-12-13': {
    first: [mk(2, `整理书架 ${T.tag('家', 30)}`, '整理书架'), mk(2, `写周报 ${T.tag('工作', 250)}`, '写周报'), mk(2, `给 ${T.who(['妈妈'])} 打电话`, '给妈妈打电话')],
    second: [mk(0, '洗车'), mk(2, `听 ${T.work('晴天', 'music')}`, '听《晴天》'), mk(0, `买 ${T.work('跑鞋', 'shop')} ${T.money('¥699')}`, '买跑鞋'), mk(0, `给 ${T.who(['妈妈'])} 挑一条围巾 ${T.tag('礼物', 0)}`, '给妈妈挑一条围巾'), mk(0, `和 ${T.who(['Mia'])} review ${T.proj('Zen')} 首页改版 ${T.tag('工作', 250)}`, '和 Mia review Zen 首页改版')],
    notes: ['书架终于清出一层，留给明年想读的。', `想周末去 ${T.work('良渚博物院', 'place')} 看新展。`],
  },
  '2026-12-12': {
    first: [mk(2, `修 ${T.proj('Inkday')} 同步冲突的提示 ${T.tag('工作', 250)}`, '修 Inkday 同步冲突的提示'), mk(0, `看 ${T.work('海街日记', 'film')}`, '看《海街日记》')],
    second: [mk(2, '买菜'), mk(1, `查 ${T.proj('Zen')} 搜索页为什么慢 ${T.tag('工作', 250)}`, '查 Zen 搜索页为什么慢'), mk(2, `拉伸 15 分钟 ${T.tag('健康', 150)}`, '拉伸 15 分钟')],
    notes: [],
  },
  '2026-12-11': {
    first: [mk(2, `${T.proj('Inkday')} 看板原型 ${T.tag('工作', 250)}`, 'Inkday 看板原型'), mk(1, '骑行 20 公里', null, { p: 0.5 })],
    second: [mk(2, '订机票'), mk(2, `和 ${T.who(['Leo'])} 对齐 ${T.proj('Zen')} 的搜索排序`, '和 Leo 对齐 Zen 的搜索排序'), mk(0, `买 ${T.work('台灯', 'shop')} ${T.money('¥259')}`, '买台灯')],
    notes: [],
  },
  '2026-12-10': {
    first: [mk(2, `写 ${T.proj('Inkday')} 同步设计`, '写 Inkday 同步设计'), mk(2, '跑步 3 公里'), mk(0, '回邮件')],
    second: [mk(2, '取快递'), mk(2, `买 ${T.work('猫粮', 'shop')} ${T.money('¥136')}`, '买猫粮')],
    notes: [],
  },
  '2026-12-09': {
    first: [mk(2, '读完 《长安的荔枝》'), mk(2, '周会')],
    second: [mk(2, '交水电费'), mk(2, `买 ${T.who(['Leo'])} 的生日礼物 ${T.tag('礼物', 0)}`, '买 Leo 的生日礼物')],
    notes: [`和 ${T.who(['小雨'])} 去了 ${T.work('西溪湿地', 'place')}，芦苇都白了。`],
  },
};
const PEOPLE_SEED = [
  { "id": "leo", "name": "Leo", "aliases": ["李昂"], "py": ["liang"], "avatar": "data/avatars/leo.jpg", "org": "Inkday · 设计", "birthday": "03-21", "tags": ["同事"], "note": "喜欢是枝裕和，冬天总推荐电影。" },
  { "id": "mia", "name": "Mia", "aliases": ["米娅"], "py": ["miya"], "avatar": "data/avatars/mia.jpg", "org": "Inkday · 前端", "tags": ["同事"], "note": "" },
  { "id": "zhou", "name": "老周", "aliases": ["周叔", "周建国"], "py": ["laozhou","lz","zhoushu","zhoujianguo"], "avatar": "data/avatars/zhou.jpg", "org": "鸟鸣书店 店主", "tags": ["朋友"], "note": "店里周三进旧书。" },
  { "id": "xiaoyu", "name": "小雨", "aliases": ["林小雨"], "py": ["xiaoyu","xy","linxiaoyu","lxy"], "avatar": null, "org": "大学同学", "tags": ["朋友"], "note": "" },
  { "id": "mom", "name": "妈妈", "aliases": ["妈", "老妈"], "py": ["mama","mm","laoma"], "avatar": "data/avatars/mom.jpg", "org": "", "birthday": "08-02", "tags": ["家人"], "note": "每周日晚上打电话。" }
];
const STRIP = Array.from({ length: 7 }, (_, i) => addDays(TODAY, i - 5));
const RECENT = ['2026-12-13', '2026-12-12', '2026-12-11'];
const dayOf = k => days[k] || (days[k] = { first: [], second: [], notes: [] });
const allTasks = k => { const d = days[k]; return d ? [...d.first, ...d.second] : []; };
const dayProgress = k => {
  const ts = allTasks(k);
  if (!ts.length) return 0;
  return ts.reduce((a, t) => a + (t.st === 2 ? 1 : t.st === 1 ? 0.5 : 0), 0) / ts.length;
};
const findTask = id => {
  for (const k in days) for (const sec of ['first', 'second']) {
    const list = days[k][sec];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.id === id) return { t, k, sec, list, i };
      for (const s of t.subs || []) if (s.id === id) return { t: s, parent: t, k, sec, list, i };
    }
  }
  return null;
};

const BOOKS = [
  { t: '置身事内', a: '兰小欢', st: 1, p: 0.62, h: 70, from: TODAY },
  { t: '设计中的设计', a: '原研哉', st: 1, p: 0.3, h: 200, from: '2026-12-02' },
  { t: '长安的荔枝', a: '马伯庸', st: 2, h: 20, from: '2026-12-09' },
  { t: '我与地坛', a: '史铁生', st: 2, h: 140, from: '2026-11-21' },
  { t: '三体', a: '刘慈欣', st: 2, h: 250, from: '2026-10-30' },
  { t: '活着', a: '余华', st: 2, h: 45, from: '2026-10-11' },
  { t: '人类简史', a: '赫拉利', st: 2, h: 100, from: '2026-09-17' },
  { t: '被讨厌的勇气', a: '岸见一郎', st: 0, h: 320, from: '2026-12-05' },
  { t: '原则', a: '达利欧', st: 0, h: 225, from: '2026-11-28' },
  { t: '小王子', a: '圣埃克苏佩里', st: 0, h: 190, from: '2026-11-14' },
  { t: '万历十五年', a: '黄仁宇', st: 0, h: 15, from: '2026-11-02' },
  { t: '刻意练习', a: '艾利克森', st: 0, h: 165, from: '2026-10-20' },
  { t: '枪炮、病菌与钢铁', a: '戴蒙德', st: 0, h: 85, from: '2026-10-02' },
];

/* Built-in lists exist only where a kind has behaviour a #tag can't give (covers, ¥ totals, places).
   Everything else is a #tag, and every tag in use is a list. All of it is derived from journal lines. */
const WORKS = {
  book: { name: '书', items: BOOKS },
  film: { name: '影', items: [{ t: '海街日记', a: '是枝裕和 · 2015', h: 350, st: 0 }, { t: '花样年华', a: '王家卫 · 2000', h: 200, st: 2 }, { t: '千与千寻', a: '宫崎骏 · 2001', h: 30, st: 2 }, { t: '漫长的季节', a: '辛爽 · 2023', h: 160, st: 1 }] },
  music: { name: '歌', items: [{ t: '晴天', a: '周杰伦', st: 2 }, { t: 'Blue in Green', a: 'Miles Davis', st: 2 }, { t: '夜空中最亮的星', a: '逃跑计划', st: 0 }] },
  game: { name: '游戏', items: [{ t: '塞尔达传说 王国之泪', a: '任天堂', h: 120, st: 1 }, { t: '星露谷物语', a: 'ConcernedApe', h: 95, st: 2 }] },
};
const worksCount = () => Object.values(WORKS).reduce((a, w) => a + w.items.length, 0);
function derive() {
  const shop = [], place = new Map(), tags = new Map();
  for (const k of Object.keys(days).sort()) {
    const d = days[k];
    const lines = [...allTasks(k).map(t => ({ html: t.text, st: t.st, id: t.id, plain: t.plain })), ...d.notes.map(n => ({ html: n, st: /去了|去过|逛了|打卡了/.test(n) ? 2 : null }))];
    for (const L of lines) {
      for (const [, kind, name] of L.html.matchAll(/data-kind="(\w+)"[^>]*>(?:<span class="qm">《<\/span>|<i[^>]*><\/i>)([^<]+)/g)) {
        if (kind === 'shop' && L.id) {
          const m = L.html.match(/tok money">¥(\d+)/);
          shop.push({ name, price: m ? +m[1] : 0, st: L.st, id: L.id, k });
        }
        if (kind === 'place') {
          const was = place.get(name);
          place.set(name, { name, k: was?.k || k, st: L.st === 2 ? 2 : was?.st || 0, id: L.id || was?.id });
        }
      }
      for (const [, n] of L.html.matchAll(/tok tag"[^>]*><b>#<\/b>([^<]+)/g)) {
        const xs = tags.get(n) || [];
        xs.push({ k, plain: L.plain || L.html.replace(/<[^>]+>/g, ''), st: L.st, h: hue(n) });
        tags.set(n, xs);
      }
    }
  }
  const tagList = [...tags].map(([n, xs]) => ({ n, xs, h: TAG_H[n] ?? hue(n) })).sort((a, b) => b.xs.length - a.xs.length);
  const places = [...place.values()].sort((a, b) => (a.st === 2) - (b.st === 2) || b.k.localeCompare(a.k));
  return { shop, place: places, tags: tagList };
}
const TAG_H = { 工作: 250, 健康: 150, 家: 30, 礼物: 0 };
/* ---------- git ---------- */
const S = {
  state: 'synced', online: true, mode: 0, changes: [], conflict: null,
  remote: 'github.com/xc/inkday-notes', branch: 'main',
};
const ago = m => LOAD - m * 60000;
const commits = [
  { h: 'a3f9c1', msg: '日记 12-14 · 新增 6 项', at: ago(3), dev: 'mac', day: TODAY,
    files: [{ p: 'journal/2026-12-14.md', a: 6, d: 0 }],
    diff: [['@', '## 最重要的事'], ['+', '- [/] 发布 Inkday 0.3 #工作'], ['+', '- [ ] 和 @Leo @Mia 过一遍 Q1 计划 14:00'], ['+', '- [ ] 跑步 5 公里 #健康'], ['@', '## 次重要的事'], ['+', '- [ ] 预约牙医 12/16'], ['+', '- [/] 读《置身事内》20 页'], ['+', '- [x] 买咖啡豆 ¥98']] },
  { h: '7be210', msg: '书单 · 加入《置身事内》', at: ago(190), dev: 'iphone', day: TODAY,
    files: [{ p: 'lists/books.md', a: 1, d: 0 }, { p: 'journal/2026-12-14.md', a: 1, d: 1 }],
    diff: [['@', '## 在读'], ['+', '- [/] 置身事内 · 兰小欢 · 62%'], [' ', '- [/] 设计中的设计 · 原研哉']] },
  { h: 'c41e2a', msg: '日记 12-13 · 完成「整理书架」等 4 处', at: ago(60 * 22), dev: 'mac', day: '2026-12-13',
    files: [{ p: 'journal/2026-12-13.md', a: 4, d: 4 }],
    diff: [['-', '- [ ] 整理书架 #家'], ['+', '- [x] 整理书架 #家'], ['-', '- [ ] 写周报 #工作'], ['+', '- [x] 写周报 #工作']] },
  { h: '09d7f3', msg: '随记 12-13', at: ago(60 * 26), dev: 'iphone', day: '2026-12-13',
    files: [{ p: 'journal/2026-12-13.md', a: 1, d: 0 }],
    diff: [['@', '## 随记'], ['+', '书架终于清出一层，留给明年想读的。']] },
  { h: 'e55a08', msg: '日记 12-12 · 新增 4 项', at: ago(60 * 47), dev: 'mac', day: '2026-12-12',
    files: [{ p: 'journal/2026-12-12.md', a: 4, d: 0 }],
    diff: [['+', '- [ ] 修同步冲突的提示 #工作'], ['+', '- [ ] 看《海街日记》'], ['+', '- [ ] 买菜'], ['+', '- [ ] 拉伸 15 分钟 #健康']] },
  { h: '1f0c6b', msg: '规则 · 跑步 → #健康', at: ago(60 * 50), dev: 'mac', day: '2026-12-12',
    files: [{ p: '.inkday/rules.md', a: 1, d: 0 }],
    diff: [['+', '- 跑步 / 骑行 / 拉伸 → #健康']] },
];
const fmtAt = c => {
  const m = Math.round((Date.now() - c.at) / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const d = new Date(c.at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const hex = () => Math.random().toString(16).slice(2, 8);
const DEV = { mac: ['mgc_laptop', 'MacBook'], iphone: ['mgc_cellphone', 'iPhone'] };

/* ---------- app state ---------- */
const A = {
  view: P.get('v') || 'today',
  day: TODAY,
  focus: null,
  collapsed: new Set(),
  drafts: {},
  workKind: 'book',
  jump: null,
  proj: P.get('p') || 'zen',
  heat: P.has('heat'),
  undo: [],
  bookSeg: 0,
  sidebar: true,
};
const VIEWS = ['today', 'board', 'lists', 'books', 'git', 'people', 'project'];

/* ---------- tooltip ---------- */
const tip = $('#tip');
let tipT, tipWarm = 0;
document.addEventListener('pointerover', e => {
  const el = e.target.closest('[data-tip]');
  clearTimeout(tipT);
  if (!el) { tip.classList.remove('on'); return; }
  const show = () => {
    tip.innerHTML = `${el.dataset.tip}${el.dataset.kbd ? `<span class="kbd-group">${el.dataset.kbd.split(' ').map(k => `<kbd>${k}</kbd>`).join('')}</span>` : ''}`;
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = Math.max(8, r.left + r.width / 2 - w / 2) + 'px';
    tip.style.top = r.bottom + 8 + 'px';
    tip.classList.add('on');
    tipWarm = Date.now();
  };
  tipT = setTimeout(show, Date.now() - tipWarm < 900 ? 0 : 550);
});
document.addEventListener('pointerdown', () => { clearTimeout(tipT); tip.classList.remove('on'); });

/* ---------- toasts ---------- */
const stack = [];
function toast(o) {
  const el = document.createElement('div');
  el.className = 'toast';
  const t = { el, o };
  fillToast(t);
  $('#toasts').append(el);
  stack.unshift(t);
  layoutToasts();
  return {
    update(n) {
      Object.assign(t.o, n);
      if (!n.spin) t.o.spin = false;
      fillToast(t);
      el.classList.remove('morph'); void el.offsetWidth; el.classList.add('morph');
    },
    close: () => dismiss(t),
  };
}
function fillToast(t) {
  const o = t.o, el = t.el;
  el.dataset.type = o.type || 'info';
  el.style.setProperty('--life', (o.life ?? 4200) + 'ms');
  el.innerHTML = `
    <span class="t-ic">${o.spin ? '<i class="spin"></i>' : `<i class="${o.icon || 'mgc_information'}_fill"></i>`}</span>
    <span class="t-msg"><span>${o.title}</span>${o.sub ? `<small>${o.sub}</small>` : ''}</span>
    ${o.action ? `<button class="t-act">${o.action.label}${o.action.kbd ? `<kbd>${o.action.kbd}</kbd>` : ''}</button>` : ''}
    ${o.life === 0 ? '' : '<svg class="timer" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><circle class="run" cx="10" cy="10" r="7" pathLength="1"/></svg>'}`;
  el.querySelector('.t-act')?.addEventListener('click', () => { o.action.fn(); dismiss(t); });
  el.querySelector('.run')?.addEventListener('animationend', () => dismiss(t));
}
function layoutToasts() {
  stack.forEach((t, i) => {
    t.el.style.setProperty('--i', i);
    t.el.style.zIndex = 10 - i;
    if (i >= 3) dismiss(t);
  });
}
function dismiss(t) {
  const i = stack.indexOf(t);
  if (i < 0) return;
  stack.splice(i, 1);
  t.el.classList.add('out');
  setTimeout(() => t.el.remove(), 220);
  layoutToasts();
}
function undoable(label, fn) {
  A.undo.push({ label, fn });
}
function runUndo() {
  const u = A.undo.pop();
  if (!u) { shake($('#toolbar')); return; }
  u.fn();
  toast({ type: 'info', icon: 'mgc_anticlockwise', title: `已撤销${u.label}`, life: 2400 });
}
function shake(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
}

/* ---------- checkbox ---------- */
const box = (t, small) => `<button class="box" data-act="cycle" aria-label="完成" data-tip="完成 · ⌥ 点按标为进行中"><svg viewBox="0 0 20 20">
  <circle class="burst" cx="10" cy="10" r="9.25"/>
  <circle class="ring" cx="10" cy="10" r="9.25"/>
  <circle class="arc" cx="10" cy="10" r="3.3" pathLength="1"/>
  <path class="tick" d="M6.2 10.3l2.6 2.6 5.2-5.6" pathLength="1"/></svg></button>`;
const prog = t => t.subs ? t.subs.filter(s => s.st === 2).length / t.subs.length : (t.p ?? 0.5);

function taskHTML(t, i, meta = '') {
  const subs = t.subs ? `<ul class="subs" style="--p:${prog(t)}">${t.subs.map(s => `
    <li class="sub st-${s.st}" data-id="${s.id}">${box(s)}<span class="line">${s.text}</span></li>`).join('')}</ul>` : '';
  return `<li class="task st-${t.st}${t.subs ? ' has-subs' : ''}${A.focus === t.id ? ' is-focus' : ''}" data-id="${t.id}" style="--p:${prog(t)}" data-enter>
    ${box(t)}
    <div class="body"><p class="line">${t.text}${meta}</p>${subs}</div>
    <div class="acts">
      <button data-act="tomorrow" data-tip="移到明天" data-kbd="⌘ →"><i class="mgc_corner_up_right_line"></i></button>
      <button data-act="delete" data-tip="删除" data-kbd="⌫"><i class="mgc_delete_2_line"></i></button>
    </div>
  </li>`;
}

/* ---------- sidebar ---------- */
function pieHTML(p, cls = '') {
  return `<b class="pie${p >= 1 ? ' full' : ''} ${cls}" style="--p:${p}"></b>`;
}
function renderSidebar() {
  const D0 = derive();
  const sec = (id, title, body, act = '') => `
    <section class="sec${A.collapsed.has(id) ? ' collapsed' : ''}" data-sec="${id}">
      <div class="sec-h" data-act="sec" data-enter><span>${title}</span><i class="mgc_down_line chev"></i><span class="sp"></span>${act}</div>
      <div class="sec-body"><div>${body}</div></div>
    </section>`;
  const open = allTasks(TODAY).filter(t => t.st !== 2).length;
  const boardOpen = Object.keys(days).flatMap(allTasks).filter(t => t.st === 1).length;
  $('#sidebar').innerHTML = `
    <div class="sb-head"><div class="lights"><i></i><i></i><i></i></div></div>
    <button class="sb-search" data-act="palette" data-enter><i class="mgc_search_line"></i><span>搜索</span><span class="kbd-group"><kbd>⌘</kbd><kbd>K</kbd></span></button>
    <nav class="sb-scroll" id="sbScroll">
      <i class="nav-pill" id="pill"></i>
      <div class="nav-top">
        <a class="row" data-view="today" data-enter><span class="ic"><span class="date-ic">${dnum(TODAY)}</span></span><span class="lbl">今天</span><span class="cnt" data-bind="today-open">${open}</span></a>
        <a class="row" data-view="board" data-enter><span class="ic"><i class="mgc_columns_3_fill"></i></span><span class="lbl">看板</span><span class="cnt" data-bind="board-open">${boardOpen}</span></a>
        <a class="row" data-view="people" data-enter><span class="ic"><i class="mgc_contacts_fill"></i></span><span class="lbl">联系人</span><span class="cnt" data-bind="people-n">${PEOPLE.length}</span></a>
      </div>
      ${sec('recent', '最近', RECENT.map(k => `
        <a class="row day" data-day="${k}"><span class="d">${dnum(k)}</span><span class="lbl">${days[k].first[0]?.plain || wd(k)}</span>${pieHTML(dayProgress(k), '')}</a>`).join('') + `
        <a class="row more"><span class="ic"><i class="mgc_calendar_month_line"></i></span><span class="lbl">全部日记</span><span class="cnt">218</span></a>`)}
      ${sec('projects', '项目', PROJECTS.map(p => `
        <a class="row proj" data-act="proj" data-proj="${p.id}" style="--h:${p.h}"><span class="ic"><b class="pj">${[...p.name][0]}</b></span><span class="lbl">${p.name}</span><span class="cnt" data-proj-n="${p.id}">${projData(p.id).open.length}</span></a>`).join(''))}
      ${sec('lists', '清单', `
        <a class="row kind" data-view="lists" data-jump="l-works" style="--h:70"><span class="ic"><i class="mgc_book_2_fill"></i></span><span class="lbl">作品</span><span class="cnt">${worksCount()}</span></a>
        <a class="row kind" data-view="lists" data-jump="l-shop" style="--h:175"><span class="ic"><i class="mgc_shopping_bag_1_fill"></i></span><span class="lbl">购物</span><span class="cnt" data-bind="shop-n">${D0.shop.filter(x => x.st !== 2).length}</span></a>
        <a class="row kind" data-view="lists" data-jump="l-place" style="--h:160"><span class="ic"><i class="mgc_location_fill"></i></span><span class="lbl">想去</span><span class="cnt">${D0.place.filter(x => x.st !== 2).length}</span></a>`)}
      ${sec('tags', '标签', D0.tags.map(t => `
        <a class="row" data-view="lists" data-jump="l-tags"><span class="ic"><span class="hash" style="--h:${t.h}">#</span></span><span class="lbl">${t.n}</span><span class="cnt">${t.xs.length}</span></a>`).join(''),
        `<button class="act" data-tip="写 #任意词 就会多一个标签清单"><i class="mgc_question_line"></i></button>`)}
    </nav>
    <div class="sb-foot">
      <div class="upcoming" data-enter>
        <div class="up" style="--h:250"><span class="ic"><i class="mgc_group_fill"></i></span><span class="lbl">Q1 计划</span><span class="when">14:00</span></div>
        <div class="up" style="--h:175"><span class="ic"><i class="mgc_dental_fill"></i></span><span class="lbl">预约牙医</span><span class="when">周三</span></div>
      </div>
      <button class="sync-card" id="syncCard" data-act="go-git" data-enter></button>
    </div>`;
  renderSync();
  placePill(true);
}
function placePill(instant) {
  const pill = $('#pill');
  if (!pill) return;
  $$('#sidebar .row.is-active').forEach(r => r.classList.remove('is-active'));
  const sel = A.view === 'today' && A.day !== TODAY ? `.row[data-day="${A.day}"]` : A.view === 'lists' ? `.row[data-jump="${A.jump || 'l-works'}"]` : A.view === 'project' ? `.row[data-proj="${A.proj}"]` : `.row[data-view="${A.view}"]`;
  const row = $(`#sidebar ${sel}`);
  if (!row) { pill.style.opacity = 0; return; }
  row.classList.add('is-active');
  const hidden = row.closest('.sec.collapsed');
  pill.style.opacity = hidden ? 0 : 1;
  if (instant) pill.style.transition = 'none';
  pill.style.translate = `0 ${row.offsetTop}px`;
  if (instant) { void pill.offsetWidth; pill.style.transition = ''; }
}
function followPill(ms) {
  const end = performance.now() + ms;
  const loop = () => { placePill(true); if (performance.now() < end) requestAnimationFrame(loop); };
  loop();
}

/* ---------- sync card ---------- */
function syncCopy() {
  const n = S.changes.length;
  switch (S.state) {
    case 'syncing': return { ic: '<i class="spin"></i>', b: '正在同步', s: `<span data-step>拉取 origin/${S.branch}</span>` };
    case 'dirty': return { ic: `<i class="mgc_arrow_up_line"></i>`, b: `${n} 处改动`, s: '稍后自动推送' };
    case 'conflict': return { ic: '<i class="mgc_warning_fill"></i>', b: '需要你选一下', s: '1 个文件两边都改了' };
    case 'offline': return { ic: '<i class="mgc_wifi_off_line"></i>', b: '离线', s: n ? `${n} 处改动在本地` : '改动会先存在本地' };
    default: return { ic: '<i class="mgc_check_line"></i>', b: '已同步', s: `<code>${commits[0].h}</code><span data-ago>${fmtAt(commits[0])}</span>` };
  }
}
function renderSync() {
  win.dataset.sync = S.state;
  const c = syncCopy(), card = $('#syncCard');
  if (!card) return;
  card.innerHTML = `<span class="st">${c.ic}</span><span class="tx"><b>${c.b}</b><small>${c.s}</small></span>
    <span class="go" data-tip="立即同步" data-kbd="⌘ S" data-act="sync"><i class="mgc_refresh_2_line"></i></span>
    <i class="bar"></i>`;
  card.classList.remove('morph'); void card.offsetWidth; card.classList.add('morph');
}
function setSync(st) {
  S.state = st;
  renderSync();
  if (A.view === 'git') renderPage(false);
}
let autoT;
function recordChange(file, key, del, add, summary) {
  const ex = S.changes.find(c => c.key === key);
  if (ex) {
    ex.add = add; ex.summary = summary;
    if (ex.add === ex.del) S.changes.splice(S.changes.indexOf(ex), 1);
  } else S.changes.push({ file, key, del, add, summary });
  if (S.state === 'conflict' || S.state === 'syncing') return;
  setSync(!S.online ? 'offline' : S.changes.length ? 'dirty' : 'synced');
  clearTimeout(autoT);
  if (S.mode === 0 && S.online && S.changes.length) autoT = setTimeout(() => sync(false), 6000);
}
async function sync(manual) {
  clearTimeout(autoT);
  if (!S.online) {
    shake($('#syncCard'));
    toast({ type: 'warn', icon: 'mgc_wifi_off', title: '现在离线', sub: '改动都在本地，联网后自动推送', life: 3200 });
    return;
  }
  if (S.state === 'conflict') {
    shake($('#syncCard'));
    toast({ type: 'warn', icon: 'mgc_warning', title: '先处理一个冲突', action: { label: '去处理', fn: () => go('git') }, life: 4200 });
    return;
  }
  if (S.state === 'syncing') return;
  const n = S.changes.length;
  setSync('syncing');
  const t = manual ? toast({ spin: true, type: 'info', title: '正在同步', sub: `origin/${S.branch}`, life: 0 }) : null;
  const step = s => { const el = $('[data-step]'); if (el) el.textContent = s; };
  await wait(450); step('合并');
  await wait(450); step(n ? `推送 ${n} 处改动` : '检查远端');
  await wait(500);
  if (n) {
    const c = makeCommit();
    commits.unshift(c);
  }
  setSync('synced');
  t?.update({ type: 'ok', icon: 'mgc_check_circle', title: n ? `已推送 ${n} 处改动` : '已是最新', sub: `<code>${commits[0].h}</code> → origin/${S.branch}`, life: 3000 });
}
function makeCommit() {
  const ch = S.changes.splice(0);
  const files = {};
  ch.forEach(c => { const f = (files[c.file] ||= { p: c.file, a: 0, d: 0 }); if (c.add) f.a++; if (c.del) f.d++; });
  const first = ch[0];
  return {
    h: hex(), at: Date.now(), dev: 'mac', day: TODAY,
    msg: `日记 ${mdShort(TODAY)} · ${first.summary}${ch.length > 1 ? ` 等 ${ch.length} 处` : ''}`,
    files: Object.values(files),
    diff: ch.flatMap(c => [c.del && ['-', c.del], c.add && ['+', c.add]].filter(Boolean)),
    fresh: true,
  };
}
const MARK = ['[ ]', '[/]', '[x]'];

/* ---------- status changes ---------- */
function setStatus(id, st, { silent, fromUndo } = {}) {
  const f = findTask(id);
  if (!f) return;
  const t = f.t, old = t.st;
  if (old === st) return;
  t.st = st;
  const el = $(`[data-id="${id}"]`);
  if (el) {
    el.classList.remove('st-0', 'st-1', 'st-2');
    el.classList.add('st-' + st);
    const b = el.querySelector(':scope > .box');
    if (b) { const c = fromUndo ? 'undo' : st === 2 ? 'pop' : ''; b.classList.remove('pop', 'undo'); if (c) { void b.offsetWidth; b.classList.add(c); } }
  }
  if (f.parent) {
    const p = prog(f.parent);
    const pe = $(`[data-id="${f.parent.id}"]`);
    if (pe) { pe.style.setProperty('--p', p); pe.querySelector('.subs')?.style.setProperty('--p', p); }
    if (f.parent.st === 0 && st > 0) setStatus(f.parent.id, 1, { silent: true });
  }
  const verb = st === 2 ? '完成' : st === 1 ? '开始' : '重开';
  recordChange(`journal/${f.k}.md`, id, `- ${MARK[old]} ${t.plain}`, `- ${MARK[st]} ${t.plain}`, `${verb}「${t.plain}」`);
  $$(`[data-tl="${id}"]`).forEach(e => { e.classList.remove('st-0', 'st-1', 'st-2'); e.classList.add('st-' + st); });
  refreshMeta();
  refreshSay();
  refreshSky(id);
  if (A.view === 'board') flip('.board', () => renderPage(false));
  if (A.view === 'lists') refreshShop();
  $$('[data-bind="shop-n"]').forEach(e => e.textContent = derive().shop.filter(x => x.st !== 2).length);
  if (f.sec === 'first' && !f.parent && f.k === A.day) {
    const sec = $('.dcard.first'), all = days[f.k].first.every(x => x.st === 2);
    if (sec) {
      sec.classList.toggle('all-done', all);
      if (all && st === 2 && !fromUndo) {
        $$('.tasks.first > .task', sec).forEach((e, i) => e.style.setProperty('--k', i));
        sec.classList.remove('celebrate'); void sec.offsetWidth; sec.classList.add('celebrate');
        lightDay(f.k);
        setTimeout(() => sec.classList.remove('celebrate'), 1900);
      }
    }
  }
  if (fromUndo) return;
  undoable(verb, () => setStatus(id, old, { fromUndo: true }));
  if (silent) return;
  if (st === 2) {
    const firstDone = f.sec === 'first' && !f.parent && days[f.k].first.every(x => x.st === 2);
    toast(firstDone
      ? { type: 'ok', icon: 'mgc_sparkles', title: '最重要的事，都做完了', sub: f.k === TODAY ? `连续第 ${heatStats().streak.length} 天 · ${days[f.k].first.length} 件` : `${md(f.k)} · ${days[f.k].first.length} 件`, life: 4200 }
      : { type: 'ok', icon: 'mgc_check_circle', title: `完成 · ${t.plain}`, action: { label: '撤销', kbd: '⌘Z', fn: runUndo }, life: 4200 });
  }
}
function refreshMeta() {
  const open = allTasks(TODAY).filter(t => t.st !== 2).length;
  $$('[data-bind="today-open"]').forEach(e => e.textContent = open);
  $$('[data-bind="board-open"]').forEach(e => e.textContent = Object.keys(days).flatMap(allTasks).filter(t => t.st === 1).length);
  $$('[data-proj-n]').forEach(e => e.textContent = projData(e.dataset.projN).open.length);
  $$('.hc[data-hk]').forEach(e => { const k = e.dataset.hk; if (!days[k]) return; e.classList.remove('l-0', 'l-1', 'l-2', 'l-3', 'l-4'); e.classList.add('l-' + heatLvl(heatVal(k))); });
  $$('[data-pie-day]').forEach(e => { const p = dayProgress(e.dataset.pieDay); e.style.setProperty('--p', p); e.classList.toggle('full', p >= 1); });
  $$('#sidebar .row.day').forEach(r => { const pie = r.querySelector('.pie'); const p = dayProgress(r.dataset.day); pie.style.setProperty('--p', p); pie.classList.toggle('full', p >= 1); });
  for (const sec of ['first', 'second']) {
    const el = $(`[data-count="${sec}"]`);
    if (el) { const l = dayOf(A.day)[sec]; el.textContent = `${l.filter(t => t.st === 2).length}/${l.length}`; }
  }
}

/* ---------- FLIP ---------- */
function flip(sel, mutate) {
  const before = new Map($$(`${sel} [data-id]`).map(e => [e.dataset.id, e.getBoundingClientRect()]));
  mutate();
  $$(`${sel} [data-id]`).forEach(e => {
    const b = before.get(e.dataset.id);
    if (!b) return;
    const a = e.getBoundingClientRect();
    const dx = b.left - a.left, dy = b.top - a.top;
    if (!dx && !dy) return;
    e.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  });
}

/* ---------- toolbar ---------- */
const TITLES = { today: () => md(A.day), board: () => '看板', lists: () => '清单', books: () => '书单', git: () => '同步', people: () => '联系人', project: () => projOf(A.proj)?.name || '项目' };
function renderToolbar() {
  const isToday = A.view === 'today';
  $('#toolbar').innerHTML = `
    <button class="tb-btn" data-act="sidebar" data-tip="${A.sidebar ? '收起' : '展开'}侧栏" data-kbd="⌘ \\"><i class="mgc_layout_leftbar_open_line"></i></button>
    ${isToday ? `<div class="tb-seg">
      <button class="tb-btn" data-act="prev" data-tip="前一天" data-kbd="⌘ ["><i class="mgc_left_line"></i></button>
      <button class="tb-btn" data-act="next" data-tip="后一天" data-kbd="⌘ ]"><i class="mgc_right_line"></i></button>
    </div>` : ''}
    <span class="tb-title">${TITLES[A.view]()}</span>
    <span class="sp"></span>
    ${isToday ? `<button class="today-chip" data-act="today" data-tip="回到今天" data-kbd="T" ${A.day === TODAY ? 'hidden' : ''}>今天</button>` : ''}
    <button class="tb-btn" data-act="palette" data-tip="搜索" data-kbd="⌘ K"><i class="mgc_search_line"></i></button>
    <button class="tb-btn" data-act="cheat" data-tip="快捷键" data-kbd="?"><i class="mgc_keyboard_line"></i></button>`;
}

/* ---------- pages ---------- */
function head(title, sub, right = '') {
  return `<div class="pg-head" data-enter><div class="pg-title"><h1>${title}</h1><span class="sub">${sub}</span></div>${right}</div>`;
}
function weekStrip() {
  return `<div class="week" data-tip-none>${STRIP.map(k => {
    const has = !!days[k] && allTasks(k).length;
    return `<button class="${k === A.day ? 'is-sel ' : ''}${k === TODAY ? 'is-today ' : ''}${has ? '' : 'gap'}" data-day="${k}" data-tip="${wd(k)} · ${md(k)}">
      <span>${dnum(k)}</span>${pieHTML(has ? dayProgress(k) : 0).replace('class="pie', `data-pie-day="${k}" class="pie`)}</button>`;
  }).join('')}<button class="wk-more${A.heat ? ' on' : ''}" data-act="heat" data-tip="${A.heat ? '收起' : '展开半年'}" data-kbd="Y"><i class="mgc_down_line"></i></button></div>`;
}
function streakChip() {
  const n = heatStats().streak.length;
  return A.day === TODAY && n >= 3 ? ` <button class="streak" data-act="heat" data-tip="连续写日记的天数"><i class="mgc_fire_fill"></i><b class="n" data-v="${n}">${n}</b> 天</button>` : '';
}
function pageToday() {
  const d = dayOf(A.day);
  const isFuture = A.day > TODAY;
  const block = (sec, label, list) => `
    <section class="block dcard ${sec}${sec === 'first' && list.length && list.every(t => t.st === 2) ? ' all-done' : ''}" data-enter>
      <h2 class="sec-label">${label}${sec === 'first' ? '<i class="mgc_check_circle_fill done-mark"></i>' : ''}</h2>
      <ul class="tasks ${sec}" data-sec="${sec}">${list.map(t => taskHTML(t)).join('')}</ul>
      <footer class="card-f">
        <button class="add-row" data-act="add" data-sec="${sec}"><span class="plus"><i class="mgc_add_line"></i></span>新的一件</button>
        <span class="sec-count num" data-count="${sec}">${list.filter(t => t.st === 2).length}/${list.length}</span>
      </footer>
    </section>`;
  if (!allTasks(A.day).length && !d.notes.length) {
    return skyHTML() + head(md(A.day), wd(A.day), weekStrip()) + (A.heat ? heatHTML() : '') + `
      <div class="empty" data-enter>
        <div class="art"><i class="mgc_${isFuture ? 'sunrise' : 'moon_stars'}_line"></i></div>
        <div class="hint"><kbd>N</kbd>写下${isFuture ? '明天' : '这天'}最重要的事</div>
      </div>
      <ul class="tasks first" data-sec="first"></ul>`;
  }
  return skyHTML() + head(md(A.day), wd(A.day) + (A.day === TODAY ? ' · 今天' : '') + streakChip(), weekStrip()) +
    (A.heat ? heatHTML() : '') +
    sayHTML('day:' + A.day) +
    block('first', '最重要的事', d.first) +
    block('second', '次重要的事', d.second) +
    `<section class="block dcard notes" data-enter><h2 class="sec-label">随记</h2>${d.notes.map(n => `<p>${n}</p>`).join('') || '<p class="ph-text">…</p>'}</section>`;
}
function pageBoard() {
  const all = STRIP.filter(k => days[k]).flatMap(k => ['first', 'second'].flatMap(sec => days[k][sec].map(t => ({ t, k, sec }))));
  const col = (st, name, ic) => {
    const allItems = all.filter(x => x.t.st === st);
    const items = st === 2 ? allItems.slice(0, 5) : allItems;
    const more = allItems.length - items.length;
    return `<section class="col st-col-${st}" data-enter>
      <h2 class="col-h"><i class="${ic}_fill"></i>${name}<span class="num">${allItems.length}</span></h2>
      <ul class="col-body">${items.map(({ t, k, sec }) => `
        <li class="card st-${t.st}" data-id="${t.id}" style="--p:${prog(t)}">
          ${box(t)}
          <div class="body"><p class="line">${t.text}</p>
            <p class="card-meta"><span class="${sec === 'first' ? 'dot-1' : 'dot-2'}"></span>${k === TODAY ? '今天' : `${wd(k)} ${dnum(k)}`}</p></div>
        </li>`).join('') || `<li class="col-empty"><i class="mgc_${st === 2 ? 'celebrate' : 'inbox'}_line"></i></li>`}${more > 0 ? `<li class="col-more">还有 ${more} 项</li>` : ''}</ul>
    </section>`;
  };
  return head('看板', `${md(STRIP[0])} – ${md(STRIP[6])}`) +
    `<div class="board">${col(0, '待办', 'mgc_circle_dash')}${col(1, '进行中', 'mgc_semicircle_dash')}${col(2, '完成', 'mgc_check_circle')}</div>`;
}
function pageLists() {
  const { shop, place, tags } = derive();
  const W = WORKS[A.workKind] || WORKS.book;
  const kinds = Object.entries(WORKS);
  const stName = { book: ['想读', '在读', '读过'], film: ['想看', '在看', '看过'], music: ['想听', '', '听过'], game: ['想玩', '在玩', '通关'] }[A.workKind];
  const body = {
    book: () => `<div class="shelf" data-view="books" data-tip="打开书单">${BOOKS.slice(0, 7).map((b, i) => `<span class="cover" style="--h:${b.h};--i:${i}"><cite>${b.t}</cite></span>`).join('')}</div>
      <div class="reading"><span class="rd"><cite>置身事内</cite><small>在读 · 兰小欢</small></span><span class="bar" style="--p:.62"><i></i></span><span class="num pct">62%</span></div>`,
    film: () => `<div class="posters">${W.items.slice(0, 3).map((f, i) => `<span class="poster${i === 0 ? ' top' : ''}" style="--h:${f.h};--r:${[0, -8, 7][i]}deg;--x:${[0, -58, 58][i]}px"><cite>${f.t}</cite>${i === 0 ? `<small>${f.a}</small>` : ''}</span>`).join('')}</div>`,
    music: () => `<div class="vinyl-wrap"><span class="vinyl"><i></i></span><ol>${W.items.map(m => `<li><b>${m.t}</b><small>${m.a}</small></li>`).join('')}</ol></div>`,
    game: () => `<div class="shelf">${W.items.map((g, i) => `<span class="cover game" style="--h:${g.h};--i:${i}"><cite>${g.t}</cite></span>`).join('')}</div>`,
  };
  const legend = `<ul class="w-legend">${W.items.slice(0, 4).map(x => `<li class="st-${x.st}"><b>${x.t}</b><small>${stName[x.st] || ''}</small></li>`).join('')}</ul>`;
  const works = `<section class="l-works" data-enter id="l-works">
    <div class="l-h"><h2>作品</h2><span class="num">${worksCount()}</span>
      <div class="seg text" data-seg="work">${kinds.map(([k, w], i) => `<button class="${k === A.workKind ? 'is-on' : ''}" data-act="workkind" data-k="${k}">${w.name}<span class="num">${w.items.length}</span></button>`).join('')}<i class="thumb"></i></div></div>
    <div class="w-stage" data-kind="${A.workKind}">${body[A.workKind]()}${legend}</div>
  </section>`;

  const want = shop.filter(x => x.st !== 2), got = shop.filter(x => x.st === 2);
  const sum = xs => xs.reduce((a, x) => a + x.price, 0);
  const shopRow = x => `<li class="sh-row st-${x.st}" data-id="${x.id}" data-day="${x.k}">${box(x)}<span class="sh-n">${x.name}</span><span class="num sh-p">¥${x.price}</span></li>`;
  const shopEl = `<section class="l-shop" data-enter id="l-shop">
    <div class="l-h"><h2>购物</h2><span class="num">${want.length}</span></div>
    <ul class="sh-list">${want.map(shopRow).join('') || '<li class="l-empty">在日记里写「买 xx ¥价格」就会出现在这</li>'}</ul>
    <div class="sh-sum"><span>还要</span><b class="num" data-bind="shop-want">¥${sum(want)}</b><span class="sp"></span><span>本月已花</span><b class="num soft" data-bind="shop-got">¥${sum(got)}</b></div>
    ${got.length ? `<details class="sh-got"><summary>已买 ${got.length}</summary><ul class="sh-list">${got.map(shopRow).join('')}</ul></details>` : ''}
  </section>`;

  const pins = [[24, 64], [58, 38], [80, 70], [40, 30]];
  const placeEl = `<section class="l-place" data-enter id="l-place">
    <div class="l-h"><h2>想去</h2><span class="num">${place.filter(p => p.st !== 2).length}</span></div>
    <div class="map">${place.map((p, i) => `<i class="pin${p.st === 2 ? ' been' : i === 0 ? ' hot' : ''}" style="--x:${pins[i % 4][0]}%;--y:${pins[i % 4][1]}%"></i>`).join('')}</div>
    <ul class="pl-list">${place.map(p => `<li class="${p.st === 2 ? 'been' : ''}" data-day="${p.k}"><i class="mgc_location_fill"></i><b>${p.name}</b><small>${p.st === 2 ? '去过' : '来自 ' + mdShort(p.k)}</small></li>`).join('')}</ul>
  </section>`;

  const tagEl = `<section class="l-tags" data-enter id="l-tags">
    <div class="l-h"><h2>我的标签</h2><span class="hint">写 <b>#任意词</b>，就多一个清单</span></div>
    <ul class="tg-list">${tags.map(t => `<li style="--h:${t.h}"><span class="tg-n"><b>#</b>${t.n}</span><span class="tg-last">${t.xs[t.xs.length - 1].plain}</span><span class="num">${t.xs.length}</span></li>`).join('')}</ul>
  </section>`;

  return head('清单', `${worksCount()} 部作品 · ${want.length} 件要买 · ${tags.length} 个标签`) +
    `<div class="lists2">${works}<div class="l-pair">${shopEl}${placeEl}</div>${tagEl}</div>`;
}
function refreshShop() {
  const { shop } = derive();
  const s = xs => '¥' + xs.reduce((a, x) => a + x.price, 0);
  const w = $('[data-bind="shop-want"]'), g = $('[data-bind="shop-got"]');
  if (w) { w.textContent = s(shop.filter(x => x.st !== 2)); w.classList.remove('morph'); void w.offsetWidth; w.classList.add('morph'); }
  if (g) g.textContent = s(shop.filter(x => x.st === 2));
}function pageBooks() {
  const segs = ['全部', '在读', '想读', '读完'];
  const want = [null, 1, 0, 2][A.bookSeg];
  const list = BOOKS.filter(b => want === null || b.st === want);
  return head('书单', `${BOOKS.filter(b => b.st === 2).length} 本读完 · ${BOOKS.filter(b => b.st === 1).length} 本在读`,
    `<div class="seg text" data-seg="book">${segs.map((s, i) => `<button class="${i === A.bookSeg ? 'is-on' : ''}" data-act="bookseg" data-i="${i}">${s}</button>`).join('')}<i class="thumb" style="translate:${A.bookSeg * 52}px 0"></i></div>`) +
    `<div class="books">${list.map((b, i) => `
      <div class="book" data-id="b${b.t}" data-enter style="--i:${i}">
        <span class="cover lg" style="--h:${b.h}"><cite>${b.t}</cite>${b.st === 1 ? `<i class="cv-bar" style="--p:${b.p}"></i>` : ''}${b.st === 2 ? '<i class="cv-done mgc_check_line"></i>' : ''}</span>
        <b>${b.t}</b><small>${b.a}</small>
        <small class="from"><i class="mgc_edit_2_line"></i>${b.from === TODAY ? '今天' : md(b.from)}</small>
      </div>`).join('')}</div>`;
}

/* ---------- git page ---------- */
function statBar(a, d) {
  const tot = a + d || 1, g = Math.round(5 * a / tot);
  return `<span class="statbar">${Array.from({ length: 5 }, (_, i) => `<i class="${i < g ? 'a' : 'd'}"></i>`).join('')}</span>`;
}
function diffHTML(lines) {
  let n = 11;
  return `<div class="diff">${lines.map(([s, txt]) => {
    const cls = s === '+' ? 'add' : s === '-' ? 'del' : s === '@' ? 'hunk' : 'ctx';
    const num = s === '@' ? '' : (s === '-' ? '' : ++n);
    return `<div class="dl ${cls}"><span class="ln num">${num}</span><span class="sg">${s === '@' ? '' : s === ' ' ? '' : s === '-' ? '−' : '+'}</span><span class="tx">${mdSyntax(txt)}</span></div>`;
  }).join('')}</div>`;
}
const mdSyntax = s => s
  .replace(/^(#+ )/, '<em>$1</em>')
  .replace(/^- \[(.)\]/, (_, c) => `<em>[</em><u class="mk">${c === ' ' ? '\u2002' : c}</u><em>]</em>`)
  .replace(/(#[\u4e00-\u9fa5\w]+)$/, '<span class="dt">$1</span>');
function pageGit() {
  const st = S.state;
  const hero = {
    synced: ['mgc_check', '一切都已同步', `最近一次 <code>${commits[0].h}</code> · ${fmtAt(commits[0])}`],
    dirty: ['mgc_arrow_up', `${S.changes.length} 处改动等待推送`, S.mode === 2 ? '手动同步模式' : '停止编辑几秒后自动推送'],
    syncing: ['', '正在同步…', '拉取 → 合并 → 推送'],
    conflict: ['mgc_warning', '两台设备改了同一行', '选一个版本，Inkday 会替你合并'],
    offline: ['mgc_wifi_off', '离线中', '改动保存在本地，联网后自动推送'],
  }[st];
  const modes = ['保存后', '每 5 分钟', '仅手动'];
  let html = head('同步', `${S.remote} · ${S.branch}`) + `
    <section class="g-hero" data-enter>
      <div class="g-top">
        <span class="orb">${st === 'syncing' ? '<i class="spin lg"></i>' : `<i class="${hero[0]}_line"></i>`}</span>
        <div class="g-tx"><b>${hero[1]}</b><small>${hero[2]}</small></div>
        <button class="btn ${st === 'conflict' || st === 'offline' ? '' : 'primary'}" data-act="sync" ${st === 'syncing' ? 'disabled' : ''}><i class="mgc_refresh_2_line"></i>立即同步<kbd>⌘S</kbd></button>
      </div>
      <div class="g-set">
        <span class="g-lbl">自动同步</span>
        <div class="seg text" data-seg="mode">${modes.map((m, i) => `<button class="${i === S.mode ? 'is-on' : ''}" data-act="mode" data-i="${i}">${m}</button>`).join('')}<i class="thumb" style="translate:${S.mode * 72}px 0"></i></div>
        <span class="sp"></span>
        <span class="devs"><span class="dev on" data-tip="这台 Mac · 在线"><i class="mgc_laptop_line"></i></span><span class="dev ${S.online ? 'on' : ''}" data-tip="iPhone · 2 分钟前"><i class="mgc_cellphone_line"></i></span></span>
      </div>
    </section>`;
  if (st === 'conflict' && S.conflict) {
    const c = S.conflict;
    html += `<section class="block" data-enter>
      <h2 class="sec-label"><i class="mgc_warning_fill warn"></i>冲突 · ${c.file}</h2>
      <div class="g-conflict">
        ${[['mine', 'mgc_laptop', '这台 Mac', '4 分钟前', c.mine], ['theirs', 'mgc_cellphone', 'iPhone', '2 分钟前', c.theirs]].map(([k, ic, name, t, line]) => `
        <button class="side" data-act="resolve" data-pick="${k}">
          <span class="side-h"><i class="${ic}_line"></i><b>${name}</b><span>${t}</span></span>
          <span class="side-b">${line}</span>
          <span class="side-f">保留这个<i class="mgc_arrow_right_line"></i></span>
        </button>`).join('')}
      </div>
      <button class="btn ghost both" data-act="resolve" data-pick="both"><i class="mgc_copy_2_line"></i>两个都保留</button>
    </section>`;
  }
  if (S.changes.length) {
    const byFile = {};
    S.changes.forEach(c => (byFile[c.file] ||= []).push(c));
    html += `<section class="block" data-enter>
      <h2 class="sec-label">待推送<span class="sec-count num">${S.changes.length}</span></h2>
      <div class="g-card">
        ${Object.entries(byFile).map(([f, cs]) => `
          <div class="g-file open"><button class="g-fh" data-act="fold"><span class="fbadge">M</span><span class="path"><em>${f.split('/')[0]}/</em>${f.split('/')[1]}</span><span class="num plus">+${cs.filter(c => c.add).length}</span><span class="num minus">−${cs.filter(c => c.del).length}</span>${statBar(cs.filter(c => c.add).length, cs.filter(c => c.del).length)}<i class="mgc_down_line chev"></i></button>
          <div class="fold"><div>${diffHTML(cs.flatMap(c => [c.del && ['-', c.del], c.add && ['+', c.add]].filter(Boolean)))}</div></div></div>`).join('')}
        <div class="g-commit-box"><i class="mgc_git_commit_line"></i><span class="msg">${makeMsgPreview()}</span><span class="auto">自动生成</span></div>
      </div>
    </section>`;
  }
  const groups = {};
  commits.forEach(c => (groups[c.day] ||= []).push(c));
  html += `<section class="block" data-enter><h2 class="sec-label">历史<span class="sec-count num">${commits.length + 212}</span></h2>
    ${Object.entries(groups).map(([k, cs]) => `
      <div class="g-day"><span class="g-day-h">${k === TODAY ? '今天' : k === addDays(TODAY, -1) ? '昨天' : md(k)}</span>
      <ol class="timeline">${cs.map(c => `
        <li class="commit${c.fresh ? ' fresh' : ''}${c.fresh && !c.seen && (c.seen = true) ? ' fresh-in' : ''}" data-h="${c.h}">
          <button class="c-row" data-act="fold">
            <span class="c-dot"></span>
            <span class="c-main"><b>${c.msg}</b><small><i class="${DEV[c.dev][0]}_line"></i>${DEV[c.dev][1]}<code>${c.h}</code>${fmtAt(c)}</small></span>
            <span class="c-stat"><span class="num plus">+${c.files.reduce((a, f) => a + f.a, 0)}</span><span class="num minus">−${c.files.reduce((a, f) => a + f.d, 0)}</span></span>
            <span class="c-restore" data-act="restore" data-tip="恢复到这个版本"><i class="mgc_history_anticlockwise_line"></i></span>
          </button>
          <div class="fold"><div><div class="c-files">${c.files.map(f => `<span class="chip"><i class="mgc_file_line"></i>${f.p}</span>`).join('')}</div>${diffHTML(c.diff)}</div></div>
        </li>`).join('')}</ol></div>`).join('')}
  </section>`;
  return html;
}
function makeMsgPreview() {
  const ch = S.changes;
  return `日记 ${mdShort(TODAY)} · ${ch[0].summary}${ch.length > 1 ? ` 等 ${ch.length} 处` : ''}`;
}

/* ---------- render ---------- */

/* ---------- people ----------
   The real app keeps one file per person (people/<id>.md) and watches the folder.
   The prototype polls data/people.json so an agent editing that file shows up live. */
let PEOPLE = PEOPLE_SEED;
const personOf = n => PEOPLE.find(p => p.id === n || p.name === n || (p.aliases || []).includes(n));
const initial = n => [...n][0].toUpperCase();
function hydrateAvatars(root = document) {
  $$('.av[data-p]', root).forEach(el => {
    const n = el.dataset.p, p = personOf(n);
    el.classList.toggle('img', !!p?.avatar);
    el.style.backgroundImage = p?.avatar ? `url("${p.avatar}")` : '';
    el.style.setProperty('--h', p?.hue ?? hue(p?.name || n));
    el.textContent = p?.avatar ? '' : initial(p?.name || n);
  });
}
const mentionsOf = p => {
  const names = [p.name, ...(p.aliases || [])];
  const hit = s => names.some(n => s.includes(`data-p="${n}"`));
  const out = [];
  for (const k of Object.keys(days).sort().reverse()) {
    for (const t of allTasks(k)) if (hit(t.text)) out.push({ k, html: t.text, task: t });
    for (const n of days[k].notes) if (hit(n)) out.push({ k, html: n });
  }
  return out;
};
let peopleSig = '';
async function pullPeople() {
  let txt;
  try { const r = await fetch('data/people.json', { cache: 'no-store' }); if (!r.ok) return; txt = await r.text(); } catch { return; }
  if (txt === peopleSig) return;
  let next;
  try { next = JSON.parse(txt); } catch { return; }
  const first = !peopleSig;
  peopleSig = txt;
  const before = new Map(PEOPLE.map(p => [p.id, JSON.stringify(p)]));
  const local = PEOPLE.filter(p => p.local && !next.some(q => q.id === p.id));
  PEOPLE = [...next, ...local];
  if (first) return refreshPeople([]);
  const added = next.filter(p => !before.has(p.id));
  const changed = next.filter(p => before.has(p.id) && before.get(p.id) !== JSON.stringify(p));
  if (!added.length && !changed.length) return;
  const who = [...added, ...changed];
  refreshPeople(who.map(p => p.id));
  toast({
    type: 'info', icon: 'mgc_user_follow',
    title: added.length ? `新增联系人 · ${added.map(p => p.name).join('、')}` : `已更新 · ${changed.map(p => p.name).join('、')}`,
    sub: '联系人文件有改动，已即时载入',
    action: { label: '查看', fn: () => { A.person = who[0].id; go('people', { force: true }); } },
    life: 4200,
  });
}
function refreshPeople(flash = []) {
  $$('[data-bind="people-n"]').forEach(e => e.textContent = PEOPLE.length);
  if (A.view === 'people') { renderPage(false); }
  hydrateAvatars();
  flash.forEach(id => $$(`[data-pid="${id}"]`).forEach(el => { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }));
}
setInterval(pullPeople, 1200);
pullPeople();

function setAvatarFromFile(p, file) {
  if (!file || !file.type.startsWith('image/')) return;
  const img = new Image();
  img.onload = () => {
    const s = Math.min(img.width, img.height), c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
    p.avatar = c.toDataURL('image/jpeg', 0.86);
    URL.revokeObjectURL(img.src);
    refreshPeople([p.id]);
    toast({ type: 'ok', icon: 'mgc_pic_2', title: `已更新 ${p.name} 的头像`, sub: `people/avatars/${p.id}.jpg · 256×256`, life: 2600 });
  };
  img.src = URL.createObjectURL(file);
}
function newPerson(name) {
  const p = { id: 'p' + Date.now().toString(36), name, aliases: [], avatar: null, org: '', tags: [], note: '', local: true };
  PEOPLE.push(p);
  refreshPeople([p.id]);
  toast({ type: 'ok', icon: 'mgc_user_add', title: `已新建联系人 · ${name}`, sub: '拖一张照片到头像上就能换掉字母', action: { label: '去看看', fn: () => { A.person = p.id; go('people'); } }, life: 4200 });
  return p;
}

/* @ mention: typing @ in any task input opens a picker */
const MP = { el: null, inp: null, i: 0, items: [], q: '' };
function mentionQuery(inp) {
  const m = inp.value.slice(0, inp.selectionStart).match(/@([^\s@]*)$/);
  return m ? m[1] : null;
}
function updateMention(inp) {
  const q = mentionQuery(inp);
  if (q === null) return closeMention();
  const ql = q.toLowerCase();
  const items = [...PEOPLE].sort((a, b) => mentionsOf(b).length - mentionsOf(a).length).filter(p => !q || [p.name, ...(p.aliases || []), ...(p.py || [])].some(n => n.toLowerCase().includes(ql))).slice(0, 6).map(p => ({ p }));
  if (q && !PEOPLE.some(p => p.name === q)) items.push({ create: q });
  MP.inp = inp; MP.q = q; MP.items = items; MP.i = Math.min(MP.i, Math.max(0, items.length - 1));
  if (!MP.el) {
    MP.el = document.createElement('div');
    MP.el.className = 'pop mention';
    const el = MP.el;
    setTimeout(() => el.classList.add('live'), 700);
    MP.el.addEventListener('pointerdown', e => { const o = e.target.closest('[data-mi]'); if (o) { e.preventDefault(); pickMention(+o.dataset.mi); } });
    win.append(MP.el);
  }
  MP.el.innerHTML = items.length ? items.map((x, i) => x.p
    ? `<button class="opt${i === MP.i ? ' is-on' : ''}" style="--i:${i}" data-mi="${i}" data-pid="${x.p.id}"><i class="av lg" data-p="${x.p.id}"></i><b>${x.p.name}</b><small>${x.p.org || (x.p.aliases || []).join(' · ')}</small></button>`
    : `<button class="opt new${i === MP.i ? ' is-on' : ''}" style="--i:${i}" data-mi="${i}"><span class="plus-av"><i class="mgc_user_add_line"></i></span><b>新建「${x.create}」</b></button>`).join('')
    : `<div class="m-none">没有叫这个名字的人</div>`;
  hydrateAvatars(MP.el);
  const r = inp.getBoundingClientRect(), w = win.getBoundingClientRect();
  const caretX = Math.min(r.left + measure(inp, inp.value.slice(0, inp.selectionStart - q.length - 1)), r.right - 260);
  MP.el.style.left = `${caretX - w.left - 8}px`;
  const below = r.bottom + 8 + MP.el.offsetHeight < w.bottom - 8;
  MP.el.style.top = below ? `${r.bottom - w.top + 8}px` : `${r.top - w.top - 8 - MP.el.offsetHeight}px`;
  MP.el.classList.toggle('flip', !below);
  MP.el.style.setProperty('--bx', `${Math.max(12, r.left + measure(inp, inp.value.slice(0, inp.selectionStart - q.length - 1)) - w.left - 8 - parseFloat(MP.el.style.left) + 4)}px`);
}
const measure = (inp, s) => { const c = measure.c || (measure.c = document.createElement('canvas').getContext('2d')); c.font = getComputedStyle(inp).font; return c.measureText(s).width; };
function closeMention() {
  const el = MP.el;
  if (el) { el.classList.add('out'); el.addEventListener('animationend', e => { if (e.target === el) el.remove(); }); setTimeout(() => el.remove(), 300); }
  MP.el = null; MP.items = []; MP.i = 0;
}
function pickMention(i) {
  const x = MP.items[i], inp = MP.inp;
  if (!x || !inp) return;
  const p = x.p || newPerson(x.create);
  const pos = inp.selectionStart, start = pos - MP.q.length - 1;
  inp.value = inp.value.slice(0, start) + '@' + p.name + ' ' + inp.value.slice(pos);
  const c = start + p.name.length + 2;
  inp.setSelectionRange(c, c);
  closeMention();
  inp.focus();
}
function mentionKey(e) {
  if (!MP.el || !MP.items.length) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); MP.i = (MP.i + (e.key === 'ArrowDown' ? 1 : -1) + MP.items.length) % MP.items.length; updateMention(MP.inp); return true; }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(MP.i); return true; }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMention(); return true; }
  return false;
}

function openNewPerson() {
  const ul = $('.pp-list');
  if (!ul) return;
  const cur = $('.pp-new input', ul);
  if (cur) return cur.focus();
  const li = document.createElement('li');
  li.className = 'pp-row pp-new born';
  li.innerHTML = '<i class="av xl"><i class="mgc_user_add_line"></i></i><input placeholder="名字，回车保存" autocomplete="off" spellcheck="false">';
  ul.prepend(li);
  const inp = $('input', li);
  inp.focus();
  const close = () => !li.classList.contains('removing') && collapseOut(li, () => li.remove());
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Enter') {
      e.preventDefault();
      const n = inp.value.trim();
      if (!n) return shake(li);
      if (PEOPLE.some(p => p.name === n)) { shake(li); A.person = PEOPLE.find(p => p.name === n).id; return renderPage(false); }
      A.person = newPerson(n).id; renderPage(false); $('.pp-detail')?.classList.add('swap');
    }
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (li.isConnected && !inp.value.trim()) close(); }, 120));
}
function pagePeople() {
  const cur = personOf(A.person) || PEOPLE[0];
  const list = `<ul class="pp-list" data-enter>${PEOPLE.map(p => `
    <li class="pp-row${p === cur ? ' is-on' : ''}" data-act="person" data-id-p="${p.id}" data-pid="${p.id}">
      <i class="av xl" data-p="${p.id}"></i>
      <span class="pp-tx"><b>${p.name}</b><small>${p.org || p.tags?.join(' · ') || '—'}</small></span>
      <span class="num pp-n">${mentionsOf(p).length || ''}</span>
    </li>`).join('')}</ul>`;
  if (!cur) return head('联系人', '0 人') + list;
  const ms = mentionsOf(cur);
  const kv = [['也叫', (cur.aliases || []).join('、')], ['在哪', cur.org], ['生日', cur.birthday], ['标签', (cur.tags || []).join('、')]].filter(x => x[1]);
  const detail = `<section class="pp-detail" data-enter data-pid="${cur.id}">
      <label class="pp-av" data-tip="拖入或点击更换头像">
        <i class="av xxl" data-p="${cur.id}"></i>
        <span class="pp-av-hint"><i class="mgc_pic_2_line"></i></span>
        <input type="file" accept="image/*" data-avatar-for="${cur.id}" hidden>
      </label>
      <h2 class="pp-name">${cur.name}</h2>
      ${sayHTML('person:' + cur.id)}
      ${cur.note ? `<p class="pp-note">${cur.note}</p>` : ''}
      <dl class="pp-kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <h3 class="sec-label">提到 ${cur.name}<span class="sec-count num">${ms.length}</span></h3>
      <ul class="pp-ms" id="pp-ms">${ms.map(m => `<li data-day="${m.k}"><span class="num">${mdShort(m.k)}</span><span class="pp-mtx">${m.html}</span></li>`).join('') || '<li class="pp-empty">在日记里写 @' + cur.name + '，就会出现在这里</li>'}</ul>
    </section>`;
  return head('联系人', `${PEOPLE.length} 人`, `<button class="btn ghost" data-act="person-new"><i class="mgc_user_add_line"></i>新建</button>`) + `<div class="people">${list}${detail}</div>`;
}
document.addEventListener('change', e => {
  const id = e.target.dataset?.avatarFor;
  if (id) setAvatarFromFile(personOf(id), e.target.files[0]);
});
document.addEventListener('dragover', e => { const z = e.target.closest?.('.pp-av'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', e => e.target.closest?.('.pp-av')?.classList.remove('over'));
document.addEventListener('drop', e => {
  const z = e.target.closest?.('.pp-av');
  if (!z) return;
  e.preventDefault(); z.classList.remove('over');
  setAvatarFromFile(personOf(z.querySelector('input').dataset.avatarFor), e.dataTransfer.files[0]);
});
/* ---------- one-sentence summaries ----------
   Glue words stay light; only the facts are dark, and every fact is something you can press.
   At most three facts, so the sentence never runs past two lines. */
const LANG = P.get('lang') === 'en' ? 'en' : 'zh';
const L = (zh, en) => LANG === 'en' ? en : zh;
const num = (v, k) => `<b class="n" data-k="${k}" data-v="${v}">${v}</b>`;
const sv = (inner, attrs = '', cls = '') => `<a class="sv${cls ? ' ' + cls : ''}" ${attrs}>${inner}</a>`;
const whoIn = html => [...new Set([...html.matchAll(/class="av" data-p="([^"]+)"/g)].map(m => personOf(m[1])?.name).filter(Boolean))];
const whoList = ns => ns.map(n => T.who([n])).join(L('、', ', '));
const dayWord = k => k === TODAY ? L('今天', 'today') : k === addDays(TODAY, -1) ? L('昨天', 'yesterday') : md(k);
const bareTpl = document.createElement('template');
function bare(html) {
  bareTpl.innerHTML = html;
  bareTpl.content.querySelectorAll('.tok.time, .tok.date, .tok.count, .tok.money, .tok.live, .tok.carry, .tok.tag, .tok.link').forEach(e => e.remove());
  return bareTpl.innerHTML.replace(/\s+/g, ' ').trim();
}
function linesOf(test) {
  const out = [];
  for (const k of Object.keys(days).sort().reverse()) {
    for (const t of allTasks(k)) if (test(t.text)) out.push({ k, html: t.text, task: t });
    for (const n of days[k].notes) if (test(n)) out.push({ k, html: n });
  }
  return out;
}
function projData(id) {
  const p = projOf(id);
  if (!p) return null;
  const ls = linesOf(h => h.includes(`data-proj="${p.id}"`));
  const tally = new Map();
  ls.forEach(l => whoIn(l.html).forEach(n => tally.set(n, (tally.get(n) || 0) + 1)));
  const people = [...tally].sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ p: personOf(n), c }));
  return { p, ls, open: ls.filter(l => l.task && l.task.st !== 2), people, last: ls[0]?.k };
}

function sayDay(k) {
  const d = days[k], all = allTasks(k);
  if (!d || !all.length) return null;
  const facts = [];
  let shape;
  if (k > TODAY) {
    shape = 'future';
    facts.push(L(`这天已经排了 ${sv(num(all.length, 'all') + ' 件', 'data-act="say-to" data-to=".tasks.first"')}`, `${sv(num(all.length, 'all') + ' things', 'data-act="say-to" data-to=".tasks.first"')} already planned`));
  } else if (k < TODAY) {
    const ad = all.filter(t => t.st === 2).length;
    shape = ad === all.length ? 'past-all' : 'past';
    facts.push(ad === all.length
      ? L(`这天的 ${num(all.length, 'all')} 件，${sv('全做完了', 'data-act="say-to" data-to=".tasks.first"', 'cheer')}`, `all ${num(all.length, 'all')} ${sv('done', 'data-act="say-to" data-to=".tasks.first"', 'cheer')}`)
      : L(`这天 ${sv(num(all.length, 'all') + ' 件', 'data-act="say-to" data-to=".tasks.first"')}做完了 ${sv(num(ad, 'ad') + ' 件', 'data-act="say-to" data-to=".tasks.first"')}`, `${sv(num(ad, 'ad'), 'data-act="say-to" data-to=".tasks.first"')} of ${sv(num(all.length, 'all'), 'data-act="say-to" data-to=".tasks.first"')} done`));
    const ppl = whoIn([...all.map(t => t.text), ...d.notes].join(''));
    if (ppl.length) facts.push(L(`写到了 ${whoList(ppl.slice(0, 3))}`, `with ${whoList(ppl.slice(0, 3))}`));
  } else {
    const F = d.first, fd = F.filter(t => t.st === 2).length, go1 = 'data-act="say-to" data-to=".tasks.first"';
    if (F.length) {
      shape = fd === F.length ? 'all' : fd ? 'some' : F.some(t => t.st === 1) ? 'doing' : 'zero';
      facts.push(fd === F.length ? L(`最重要的 ${num(F.length, 'fl')} 件，${sv('都做完了', go1, 'cheer')}`, `the ${num(F.length, 'fl')} that matter most are ${sv('all done', go1, 'cheer')}`)
        : fd ? L(`最重要的 ${sv(num(F.length, 'fl') + ' 件', go1)}做完了 ${sv(num(fd, 'fd') + ' 件', go1)}`, `${sv(num(fd, 'fd'), go1)} of the ${sv(num(F.length, 'fl'), go1)} that matter most done`)
        : F.some(t => t.st === 1) ? L(`最重要的 ${sv(num(F.length, 'fl') + ' 件', go1)}，${sv(num(F.filter(t => t.st === 1).length, 'fi') + ' 件', go1)}正在做`, `${sv(num(F.filter(t => t.st === 1).length, 'fi'), go1)} of the ${sv(num(F.length, 'fl'), go1)} that matter most under way`)
        : L(`最重要的 ${sv(num(F.length, 'fl') + ' 件', go1)}都还在等你`, `${sv(num(F.length, 'fl') + ' important things', go1)} are waiting`));
    }
    const ev = all.find(t => t.st !== 2 && t.text.includes('tok time'));
    if (ev) {
      shape += '+' + ev.id;
      const tm = ev.text.match(/tok time[^>]*><i[^>]*><\/i>([^<]+)/)[1];
      facts.push(`${sv(`<i class="mgc_time_line"></i>${tm}`, `data-act="say-task" data-tid="${ev.id}"`)} ${bare(ev.text)}`);
    }
    const shop = derive().shop.filter(x => x.st !== 2).length;
    if (shop) { shape += '+shop'; facts.push(L(`还有 ${sv(num(shop, 'shop') + ' 件', 'data-view="lists" data-jump="l-shop"')}要买`, `${sv(num(shop, 'shop') + ' to buy', 'data-view="lists" data-jump="l-shop"')}`)); }
  }
  return { shape, html: facts.join(L('，', ', ')) + L('。', '.') };
}
function sayProj(id) {
  const d = projData(id);
  if (!d) return null;
  const o = d.open.length, go1 = 'data-act="say-to" data-to="#pj-open"';
  const facts = [o ? L(`还有 ${sv(num(o, 'o') + ' 件', go1)}没做完`, `${sv(num(o, 'o') + ' open', go1)}`) : L(`手上的事${sv('都做完了', go1, 'cheer')}`, `${sv('all done', go1, 'cheer')}`)];
  if (d.people.length) facts.push(L(`常和 ${whoList(d.people.slice(0, 2).map(x => x.p.name))} 一起`, `mostly with ${whoList(d.people.slice(0, 2).map(x => x.p.name))}`));
  if (d.last) facts.push(L(`最近一次是${sv(dayWord(d.last), `data-day="${d.last}"`)}`, `last written ${sv(dayWord(d.last), `data-day="${d.last}"`)}`));
  return { shape: o ? 'open' : 'done', html: facts.join(L('，', ', ')) + L('。', '.') };
}
function nextBirthday(b) {
  let k = `${TODAY.slice(0, 4)}-${b}`;
  if (k < TODAY) k = `${+TODAY.slice(0, 4) + 1}-${b}`;
  return { k, n: Math.round((D(k) - D(TODAY)) / 864e5) };
}
function sayPerson(id) {
  const p = personOf(id);
  if (!p) return null;
  const ms = mentionsOf(p), month = ms.filter(m => m.k.slice(0, 7) === TODAY.slice(0, 7)).length, facts = [];
  facts.push(month ? L(`这个月写到 ${p.name} ${sv(num(month, 'm') + ' 次', 'data-act="say-to" data-to="#pp-ms"')}`, `mentioned ${sv(num(month, 'm') + ' times', 'data-act="say-to" data-to="#pp-ms"')} this month`) : L(`这个月还没写到 ${p.name}`, `not mentioned this month`));
  const rec = ms.filter(m => /推荐/.test(m.html)).flatMap(m => m.html.match(/<a class="tok work"[\s\S]*?<\/a>/g) || [])[0];
  const proj = ms.flatMap(m => m.html.match(/<a class="tok proj"[\s\S]*?<\/a>/g) || [])[0];
  if (rec) facts.push(L(`推荐过 ${rec}`, `recommended ${rec}`));
  else if (proj) facts.push(L(`一起在做 ${proj}`, `working on ${proj}`));
  if (p.birthday) {
    const b = nextBirthday(p.birthday), at = `data-day="${b.k}" data-tip="${md(b.k)} · ${wd(b.k)}"`;
    facts.push(b.n ? L(`离生日还有 ${sv(num(b.n, 'bd') + ' 天', at)}`, `birthday in ${sv(num(b.n, 'bd') + ' days', at)}`) : L(`今天${sv('过生日', at, 'cheer')}`, `${sv('birthday today', at, 'cheer')}`));
  }
  return { shape: 'p', html: facts.join(L('，', ', ')) + L('。', '.') };
}
function sayFor(key) {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  return kind === 'day' ? sayDay(id) : kind === 'proj' ? sayProj(id) : kind === 'person' ? sayPerson(id) : kind === 'heat' ? sayHeat() : null;
}
function sayHTML(key) {
  const s = sayFor(key);
  return s ? `<p class="say" data-say="${key}" data-shape="${s.shape}" data-enter>${s.html}</p>` : '';
}
const sayState = () => new Map($$('#page .say').map(e => [e.dataset.say, { shape: e.dataset.shape, n: new Map($$('[data-k]', e).map(x => [x.dataset.k, x.dataset.v])) }]));
function sayAfter(el, prev) {
  if (!prev) return;
  if (prev.shape !== el.dataset.shape) {
    el.animate([{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    return;
  }
  $$('[data-k]', el).forEach(x => { const o = prev.n.get(x.dataset.k); if (o != null && o !== x.dataset.v) roll(x, o); });
}
/* Numbers count like an odometer: the old value leaves the way the new one arrives from. */
function roll(e, from) {
  const to = e.dataset.v, dir = parseFloat(to) > parseFloat(from) ? 1 : -1;
  e.innerHTML = `<span class="r-n">${to}</span><span class="r-o" aria-hidden="true">${from}</span>`;
  const o = e.lastChild;
  o.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-dir * 0.6}em)`, opacity: 0, filter: 'blur(2px)' }], { duration: 240, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => o.remove();
  e.firstChild.animate([{ transform: `translateY(${dir * 0.6}em)`, opacity: 0, filter: 'blur(2px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 460, delay: 70, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' });
  const host = e.closest('.sv') || e;
  host.classList.remove('bump'); void host.offsetWidth; host.classList.add('bump');
}
function refreshSay() {
  const prev = sayState();
  $$('#page .say').forEach(el => {
    const s = sayFor(el.dataset.say);
    if (!s || s.html === el._h) return;
    el.innerHTML = s.html; el._h = s.html; el.dataset.shape = s.shape;
    hydrateAvatars(el);
    sayAfter(el, prev.get(el.dataset.say));
  });
}
function ping(el) {
  if (!el) return;
  el.classList.remove('ping'); void el.offsetWidth; el.classList.add('ping');
  setTimeout(() => el.classList.remove('ping'), 1000);
}
function jumpList(j) {
  A.jump = j;
  const go1 = () => document.getElementById(j)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (A.view === 'lists') { placePill(); go1(); } else { go('lists'); setTimeout(go1, 120); }
}

function pageProject() {
  const d = projData(A.proj) || projData((A.proj = PROJECTS[0].id));
  const { p, ls, open, people } = d;
  const days1 = [...new Set(ls.map(l => l.k))];
  const tl = days1.map(k => `<li><button class="pj-d num" data-day="${k}" data-tip="${wd(k)}">${mdShort(k)}</button><div>${ls.filter(l => l.k === k).map(l =>
    `<p class="pj-l${l.task ? ` st-${l.task.st}` : ' note'}"${l.task ? ` data-tl="${l.task.id}"` : ''}><i class="mk"></i><span>${l.html}</span></p>`).join('')}</div></li>`).join('');
  return head(p.name, `${L('项目', 'Project')} · ${p.note}`, `<b class="pj big" style="--h:${p.h}">${[...p.name][0]}</b>`) +
    sayHTML('proj:' + p.id) +
    `<section class="block pj-sec" data-enter><h2 class="sec-label">${L('没做完', 'Open')}<span class="sec-count num">${open.length}</span></h2>
      <ul class="tasks pj-open" id="pj-open">${open.map(l => taskHTML(l.task, 0, `<span class="tok date pj-when" data-day="${l.k}">${dayWord(l.k)}</span>`)).join('') || `<li class="pj-empty">${L('没有了', 'Nothing left')}</li>`}</ul></section>` +
    (people.length ? `<section class="block pj-sec" data-enter><h2 class="sec-label">${L('一起的人', 'People')}</h2>
      <ul class="pj-people">${people.map(x => `<li data-act="who" data-p="${x.p.name}" data-pid="${x.p.id}"><i class="av xl" data-p="${x.p.id}"></i><b>${x.p.name}</b><small class="num">${x.c}</small></li>`).join('')}</ul></section>` : '') +
    `<section class="block pj-sec" data-enter><h2 class="sec-label">${L(`写到 ${p.name} 的地方`, `Mentions of ${p.name}`)}<span class="sec-count num">${ls.length}</span></h2><ol class="pj-tl">${tl}</ol></section>`;
}
/* ---------- heat: the week strip, unfolded ----------
   Each cell is one day; its depth is how much of that day got done. Days before the demo data are
   synthesised so the half-year reads like a real one. */
const HEAT_WEEKS = 26;
function heatVal(k) {
  if (k > TODAY) return undefined;
  if (days[k] && (allTasks(k).length || days[k].notes.length)) return dayProgress(k);
  if (k >= '2026-12-09' || k === '2026-12-02') return null;
  const h = hue(k + '~');
  if (k < '2026-12-02' && (h % 11 === 0 || (D(k).getDay() === 0 && h % 3 === 0))) return null;
  return 0.3 + ((hue(k) * 37) % 70) / 100;
}
const heatLvl = v => v === undefined ? 'f' : v === null ? 0 : v < 0.34 ? 1 : v < 0.6 ? 2 : v < 0.9 ? 3 : 4;
const heatStart = () => { const d = D(TODAY); return addDays(TODAY, -((d.getDay() + 6) % 7) - (HEAT_WEEKS - 1) * 7); };
function heatStats() {
  const start = heatStart(), ks = [];
  for (let k = start; k <= TODAY; k = addDays(k, 1)) ks.push(k);
  const on = k => heatVal(k) != null;
  const streak = [];
  for (let k = on(TODAY) ? TODAY : addDays(TODAY, -1); on(k); k = addDays(k, -1)) streak.unshift(k);
  let best = [], run = [];
  ks.forEach(k => { if (on(k)) { run.push(k); if (run.length > best.length) best = run.slice(); } else run = []; });
  return { streak, best, all: ks.filter(on) };
}
function sayHeat() {
  const s = heatStats(), m = set => `data-act="heat-mark" data-set="${set}"`;
  return { shape: 'h', html: L(
    `连续写了 ${sv(num(s.streak.length, 'st') + ' 天', m('streak'))}，这半年写了 ${sv(num(s.all.length, 'all') + ' 天', m('all'))}，最长连续 ${sv(num(s.best.length, 'best') + ' 天', m('best'))}。`,
    `${sv(num(s.streak.length, 'st') + '-day', m('streak'))} streak, ${sv(num(s.all.length, 'all') + ' days', m('all'))} written this half-year, longest run ${sv(num(s.best.length, 'best') + ' days', m('best'))}.`) };
}
function heatHTML() {
  const start = heatStart(), cells = [], months = [];
  let lastM = -1;
  for (let c = 0; c < HEAT_WEEKS; c++) {
    const m = D(addDays(start, c * 7)).getMonth();
    if (m !== lastM) { if (c < HEAT_WEEKS - 2 && (c > 0 || D(addDays(start, 14)).getMonth() === m)) months.push(`<span style="grid-column:${c + 1}">${L(`${m + 1}月`, 'JFMAMJJASOND'[m])}</span>`); lastM = m; }
    for (let r = 0; r < 7; r++) {
      const k = addDays(start, c * 7 + r), v = heatVal(k);
      cells.push(v === undefined
        ? `<i class="hc l-f" style="--c:${HEAT_WEEKS - 1 - c};--r:${r}"></i>`
        : `<button class="hc l-${heatLvl(v)}${k === TODAY ? ' is-today' : ''}${k === A.day ? ' is-sel' : ''}" style="--c:${HEAT_WEEKS - 1 - c};--r:${r}" data-hk="${k}" data-day="${k}" data-tip="${md(k)} ${wd(k)} · ${v === null ? L('没写', 'blank') : L(`做完 ${Math.round(v * 100)}%`, `${Math.round(v * 100)}% done`)}"></button>`);
    }
  }
  return `<section class="heat" id="heat"><div class="heat-in">
    ${sayHTML('heat:')}
    <div class="hm"><div class="hm-days">${[...L('一二三四五六日', 'MTWTFSS')].map((d, i) => `<span>${i % 2 ? '' : d}</span>`).join('')}</div>
      <div class="hm-body"><div class="hm-months" style="--cols:${HEAT_WEEKS}">${months.join('')}</div><div class="hm-grid" style="--cols:${HEAT_WEEKS}">${cells.join('')}</div></div></div>
    <div class="hm-legend">${L('少', 'Less')}${[0, 1, 2, 3, 4].map(l => `<i class="hc l-${l}"></i>`).join('')}${L('多', 'More')}</div>
  </div></section>`;
}
function toggleHeat(force) {
  if (A.view !== 'today') { A.heat = true; return go('today', { day: TODAY, force: true }); }
  const on = force ?? !A.heat;
  if (on === A.heat && (on === !!$('#heat'))) return;
  A.heat = on;
  $$('.wk-more').forEach(b => { b.classList.toggle('on', on); b.dataset.tip = on ? L('收起', 'Fold') : L('展开半年', 'Unfold half a year'); });
  if (on) {
    $('#page .pg-head').insertAdjacentHTML('afterend', heatHTML());
    const el = $('#heat'), s = $('.say', el);
    s._h = sayFor('heat:').html;
    const h = el.offsetHeight;
    el.style.height = '0px'; el.classList.add('unfold');
    void el.offsetHeight;
    el.style.height = h + 'px';
    setTimeout(() => { el.style.height = ''; }, 560);
    setTimeout(() => el.classList.remove('unfold'), 1100);
  } else {
    const el = $('#heat');
    if (!el) return;
    el.style.height = el.offsetHeight + 'px';
    void el.offsetHeight;
    el.classList.add('fold');
    el.style.height = '0px';
    setTimeout(() => el.remove(), 380);
  }
}
function heatMark(set) {
  const ks = heatStats()[set] || [], step = Math.min(30, 600 / Math.max(1, ks.length));
  ks.forEach((k, i) => { const c = $(`.hc[data-hk="${k}"]`); if (c) setTimeout(() => { c.classList.remove('mark'); void c.offsetWidth; c.classList.add('mark'); setTimeout(() => c.classList.remove('mark'), 900); }, i * step); });
}
function lightDay(k) {
  $$(`.week [data-day="${k}"], .hc[data-hk="${k}"]`).forEach(e => { e.classList.remove('lit'); void e.offsetWidth; e.classList.add('lit'); setTimeout(() => e.classList.remove('lit'), 1700); });
}
/* ---------- sky: the day's weather ----------
   Each palette brings a painted sky and three small characters, one per 最重要的事.
   Finishing them is what changes the weather. */
const PALS = { base: '默认', summer: '盛夏', rain: '雨后' };
A.pal = PALS[P.get('pal')] ? P.get('pal') : PALS[localStorage.inkPal] ? localStorage.inkPal : 'base';
root.dataset.pal = A.pal;
const WIRE = [34, 74, 26];
const wireY = x => { const t = x / 100; return (1 - t) ** 2 * WIRE[0] + 2 * (1 - t) * t * WIRE[1] + t * t * WIRE[2]; };
const TIES = ['#4fa3d9', '#f0b64a', '#e8798a'];
const GLORY = ['#2d6bff', '#e6397f', '#8a4dff'];
const teru = i => `<svg class="teru" viewBox="0 0 40 66" style="--tie:${TIES[i % 3]}">
  <path class="str" d="M20 0V12"/>
  <path class="cloth" d="M11.5 29C9 39 7 49 4 58q5-3 8 1 4-4 8 1 4-5 8-1 3-4 8-1c-3-9-5-19-7.5-29z"/>
  <circle class="head" cx="20" cy="22" r="11"/>
  <path class="tie" d="M12 31q8 4.5 16 0"/>
  <g class="face f0"><path d="M14.5 22.5h3.2M22.3 22.5h3.2"/></g>
  <g class="face f1"><circle cx="16" cy="22" r="1.4"/><circle cx="24" cy="22" r="1.4"/></g>
  <g class="face f2"><path d="M14 23.2q2-2.8 4 0M22 23.2q2-2.8 4 0M17.4 26.2q2.6 2.4 5.2 0"/><circle class="blush" cx="13.4" cy="26.4" r="1.9"/><circle class="blush" cx="26.6" cy="26.4" r="1.9"/></g>
</svg>`;
const lobes = (cx, cy, R) => {
  let d = '';
  for (let k = 0; k < 5; k++) {
    const a0 = (k * 72 - 90 - 36) * Math.PI / 180, a1 = (k * 72 - 90) * Math.PI / 180, a2 = (k * 72 - 90 + 36) * Math.PI / 180;
    const p = (a, r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
    d += (k ? '' : `M${p(a0, R * 0.84)}`) + `Q${p(a1, R * 1.2)} ${p(a2, R * 0.84)}`;
  }
  return d + 'Z';
};
const rays = (cx, cy, R) => [0, 1, 2, 3, 4].map(k => { const a = (k * 72 - 90) * Math.PI / 180; return `M${cx} ${cy}L${(cx + Math.cos(a) * R).toFixed(1)} ${(cy + Math.sin(a) * R).toFixed(1)}`; }).join('');
const glory = i => `<svg class="glory" viewBox="0 0 48 60" style="--petal:${GLORY[i % 3]}">
  <path class="stem" d="M24 0c0 8-3 12 0 20"/>
  <path class="leaf" d="M24 7c6-5 14-2 13 5-5 2-10 0-13-5z"/>
  <g class="bud"><path d="M24 20c-5 8-4 18 0 22 4-4 5-14 0-22z"/><path class="twist" d="M24 23c-2 6 2 10 0 17"/></g>
  <g class="bloom"><path class="petal" d="${lobes(24, 38, 15)}"/><path class="star" d="${rays(24, 38, 13)}"/><circle class="throat" cx="24" cy="38" r="4.2"/></g>
</svg>`;
function skyHTML() {
  if (A.pal === 'base') return '';
  const F = dayOf(A.day).first.slice(0, 3), done = F.filter(t => t.st === 2).length;
  const xs = [[], [72], [62, 80], [55, 69, 83]][F.length];
  const draw = A.pal === 'rain' ? teru : glory;
  const line = A.pal === 'rain'
    ? `<path class="wire" d="M0 ${WIRE[0]}Q50 ${WIRE[1]} 100 ${WIRE[2]}"/>`
    : `<path class="vine" d="M0 ${WIRE[0]}Q50 ${WIRE[1]} 100 ${WIRE[2]}"/>`;
  return `<div class="sky${F.length && done === F.length ? ' clear' : ''}" style="--clear:${F.length ? done / F.length : 0}" data-enter>
    <i class="sky-a"></i><i class="sky-b"></i><i class="rain"></i><i class="rays"></i>
    <svg class="sky-line" viewBox="0 0 100 230" preserveAspectRatio="none">${line}</svg>
    ${F.map((t, i) => `<button class="charm st-${t.st}" data-act="charm" data-tid="${t.id}" data-tip="${t.plain}" style="--x:${xs[i]}%;--y:${wireY(xs[i]).toFixed(1)}px;--i:${i}">${draw(i)}</button>`).join('')}
  </div>`;
}
function refreshSky(changed) {
  const sky = $('#page .sky');
  if (!sky) return;
  const F = dayOf(A.day).first.slice(0, 3), done = F.filter(t => t.st === 2).length;
  sky.style.setProperty('--clear', F.length ? done / F.length : 0);
  sky.classList.toggle('clear', !!F.length && done === F.length);
  F.forEach(t => {
    const c = $(`.charm[data-tid="${t.id}"]`, sky);
    if (!c || c.classList.contains('st-' + t.st)) return;
    c.classList.remove('st-0', 'st-1', 'st-2');
    c.classList.add('st-' + t.st);
    if (t.id === changed) { c.classList.remove('swinging'); void c.offsetWidth; c.classList.add('swinging'); }
  });
}
function setPal(p) {
  if (!PALS[p] || p === A.pal) return;
  A.pal = p; localStorage.inkPal = p; root.dataset.pal = p;
  $$('.pal-switch button').forEach(b => b.classList.toggle('on', b.dataset.pal === p));
  if (A.view === 'today') renderPage(true);
}
document.body.insertAdjacentHTML('beforeend', `<div class="pal-switch">${Object.entries(PALS).map(([k, n]) => `<button data-pal="${k}" class="${k === A.pal ? 'on' : ''}"><i></i>${n}</button>`).join('')}</div>`);
document.addEventListener('click', e => { const b = e.target.closest('.pal-switch button'); if (b) setPal(b.dataset.pal); });
const PAGES = { today: pageToday, board: pageBoard, lists: pageLists, books: pageBooks, git: pageGit, people: pagePeople, project: pageProject };
function renderPage(animate = true, dir = 0) {
  const page = $('#page');
  page.className = 'page' + (['lists', 'books', 'git', 'board', 'people'].includes(A.view) ? ' wide' : '') + (A.view === 'board' ? ' xwide' : '');
  const prev = animate ? null : sayState();
  page.innerHTML = PAGES[A.view]();
  $$('[data-enter]', page).forEach((e, i) => e.style.setProperty('--i', i));
  $$('.say', page).forEach(e => { e._h = sayFor(e.dataset.say)?.html; if (prev) sayAfter(e, prev.get(e.dataset.say)); });
  if (animate) {
    const cls = dir > 0 ? 'day-swap-next' : dir < 0 ? 'day-swap-prev' : 'view-in';
    page.classList.add(cls);
    page.addEventListener('animationend', () => page.classList.remove(cls), { once: true });
  }
  tickLive();
  hydrateAvatars();
  if (A.view === 'lists') placeWorkThumb();
}
function placeWorkThumb() {
  const on = $('.seg[data-seg="work"] .is-on'), th = on && $('.seg[data-seg="work"] .thumb');
  if (!th) return;
  th.style.transition = 'none';
  th.style.setProperty('--tw', on.offsetWidth + 'px');
  th.style.translate = `${on.offsetLeft}px 0`;
  void th.offsetWidth; th.style.transition = '';
}
function go(view, opts = {}) {
  if (!VIEWS.includes(view)) return;
  const same = A.view === view && (!opts.day || opts.day === A.day);
  let dir = 0;
  if (opts.day) { dir = opts.day > A.day ? 1 : opts.day < A.day ? -1 : 0; A.day = opts.day; }
  A.view = view;
  if (same && !opts.force) return;
  A.focus = null;
  renderToolbar();
  renderPage(true, view === 'today' && opts.day ? dir : 0);
  $('#scroller').scrollTop = 0;
  $('#toolbar').classList.remove('scrolled');
  placePill();
}
function stepDay(n) {
  const k = addDays(A.day, n);
  if (A.view !== 'today') return go('today', { day: k });
  go('today', { day: k });
}

/* ---------- add / delete / tomorrow ---------- */
function openAdd(sec = 'first') {
  if (A.view !== 'today') go('today');
  const ul = $(`.tasks[data-sec="${sec}"]`) || $('.tasks');
  if (!ul) return;
  $('.add-input')?.remove();
  const li = document.createElement('li');
  li.className = 'task add-input born';
  li.innerHTML = `<span class="box ghost"><svg viewBox="0 0 20 20"><circle class="ring" cx="10" cy="10" r="9.25"/></svg></span><div class="body"><input class="line" placeholder="写下要做的事，#标签 《书名》 都会被认出来" /></div>`;
  ul.append(li);
  const inp = li.querySelector('input');
  inp.value = A.drafts[sec] || '';
  inp.focus();
  inp.select();
  inp.addEventListener('input', () => { A.drafts[sec] = inp.value; updateMention(inp); });
  inp.addEventListener('keydown', e => {
    if (mentionKey(e)) return;
    if (e.key === 'Escape') { e.stopPropagation(); closeMention(); collapseOut(li, () => li.remove()); }
    if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); delete A.drafts[sec]; commitAdd(sec, inp.value.trim()); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { closeMention(); li.isConnected && !inp.value && !li.classList.contains('removing') && collapseOut(li, () => li.remove()); }, 120));
}
function parseLine(s) {
  let kind = null, work = null;
  const html = s
    .replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(new RegExp(`(^|[^\\w#@/])(${PROJECTS.map(p => p.name).join('|')})(?!\\w)`, 'gi'), (_, pre, n) => pre + T.proj(n))
    .replace(/《(.+?)》/g, (_, n) => { kind = 'book'; work = n; return T.work(n, 'book'); })
    .replace(/#([\u4e00-\u9fa5\w]+)/g, (_, n) => T.tag(n))
    .replace(/@([\u4e00-\u9fa5\w]+)/g, (m, n) => personOf(n) ? T.who([personOf(n).name]) : m);
  return { html, kind, work };
}
function commitAdd(sec, raw) {
  const { html, kind, work } = parseLine(raw);
  const list = dayOf(A.day)[sec];
  const t = mk(0, html, raw);
  list.push(t);
  A.focus = t.id;
  recordChange(`journal/${A.day}.md`, t.id, '', `- [ ] ${raw}`, `新增「${raw}」`);
  renderPage(false);
  const el = $(`[data-id="${t.id}"]`);
  el?.classList.add('born');
  refreshMeta();
  undoable('新增', () => {
    const drop = () => { list.splice(list.indexOf(t), 1); renderPage(false); refreshMeta(); };
    const e = $(`#page [data-id="${t.id}"]`);
    e ? collapseOut(e, drop) : drop();
  });
  if (kind) {
    BOOKS.unshift({ t: work, a: '待补全', st: 0, h: hue(work), from: A.day });
    toast({ type: 'info', icon: 'mgc_book_2', title: `《${work}》已加入书单`, sub: '从书名号认出来的', action: { label: '查看', fn: () => go('books') } });
  } else {
    toast({ type: 'ok', icon: 'mgc_add_circle', title: '已添加', sub: raw, life: 2200 });
  }
  openAdd(sec);
}
function removeTask(id) {
  const f = findTask(id);
  if (!f || f.parent) return;
  const el = $(`[data-id="${id}"]`);
  const { list, t } = f;
  const idx = list.indexOf(t);
  const done = () => {
    list.splice(idx, 1);
    recordChange(`journal/${f.k}.md`, id, `- ${MARK[t.st]} ${t.plain}`, '', `删除「${t.plain}」`);
    renderPage(false); refreshMeta();
  };
  if (el) { collapseOut(el, done); } else done();
  undoable('删除', () => { list.splice(idx, 0, t); renderPage(false); refreshMeta(); growIn(id); });
  toast({ type: 'bad', icon: 'mgc_delete_2', title: '已删除', sub: t.plain, action: { label: '撤销', kbd: '⌘Z', fn: runUndo } });
}
function moveTomorrow(id) {
  const f = findTask(id);
  if (!f || f.parent) return;
  const el = $(`[data-id="${id}"]`);
  const { list, t, sec, k } = f;
  const idx = list.indexOf(t);
  const nk = addDays(k, 1);
  const done = () => { list.splice(idx, 1); dayOf(nk)[sec].unshift(t); renderPage(false); refreshMeta(); };
  if (el) { el.classList.add('to-tomorrow'); collapseOut(el, done, 260); } else done();
  undoable('顺延', () => {
    const back = () => { const nl = dayOf(nk)[sec]; nl.splice(nl.indexOf(t), 1); list.splice(idx, 0, t); renderPage(false); refreshMeta(); growIn(id, 'from-tomorrow'); };
    const e = A.day === nk && $(`#page [data-id="${id}"]`);
    e ? collapseOut(e, back) : back();
  });
  toast({ type: 'info', icon: 'mgc_corner_up_right', title: `移到${wd(nk)}`, sub: t.plain, action: { label: '撤销', kbd: '⌘Z', fn: runUndo } });
}
function collapseOut(el, done, delay = 0) {
  el.style.height = el.offsetHeight + 'px';
  setTimeout(() => {
    el.classList.add('removing');
    el.style.height = '0px';
    setTimeout(done, 260);
  }, delay);
}
/* Mirror of collapseOut: an item coming back opens its own space so neighbours slide instead of jumping. */
function growIn(id, cls = 'born') {
  const el = $(`#page [data-id="${id}"]`);
  if (!el) return;
  const h = el.offsetHeight;
  el.classList.add('growing', 'grow-0', cls);
  el.style.height = '0px';
  void el.offsetHeight;
  el.classList.remove('grow-0');
  el.style.height = h + 'px';
  setTimeout(() => { el.style.height = ''; el.classList.remove('growing'); }, 380);
  const r = el.getBoundingClientRect(), s = $('#scroller')?.getBoundingClientRect();
  if (s && (r.top < s.top + 60 || r.top + h > s.bottom - 40)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
/* ---------- focus ---------- */
function focusables() { return $$('#page .task:not(.add-input), #page .card'); }
function setFocus(id, scroll = true) {
  A.focus = id;
  $$('#page .is-focus').forEach(e => e.classList.remove('is-focus'));
  const el = id && $(`#page [data-id="${id}"]`);
  if (el) { el.classList.add('is-focus'); if (scroll) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
function moveFocus(n) {
  const fs = focusables();
  if (!fs.length) return;
  const i = fs.findIndex(e => e.dataset.id === A.focus);
  const j = i < 0 ? (n > 0 ? 0 : fs.length - 1) : Math.min(fs.length - 1, Math.max(0, i + n));
  if (j === i) shake(fs[i]);
  setFocus(fs[j].dataset.id);
}

/* ---------- live timer ---------- */
let liveSecs = 2530;
function tickLive() {
  const s = liveSecs, h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  $$('[data-live]').forEach(e => e.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`);
}
setInterval(() => { liveSecs++; tickLive(); }, 1000);
setInterval(() => { $$('[data-ago]').forEach(e => e.textContent = fmtAt(commits[0])); }, 30000);

/* ---------- overlays ---------- */
const OV = $('#overlay');
let ovKind = null;
function openOverlay(kind, html) {
  closeOverlay(true);
  ovKind = kind;
  OV.innerHTML = `<div class="scrim" data-act="close-ov"></div>${html}`;
}
function closeOverlay(instant) {
  if (!ovKind) return;
  ovKind = null;
  if (instant) { OV.innerHTML = ''; return; }
  $$('.scrim, .sheet', OV).forEach(e => e.classList.add('out'));
  setTimeout(() => { if (!ovKind) OV.innerHTML = ''; }, 140);
}

const PAL = { q: '', seg: 0, sel: 0, items: [] };
const SEGS = [['mgc_grid', '全部'], ['mgc_check_circle', '任务'], ['mgc_bookmarks', '作品'], ['mgc_command', '命令']];
function palItems() {
  const tasks = Object.keys(days).sort().reverse().flatMap(k => allTasks(k).map(t => ({
    type: 1, k, t, name: t.plain, icon: ['mgc_round', 'mgc_semicircle_dash', 'mgc_check_circle'][t.st], h: 250,
    meta: k === TODAY ? '今天' : `${wd(k)} ${mdShort(k)}`,
    run: () => { go('today', { day: k }); setTimeout(() => { setFocus(t.id); flash(t.id); }, 60); },
  })));
  const works = [
    ...BOOKS.map(b => ({ type: 2, name: b.t, work: true, icon: 'mgc_book_2', h: 70, meta: `${b.a} · ${['想读', '在读', '读完'][b.st]}`, list: '书单', run: () => go('books') })),
    ...[['海街日记', '是枝裕和 · 2015'], ['花样年华', '王家卫 · 2000'], ['千与千寻', '宫崎骏 · 2001']].map(([n, m]) => ({ type: 2, name: n, work: true, icon: 'mgc_clapperboard', h: 350, meta: m, list: '影单', run: () => go('lists') })),
    ...[['晴天', '周杰伦'], ['Blue in Green', 'Miles Davis']].map(([n, m]) => ({ type: 2, name: n, icon: 'mgc_disc', h: 295, meta: m, list: '歌单', run: () => go('lists') })),
  ];
  const cmds = [
    ['立即同步', 'mgc_refresh_2', '⌘S', () => sync(true)],
    ['新建任务', 'mgc_add', 'N', () => openAdd('first')],
    ['今天', 'mgc_sunrise', '⌘1', () => go('today', { day: TODAY, force: true })],
    ['看板', 'mgc_columns_3', '⌘2', () => go('board')],
    ['清单', 'mgc_grid', '⌘3', () => go('lists')],
    ['书单', 'mgc_book_2', '⌘4', () => go('books')],
    ['同步与历史', 'mgc_git_branch', '⌘5', () => go('git')],
    ['联系人', 'mgc_contacts', '⌘6', () => go('people')],
    ['新建联系人', 'mgc_user_add', '', () => { go('people'); setTimeout(openNewPerson, 80); }],
    ['切换深色模式', 'mgc_moon', '⌘⇧L', toggleTheme],
    ['模拟：两台设备冲突', 'mgc_warning', '', simulateConflict],
    ['模拟：断网 / 联网', 'mgc_wifi_off', '', toggleOnline],
    ['快捷键', 'mgc_keyboard', '?', () => setTimeout(openCheat, 160)],
  ].map(([name, icon, kbd, run]) => ({ type: 3, name, icon, kbd, h: 220, run }));
  return [...tasks, ...works, ...cmds];
}
function openPalette(q = '') {
  PAL.q = q; PAL.sel = 0;
  PAL.items = palItems();
  openOverlay('pal', `
    <div class="sheet pal" role="dialog">
      <label class="p-in"><i class="mgc_search_line"></i><input id="pq" placeholder="搜索任务、作品、命令" value="${q}" autocomplete="off" spellcheck="false">
        <div class="seg">${SEGS.map((s, i) => `<button class="${i === PAL.seg ? 'is-on' : ''}" data-act="pseg" data-i="${i}" data-tip="${s[1]}" ${i === 0 ? 'data-kbd="Tab"' : ''}><i class="${s[0]}_${i === PAL.seg ? 'fill' : 'line'}"></i></button>`).join('')}<i class="thumb" style="translate:${PAL.seg * 38}px 0"></i></div>
      </label>
      <div class="p-res" id="pres"></div>
      <div class="p-foot"><span><kbd>↑</kbd><kbd>↓</kbd>选择</span><span><kbd>↵</kbd>打开</span><span><kbd>Tab</kbd>分类</span><span><kbd>esc</kbd>关闭</span></div>
    </div>`);
  const inp = $('#pq');
  inp.focus();
  inp.setSelectionRange(q.length, q.length);
  inp.addEventListener('input', () => { PAL.q = inp.value; PAL.sel = 0; renderPal(); });
  renderPal();
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const markQ = (s, q) => {
  if (!q) return esc(s);
  const i = s.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? esc(s) : esc(s.slice(0, i)) + `<mark>${esc(s.slice(i, i + q.length))}</mark>` + esc(s.slice(i + q.length));
};
function palFiltered() {
  const q = PAL.q.trim().toLowerCase();
  let xs = PAL.items.filter(x => !PAL.seg || x.type === PAL.seg);
  if (q) xs = xs.filter(x => x.name.toLowerCase().includes(q) || (x.meta || '').toLowerCase().includes(q));
  else {
    const cap = { 1: 4, 2: 3, 3: 4 };
    const seen = { 1: 0, 2: 0, 3: 0 };
    xs = xs.filter(x => PAL.seg || seen[x.type]++ < cap[x.type]);
  }
  return xs.slice(0, 40);
}
function renderPal() {
  const res = $('#pres');
  if (!res) return;
  const xs = palFiltered();
  PAL.view = xs;
  PAL.sel = Math.min(PAL.sel, Math.max(0, xs.length - 1));
  if (!xs.length) {
    res.innerHTML = `<div class="p-none"><i class="mgc_search_line"></i><span>没有找到「${esc(PAL.q)}」</span><button class="btn ghost" data-act="pal-add"><i class="mgc_add_line"></i>作为任务添加到今天</button></div>`;
    return;
  }
  const names = { 1: '任务', 2: '作品', 3: '命令' };
  let i = 0, html = '';
  for (const type of [1, 2, 3]) {
    const g = xs.filter(x => x.type === type);
    if (!g.length) continue;
    html += `<div class="p-group"><div class="p-head">${names[type]}<span class="cnt num">${g.length}</span></div>`;
    html += g.map(x => {
      const idx = xs.indexOf(x);
      const st = x.t ? ` st-${x.t.st}` : '';
      return `<div class="p-row${idx === PAL.sel ? ' is-on' : ''}${st}" data-act="prow" data-i="${idx}">
        <span class="wi" style="--h:${x.h}"><i class="${x.icon}_${x.type === 2 ? 'fill' : 'line'}"></i></span>
        ${x.work ? `<cite>${markQ(x.name, PAL.q.trim())}</cite>` : `<span class="txt">${markQ(x.name, PAL.q.trim())}</span>`}
        ${x.meta ? `<span class="meta">${markQ(x.meta, PAL.q.trim())}</span>` : ''}
        <span class="end">${x.list ? `<span class="in-list">${x.list}</span>` : ''}${x.kbd ? `<kbd>${x.kbd}</kbd>` : ''}${idx === PAL.sel ? '<i class="mgc_corner_down_left_line enter"></i>' : ''}</span>
      </div>`;
    }).join('');
    html += '</div>';
    i++;
  }
  res.innerHTML = html;
  $('.p-row.is-on', res)?.scrollIntoView({ block: 'nearest' });
}
function palMove(n) {
  if (!PAL.view?.length) return;
  PAL.sel = (PAL.sel + n + PAL.view.length) % PAL.view.length;
  renderPal();
}
function palSeg(i) {
  PAL.seg = (i + 4) % 4; PAL.sel = 0;
  const seg = $('.pal .seg');
  $$('button', seg).forEach((b, j) => { b.classList.toggle('is-on', j === PAL.seg); b.querySelector('i').className = `${SEGS[j][0]}_${j === PAL.seg ? 'fill' : 'line'}`; });
  $('.thumb', seg).style.translate = `${PAL.seg * 38}px 0`;
  renderPal();
}
function palRun(i = PAL.sel) {
  const x = PAL.view?.[i];
  if (!x) return;
  closeOverlay();
  x.run();
}
function flash(id) {
  const el = $(`[data-id="${id}"]`);
  if (!el) return;
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

function openCheat() {
  const g = (title, rows) => `<div><h3>${title}</h3><ul>${rows.map(([l, k]) => `<li><span>${l}</span><span class="kbd-group">${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}</span></li>`).join('')}</ul></div>`;
  openOverlay('cheat', `<div class="sheet cheat" role="dialog"><div class="cols">
    ${g('全局', [['搜索与命令', '⌘ K'], ['快捷键', '?'], ['收起侧栏', '⌘ \\'], ['深色模式', '⌘ ⇧ L'], ['撤销', '⌘ Z']])}
    ${g('导航', [['今天 / 看板 / 清单', '⌘ 1 2 3'], ['书单 / 同步 / 联系人', '⌘ 4 5 6'], ['前一天 / 后一天', '⌘ [ ]'], ['回到今天', 'T']])}
    ${g('任务', [['上一条 / 下一条', 'K J'], ['完成 / 重开', 'X'], ['依次切换三种状态', 'Space'], ['标为进行中', '⌥ 点按'], ['新建', 'N'], ['移到明天', '⌘ →'], ['删除', '⌫']])}
    ${g('同步', [['立即同步', '⌘ S'], ['同步历史', '⌘ 5']])}
  </div></div>`);
}

/* ---------- misc actions ---------- */
function toggleTheme() {
  const dark = root.dataset.theme !== 'dark';
  root.classList.add('theming');
  root.dataset.theme = dark ? 'dark' : 'light';
  setTimeout(() => root.classList.remove('theming'), 400);
}
function toggleOnline() {
  S.online = !S.online;
  if (!S.online) {
    clearTimeout(autoT);
    setSync('offline');
    toast({ type: 'warn', icon: 'mgc_wifi_off', title: '已离线', sub: '继续写，改动会先存在本地', life: 3600 });
  } else {
    setSync(S.changes.length ? 'dirty' : 'synced');
    toast({ type: 'info', icon: 'mgc_wifi', title: '已恢复联网', sub: S.changes.length ? `正在推送 ${S.changes.length} 处改动` : '', life: 2600 });
    if (S.changes.length) sync(false);
  }
}
function simulateConflict() {
  S.conflict = {
    file: 'journal/2026-12-14.md',
    mine: `<em>- [ ]</em> 跑步 <ins>5</ins> 公里 <span class="dt">#健康</span>`,
    theirs: `<em>- [</em><u class="mk">x</u><em>]</em> 跑步 <ins>3</ins> 公里 <span class="dt">#健康</span>`,
  };
  clearTimeout(autoT);
  setSync('conflict');
  toast({ type: 'warn', icon: 'mgc_warning', title: 'iPhone 也改了这一行', sub: '跑步 5 公里', action: { label: '去选', fn: () => go('git') }, life: 0 });
}
async function resolve(pick) {
  const sides = $$('.g-conflict .side');
  sides.forEach(s => s.classList.add(s.dataset.pick === pick || pick === 'both' ? 'picked' : 'dropped'));
  stack.filter(t => t.o.title.includes('iPhone')).forEach(dismiss);
  await wait(380);
  const f = days[TODAY].first.find(t => t.plain.startsWith('跑步'));
  if (f && pick !== 'mine') {
    if (pick === 'theirs') { f.text = f.text.replace('5 公里', '3 公里'); f.plain = '跑步 3 公里'; f.st = 2; }
    else days[TODAY].first.push(mk(2, `跑步 3 公里 ${T.tag('健康', 150)}`, '跑步 3 公里'));
  }
  S.conflict = null;
  const blk = $('.g-conflict')?.closest('.block');
  if (blk) { await new Promise(r => collapseOut(blk, r)); }
  commits.unshift({ h: hex(), at: Date.now(), dev: 'mac', day: TODAY, fresh: true,
    msg: `合并 · ${pick === 'mine' ? '保留这台 Mac' : pick === 'theirs' ? '保留 iPhone' : '两边都保留'}`,
    files: [{ p: 'journal/2026-12-14.md', a: 1, d: 1 }],
    diff: [['-', '- [ ] 跑步 5 公里 #健康'], ['+', pick === 'mine' ? '- [ ] 跑步 5 公里 #健康' : '- [x] 跑步 3 公里 #健康']] });
  S.state = 'syncing'; renderSync(); renderPage(false);
  await wait(700);
  setSync('synced');
  refreshMeta();
  toast({ type: 'ok', icon: 'mgc_git_merge', title: '冲突已解决', sub: `<code>${commits[0].h}</code> 已推送`, life: 3200 });
}
function setSidebar(on) {
  A.sidebar = on;
  win.classList.toggle('no-sb', !on);
  renderToolbar();
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act], [data-view], [data-day]');
  if (!el) return;
  const act = el.dataset.act;
  if (!act) {
    if (el.dataset.day) return go('today', { day: el.dataset.day });
    if (el.dataset.jump) return jumpList(el.dataset.jump);
    if (el.dataset.view) return go(el.dataset.view, { force: el.dataset.view === 'today', day: el.dataset.view === 'today' ? TODAY : undefined });
  }
  const host = el.closest('[data-id]');
  switch (act) {
    case 'cycle': {
      e.stopPropagation();
      const f = findTask(host.dataset.id);
      const next = e.altKey && !f.t.subs && !f.parent ? (f.t.st === 1 ? 0 : 1) : (f.t.st === 2 ? 0 : 2);
      if (!f.parent) setFocus(host.dataset.id, false);
      setStatus(host.dataset.id, next);
      break;
    }
    case 'delete': removeTask(host.dataset.id); break;
    case 'tomorrow': moveTomorrow(host.dataset.id); break;
    case 'add': openAdd(el.dataset.sec); break;
    case 'person': { if (A.person === el.dataset.idP) break; A.person = el.dataset.idP; renderPage(false); $('.pp-detail')?.classList.add('swap'); break; }
    case 'who': { const p = personOf(el.dataset.p); if (p) { A.person = p.id; go('people', { force: true }); } break; }
    case 'person-new': openNewPerson(); break;
    case 'heat': toggleHeat(); break;
    case 'charm': { const f = findTask(el.dataset.tid); if (f) setStatus(f.t.id, f.t.st === 2 ? 0 : 2); break; }
    case 'heat-mark': heatMark(el.dataset.set); break;
    case 'proj': { const id = el.dataset.proj; if (A.view === 'project' && A.proj === id) break; A.proj = id; go('project', { force: true }); break; }
    case 'work': { const k = el.dataset.kind; if (WORKS[k]) A.workKind = k; jumpList(WORKS[k] ? 'l-works' : 'l-' + k); break; }
    case 'say-task': { const t = $(`#page [data-id="${el.dataset.tid}"]`); setFocus(el.dataset.tid); ping(t); break; }
    case 'say-to': { const t = $(el.dataset.to); if (!t) break; t.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); [...t.children].forEach((x, i) => setTimeout(() => ping(x), i * 50)); break; }
    case 'palette': openPalette(); break;
    case 'cheat': openCheat(); break;
    case 'close-ov': closeOverlay(); break;
    case 'prev': stepDay(-1); break;
    case 'next': stepDay(1); break;
    case 'today': go('today', { day: TODAY }); break;
    case 'sidebar': setSidebar(!A.sidebar); break;
    case 'go-git': if (!e.target.closest('[data-act="sync"]')) go('git'); break;
    case 'sync': e.stopPropagation(); sync(true); break;
    case 'sec': {
      const s = el.closest('.sec');
      s.classList.toggle('collapsed');
      A.collapsed[s.classList.contains('collapsed') ? 'add' : 'delete'](s.dataset.sec);
      followPill(360);
      break;
    }
    case 'pseg': palSeg(+el.dataset.i); $('#pq')?.focus(); break;
    case 'prow': palRun(+el.dataset.i); break;
    case 'pal-add': { const q = PAL.q; closeOverlay(); go('today', { day: TODAY }); setTimeout(() => commitAdd('first', q), 80); break; }
    case 'workkind': {
      if (A.workKind === el.dataset.k) break;
      A.workKind = el.dataset.k; flipSeg(el);
      const st = $('.w-stage');
      st.classList.add('w-out');
      setTimeout(() => { renderPage(false); const n = $('.w-stage'); n.classList.add('w-in'); placeWorkThumb(); }, 160);
      break;
    }
    case 'bookseg': A.bookSeg = +el.dataset.i; flipSeg(el); renderPage(false); $$('.book').forEach(b => b.classList.add('born')); break;
    case 'mode': {
      S.mode = +el.dataset.i; flipSeg(el);
      toast({ type: 'info', icon: 'mgc_history', title: `自动同步 · ${['保存后', '每 5 分钟', '仅手动'][S.mode]}`, life: 2200 });
      break;
    }
    case 'restore':
    case 'fold': {
      if (e.target.closest('[data-act="restore"]')) {
        const h = el.closest('.commit').dataset.h;
        const c = { h: hex(), at: Date.now(), dev: 'mac', day: TODAY, fresh: true, msg: `恢复到 ${h}`, files: [{ p: `journal/${TODAY}.md`, a: 1, d: 1 }], diff: [] };
        commits.unshift(c);
        renderPage(false);
        toast({ type: 'info', icon: 'mgc_history_anticlockwise', title: `已恢复到 ${h}`, sub: '作为一次新的提交，历史不会丢', action: { label: '撤销', kbd: '⌘Z', fn: runUndo } });
        undoable('恢复', () => {
          const drop = () => { commits.splice(commits.indexOf(c), 1); renderPage(false); };
          const ce = A.view === 'git' && $(`.commit[data-h="${c.h}"]`);
          ce ? collapseOut(ce, drop) : drop();
        });
        break;
      }
      el.parentElement.classList.toggle('open');
      break;
    }
    case 'resolve': resolve(el.dataset.pick); break;
    case 'work': {
      const k = el.dataset.kind;
      if (k === 'book') go('books'); else go('lists');
      break;
    }
  }
});
function flipSeg(btn) {
  const seg = btn.parentElement;
  const i = [...seg.querySelectorAll('button')].indexOf(btn);
  $$('button', seg).forEach((b, j) => b.classList.toggle('is-on', j === i));
  const th = $('.thumb', seg);
  if (seg.dataset.seg === 'work') { th.style.setProperty('--tw', btn.offsetWidth + 'px'); th.style.translate = `${btn.offsetLeft}px 0`; }
  else th.style.translate = `${btn.offsetLeft - 3}px 0`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('.task, .card');
  if (t && !e.target.closest('[data-act]')) setFocus(t.dataset.id, false);
});

$('#scroller').addEventListener('scroll', e => {
  $('#toolbar').classList.toggle('scrolled', e.target.scrollTop > 28);
}, { passive: true });

document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key;
  if (ovKind === 'pal') {
    if (k === 'Escape') { e.preventDefault(); closeOverlay(); }
    else if (k === 'ArrowDown' || (e.ctrlKey && k === 'n')) { e.preventDefault(); palMove(1); }
    else if (k === 'ArrowUp' || (e.ctrlKey && k === 'p')) { e.preventDefault(); palMove(-1); }
    else if (k === 'Tab') { e.preventDefault(); palSeg(PAL.seg + (e.shiftKey ? -1 : 1)); }
    else if (k === 'Enter') { e.preventDefault(); palRun(); }
    else if (mod && k === 'k') { e.preventDefault(); closeOverlay(); }
    return;
  }
  if (ovKind) {
    if (k === 'Escape' || k === '?') { e.preventDefault(); closeOverlay(); }
    return;
  }
  const typing = e.target.matches?.('input, textarea, [contenteditable]');
  if (mod && k === 'k') { e.preventDefault(); return openPalette(); }
  if (typing) return;
  if (mod && /^[1-6]$/.test(k)) { e.preventDefault(); const v = VIEWS[+k - 1]; return v === 'today' ? go('today', { day: TODAY, force: true }) : go(v); }
  if (mod && k === '[') { e.preventDefault(); return stepDay(-1); }
  if (mod && k === ']') { e.preventDefault(); return stepDay(1); }
  if (mod && k === 's') { e.preventDefault(); return sync(true); }
  if (mod && k === 'z') { e.preventDefault(); return runUndo(); }
  if (mod && k === '\\') { e.preventDefault(); return setSidebar(!A.sidebar); }
  if (mod && e.shiftKey && k.toLowerCase() === 'l') { e.preventDefault(); return toggleTheme(); }
  if (mod && k === 'ArrowRight' && A.focus) { e.preventDefault(); return moveTomorrow(A.focus); }
  if (mod) return;
  if (k === '?') { e.preventDefault(); return openCheat(); }
  if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); return moveFocus(1); }
  if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); return moveFocus(-1); }
  if (k === 't') return go('today', { day: TODAY });
  if (k === 'y') return toggleHeat();
  if (k === 'n') { e.preventDefault(); return openAdd(document.activeElement?.closest?.('[data-sec]')?.dataset.sec || 'first'); }
  if (k === 'Escape') return setFocus(null);
  if (!A.focus) {
    if (k === ' ' || k === 'x') { e.preventDefault(); const fs = focusables(); if (fs[0]) { setFocus(fs[0].dataset.id); shake(fs[0]); } }
    return;
  }
  if (k === ' ') { e.preventDefault(); const f = findTask(A.focus); if (f) setStatus(A.focus, (f.t.st + 1) % 3); }
  if (k === 'x') { e.preventDefault(); const f = findTask(A.focus); if (f) setStatus(A.focus, f.t.st === 2 ? 0 : 2); }
  if (k === 'Backspace' || k === 'Delete') {
    e.preventDefault();
    const fs = focusables(), i = fs.findIndex(x => x.dataset.id === A.focus);
    const next = fs[i + 1] || fs[i - 1];
    const id = A.focus;
    removeTask(id);
    A.focus = next?.dataset.id || null;
    setTimeout(() => setFocus(A.focus, false), 300);
  }
});

/* ---------- boot ---------- */
if (P.get('sync') === 'dirty') {
  const t = days[TODAY].first[2];
  t.st = 2;
  S.changes.push({ file: `journal/${TODAY}.md`, key: t.id, del: '- [ ] 跑步 5 公里', add: '- [x] 跑步 5 公里', summary: '完成「跑步 5 公里」' });
  S.changes.push({ file: `journal/${TODAY}.md`, key: 'x2', del: '- [ ] 预约牙医', add: '- [/] 预约牙医', summary: '开始「预约牙医」' });
  S.state = 'dirty'; S.mode = 2;
}
if (P.get('sync') === 'offline') { S.online = false; S.state = 'offline'; }
if (P.get('sync') === 'syncing') { S.state = 'syncing'; }
if (P.get('f')) A.focus = days[TODAY].first[+P.get('f')]?.id;
if (P.get('sb') === '0') win.classList.add('no-sb'), A.sidebar = false;

renderSidebar();
renderToolbar();
renderPage(false);
$$('#page [data-enter]').forEach((e, i) => e.style.setProperty('--i', i + 3));
$$('#sidebar [data-enter]').forEach((e, i) => e.style.setProperty('--i', i));
requestAnimationFrame(() => placePill(true));
setTimeout(() => document.body.classList.remove('booting'), 1300);

if (P.get('sync') === 'conflict') simulateConflict();
if (P.get('k')) openPalette(P.get('q') || '');
if (P.get('c')) openCheat();
if (P.get('toast')) {
  toast({ type: 'ok', icon: 'mgc_check_circle', title: '完成 · 跑步 5 公里', action: { label: '撤销', kbd: '⌘Z', fn: runUndo }, life: 0 });
  toast({ type: 'info', icon: 'mgc_book_2', title: '《置身事内》已加入书单', sub: '从书名号认出来的', action: { label: '查看', fn: () => go('books') }, life: 0 });
  toast({ type: 'ok', icon: 'mgc_check_circle', title: '已推送 2 处改动', sub: '<code>b81f3d</code> → origin/main', life: 0 });
}
if (P.get('scroll')) setTimeout(() => { $('#scroller').scrollTop = +P.get('scroll'); }, 50);
