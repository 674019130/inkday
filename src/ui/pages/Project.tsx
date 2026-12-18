import { useRef, useState } from 'react';
import { projData } from '../../core/derive';
import { fmtShort, fmtWeekday, addDays, fmtMonthDay } from '../../core/dates';
import { S, L, useApp } from '../../app/store';
import { go, openPerson, removeProject, updateProject } from '../../app/actions';
import { TaskRow } from '../Task';
import { Line } from '../Tok';
import { Say } from '../Say';
import { Avatar, Icon, vars } from '../bits';
import { Head } from './Today';

export function ProjectPage() {
  const s = useApp();
  const lang = s.settings.lang;
  const [noteEdit, setNoteEdit] = useState(false);
  const noteCancel = useRef(false);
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
  const sub = noteEdit ? (
    <input className="pj-sub-ed" autoFocus defaultValue={p.note} placeholder={L('加一句项目备注…', 'Add a short note…')} spellCheck={false}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') { e.preventDefault(); noteCancel.current = true; setNoteEdit(false); return; }
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
      }}
      onBlur={e => {
        if (noteCancel.current) { noteCancel.current = false; return; }
        setNoteEdit(false);
        const next = e.currentTarget.value.trim();
        if (next !== p.note) updateProject(p.id, { note: next });
      }} />
  ) : (
    <span className="pj-sub" tabIndex={0} role="button" data-tip={L('点按编辑备注', 'Click to edit note')}
      onClick={() => setNoteEdit(true)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNoteEdit(true); } }}>
      {L('项目', 'Project')} · {p.note || L('加一句备注…', 'Add a note…')}
    </span>
  );
  const right = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <button type="button" className="btn ghost danger pj-del" data-tip={L('移除这个项目', 'Remove project')} aria-label={L('移除项目', 'Remove project')} onClick={() => removeProject(p.id)}>
        <Icon n="trash" />
      </button>
      <b className="pj big" style={vars({ '--h': p.h })}>{[...p.name][0]}</b>
    </div>
  );
  return (
    <>
      <Head title={p.name} sub={sub} right={right} />
      <Say k={'proj:' + p.id} />
      <section className="block pj-sec" data-enter="">
        <h2 className="sec-label">{L('没做完', 'Open')}<span className="sec-count num">{open.length}</span></h2>
        <ul className="tasks pj-open" id="pj-open">
          {open.map(l => l.task && (
            <TaskRow key={l.task.id} t={l.task} date={l.date}
              meta={<span className="tok date is-link pj-when" tabIndex={0} role="button" onClick={e => { e.stopPropagation(); go('today', { day: l.date }); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go('today', { day: l.date }); } }}>{dayWord(l.date)}</span>} />
          ))}
          {!open.length && <li className="pj-empty">{L('没有了', 'Nothing left')}</li>}
        </ul>
      </section>
      {people.length > 0 && (
        <section className="block pj-sec" data-enter="">
          <h2 className="sec-label">{L('一起的人', 'People')}</h2>
          <ul className="pj-people">
            {people.map(x => (
              <li key={x.id} tabIndex={0} role="button" onClick={() => openPerson(x.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPerson(x.id); } }}>
                <Avatar name={x.id} size="xl" /><b>{s.vault.people.find(q => q.id === x.id)?.name ?? x.id}</b><small className="num">{x.count}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="block pj-sec" data-enter="">
        <h2 className="sec-label">{L(`写到 ${p.name} 的地方`, `Mentions of ${p.name}`)}<span className="sec-count num">{lines.length}</span></h2>
        <ol className="pj-tl">
          {days.map(k => (
            <li key={k}>
              <button type="button" className="pj-d num" data-tip={fmtWeekday(k, lang)} onClick={() => go('today', { day: k })}>{fmtShort(k)}</button>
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
