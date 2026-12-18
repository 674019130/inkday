import {scheduleButton,scheduleLabel} from './Schedule';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type { SecKey, Task } from '../core/model';
import { S, L, emit, nextSt } from '../app/store';
import { addTask, addTasks, carryOver, editTask, moveTaskSec, moveToDay, moveTomorrow, removeTask, reorderTask, setFocus, setStatus } from '../app/actions';
import { Box, cx, vars, Icon } from './bits';
import { DatePop } from './DatePop';
import { Line } from './Tok';
import { useMention } from './Mention';
import { lineAll, lineDoc, linePlugins, lineText } from './editor/line';
import { follow } from './editor/tokens';
import { pastedTasks } from '../core/paste';

const prog = (t: Task) => (t.subs.length ? t.subs.filter(s => s.st === 2).length / t.subs.length : t.st === 1 ? 0.5 : 0);

/** Where the click that started an edit landed, so the caret appears right under the pointer. */
let clickAt: { id: string; x: number; y: number } | null = null;
let boardDragId: string | null = null;
export const getBoardDragId = () => boardDragId;
export const clearBoardDragId = () => { boardDragId = null; };

const startEdit = (id: string, e?: { clientX: number; clientY: number }) => {
  clickAt = e ? { id, x: e.clientX, y: e.clientY } : null;
  S.ui.editing = id;
  emit();
};

/** A changed, non-empty line is saved; anything else leaves the task as it was. */
const finishEdit = (id: string, old: string) => (v: string, how: EditEnd) => {
  if (S.ui.editing === id) S.ui.editing = null;
  if (how === 'escape') { emit(); return; }
  const s = v.trim();
  if (s && s !== old) editTask(id, s);
  else emit();
};

