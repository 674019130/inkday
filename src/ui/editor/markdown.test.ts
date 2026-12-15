import { describe, expect, it } from 'vitest';
import { parseMd, toMd } from './markdown';

const trip = (md: string) => toMd(parseMd(md));

describe('notes markdown', () => {
  it('keeps plain paragraphs and line breaks', () => {
    const md = '今天下雨，没去跑步。\n晚上读了一会儿书。\n\n第二段。';
    expect(trip(md)).toBe(md);
  });

  it('keeps inkday syntax untouched', () => {
    const md = '和 @小雨 去了西溪湿地 #健康 ↩12-14，读《海街日记》，12/16 14:30，花了 ¥30，见 https://inkday.app/x';
    expect(trip(md)).toBe(md);
  });

  it('round-trips the vault list shapes', () => {
    const md = [
      '- [ ] 买《置身事内》',
      '- [/] 在读',
      '- [x] 回复邮件',
      '- 普通一条',
      '  - 缩进一层',
    ].join('\n');
    expect(trip(md)).toBe(md);
  });

  it('round-trips ordered lists, quotes, rules, headings and code', () => {
    const md = [
      '### 小标题',
      '',
      '1. 第一',
      '2. 第二',
      '',
      '> 一句引用',
      '',
      '---',
      '',
      '```js',
      'const a = 1;',
      '```',
    ].join('\n');
    expect(trip(md)).toBe(md);
  });

  it('round-trips emphasis, code and links', () => {
    const md = '**重点**和*轻一点*，`code`，还有 [链接](https://example.com)';
    expect(trip(md)).toBe(md);
  });

  it('keeps math as written', () => {
    expect(trip('行内 $E=mc^2$ 结束')).toBe('行内 $E=mc^2$ 结束');
    expect(trip('$$\\int_0^1 x\\,dx$$')).toBe('$$\\int_0^1 x\\,dx$$');
  });

  it('reads an empty note as an empty document', () => {
    expect(toMd(parseMd(''))).toBe('');
  });

  it('starts an ordered list at the written number', () => {
    const md = '3. 三\n4. 四';
    expect(trip(md)).toBe(md);
  });
});
