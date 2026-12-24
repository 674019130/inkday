/* What a file of the journal is called on the page: its day, its person, its list. */
import { fmtMonthDay, fmtWeekday } from '../core/dates';
import { KEEPS_PATH, PLACES_PATH, WORKS_PATH, dateOf } from '../core/files';
import { S, L } from './store';

/** Files someone would recognise as a page of the journal. The rest is Inkday's own housekeeping. */
export const isPage = (path: string) => path.endsWith('.md') && !/(^|\/)\./.test(path);

export function pageName(path: string, long = false): string {
  const day = dateOf(path), { lang } = S.settings;
  if (day) {
    const year = day.slice(0, 4) === S.today.slice(0, 4) ? '' : L(`${day.slice(0, 4)}年`, `, ${day.slice(0, 4)}`);
    const date = lang === 'zh' ? year + fmtMonthDay(day, lang) : fmtMonthDay(day, lang) + year;
    return long ? `${date} ${fmtWeekday(day, lang)}` : date;
  }
  if (path === WORKS_PATH) return L('作品', 'Works');
  if (path === PLACES_PATH) return L('想去', 'Places');
  if (path === KEEPS_PATH) return L('惦记', 'On my mind');
  const base = path.split('/').pop()!.replace(/\.[^.]+$/, '');
  if (!path.startsWith('people/')) return base;
  const name = S.vault.people.find(p => p.id === base || p.avatar === path.slice('people/'.length))?.name ?? base;
  return isPage(path) ? name : L(`${name} 的头像`, `${name}’s photo`);
}