/** A click on the words of a line edits it; modified clicks keep their own meaning. */
const plainClick = (e: { button: number; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;

let dayDragId: string | null = null;
export const getDayDragId = () => dayDragId;
export const clearDayDragId = () => { dayDragId = null; };

export function TaskRow({ t, date, sec, meta, card }: { t: Task; date: string; sec?: SecKey; meta?: ReactNode; card?: boolean }) {
  const dateBtnRef = useRef<HTMLButtonElement>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [dropPos, setDropPos] = useState<'before' | 'after' | null>(null);
  const ui = S.ui;
  const editing = ui.editing === t.id;
  const toggle = (id: string, st: Task['st'], alt: boolean, sub: boolean) => {
    setFocus(id, false);
    setStatus(id, nextSt(st, alt && !sub && !t.subs.length));
  };
  const at = (id: string) => (clickAt?.id === id ? clickAt : undefined);
  if (t.forwarded) return <li className="task forwarded"><Icon n="forward" />
    <div className="body"><Line text={t.text} date={date} /> <small>{L('已带到', 'Carried to')} {t.forwarded}</small>
      {t.subs.map(s => <p key={s.id}>{s.st === 2 ? '✓' : '○'} {s.text}</p>)}</div></li>;
  if (card) {
    return (
      <li
        className={cx('card', `st-${t.st}`, ui.focus === t.id && 'is-focus', editing && 'is-editing', dateOpen && 'date-open')}
        data-id={t.id}
        style={vars({ '--p': prog(t) })}
        draggable={!editing}
        onDragStart={e => {
          if (editing) { e.preventDefault(); return; }
          boardDragId = t.id;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', t.id);
          e.currentTarget.classList.add('is-dragging');
        }}
        onDragEnd={e => {
          boardDragId = null;
          e.currentTarget.classList.remove('is-dragging');
        }}
        onClick={e => { if (!(e.target as HTMLElement).closest('a, button, input, [contenteditable]')) setFocus(t.id, false); }}
      >
        <Box st={t.st} onToggle={alt => toggle(t.id, t.st, alt, false)} />
        <div className="body">
          {editing
            ? <TaskInput initial={t.text} date={date} at={at(t.id)} onDone={finishEdit(t.id, t.text)} />
            : <p className="line" onClick={e => { if (plainClick(e)) startEdit(t.id, e); }}><Line text={t.text} date={date} task={t.id} />{scheduleLabel(t)}</p>}
          <div className="card-foot">
            {meta}
            {!editing && (
              <div className="card-acts">{scheduleButton(t)}
                {t.st !== 2 && !t.subs.length && (
                  <button
                    type="button"
                    aria-label={t.st === 1 ? L('放回待办', 'Back to to-do') : L('标为进行中', 'Mark in progress')}
                    data-tip={t.st === 1 ? L('放回待办', 'Back to to-do') : L('标为进行中', 'Mark in progress')}
                    onClick={e => { e.stopPropagation(); setStatus(t.id, t.st === 1 ? 0 : 1); }}
                  >
                    <Icon n={t.st === 1 ? 'todo' : 'doing'} />
                  </button>
                )}
                {date < S.today && t.st !== 2 && (
                  <button
                    type="button"
                    aria-label={L('带到今天', 'Bring to today')}
                    data-tip={L('带到今天', 'Bring to today')}
                    onClick={e => { e.stopPropagation(); carryOver(S.today, t.id); }}
                  >
                    <Icon n="forward" />
                  </button>
                )}
                <button
                  ref={dateBtnRef}
                  type="button"
                  className={cx('task-date', dateOpen && 'is-on')}
                  aria-label={L('更改日期', 'Change date')}
                  aria-expanded={dateOpen}
                  data-tip={dateOpen ? undefined : L('更改日期', 'Change date')}
                  onClick={e => { e.stopPropagation(); setDateOpen(o => !o); }}
                >
                  <Icon n="calendar-month" />
                </button>
                {dateOpen && (
                  <DatePop
                    value={date}
                    anchor={dateBtnRef}
                    onPick={nk => {
                      setDateOpen(false);
                      if (nk !== date) moveToDay(t.id, nk);
                    }}
                    onClose={() => setDateOpen(false)}
                  />
                )}
                <button
                  type="button"
                  aria-label={L('删除', 'Delete')}
                  data-tip={L('删除', 'Delete')}
                  onClick={e => { e.stopPropagation(); removeTask(t.id); }}
                >
                  <Icon n="trash" />
                </button>
              </div>
            )}
          </div>
        </div>
      </li>
    );
  }
  const addingSub = ui.addingSub === t.id;
  const canDrag = Boolean(sec) && !editing && !addingSub && !ui.editing;
  const openSubInput = () => {
    S.ui.editing = null;
    S.ui.adding = null;
    S.ui.addingSub = t.id;
    emit();
  };
  return (
    <li
      className={cx(
        'task',
        `st-${t.st}`,
        (t.subs.length > 0 || addingSub) && 'has-subs',
        ui.focus === t.id && 'is-focus',
        editing && 'is-editing',
        dateOpen && 'date-open',
        dropPos && `drop-${dropPos}`,
      )}
      data-id={t.id}
      style={vars({ '--p': prog(t) })}
      draggable={canDrag}
      onDragStart={e => {
        if (!canDrag) { e.preventDefault(); return; }
        dayDragId = t.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', t.id);
        e.currentTarget.classList.add('is-dragging');
      }}
      onDragEnd={e => {
        dayDragId = null;
        setDropPos(null);
        e.currentTarget.classList.remove('is-dragging');
      }}
      onDragOver={e => {
        if (!sec || !dayDragId || dayDragId === t.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const r = e.currentTarget.getBoundingClientRect();
        const nextPos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
        if (dropPos !== nextPos) setDropPos(nextPos);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropPos) setDropPos(null);
      }}
      onDrop={e => {
        if (!sec || !dayDragId) return;
        e.preventDefault();
        e.stopPropagation();
        const dragId = dayDragId || e.dataTransfer.getData('text/plain');
        const pos = dropPos ?? 'after';
        dayDragId = null;
        setDropPos(null);
        if (dragId && dragId !== t.id) reorderTask(dragId, t.id, pos);
      }}
      onClick={e => { if (!(e.target as HTMLElement).closest('a, button, input, [contenteditable], .sub')) setFocus(t.id, false); }}
    >
      <Box st={t.st} onToggle={alt => toggle(t.id, t.st, alt, false)} />
      <div className="body">
        {editing
          ? (
            <TaskInput
              initial={t.text}
              date={date}
              at={at(t.id)}
              onDone={finishEdit(t.id, t.text)}
              onTab={shift => {
                if (!shift) openSubInput();
              }}
            />
          )
          : <p className="line" onClick={e => { if (plainClick(e)) startEdit(t.id, e); }}><Line text={t.text} date={date} task={t.id} />{scheduleLabel(t)}{meta}</p>}
        {(t.subs.length > 0 || addingSub) && (
          <ul className="subs" style={vars({ '--p': prog(t) })}>
            {t.subs.map(s => {
              const subEd = ui.editing === s.id;
              return (
                <li key={s.id} className={cx('sub', `st-${s.st}`, ui.focus === s.id && 'is-focus', subEd && 'is-editing')} data-id={s.id}
                  onClick={e => { e.stopPropagation(); if (!(e.target as HTMLElement).closest('a, button, input, [contenteditable]')) setFocus(s.id, false); }}>
                  <Box st={s.st} sub onToggle={alt => toggle(s.id, s.st, alt, true)} />
                  <div className="body">
                    {subEd
                      ? <TaskInput initial={s.text} date={date} at={at(s.id)} onDone={finishEdit(s.id, s.text)} onBackspaceEmpty={() => { S.ui.editing = null; removeTask(s.id); }} />
                      : <span className="line" onClick={e => { if (plainClick(e)) startEdit(s.id, e); }}><Line text={s.text} date={date} task={s.id} /></span>}
                  </div>
                  {!subEd && (
                    <div className="sub-acts">
                      <button type="button" aria-label={L('编辑子任务', 'Edit sub-task')} data-tip={L('编辑', 'Edit')} onClick={e => { e.stopPropagation(); startEdit(s.id); }}><Icon n="edit" /></button>
                      <button type="button" aria-label={L('删除子任务', 'Delete sub-task')} data-tip={L('删除', 'Delete')} onClick={e => { e.stopPropagation(); removeTask(s.id); }}><Icon n="trash" /></button>
                    </div>
                  )}
                </li>
              );
            })}
            {addingSub && (
              <SubAddInput
                date={date}
                sec={sec ?? 'first'}
                parentId={t.id}
                onClose={() => { if (S.ui.addingSub === t.id) { S.ui.addingSub = null; emit(); } }}
              />
            )}
          </ul>
        )}
      </div>
      {!editing && (
        <div className="acts">{scheduleButton(t)}
          <button type="button" aria-label={L('编辑', 'Edit')} onClick={e => { e.stopPropagation(); startEdit(t.id); }} data-tip={L('编辑', 'Edit')} data-kbd="↵"><Icon n="edit" /></button>
          <button type="button" aria-label={L('添加子任务', 'Add sub-task')} onClick={e => { e.stopPropagation(); openSubInput(); }} data-tip={L('添加子任务', 'Add sub-task')} data-kbd="Tab"><Icon n="subtask" /></button>
          {sec && (
            <button
              type="button"
              aria-label={sec === 'first' ? L('移到次要', 'Move to secondary') : L('设为重点', 'Make priority')}
              data-tip={sec === 'first' ? L('移到次要', 'Move to secondary') : L('设为重点', 'Make priority')}
              onClick={e => { e.stopPropagation(); moveTaskSec(t.id); }}
            >
              <Icon n={sec === 'first' ? 'arrow-down' : 'arrow-up'} />
            </button>
          )}
          {date !== S.today && <button type="button" aria-label={L('移到今天', 'Move to today')} data-tip={L('移到今天', 'Move to today')} onClick={e => { e.stopPropagation(); moveToDay(t.id, S.today); }}><Icon n="calendar" /></button>}
          <button
            ref={dateBtnRef}
            type="button"
            className={cx('task-date', dateOpen && 'is-on')}
            aria-label={L('更改日期', 'Change date')}
            aria-expanded={dateOpen}
            data-tip={dateOpen ? undefined : L('更改日期', 'Change date')}
            onClick={e => {
              e.stopPropagation();
              setDateOpen(o => !o);
            }}
          >
            <Icon n="calendar-month" />
          </button>
          {dateOpen && (
            <DatePop
              value={date}
              anchor={dateBtnRef}
              onPick={nk => {
                setDateOpen(false);
                if (nk !== date) moveToDay(t.id, nk);
              }}
              onClose={() => setDateOpen(false)}
            />
          )}
          <button type="button" aria-label={L('移到明天', 'Move to tomorrow')} onClick={e => { e.stopPropagation(); moveTomorrow(t.id); }} data-tip={L('移到明天', 'Move to tomorrow')} data-kbd="⌘ →"><Icon n="forward" /></button>
          <button type="button" aria-label={L('删除', 'Delete')} onClick={e => { e.stopPropagation(); removeTask(t.id); }} data-tip={L('删除', 'Delete')} data-kbd="⌫"><Icon n="trash" /></button>
        </div>
      )}
    </li>
  );
}

/** How an edit ended. `unmount` means the line went away with changes nobody saved yet. */
export type EditEnd = 'enter' | 'escape' | 'blur' | 'unmount';

/* ---------- a task line you can type in ----------
   It is the line itself, not a box over it: same font, same place, the people and tags still drawn,
   only the word under the caret showing its Markdown. */
export function TaskInput({ initial = '', date, placeholder, at, autoSelect, onDone, onChange, onTab, onBackspaceEmpty, onPasteLines }: {
  initial?: string;
  date: string;
  placeholder?: string;
  /** Where to put the caret (a point on screen); otherwise it goes to the end. */
  at?: { x: number; y: number };
  autoSelect?: boolean;
  onDone: (v: string, how: EditEnd) => void;
  onChange?: (v: string) => void;
  onTab?: (shift: boolean) => void;
  onBackspaceEmpty?: () => void;
  /** Gets text of more than one line, with what is typed so far; true when it took the paste. */
  onPasteLines?: (text: string, current: string) => boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [mention, popup] = useMention();
  const props = useRef({ placeholder, onDone, onChange, onTab, onBackspaceEmpty, onPasteLines });
  useLayoutEffect(() => {
    props.current = { placeholder, onDone, onChange, onTab, onBackspaceEmpty, onPasteLines };
  });

  /* The editor is made once per edit: later renders must not move the caret or reset the text. */
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    let done = false;
    const end = (how: EditEnd) => {
      if (done) return;
      done = true;
      mention.close();
      props.current.onDone(lineText(v.state), how);
    };
    const v: EditorView = new EditorView(el, {
      state: EditorState.create({ doc: lineDoc(initial), plugins: linePlugins(date, () => props.current.placeholder) }),
      attributes: { class: 't-ed', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off', role: 'textbox', 'aria-multiline': 'false' },
      handleKeyDown(view, e) {
        if (mention.keydown(view, e)) return true;
        const p = props.current;
        if (e.key === 'Enter') { end('enter'); return true; }
        if (e.key === 'Escape') { end('escape'); return true; }
        if (e.key === 'Tab') { p.onTab?.(e.shiftKey); return true; }
        if (e.key === 'Backspace' && !view.state.doc.textContent && p.onBackspaceEmpty) { done = true; mention.close(); p.onBackspaceEmpty(); return true; }
        return false;
      },
      /* A task is one line. A new line can hand several pasted lines to its owner to become several
         tasks; otherwise they join with spaces, and rich text arrives as its words. */
      handlePaste(view, e) {
        const t = e.clipboardData?.getData('text/plain');
        if (!t) return false;
        if (/[\r\n]/.test(t) && props.current.onPasteLines?.(t, lineText(view.state))) return true;
        const one = /[\r\n]/.test(t) ? t.split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean).join(' ') : t;
        view.dispatch(view.state.tr.insertText(one).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        mousedown: follow,
        /* Leaving the window keeps the caret where it was; only moving elsewhere in the app ends the edit. */
        blur: () => {
          setTimeout(() => { if (!v.isDestroyed && document.activeElement !== v.dom) end('blur'); });
          return false;
        },
      },
      dispatchTransaction(tr) {
        v.updateState(v.state.apply(tr));
        if (tr.docChanged) props.current.onChange?.(lineText(v.state));
        mention.update(v);
      },
    });
    const doc = v.state.doc;
    let sel = autoSelect ? lineAll(doc) : TextSelection.atEnd(doc);
    if (!autoSelect && at) {
      const hit = v.posAtCoords({ left: at.x, top: at.y });
      if (hit) sel = TextSelection.create(doc, Math.max(1, Math.min(hit.pos, doc.content.size - 1)));
    }
    v.dispatch(v.state.tr.setSelection(sel));
    v.focus();
    setView(v);
    return () => {
      if (!done && lineText(v.state) !== initial) props.current.onDone(lineText(v.state), 'unmount');
      done = true;
      v.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (view && !view.isDestroyed) view.dispatch(view.state.tr.setMeta('hint', placeholder));
  }, [view, placeholder]);

  return (
    <>
      <div ref={host} className="line t-line" />
      {popup(view)}
    </>
  );
}

function SubAddInput({ date, sec, parentId, onClose }: { date: string; sec: SecKey; parentId: string; onClose: () => void }) {
  const [n, setN] = useState(0);
  const done = (v: string, how: EditEnd) => {
    if (how === 'unmount') return;
    const raw = v.trim();
    if (raw && how !== 'escape') {
      addTask(date, sec, raw, parentId);
      if (how === 'enter') { setN(x => x + 1); return; }
    }
    onClose();
  };
  const paste = (text: string, current: string) => {
    const items = pastedTasks(text);
    if (!items) return false;
    const typed = current.trim();
    addTasks(date, sec, typed ? [{ text: typed, st: 0, sub: false }, ...items] : items, parentId);
    setN(x => x + 1);
    return true;
  };
  return (
    <li className="sub add-sub-input born" onClick={e => e.stopPropagation()}>
      <span className="box ghost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle className="ring" cx="10" cy="10" r="9.25" /></svg></span>
      <div className="body">
        <TaskInput
          key={parentId + ':' + n}
          date={date}
          placeholder={L('写下子任务，回车继续 · Esc 结束', 'Sub-task, ↵ for next · Esc to finish')}
          onBackspaceEmpty={onClose}
          onTab={shift => { if (shift) onClose(); }}
          onDone={done}
          onPasteLines={paste}
        />
      </div>
    </li>
  );
}

export function AddInput({ date, sec, onClose }: { date: string; sec: SecKey; onClose: () => void }) {
  const [sub, setSub] = useState(false);
  const [n, setN] = useState(0);
  const list = S.vault.days[date]?.[sec] ?? [];
  const parent = list[list.length - 1];
  const nested = sub && !!parent;
  /* Enter keeps the line open for the next one; clicking away keeps what was written; Esc puts it
     aside as a draft that comes back next time. */
  const done = (v: string, how: EditEnd) => {
    if (how === 'unmount') return;
    const raw = v.trim();
    if (raw && how !== 'escape') {
      delete S.drafts[sec];
      addTask(date, sec, raw, nested ? parent.id : undefined);
      if (how === 'enter') { setN(x => x + 1); return; }
    }
    onClose();
  };
  /* What was typed before the paste stays a task of its own, ahead of the pasted ones. */
  const paste = (text: string, current: string) => {
    const items = pastedTasks(text);
    if (!items) return false;
    const typed = current.trim();
    delete S.drafts[sec];
    addTasks(date, sec, typed ? [{ text: typed, st: 0, sub: false }, ...items] : items, nested ? parent.id : undefined);
    setN(x => x + 1);
    return true;
  };
  return (
    <li className={cx('task add-input born', nested && 'as-sub')}>
      <span className="box ghost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle className="ring" cx="10" cy="10" r="9.25" /></svg></span>
      <div className="body">
        <TaskInput
          key={sec + date + n}
          date={date}
          initial={S.drafts[sec] || ''}
          autoSelect
          placeholder={nested ? L('子任务 · ⇧Tab 取消缩进', 'Sub-task · ⇧Tab to outdent') : L('写下要做的事，@人 #标签 《书名》 都会被认出来', 'Write it down: @people #tags and 《titles》 are recognised')}
          onChange={v => { S.drafts[sec] = v; }}
          onTab={shift => { if (parent) setSub(!shift); }}
          onBackspaceEmpty={nested ? () => setSub(false) : undefined}
          onDone={done}
          onPasteLines={paste}
        />
      </div>
    </li>
  );
}
