import { describe, expect, it } from 'vitest';
import { pastedTasks } from './paste';

const texts = (s: string) => pastedTasks(s)?.map(t => t.text);

describe('pastedTasks', () => {
  it('leaves a single line alone', () => {
    expect(pastedTasks('买咖啡豆')).toBeNull();
    expect(pastedTasks('买咖啡豆\n\n')).toBeNull();
  });

  it('splits a numbered list and drops the line that introduces it', () => {
    const s = '今天最重要的事情：\n1. 中午去办签注\n2. 给任天一个 Zen 的安卓包，同时让她帮忙也测下 iOS\n3. inkday\n4. 搜索的 latest 怎么解决\n5. 晚上回家看看空调';
    expect(texts(s)).toEqual(['中午去办签注', '给任天一个 Zen 的安卓包，同时让她帮忙也测下 iOS', 'inkday', '搜索的 latest 怎么解决', '晚上回家看看空调']);
    expect(pastedTasks(s)!.every(t => t.st === 0 && !t.sub)).toBe(true);
  });

  it('keeps a colon line when nothing below it is a list item', () => {
    expect(texts('提醒：\n带伞')).toEqual(['提醒：', '带伞']);
  });

  it('understands bullets, Chinese numbering and CRLF', () => {
    expect(texts('- a\r\n• b\r\n1、c\r\n（2）d\r\n3)e\r\n4.f')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('does not read a decimal or a negative number as a list marker', () => {
    expect(texts('3.5 小时睡眠\n-5 度穿厚点')).toEqual(['3.5 小时睡眠', '-5 度穿厚点']);
  });

  it('reads Markdown checkboxes and indentation', () => {
    expect(pastedTasks('- [x] 写周报\n  - [/] 汇总数据\n- [ ] 发出去')).toEqual([
      { text: '写周报', st: 2, sub: false },
      { text: '汇总数据', st: 1, sub: true },
      { text: '发出去', st: 0, sub: false },
    ]);
  });

  it('turns plain lines into one task each', () => {
    expect(texts('买菜\n\n  \n洗衣服')).toEqual(['买菜', '洗衣服']);
  });
});
