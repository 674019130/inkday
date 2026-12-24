import { it, expect } from 'vitest';
import { adopt, byLine, fresh, recognize, type Entry, type Hint, type Memory } from './records';
import { JournalIndex, shelves } from './journalIndex';
import { emptyDay, newTask } from './day';
import { addDays } from './dates';
import type { Vault } from './model';
import cases from '../../evaluation/matrix.json';
import blind from '../../evaluation/blind.json';
import hints from '../../evaluation/model.json';

const vault = (): Vault => ({
  days: {},
  works: [],
  quiet: ['Atlas'],
  people: [],
  places: [],
});
function score(data: typeof cases, offset: number) {
  const v = vault();
  let tp = 0,
    fp = 0,
    fn = 0,
    negative = 0,
    noise = 0;
  const problems: Record<string, number> = {};
  for (const [i, item] of data.entries()) {
    const found = recognize(item.text, v, hints[offset + i] as Hint[]);
    // The frozen set still labels one word as a project, a category that is gone.
    const missing = item.expected.filter((k) => k !== 'project');
    if (!missing.length) {
      negative++;
      if (found.length) noise++;
    }
    for (const f of found) {
      const j = missing.indexOf(f.kind);
      if (j < 0) {
        fp++;
        problems['extra ' + f.kind] = (problems['extra ' + f.kind] ?? 0) + 1;
      } else {
        tp++;
        missing.splice(j, 1);
      }
    }
    fn += missing.length;
    for (const m of missing) problems['miss ' + m] = (problems['miss ' + m] ?? 0) + 1;
  }
  return { tp, fp, fn, negative, noise, precision: tp / (tp + fp), recall: tp / (tp + fn), problems };
}
it('measures the frozen synthetic category matrix with offline V5 responses', () => {
  expect(hints.length).toBe(cases.length + blind.length);
  const metrics = score(cases, 0);
  console.log('matrix', JSON.stringify(metrics));
  expect(metrics.recall).toBeGreaterThan(0.99);
  expect(metrics.precision).toBeGreaterThan(0.99);
  expect(metrics.noise).toBe(0);
});
it('guards hand-written regressions after initial evaluation', () => {
  const regression = score(blind, cases.length);
  console.log('probes', JSON.stringify(regression));
  expect(regression.fp + regression.fn).toBe(0);
});
it('retains only active observations after an edit, ignored item or undo', () => {
  const v = vault(),
    date = '2026-01-01',
    index = new JournalIndex(),
    memory = fresh();
  const day = (v.days[date] = emptyDay(date, 'zh'));
  day.notes = '看完了《三体》';
  const [r] = index.collect(v, memory);
  expect(r).toMatchObject({ name: '三体', kind: 'work', phase: 'finished' });
  memory.edits[r.id] = null;
  expect(index.collect(v, memory)).toEqual([]);
  day.notes = '想去京都';
  expect(index.collect(v, memory)[0]).toMatchObject({ kind: 'place', name: '京都', phase: 'want' });
  day.notes = '';
  expect(index.collect(v, memory)).toEqual([]);
  day.notes = '看完了《三体》';
  expect(index.collect(v, memory)).toEqual([]);
  delete memory.edits[r.id];
  expect(index.collect(v, memory)).toEqual([r]);
});
it('does not treat code samples, postponed plans or forwarded sources as completed actions', () => {
  const v = vault(),
    day = (v.days['2026-12-01'] = emptyDay('2026-12-01', 'zh'));
  day.notes = '~~~\n看完了《三体》\n~~~\n`花了100元`';
  day.first = [newTask('去京都'), { ...newTask('想去深圳'), forwarded: '2026-12-02' }];
  expect(new JournalIndex().collect(v, fresh()).map((x) => [x.name, x.phase])).toEqual([['京都', 'plan']]);
});
it('simulates five years and validates incremental cache reuse', () => {
  const v = vault(),
    index = new JournalIndex(),
    memory = fresh();
  for (let i = 0; i < 1826; i++) {
    const k = addDays('2020-01-01', i),
      d = (v.days[k] = emptyDay(k, 'zh'));
    d.notes = '和 Sophia 去了深圳湾\n跑了5公里\n午餐花了35元\n看完了《三体》';
  }
  const t = performance.now();
  const initial = index.collect(v, memory);
  const next = performance.now();
  v.days['2020-01-01'].notes = '';
  const changed = index.collect(v, memory);
  console.log(
    '1826 days',
    initial.length,
    'entries',
    Math.round(next - t),
    'ms cold',
    Math.round(performance.now() - next),
    'ms warm',
  );
  expect(initial.length).toBe(1826 * 6);
  expect(changed.length).toBe(1825 * 6);
  expect(changed[0]).toBe(initial[0]);
});

