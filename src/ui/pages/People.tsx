import { useRecords } from '../../app/records';
import { timeline } from '../../core/journalIndex';
import { useRef, useState } from 'react';
import type { Person } from '../../core/model';
import { fmtShort } from '../../core/dates';
import { S, L, emit, useApp } from '../../app/store';
import { addPerson, go, lex, linkMention, removePerson, setAvatar, updatePerson } from '../../app/actions';
import { looseMentions } from '../../core/people';
import { Avatar, cx, Icon } from '../bits';
import { Line } from '../Tok';
import { Say } from '../Say';
import { Head } from './Today';
import { $, collapseOut, restart, shake } from '../fx';

type Field = 'aliases' | 'org' | 'birthday' | 'tags';
const listy = (f: Field) => f === 'aliases' || f === 'tags';

/** The character under a click in an element's text, so the field that replaces it can put the caret there. */
function offsetAt(el: Element, x: number, y: number): number | null {
  const r = document.caretRangeFromPoint?.(x, y);
  if (!r || !el.contains(r.startContainer)) return null;
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}

/** Focus a field that just took the place of some text, caret where the click was (or at the end). */
const placeCaret = (at: number | null) => (el: HTMLInputElement | HTMLTextAreaElement | null) => {
  if (!el || el === document.activeElement) return;
  el.focus({ preventScroll: true });
  const o = Math.min(at ?? el.value.length, el.value.length);
  el.setSelectionRange(o, o);
};

/** A note grows with its words instead of opening a box of fixed rows. */
const fit = (el: HTMLTextAreaElement) => {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};

function Kv({ p, f, label }: { p: Person; f: Field; label: string }) {
  const [edit, setEdit] = useState<number | null | false>(false);
  const cancelling = useRef(false);
  const raw = listy(f) ? (p[f] as string[]).join(L('、', ', ')) : ((p[f] as string | undefined) ?? '');
  const save = (v: string) => {
    setEdit(false);
    const val = listy(f) ? v.split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean) : v.trim() || undefined;
    if (f === 'birthday' && typeof val === 'string' && !/^\d{2}-\d{2}$/.test(val)) { shake($(`.pp-kv [data-f="${f}"]`)); return; }
    const same = listy(f) ? (val as string[]).join('\0') === (p[f] as string[]).join('\0') : val === p[f];
    if (!same) updatePerson(p.id, { [f]: val } as Partial<Person>);
  };
  return (
    <>
      <dt>{label}</dt>
      <dd data-f={f} tabIndex={edit === false ? 0 : undefined} role={edit === false ? 'button' : undefined}
        onClick={e => { if (edit === false) setEdit(raw ? offsetAt(e.currentTarget, e.clientX, e.clientY) : 0); }}
        onKeyDown={e => { if (edit === false && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setEdit(raw.length); } }}
        className={cx(!raw && 'ph', edit !== false && 'is-editing')}>
        {edit !== false ? (
          <input ref={placeCaret(edit)} defaultValue={raw} placeholder={f === 'birthday' ? 'MM-DD' : '—'} spellCheck={false} autoComplete="off"
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelling.current = true; setEdit(false); return; }
              if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
            }}
            onBlur={e => {
              if (cancelling.current) { cancelling.current = false; return; }
              save(e.currentTarget.value);
            }} />
        ) : raw || '—'}
      </dd>
    </>
  );
}

