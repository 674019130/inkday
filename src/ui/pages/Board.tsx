import { agenda } from '../../core/planning';
import { fmtMonthDay } from '../../core/dates';
import type { Task } from '../../core/model';
import { S, L, useApp } from '../../app/store';
import { TaskRow } from '../Task';
import { Head } from './Today';
import { cx, Icon } from '../bits';
import type { IconName } from '../icons';
import { useState } from 'react';

export function BoardPage() {
  const s = useApp();
  const lang = s.settings.lang;
  const [all2, setAll2] = useState(false);
  const [future, setFuture] = useState(false);
  const entries = agenda(s.vault.days, s.today);
  const upcoming = entries.filter(x => x.k > s.today).length;
  const items = entries.filter(x => future || x.k <= s.today);
  const col = (st: Task['st'], name: string, ic: IconName) => {
    const xs = items.filter(x => x.t.st === st);
    const shown = st === 2 && !all2 ? xs.slice(0, 5) : xs;
    const more = xs.length - shown.length;
    return (
      <section className={`col st-col-${st}`} data-enter="">
        <h2 className="col-h"><Icon n={ic} solid />{name}<span className="num">{xs.length}</span></h2>
        <ul className="col-body">
          {shown.map(({ t, k, sec }) => (
            <TaskRow key={t.id} t={t} date={k} card meta={<p className="card-meta"><span className={sec === 'first' ? 'dot-1' : 'dot-2'} />{k === S.today ? L('今天', 'Today') : fmtMonthDay(k, lang)}</p>} />
          ))}
          {!shown.length && <li className="col-empty"><Icon n={st === 2 ? 'celebrate' : 'inbox'} className="draw" /></li>}
          {more > 0 && <li className={cx('col-more')} onClick={() => setAll2(true)}>{L(`还有 ${more} 项`, `${more} more`)}</li>}
        </ul>
      </section>
    );
  };
  return (
    <>
      <Head title={L('看板', 'Board')} sub={L('全部未完成，最近七天完成', 'All open tasks and the last seven days of completions')}
        right={upcoming > 0 && <button className="btn ghost" aria-pressed={future} onClick={() => setFuture(!future)}>{future ? L('隐藏未来任务', 'Hide future tasks') : L(`显示未来任务 (${upcoming})`, `Show future tasks (${upcoming})`)}</button>} />
      <div className="board">
        {col(0, L('待办', 'To do'), 'todo-dash')}
        {col(1, L('进行中', 'Doing'), 'doing')}
        {col(2, L('完成', 'Done'), 'check-circle')}
      </div>
    </>
  );
}
