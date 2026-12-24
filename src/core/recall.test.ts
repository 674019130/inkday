import { describe, expect, it } from 'vitest';
import type { Day } from './model';
import { emptyDay, newTask } from './day';
import { instances } from './rhythm';
import {
  agoLabel,
  dayHit,
  formatFavoritesReview,
  formatMemoriesReview,
  formatPeriodReview,
  formatPlanNote,
  formatSearchReview,
  journal,
  matches,
  memories,
  reviewExportName,
} from './recall';

function makeDay(date: string, init: Partial<Pick<Day, 'first' | 'second' | 'notes'>> = {}): Day {
  return {
    ...emptyDay(date, 'zh'),
    first: init.first ?? [],
    second: init.second ?? [],
    notes: init.notes ?? '',
  };
}

describe('recall Markdown export', () => {
  it('formats a weekly review in Chinese with stats, records, subtasks, schedule notes, and notes', () => {
    const prioDone = {
      ...newTask('发布 Inkday 2.2 #工作', 2),
      subs: [newTask('整理 changelog', 2), newTask('跑一遍测试', 2)],
    };
    const waitingOpen = {
      ...newTask('等设计确认配色', 1),
      plan: { hold: 'wait' as const, alarm: '15:00', delays: ['2026-04-14'] },
    };
    const forwarded = { ...newTask('已顺延任务', 0), forwarded: '2026-04-19' };

    const days: Record<string, Day> = {
      '2026-04-18': makeDay('2026-04-18', {
        first: [prioDone],
        second: [newTask('买咖啡豆', 2)],
        notes: '傍晚去公园散了步\n- 买了浅烘埃塞豆\n',
      }),
      '2026-04-17': makeDay('2026-04-17', {
        first: [waitingOpen, forwarded],
        second: [newTask('回复邮件', 0)],
        notes: '和 @Leo 聊了改版方向\n',
      }),
    };

    const all = journal(days, '2026-04-13', '2026-04-19');
    const top = new Set(instances(days).map((x) => x.t));
    const tasks = all.filter((h) => h.task && top.has(h.task));
    const done = tasks.filter((h) => h.task?.st === 2);
    const open = tasks.filter((h) => h.task?.st !== 2);
    const notes = all.filter((h) => h.kind === 'note');

    const md = formatPeriodReview({
      monthly: false,
      from: '2026-04-13',
      until: '2026-04-19',
      lang: 'zh',
      done,
      open,
      notes,
      records: [
        { kind: 'person', names: ['Leo', 'Mia'] },
        { kind: 'work', names: ['三体'] },
      ],
    });

    expect(md).toContain('# 周回顾 · 2026-04-13 – 2026-04-19');
    expect(md).toContain('> 完成 **2** 件 · 最重要的事 **1** 件 · 未完成 **2** 件');
    expect(md).toContain('## 提及\n- **人物**：Leo、Mia\n- **书影**：三体');
    expect(md).toContain('## 已完成\n\n### 2026-04-18 周六\n- [x] ★ 发布 Inkday 2.2 #工作\n  - [x] 整理 changelog\n  - [x] 跑一遍测试\n- [x] 买咖啡豆');
    expect(md).toContain('## 还未完成\n\n### 2026-04-17 周五\n- [/] ★ 等设计确认配色（等待 / 15:00 / 延期 1 次）\n- [ ] 回复邮件');
    expect(md).toContain('## 随记\n\n### 2026-04-18 周六\n- 傍晚去公园散了步\n- 买了浅烘埃塞豆');
    expect(md).not.toContain('已顺延任务');
    expect(md.endsWith('\n')).toBe(true);
    expect(md.endsWith('\n\n')).toBe(false);
  });

  it('formats a monthly review in English and handles empty periods cleanly', () => {
    const emptyMd = formatPeriodReview({
      monthly: true,
      from: '2026-04-01',
      until: '2026-04-30',
      lang: 'en',
      done: [],
      open: [],
      notes: [],
    });
    expect(emptyMd).toBe(
      '# Monthly Review · April 2026\n\n> **0** done · **0** that mattered most · **0** still open\n\nNothing here yet.\n',
    );
  });

  it('formats memories review with relative time labels and skips forwarded tasks', () => {
    const days: Record<string, Day> = {
      '2026-03-18': makeDay('2026-03-18', {
        first: [newTask('Finish draft', 2), { ...newTask('Carried item', 0), forwarded: '2026-03-19' }],
        notes: 'Quiet rainy afternoon\n',
      }),
      '2025-04-18': makeDay('2025-04-18', {
        second: [newTask('Visit Birdsong Books', 2)],
      }),
    };
    const dates = memories(days, '2026-04-18');
    expect(dates).toEqual(['2026-03-18', '2025-04-18']);
    expect(agoLabel('2026-03-18', '2026-04-18', 'en')).toBe('A month ago');
    expect(agoLabel('2025-04-18', '2026-04-18', 'en')).toBe('A year ago');
    expect(agoLabel('2024-04-18', '2026-04-18', 'en')).toBe('2 years ago');

    const md = formatMemoriesReview({ date: '2026-04-18', dates, days, lang: 'en' });
    expect(md).toContain('# Memories · 2026-04-18');
    expect(md).toContain('## A month ago · 2026-03-18 Wed');
    expect(md).toContain('- [x] ★ Finish draft');
    expect(md).toContain('- Quiet rainy afternoon');
    expect(md).not.toContain('Carried item');
    expect(md).toContain('## A year ago · 2025-04-18 Fri\n- [x] Visit Birdsong Books');
  });

  it('formats search results with active filter metadata', () => {
    const days: Record<string, Day> = {
      '2026-04-18': makeDay('2026-04-18', {
        first: [newTask('设计评审', 2)],
        notes: '设计稿很干净\n',
      }),
    };
    const hits = journal(days).filter((h) => matches(h, '设计', 'task', false));
    const md = formatSearchReview({
      query: '设计',
      typeLabel: '任务',
      from: '2026-04-01',
      until: '2026-04-30',
      fuzzy: true,
      hits,
      lang: 'zh',
    });
    expect(md).toContain('# 搜索结果');
    expect(md).toContain('> 关键词：设计 · 类型：任务 · 日期：2026-04-01 – 2026-04-30 · 模糊匹配 · 共 1 条');
    expect(md).toContain('## 2026-04-18 周六\n- [x] ★ 设计评审');
  });

  it('formats favorites including full-day stars and individual items', () => {
    const days: Record<string, Day> = {
      '2026-04-18': makeDay('2026-04-18', {
        first: [newTask('去西溪湿地', 2)],
        notes: '春风很舒服\n',
      }),
      '2026-04-15': makeDay('2026-04-15', {
        second: [newTask('整理书架', 0)],
      }),
    };
    const itemHit = journal(days, '2026-04-15', '2026-04-15')[0];
    const md = formatFavoritesReview({
      hits: [dayHit('2026-04-18'), itemHit],
      days,
      lang: 'zh',
    });
    expect(md).toContain('# 收藏回顾\n\n> 共 2 条');
    expect(md).toContain('## 2026-04-18 周六 · 整天\n- [x] ★ 去西溪湿地\n\n- 春风很舒服');
    expect(md).toContain('## 2026-04-15 周三\n- [ ] 整理书架');
  });

  it('generates clean filenames for every review tab and formats plan notes without duplicating alarm text', () => {
    expect(reviewExportName({ tab: 0, from: '2026-04-13', until: '2026-04-19' })).toBe(
      'inkday-week-2026-04-13_2026-04-19.md',
    );
    expect(reviewExportName({ tab: 1, from: '2026-04-01' })).toBe('inkday-month-2026-04.md');
    expect(reviewExportName({ tab: 2, date: '2026-04-18' })).toBe('inkday-memories-2026-04-18.md');
    expect(reviewExportName({ tab: 3, today: '2026-04-18' })).toBe('inkday-search-2026-04-18.md');
    expect(reviewExportName({ tab: 3, today: '2026-04-18', from: '2026-04-01', until: '2026-04-18' })).toBe(
      'inkday-search-2026-04-01_2026-04-18.md',
    );
    expect(reviewExportName({ tab: 4, today: '2026-04-18' })).toBe('inkday-favorites-2026-04-18.md');

    const tWithAlarm = { ...newTask('看牙医 15:00', 0), plan: { alarm: '15:00', repeat: 'week' as const, every: 2 } };
    expect(formatPlanNote(tWithAlarm, 'zh')).toBe('每 2 周');
    expect(formatPlanNote(tWithAlarm, 'en')).toBe('Every 2 weeks');
  });
});
