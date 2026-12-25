import { useLayoutEffect, useRef } from 'react';
import { S, useApp } from '../app/store';
import { $$ } from './fx';
import { cx } from './bits';
import { RecordsPage } from './pages/Records';
import { TodayPage } from './pages/Today';
import { BoardPage } from './pages/Board';
import { ListsPage } from './pages/Lists';
import { PeoplePage } from './pages/People';
import { GitPage } from './pages/Git';
import { AboutPage } from './pages/About';
import { SettingsPage } from './pages/Settings';
import { KeepsPage } from './pages/Keeps';
import { DaysPage } from './pages/Days';

const PAGES = { records: RecordsPage, today: TodayPage, days: DaysPage, board: BoardPage, lists: ListsPage, keeps: KeepsPage, people: PeoplePage, git: GitPage, settings: SettingsPage, about: AboutPage };

export function Page() {
  const { ui, settings } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const boot = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    $$('[data-enter]', el).forEach((e, i) => e.style.setProperty('--i', String(i + (boot.current ? 3 : 0))));
    // during a page transition (ui/motion.ts) the new page already fades in as a whole
    if (!boot.current && !document.documentElement.classList.contains('vt-page')) {
      const dir = S.ui.dir;
      const cls = dir > 0 ? 'day-swap-next' : dir < 0 ? 'day-swap-prev' : 'view-in';
      el.classList.add(cls);
      const done = () => el.classList.remove(cls);
      el.addEventListener('animationend', done, { once: true });
    }
    boot.current = false;
  }, [ui.nav]);
  const P = PAGES[ui.view] ?? TodayPage;
  return (
    <div ref={ref} key={ui.nav} id="page" className={cx('page', ['records', 'lists', 'git', 'board', 'people', 'settings'].includes(ui.view) && 'wide', ui.view === 'board' && 'xwide', ui.view === 'today' && settings.beside && 'beside')}>
      <P />
    </div>
  );
}
