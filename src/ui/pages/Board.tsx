import { addDays, dayNum, fmtMonthDay, fmtWeekday } from '../../core/dates';
import type { Task } from '../../core/model';
import { S, L, useApp } from '../../app/store';
import { TaskRow } from '../Task';
import { Head } from './Today';
import { cx } from '../bits';
import { useState } from 'react';

export function BoardPage() {
  const s = useApp();
  const lang = s.settings.lang;
  const [all2, setAll2] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(s.today, i - 5));
  const items = days.filter(k => s.vault.days[k]).flatMap(k => (['first', 'second'] as const).flatMap(sec => s.vault.days[k][sec].map(t => ({ t, k, sec }))));
  const col = (st: Task['st'], name: string, ic: string) => {
    const xs = items.filter(x => x.t.st === st);
    const shown = st === 2 && !all2 ? xs.slice(0, 5) : xs;
    const more = xs.length - shown.length;
    return (
      <section className={`col st-col-${st}`} data-enter="">
        <h2 className="col-h"><i className={`${ic}_fill`} />{name}<span className="num">{xs.length}</span></h2>
        <ul className="col-body">
          {shown.map(({ t, k, sec }) => (
            <TaskRow key={t.id} t={t} date={k} card meta={<p className="card-meta"><span className={sec === 'first' ? 'dot-1' : 'dot-2'} />{k === S.today ? L('今天', 'Today') : `${fmtWeekday(k, lang)} ${dayNum(k)}`}</p>} />
          ))}
          {!shown.length && <li className="col-empty"><i className={`mgc_${st === 2 ? 'celebrate' : 'inbox'}_line`} /></li>}
          {more > 0 && <li className={cx('col-more')} onClick={() => setAll2(true)}>{L(`还有 ${more} 项`, `${more} more`)}</li>}
        </ul>
      </section>
    );
  };
  return (
    <>
      <Head title={L('看板', 'Board')} sub={`${fmtMonthDay(days[0], lang)} – ${fmtMonthDay(days[6], lang)}`} />
      <div className="board">
        {col(0, L('待办', 'To do'), 'mgc_circle_dash')}
        {col(1, L('进行中', 'Doing'), 'mgc_semicircle_dash')}
        {col(2, L('完成', 'Done'), 'mgc_check_circle')}
      </div>
    </>
  );
}
