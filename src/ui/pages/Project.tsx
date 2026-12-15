import { projData } from '../../core/derive';
import { fmtShort, fmtWeekday, addDays, fmtMonthDay } from '../../core/dates';
import { S, L, useApp } from '../../app/store';
import { go, openPerson } from '../../app/actions';
import { TaskRow } from '../Task';
import { Line } from '../Tok';
import { Say } from '../Say';
import { Avatar, vars } from '../bits';
import { Head } from './Today';

export function ProjectPage() {
  const s = useApp();
  const lang = s.settings.lang;
  const id = s.ui.proj || s.vault.projects[0]?.id;
  const d = id ? projData(s.vault, id) : null;
  if (!d) {
    return (
      <>
        <Head title={L('项目', 'Projects')} sub={L('还没有项目', 'No projects yet')} />
        <p className="pj-empty">{L('在侧栏「项目」旁点 +，登记一个你常写到的名字。之后日记里写到它的行，都会归到这里。', 'Click + next to Projects in the sidebar and register a name you keep writing. Every line that mentions it will gather here.')}</p>
      </>
    );
  }
  const { project: p, lines, open, people } = d;
  const dayWord = (k: string) => (k === S.today ? L('今天', 'Today') : k === addDays(S.today, -1) ? L('昨天', 'Yesterday') : fmtMonthDay(k, lang));
  const days = [...new Set(lines.map(l => l.date))];
  return (
    <>
      <Head title={p.name} sub={`${L('项目', 'Project')}${p.note ? ' · ' + p.note : ''}`} right={<b className="pj big" style={vars({ '--h': p.h })}>{[...p.name][0]}</b>} />
      <Say k={'proj:' + p.id} />
      <section className="block pj-sec" data-enter="">
        <h2 className="sec-label">{L('没做完', 'Open')}<span className="sec-count num">{open.length}</span></h2>
        <ul className="tasks pj-open" id="pj-open">
          {open.map(l => l.task && <TaskRow key={l.task.id} t={l.task} date={l.date} meta={<span className="tok date pj-when" onClick={e => { e.stopPropagation(); go('today', { day: l.date }); }}>{dayWord(l.date)}</span>} />)}
          {!open.length && <li className="pj-empty">{L('没有了', 'Nothing left')}</li>}
        </ul>
      </section>
      {people.length > 0 && (
        <section className="block pj-sec" data-enter="">
          <h2 className="sec-label">{L('一起的人', 'People')}</h2>
          <ul className="pj-people">
            {people.map(x => (
              <li key={x.id} onClick={() => openPerson(x.id)}><Avatar name={x.id} size="xl" /><b>{s.vault.people.find(q => q.id === x.id)?.name ?? x.id}</b><small className="num">{x.count}</small></li>
            ))}
          </ul>
        </section>
      )}
      <section className="block pj-sec" data-enter="">
        <h2 className="sec-label">{L(`写到 ${p.name} 的地方`, `Mentions of ${p.name}`)}<span className="sec-count num">{lines.length}</span></h2>
        <ol className="pj-tl">
          {days.map(k => (
            <li key={k}>
              <button className="pj-d num" data-tip={fmtWeekday(k, lang)} onClick={() => go('today', { day: k })}>{fmtShort(k)}</button>
              <div>{lines.filter(l => l.date === k).map((l, i) => (
                <p key={i} className={'pj-l ' + (l.task ? `st-${l.task.st}` : 'note')}><i className="mk" /><span><Line text={l.text} date={k} /></span></p>
              ))}</div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
