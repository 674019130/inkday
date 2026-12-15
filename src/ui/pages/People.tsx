import { useRecords } from '../../app/records';
import { timeline } from '../../core/journalIndex';
import { useRef, useState } from 'react';
import type { Person } from '../../core/model';
import { fmtShort } from '../../core/dates';
import { S, L, emit, useApp } from '../../app/store';
import { addPerson, go, setAvatar, updatePerson } from '../../app/actions';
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
  const raw = listy(f) ? (p[f] as string[]).join(L('、', ', ')) : ((p[f] as string | undefined) ?? '');
  const save = (v: string) => {
    setEdit(false);
    const val = listy(f) ? v.split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean) : v.trim() || undefined;
    if (f === 'birthday' && typeof val === 'string' && !/^\d{2}-\d{2}$/.test(val)) { shake($(`.pp-kv [data-f="${f}"]`)); return; }
    updatePerson(p.id, { [f]: val } as Partial<Person>);
  };
  return (
    <>
      <dt>{label}</dt>
      <dd data-f={f} onClick={e => { if (edit === false) setEdit(raw ? offsetAt(e.currentTarget, e.clientX, e.clientY) : 0); }} className={cx(!raw && 'ph', edit !== false && 'is-editing')}>
        {edit !== false ? (
          <input ref={placeCaret(edit)} defaultValue={raw} placeholder={f === 'birthday' ? 'MM-DD' : '—'} spellCheck={false} autoComplete="off"
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
            }}
            onBlur={e => save(e.currentTarget.value)} />
        ) : raw || '—'}
      </dd>
    </>
  );
}

function Detail({ p }: { p: Person }) {
  const ms = timeline(S.vault,p,useRecords().rows);
  const [over, setOver] = useState(false);
  const [noteEdit, setNoteEdit] = useState<number | null | false>(false);
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="pp-detail" data-enter="" data-pid={p.id}>
      <label className={cx('pp-av', over && 'over')} data-tip={L('拖入或点击更换头像', 'Drop or click to change the photo')}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void setAvatar(p.id, f).then(() => restart($('.pp-detail'), 'flash', 1400)); }}>
        <Avatar p={p} size="xxl" />
        <span className="pp-av-hint"><Icon n="image" /></span>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void setAvatar(p.id, f); }} />
      </label>
      <h2 className="pp-name">{p.name}</h2>
      <Say k={'person:' + p.id} />
      {noteEdit !== false ? (
        <textarea className="pp-note-ed" defaultValue={p.note} rows={1} placeholder={L('写点关于 TA 的…', 'A note about them…')} spellCheck={false}
          ref={el => { if (el) { fit(el); placeCaret(noteEdit)(el); } }}
          onInput={e => fit(e.currentTarget)}
          onBlur={e => { setNoteEdit(false); if (e.currentTarget.value.trim() !== p.note) updatePerson(p.id, { note: e.currentTarget.value.trim() }); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
          }} />
      ) : (
        <p className={cx('pp-note', !p.note && 'ph')} onClick={e => setNoteEdit(p.note ? offsetAt(e.currentTarget, e.clientX, e.clientY) : 0)}>{p.note || L('写点关于 TA 的…', 'A note about them…')}</p>
      )}
      <dl className="pp-kv">
        <Kv p={p} f="aliases" label={L('也叫', 'Also')} />
        <Kv p={p} f="org" label={L('在哪', 'Where')} />
        <Kv p={p} f="birthday" label={L('生日', 'Birthday')} />
        <Kv p={p} f="tags" label={L('标签', 'Tags')} />
      </dl>
      <h3 className="sec-label">{L(`提到 ${p.name}`, `Mentions of ${p.name}`)}<span className="sec-count num">{ms.length}</span></h3>
      <ul className="pp-ms" id="pp-ms">
        {ms.map((m, i) => <li key={i} onClick={e => { if (!(e.target as HTMLElement).closest('a')) go('today', { day: m.date }); }}><span className="num">{fmtShort(m.date)}</span><span className="pp-mtx"><Line text={m.text} date={m.date} /></span></li>)}
        {!ms.length && <li className="pp-empty">{L(`在日记里写 @${p.name}，就会出现在这里`, `Write @${p.name} in a day and it shows up here`)}</li>}
      </ul>
    </section>
  );
}

export function PeoplePage() {
  const s = useApp();
  const [adding, setAdding] = useState(false);
  const people = s.vault.people;
  const {rows}=useRecords();
  const cur = people.find(p => p.id === s.ui.person) ?? people[0];
  const pick = (id: string) => { if (s.ui.person === id) return; s.ui.person = id; emit(); restart($('.pp-detail'), 'swap', 400); };
  return (
    <>
      <Head title={L('联系人', 'People')} sub={L(`${people.length} 人`, `${people.length} people`)} right={<button className="btn ghost" onClick={() => setAdding(true)}><Icon n="user-add" />{L('新建', 'New')}</button>} />
      <div className="people">
        <ul className="pp-list" data-enter="">
          {adding && (
            <li className="pp-row pp-new born">
              <i className="av xl"><Icon n="user-add" /></i>
              <input autoFocus placeholder={L('名字，回车保存', 'Name, ↵ to save')} autoComplete="off" spellCheck={false}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  const li = e.currentTarget.closest('li') as HTMLElement;
                  if (e.key === 'Escape') { e.stopPropagation(); collapseOut(li, () => setAdding(false)); }
                  if (e.key === 'Enter') {
                    const n = e.currentTarget.value.trim();
                    if (!n) { shake(li); return; }
                    const ex = people.find(p => p.name === n);
                    if (ex) { shake(li); pick(ex.id); return; }
                    const p = addPerson(n);
                    setAdding(false);
                    s.ui.person = p.id;
                    emit();
                  }
                }}
                onBlur={e => { if (!e.currentTarget.value.trim()) setAdding(false); }} />
            </li>
          )}
          {people.map(p => (
            <li key={p.id} className={cx('pp-row', p === cur && 'is-on')} data-pid={p.id} onClick={() => pick(p.id)}>
              <Avatar p={p} size="xl" />
              <span className="pp-tx"><b>{p.name}</b><small>{p.org || p.tags.join(' · ') || '—'}</small></span>
              <span className="num pp-n">{timeline(S.vault,p,rows).length || ''}</span>
            </li>
          ))}
        </ul>
        {cur ? <Detail key={cur.id} p={cur} /> : <p className="pp-empty">{L('点「新建」，或者在日记里写 @名字', 'Click New, or write @name in a day')}</p>}
      </div>
    </>
  );
}
