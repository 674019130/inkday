/* The @ picker shared by every editor: it follows the caret, keeps the keyboard, and writes the
   person's name back into the text so the file stays plain Markdown. */
import { useLayoutEffect, useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { mentionsOf } from '../core/derive';
import { S, L } from '../app/store';
import { addPerson } from '../app/actions';
import { Avatar, cx, vars, Icon } from './bits';
import { toast } from './toast';
import { $, reduced } from './fx';

export interface MItem { id?: string; create?: string }
export interface Anchor { left: number; top: number; bottom: number }

export function mentionItems(q: string): MItem[] {
  const ql = q.toLowerCase();
  const out: MItem[] = [...S.vault.people]
    .map(p => ({ p, n: mentionsOf(S.vault, p.id).length }))
    .sort((a, b) => b.n - a.n)
    .filter(({ p }) => !q || [p.name, ...p.aliases].some(n => n.toLowerCase().includes(ql)))
    .slice(0, 6)
    .map(({ p }) => ({ id: p.id }));
  if (q && !S.vault.people.some(p => p.name.toLowerCase() === ql)) out.push({ create: q });
  return out;
}

/** The `@name` being typed right before the caret, if any. An `@` inside a word (mail@host) is not one. */
export function findMention(state: EditorState): { from: number; to: number; q: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type.spec.code) return null;
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 32), $from.parentOffset, undefined, '\ufffc');
  const m = /(?:^|[^\p{L}\p{N}_@])@([^\s@\ufffc]{0,24})$/u.exec(before);
  if (!m) return null;
  return { from: $from.pos - m[1].length - 1, to: $from.pos, q: m[1] };
}

/** Pick a person (or create one) and replace the typed `@q` with `@Name `. */
export function pickPerson(view: EditorView, from: number, to: number, x: MItem) {
  let name: string;
  if (x.create) {
    const p = addPerson(x.create);
    name = p.name;
    toast({ type: 'ok', icon: 'user-add', title: L(`已新建联系人 · ${name}`, `New contact · ${name}`), sub: L('拖张照片到头像上，换掉这个字母', 'Drop a photo on the avatar to give them a face') });
  } else {
    name = S.vault.people.find(p => p.id === x.id)?.name ?? '';
  }
  if (!name) return;
  view.dispatch(view.state.tr.insertText(`@${name} `, from, to).scrollIntoView());
  view.focus();
}

interface Open { from: number; to: number; q: string; i: number; at: Anchor }

export interface MentionCtl {
  /** Call after every state change of the editor. */
  update(view: EditorView): void;
  /** Call first from the editor's handleKeyDown; true means the picker used the key. */
  keydown(view: EditorView, e: KeyboardEvent): boolean;
  close(): void;
}

export function useMention(): [MentionCtl, (view: EditorView | null) => ReactNode] {
  const [shown, setShown] = useState<(Open & { out?: boolean }) | null>(null);
  const cur = useRef<Open | null>(null);
  const dismissed = useRef(-1);
  const outT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(outT.current), []);
  const set = (o: Open | null) => {
    clearTimeout(outT.current);
    const prev = cur.current;
    cur.current = o;
    if (o) {
      setShown(o);
    } else if (prev && !reduced()) {
      setShown({ ...prev, out: true });
      outT.current = setTimeout(() => setShown(null), 180);
    } else {
      setShown(null);
    }
  };
  const ctl = useMemo<MentionCtl>(() => ({
    update(view) {
      const m = view.hasFocus() ? findMention(view.state) : null;
      if (!m) {
        dismissed.current = -1;
        if (cur.current) set(null);
        return;
      }
      if (m.from === dismissed.current) return;
      const prev = cur.current;
      if (prev && prev.from === m.from && prev.q === m.q && prev.to === m.to) return;
      const c = view.coordsAtPos(m.from);
      set({ ...m, i: prev && prev.from === m.from ? prev.i : 0, at: { left: c.left, top: c.top, bottom: c.bottom } });
    },
    keydown(view, e) {
      const o = cur.current;
      if (!o || e.isComposing) return false;
      if (e.key === 'Escape') {
        dismissed.current = o.from;
        set(null);
        return true;
      }
      const items = mentionItems(o.q);
      if (!items.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        set({ ...o, i: (o.i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length });
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        set(null);
        pickPerson(view, o.from, o.to, items[Math.min(o.i, items.length - 1)]);
        return true;
      }
      return false;
    },
    close() {
      if (cur.current) set(null);
    },
  }), []);
  const render = (view: EditorView | null) => {
    if (!shown || !view) return null;
    const items = mentionItems(shown.q);
    return <MentionPop at={shown.at} i={shown.i} out={shown.out} items={items} onPick={x => { const o = cur.current; set(null); if (o) pickPerson(view, o.from, o.to, x); }} />;
  };
  return [ctl, render];
}

function MentionPop({ at, i, out, items, onPick }: { at: Anchor; i: number; out?: boolean; items: MItem[]; onPick: (x: MItem) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLive(true), 700);
    return () => clearTimeout(t);
  }, []);
  useLayoutEffect(() => {
    const el = ref.current, win = $('#win');
    if (!el || !win) return;
    const w = win.getBoundingClientRect();
    const left = Math.max(w.left + 8, Math.min(at.left - 12, w.right - el.offsetWidth - 8));
    el.style.left = `${left - w.left}px`;
    const below = at.bottom + 8 + el.offsetHeight < w.bottom - 8;
    el.style.top = below ? `${at.bottom - w.top + 8}px` : `${at.top - w.top - 8 - el.offsetHeight}px`;
    el.classList.toggle('flip', !below);
    el.style.setProperty('--bx', `${Math.max(12, at.left - left + 4)}px`);
  });
  const win = $('#win');
  if (!win) return null;
  return createPortal(
    <div ref={ref} className={cx('pop mention', live && 'live', out && 'out')} onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}>
      {items.length ? items.map((x, j) => {
        const p = x.id ? S.vault.people.find(pp => pp.id === x.id) : undefined;
        return p ? (
          <button key={p.id} type="button" className={cx('opt', j === i && 'is-on')} style={vars({ '--i': j })} onClick={() => onPick(x)}>
            <Avatar p={p} size="lg" /><b>{p.name}</b><small>{p.org || p.aliases.join(' · ')}</small>
          </button>
        ) : (
          <button key="new" type="button" className={cx('opt new', j === i && 'is-on')} style={vars({ '--i': j })} onClick={() => onPick(x)}>
            <span className="plus-av"><Icon n="user-add" /></span><b>{L(`新建「${x.create}」`, `New “${x.create}”`)}</b>
          </button>
        );
      }) : <div className="m-none">{L('还不认识叫这个名字的人', 'Don’t know anyone by that name yet')}</div>}
    </div>,
    win,
  );
}