function Detail({ p }: { p: Person }) {
  const ms = timeline(S.vault, p, useRecords().rows);
  const [over, setOver] = useState(false);
  const [nameEdit, setNameEdit] = useState<number | null | false>(false);
  const [noteEdit, setNoteEdit] = useState<number | null | false>(false);
  const nameCancel = useRef(false);
  const noteCancel = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const saveName = (raw: string) => {
    setNameEdit(false);
    const next = raw.trim();
    if (!next || next === p.name) return;
    if (S.vault.people.some(x => x.id !== p.id && x.name.toLowerCase() === next.toLowerCase())) { shake($('.pp-head-row')); return; }
    const aliases = ms.length && !p.aliases.includes(p.name) ? [...p.aliases, p.name] : p.aliases;
    updatePerson(p.id, { name: next, aliases });
  };
  return (
    <section className="pp-detail" data-enter="" data-pid={p.id}>
      <label className={cx('pp-av', over && 'over')} data-tip={L('拖入或点击更换头像', 'Drop or click to change the photo')}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void setAvatar(p.id, f).then(() => restart($('.pp-detail'), 'flash', 1400)); }}>
        <Avatar p={p} size="xxl" />
        <span className="pp-av-hint"><Icon n="image" /></span>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void setAvatar(p.id, f); }} />
      </label>
      <div className="pp-head-row">
        {nameEdit !== false ? (
          <input className="pp-name-ed" ref={placeCaret(nameEdit)} defaultValue={p.name} spellCheck={false} autoComplete="off"
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); nameCancel.current = true; setNameEdit(false); return; }
              if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
            }}
            onBlur={e => {
              if (nameCancel.current) { nameCancel.current = false; return; }
              saveName(e.currentTarget.value);
            }} />
        ) : (
          <>
            <h2 className="pp-name" tabIndex={0} role="button" data-tip={L('点按改名', 'Click to rename')}
              onClick={e => setNameEdit(offsetAt(e.currentTarget, e.clientX, e.clientY))}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNameEdit(p.name.length); } }}>{p.name}</h2>
            <button type="button" className="pp-del" aria-label={L(`删除 ${p.name}`, `Delete ${p.name}`)} data-tip={L('删除联系人', 'Delete contact')} onClick={() => removePerson(p.id)}>
              <Icon n="trash" />
            </button>
          </>
        )}
      </div>
      <Say k={'person:' + p.id} />
      {noteEdit !== false ? (
        <textarea className="pp-note-ed" defaultValue={p.note} rows={1} placeholder={L('关于 TA，有什么想记住的…', 'Something worth remembering about them…')} spellCheck={false}
          ref={el => { if (el) { fit(el); placeCaret(noteEdit)(el); } }}
          onInput={e => fit(e.currentTarget)}
          onBlur={e => {
            if (noteCancel.current) { noteCancel.current = false; return; }
            setNoteEdit(false);
            if (e.currentTarget.value.trim() !== p.note) updatePerson(p.id, { note: e.currentTarget.value.trim() });
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); noteCancel.current = true; setNoteEdit(false); return; }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
          }} />
      ) : (
        <p className={cx('pp-note', !p.note && 'ph')} tabIndex={0} role="button"
          onClick={e => setNoteEdit(p.note ? offsetAt(e.currentTarget, e.clientX, e.clientY) : 0)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNoteEdit(p.note.length); } }}>{p.note || L('关于 TA，有什么想记住的…', 'Something worth remembering about them…')}</p>
      )}
      <dl className="pp-kv">
        <Kv p={p} f="aliases" label={L('也叫', 'Also')} />
        <Kv p={p} f="org" label={L('在哪', 'Where')} />
        <Kv p={p} f="birthday" label={L('生日', 'Birthday')} />
        <Kv p={p} f="tags" label={L('标签', 'Tags')} />
      </dl>
      <h3 className="sec-label">{L(`提到 ${p.name}`, `Mentions of ${p.name}`)}<span className="sec-count num">{ms.length}</span></h3>
      <ul className="pp-ms" id="pp-ms">
        {ms.map((m, i) => (
          <li key={i} tabIndex={0} role="button"
            onClick={e => { if (!(e.target as HTMLElement).closest('a, [role="button"]:not(li)')) go('today', { day: m.date }); }}
            onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('today', { day: m.date }); } }}>
            <span className="num">{fmtShort(m.date)}</span><span className="pp-mtx"><Line text={m.text} date={m.date} /></span>
          </li>
        ))}
        {!ms.length && <li className="pp-empty">{L(`在日记里 @${p.name} 一下，就会出现在这里`, `@${p.name} in a day and it turns up here`)}</li>}
      </ul>
    </section>
  );
}