it.each([
  ['准备去京都', 'place', '京都', 'plan'],
  ['明天下午三点开会', 'time', '明天下午三点', 'mentioned'],
  ['想去京都', 'place', '京都', 'want'],
  ['跑了 5 公里', 'exercise', '跑步', 'happened'],
  ['去过深圳湾', 'place', '深圳湾', 'visit'],
  ['午饭花了 HK$168', 'expense', 'HK$168', 'happened'],
  ['刚收到 168 元退款', 'refund', '168 元', 'happened'],
  ['已还款 500 元', 'repayment', '500元', 'happened'],
  ['终于看完了《沙丘》', 'work', '沙丘', 'finished'],
  ['开始读《三体》', 'work', '三体', 'active'],
  ['Sophia 推荐我读《活着》', 'work', '活着', 'recommended'],
  ['准备重温《黑镜》', 'work', '黑镜', 'later'],
  ['买了一双 899 的鞋', 'expense', '899', 'happened'],
  ['预算 3,000 元', 'budget', '3000元', 'plan'],
])('extracts exact values and intent from %s', (text, kind, name, phase) => {
  expect(recognize(text, vault())).toContainEqual(expect.objectContaining({ kind, name, phase }));
});
it.each([
  '他看完了《三体》',
  '明天想买 500 元的鞋',
  '今天没去跑步',
  '光看价格 399 元',
  '花了 30 分钟',
  '文档 https://example.com/跑步',
  '没读过《活着》',
  '价格 ¥1280',
  '我想去京都吗？',
])('does not invent a completed event for %s', (text) => {
  expect(recognize(text, vault()).filter((x) => ['visit', 'finished', 'happened'].includes(x.phase))).toEqual([]);
});
it('links across dates without overwriting the original source or a manual work', () => {
  const v = vault(),
    idx = new JournalIndex(),
    memory = fresh();
  const day = (v.days['2026-12-01'] = emptyDay('2026-12-01', 'zh'));
  day.notes = '和 Sophia 去了京都\n想看《三体》';
  const next = (v.days['2026-12-02'] = emptyDay('2026-12-02', 'zh'));
  next.notes = '和 Sophia 聊天\n看完了《三体》';
  memory.aliases.push({ kind: 'person', from: 'Sophia', to: 'Sophi' });
  const rows = idx.collect(v, memory);
  expect(rows.filter((x) => x.name === 'Sophi').map((r) => r.date)).toEqual([next.date, day.date]);
  expect(shelves(v, rows).works).toEqual([{ title: '三体', kind: 'book', st: 2 }]);
  expect(v.works).toHaveLength(0);
  v.works.push({ title: '三体', kind: 'film', st: 1 });
  expect(shelves(v, rows).works).toEqual(v.works);
  memory.muted = ['person'];
  expect(idx.collect(v, memory).some((x) => x.kind === 'person')).toBe(false);
  expect(day.notes).toContain('Sophia');
});
it('rejects weak candidates, never calls an old project name a person and tolerates emoji', () => {
  const v = vault();
  const fake = { span: 'Atlas', score: 0.99, label: 'person', source: 'model', decision: 'ask' };
  expect(recognize('💡 和 Atlas 讨论，Atlas 说要改', v, [fake])).toEqual([]);
  expect(recognize('💡 和 Orion 讨论', v, [{ ...fake, span: 'Orion' }]).map((r) => r.name)).toEqual(['Orion']);
  expect(
    recognize('今晚看报纸', v, [{ ...fake, label: 'film', span: '报纸', score: 0.15 }]).some((r) => r.kind === 'work'),
  ).toBe(false);
});
it('understands an ordered agenda until narrative resumes, even when the heading changes', () => {
  const v = vault(),
    day = (v.days['2026-12-03'] = emptyDay('2026-12-03', 'zh')),
    index = new JournalIndex();
  day.notes = '今天最重要的事：\n1. 晚上上课\n2. 在深圳湾跑步\n今天开会了';
  const first = index.collect(v, fresh());
  expect(first.filter((x) => x.kind === 'activity').map((x) => x.phase)).toEqual(['plan', 'happened']);
  expect(first.find((x) => x.kind === 'place')?.phase).toBe('plan');
  day.notes = day.notes.replace('今天最重要的事：', '回顾：');
  expect(index.collect(v, fresh()).find((x) => x.kind === 'place')?.phase).toBe('visit');
});
it.each([
  '有谁在深圳啊？',
  '我没吃午饭',
  '想去山顶看夕阳',
  '今天去体检中心接人',
  '下午看樱花',
  '最近有人去澳门么',
  '团购套票包括游泳和健身',
  '体育新闻：代表团参加游泳比赛',
])('abstains on casual mentions %s', (text) => {
  const span = text.includes('夕阳') ? '夕阳' : '樱花';
  expect(
    recognize(text, vault(), [
      { span, label: 'film', candidates: ['film'], score: 0.99, source: 'model', decision: 'ask' },
    ]).filter((r) => r.kind !== 'time'),
  ).toEqual([]);
});
it.each([
  '买了4条小鱼',
  '需要支付10分',
  '买了 15 斤水果',
  '影响到北京了',
  '拉同学去重庆小吃',
  '收到一条来自北京电视台的消息',
  '没吃午饭',
  '上课前准备去商场',
])('does not post quantities or names as settled transactions or visits: %s', (text) => {
  expect(recognize(text, vault()).filter((r) => r.kind === 'expense' || r.phase === 'visit')).toEqual([]);
});
it('keeps a future time across a comma but not across a sentence boundary', () => {
  const facts = recognize('明天下午四点，我去上课。昨晚吃了火锅', vault());
  expect(facts.map((x) => x.phase)).toEqual(['mentioned', 'plan', 'happened']);
});
it.each([
  '大家笑话我像搬家一样',
  '本来想去澳门，后来去不成了',
  '中午饭吃不上',
  '一年花2?',
  '希望见到看过《三体》的朋友',
])('filters comparisons, cancellations and hearsay %s', (text) => {
  expect(recognize(text, vault()).filter((x) => x.kind !== 'time')).toEqual([]);
});
it('does not promote display formats to film titles', () => {
  const h = { span: '3D', label: 'film', candidates: ['film'], score: 0.99, source: 'model', decision: 'auto' };
  expect(recognize('今天看3D电影', vault(), [h]).filter((x) => x.kind === 'work')).toEqual([]);
});
it('adopts memory saved with a category that no longer exists', () => {
  const old = {
    aliases: [{ kind: 'project', from: 'Zen', to: 'Zen 搜索' }, { kind: 'place', from: '深圳湾', to: '深圳' }],
    edits: { a: { kind: 'project', name: 'Zen' }, b: { name: 'Sophia' }, c: null },
    muted: ['project', 'time'],
  } as unknown as Memory;
  expect(adopt(old)).toEqual({ aliases: [{ kind: 'place', from: '深圳湾', to: '深圳' }], edits: { a: null, b: { name: 'Sophia' }, c: null }, muted: ['time'] });
});

it('puts everything found in one line under that line, days kept apart', () => {
  const e = (date: string, text: string, name: string): Entry => ({ id: date + name, date, text, name, kind: 'person', phase: 'mentioned', detail: '', via: 'rule' });
  const rows = [e('2026-12-22', '和 Leo、Mia 吃饭', 'Leo'), e('2026-12-22', '和 Leo、Mia 吃饭', 'Mia'), e('2026-12-21', '和 Leo、Mia 吃饭', 'Leo')];
  expect(byLine(rows).map((l) => [l.date, l.items.map((x) => x.name)])).toEqual([['2026-12-22', ['Leo', 'Mia']], ['2026-12-21', ['Leo']]]);
});
