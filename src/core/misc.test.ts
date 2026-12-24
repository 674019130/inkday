import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, fmtShort, fmtWhen, isKey, mondayOf, monthDayKey, nearestMonthDay, weekday } from './dates';
import { DICT, t } from './i18n';
import { joinLines, splitLines } from './lines';

describe('dates', () => {
  it('does calendar arithmetic in local time', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(daysBetween('2026-12-14', '2027-03-21')).toBe(97);
    expect(weekday('2026-12-14')).toBe(1);
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(fmtShort('2026-12-14')).toBe('12-14');
    expect(isKey('2026-02-30')).toBe(false);
    expect(isKey('2026-02-28')).toBe(true);
    expect(monthDayKey(2026, 2, 30)).toBeNull();
    expect(nearestMonthDay(1, 3, '2026-12-14')).toBe('2027-01-03');
    expect(nearestMonthDay(11, 30, '2026-12-14')).toBe('2026-11-30');
  });
});

describe('fmtWhen', () => {
  const at = (s: string) => new Date(`${s}:00`).getTime(), when = (s: string, lang: 'zh' | 'en') => fmtWhen(at(s), '2026-01-02', lang);
  it('says only as much of the day as is needed', () => {
    expect(when('2026-01-02T09:05', 'zh')).toBe('9:05');
    expect(when('2026-01-01T21:40', 'zh')).toBe('昨天 21:40');
    expect(when('2026-01-01T21:40', 'en')).toBe('yesterday 21:40');
    expect(when('2025-12-31T21:40', 'zh')).toMatch(/^2025年/);
  });
  it('names the day of a time earlier this year', () => {
    expect(fmtWhen(at('2026-12-20T14:20'), '2026-12-24', 'zh')).toBe('12月20日 14:20');
    expect(fmtWhen(at('2026-12-20T14:20'), '2026-12-24', 'en')).toBe('Dec 20, 14:20');
  });
});

describe('lines', () => {
  it('restores CRLF and the final newline', () => {
    const s = 'a\r\nb\r\n';
    const { lines, eol, crlf } = splitLines(s);
    expect(lines).toEqual(['a', 'b']);
    expect(joinLines(lines, eol, crlf)).toBe(s);
    expect(joinLines(['a'], false)).toBe('a');
  });
});

describe('i18n', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(DICT.en).sort()).toEqual(Object.keys(DICT.zh).sort());
    for (const lang of ['zh', 'en'] as const) for (const [k, s] of Object.entries(DICT[lang])) expect(s, `${lang}:${k}`).not.toBe('');
  });

  it('interpolates and pluralises', () => {
    expect(t('zh', 'sync.dirty', { n: 3 })).toBe('3 处改动');
    expect(t('en', 'sync.dirty', { n: 1 })).not.toMatch(/[{}]/);
    expect(t('en', 'sync.dirty', { n: 1 })).not.toBe(t('en', 'sync.dirty', { n: 2 }).replace('2', '1'));
    expect(t('en', 'no.such.key')).toBe('no.such.key');
  });
});