export function PeoplePage() {
  const s = useApp();
  const [adding, setAdding] = useState(false);
  const closingRef = useRef(false);
  const people = s.vault.people;
  const { rows } = useRecords();
  const cur = people.find(p => p.id === s.ui.person) ?? people[0];
  const unsure = looseMentions(s.vault, lex()).filter(x => x.near);
  const pick = (id: string) => { if (s.ui.person === id) return; s.ui.person = id; emit(); restart($('.pp-detail'), 'swap', 400); };
  const commitNew = (raw: string, li?: HTMLElement | null) => {
    const n = raw.trim();
    if (!n) { if (li) shake(li); return false; }
    const ex = people.find(p => p.name.toLowerCase() === n.toLowerCase());
    if (ex) { if (li) shake(li); pick(ex.id); setAdding(false); return true; }
    const p = addPerson(n);
    setAdding(false);
    s.ui.person = p.id;
    emit();
    return true;
  };
  return (
    <>
      <Head title={L('联系人', 'People')} right={<button type="button" className="btn ghost" onClick={() => setAdding(true)}><Icon n="user-add" />{L('新建', 'New')}</button>} />
      {unsure.length > 0 && (
        <ul className="pp-ask" aria-label={L('这几个名字，是谁？', 'Who are these?')}>
          {unsure.map(x => (
            <li key={x.name}>
              <Avatar p={x.near!} />
              <span>{L(`日记里的 @${x.name} 是 ${x.near!.name} 吗？`, `Is @${x.name} the same as ${x.near!.name}?`)}</span>
              <button type="button" className="btn ghost" onClick={() => linkMention(x.name, x.near!.id)}><Icon n="user-check" />{L('是同一人', 'Same person')}</button>
              <button type="button" className="btn ghost" onClick={() => addPerson(x.name)}><Icon n="user-add" />{L('新建联系人', 'New contact')}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="people">
        <ul className="pp-list" data-enter="">
          {adding && (
            <li className="pp-row pp-new born">
              <i className="av xl"><Icon n="user-add" /></i>
              <input autoFocus placeholder={L('名字，回车保存', 'Name, ↵ to save')} autoComplete="off" spellCheck={false}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  const li = e.currentTarget.closest('li') as HTMLElement;
                  if (e.key === 'Escape') {
                    e.preventDefault(); e.stopPropagation();
                    closingRef.current = true;
                    e.currentTarget.value = '';
                    collapseOut(li, () => { closingRef.current = false; setAdding(false); });
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitNew(e.currentTarget.value, li);
                  }
                }}
                onBlur={e => {
                  if (closingRef.current) return;
                  if (e.currentTarget.value.trim()) commitNew(e.currentTarget.value);
                  else setAdding(false);
                }} />
            </li>
          )}
          {people.map(p => (
            <li key={p.id} tabIndex={0} role="button" aria-current={p === cur ? 'true' : undefined} className={cx('pp-row', p === cur && 'is-on')} data-pid={p.id}
              onClick={() => pick(p.id)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p.id); } }}>
              <Avatar p={p} size="xl" />
              <span className="pp-tx"><b>{p.name}</b><small>{p.org || p.tags.join(' · ') || '—'}</small></span>
              <span className="num pp-n">{timeline(S.vault, p, rows).length || ''}</span>
            </li>
          ))}
        </ul>
        {cur ? <Detail key={cur.id} p={cur} /> : <p className="pp-empty">{L('还没有人。点「新建」，或在日记里 @ 谁一下', 'Nobody yet. Click New, or @ someone in a day')}</p>}
      </div>
    </>
  );
}
