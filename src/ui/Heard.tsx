/* While a note is being written, what has just been written is read for things to do. What was heard waits right below
   it, and ⌘↵ takes it out of the note and puts it with the things to do. Nothing moves unless it is asked to. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { S, L } from '../app/store';
import { adopt, organize } from '../app/organize';
import { runUndo } from '../app/actions';
import type { OrganizedItem } from '../core/organize';
import { withMentions } from '../core/organizePlace';
import { asked, cuts } from '../core/asked';
import { schema } from './editor/markdown';
import { Chips } from './Organize';
import { Sticker } from './Sticker';
import { Kbd } from './bits';
import { shake } from './fx';

interface Heard { text: string; todo: OrganizedItem[] }
interface Mark { at: number | null; typed: [number, number] | null }
interface Hooks { take: () => boolean; hush: () => boolean; undo: () => boolean; look: () => void }

/** Long enough that nobody is in the middle of a word. */
const PAUSE = 420;
const key = new PluginKey<Mark>('heard');

/** The paragraph being written, unless it holds something that is not words. A place in `text` is a place in the note. */
function line(state: EditorState) {
  const { $head, empty } = state.selection, p = $head.parent;
  if (!empty || p.type !== schema.nodes.paragraph) return null;
  let plain = true;
  p.forEach(n => { if (!(n.isText || n.type === schema.nodes.hard_break) || n.marks.some(m => m.type === schema.marks.link)) plain = false; });
  const from = $head.before(), text = p.textBetween(0, p.content.size, undefined, '\n');
  return plain && text.trim() ? { from, to: from + p.nodeSize, text } : null;
}
/** The things to do among `items` that touch what was typed just now. */
const fresh = (items: OrganizedItem[], state: EditorState, from: number) => {
  const { typed } = key.getState(state)!;
  return typed ? items.filter(it => it.bucket !== 'note' && it.sourceSpan && it.sourceSpan[1] + from + 1 > typed[0] && it.sourceSpan[0] + from + 1 < typed[1]) : [];
};

export function heard(host: HTMLElement, hooks: RefObject<Hooks>): Plugin {
  return new Plugin<Mark>({
    key,
    state: {
      init: () => ({ at: null, typed: null }),
      apply(tr, was, _old, now) {
        const set = tr.getMeta(key) as number | null | undefined;
        const at = set !== undefined ? set : was.at === null ? null : tr.mapping.map(was.at, -1);
        if (!tr.docChanged) return { at, typed: was.typed };
        if (tr.getMeta('external')) return { at: null, typed: null };
        let typed: [number, number] | null = was.typed && [tr.mapping.map(was.typed[0], -1), tr.mapping.map(was.typed[1], 1)];
        tr.mapping.maps.forEach((m, i) => m.forEach((_a, _b, from, to) => {
          const rest = tr.mapping.slice(i + 1), [x, y] = [rest.map(from, -1), rest.map(to, 1)];
          typed = typed ? [Math.min(typed[0], x), Math.max(typed[1], y)] : [x, y];
        }));
        // only the paragraph the caret is in: what was typed in another one was heard there
        const { $head } = now.selection, start = $head.start(), end = $head.end();
        return { at, typed: typed && [Math.max(typed[0], start), Math.min(typed[1], end)] };
      },
    },
    props: {
      decorations(state) {
        const at = key.getState(state)?.at;
        return at == null ? null : DecorationSet.create(state.doc, [Decoration.widget(at, host, { side: 1, key: 'heard', stopEvent: () => true, ignoreSelection: true })]);
      },
      handleKeyDown(view, e) {
        if (view.composing || e.isComposing) return false;
        const mod = e.metaKey || e.ctrlKey;
        if (mod && !e.shiftKey && !e.altKey && e.key === 'Enter') return hooks.current.take();
        if (mod && !e.shiftKey && e.key === 'z') return hooks.current.undo();
        return e.key === 'Escape' && hooks.current.hush();
      },
      handleDOMEvents: {
        focus: () => { hooks.current.look(); return false; },
        blur: view => { setTimeout(() => { if (!view.isDestroyed && !view.hasFocus()) hooks.current.look(); }, 120); return false; },
      },
    },
    view: () => ({ update: (view, was) => { if (view.state.doc !== was.doc || !view.state.selection.eq(was.selection)) hooks.current.look(); } }),
  });
}

/** Everything about the hint that is not the editor's: when to listen, what was heard, and what happens to it. */
export function useHeard(date: string, view: RefObject<EditorView | null>) {
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.className = 'heard';
    return el;
  });
  const [now, setNow] = useState<Heard | null>(null);
  const st = useRef({ now: null as Heard | null, no: '', timer: 0, taken: undefined as object | undefined, busy: false });

  const show = (h: Heard | null, at: number | null = null) => {
    const v = view.current;
    st.current.now = h;
    setNow(h);
    if (v && !v.isDestroyed && key.getState(v.state)?.at !== at) v.dispatch(v.state.tr.setMeta(key, at).setMeta('addToHistory', false));
  };
  /** `sure`: only what the words themselves ask for. Asked by hand, whatever could be a thing to do will do. */
  const read = async (text: string, sure: boolean): Promise<Heard | null> => {
    const res = await organize(text, date), v = view.current, p = v && !v.isDestroyed ? line(v.state) : null;
    if (!res || !v || p?.text !== text) return null;
    const all = res.items.filter(it => it.bucket !== 'note' && it.sourceSpan), near = fresh(all, v.state, p.from);
    const todo = sure ? near.filter(it => asked(text.slice(...it.sourceSpan!), it)) : near.length ? near : all;
    return todo.length ? { text, todo } : null;
  };
  const listen = async () => {
    const v = view.current;
    if (!v || v.isDestroyed) return;
    // a redraw in the middle of a pinyin word would break it off
    if (v.composing) return wait();
    const p = v.hasFocus() ? line(v.state) : null;
    if (!p || p.text === st.current.no) return show(null);
    if (p.text === st.current.now?.text) return show(st.current.now, p.to);
    const h = await read(p.text, true), now = view.current;
    if (!now || now.isDestroyed || now.composing) return;
    const again = line(now.state);
    if (again?.text === p.text) show(h, h && again.to);
  };
  const wait = () => {
    clearTimeout(st.current.timer);
    st.current.timer = window.setTimeout(() => void listen(), PAUSE);
  };
  const take = async () => {
    const v = view.current, p = v && line(v.state);
    if (!v || !p || st.current.busy) return;
    st.current.busy = true;
    const h = st.current.now?.text === p.text ? st.current.now : await read(p.text, false).catch(() => null);
    st.current.busy = false;
    const at = v.isDestroyed ? null : line(v.state);
    if (at?.text !== p.text) return;
    if (!h) return shake(host.parentElement);
    const was = S.vault.days[date]?.notes ?? '';
    adopt(h.todo, date, () => {
      const { tr, doc } = v.state, out = cuts(p.text, h.todo.map(it => it.sourceSpan!));
      const left = out.reduceRight((t, [a, b]) => t.slice(0, a) + t.slice(b), p.text);
      if (left.trim()) out.reverse().forEach(([a, b]) => tr.delete(at.from + 1 + a, at.from + 1 + b));
      else {
        // a list item goes with its only line
        const $p = doc.resolve(at.from), up = $p.parent, whole = up.type === schema.nodes.list_item && up.childCount === 1;
        const alone = whole ? ($p.node($p.depth - 1).childCount === 1 ? $p.depth - 1 : $p.depth) : 0;
        const from = alone ? $p.before(alone) : at.from, to = alone ? $p.after(alone) : at.to;
        // the caret stays on a line of its own, ready for the next one
        tr.replaceWith(from, to, schema.nodes.paragraph.create()).setSelection(TextSelection.create(tr.doc, from + 1));
      }
      st.current.now = null;
      setNow(null);
      // the app takes this back in one step, things to do and note together; the editor must not take back half of it
      v.dispatch(tr.setMeta(key, null).setMeta('addToHistory', false));
    }, { notes: was, lines: [...host.querySelectorAll<HTMLElement>('.heard-it')] });
    st.current.taken = S.undo[S.undo.length - 1];
  };
  const hooks = useRef<Hooks>(null!);
  hooks.current = {
    look: () => {
      const v = view.current, { now } = st.current;
      host.classList.toggle('is-old', !!v && !!now && line(v.state)?.text !== now.text);
      wait();
    },
    take: () => { const v = view.current; if (!v || !line(v.state)) return false; void take(); return true; },
    hush: () => { if (!st.current.now) return false; st.current.no = st.current.now.text; show(null); return true; },
    undo: () => {
      const { taken } = st.current;
      st.current.taken = undefined;
      if (!taken || S.undo[S.undo.length - 1] !== taken) return false;
      runUndo();
      return true;
    },
  };
  useEffect(() => () => clearTimeout(st.current.timer), []);

  const hint = createPortal(now && (
    <>
      {now.todo.map((it, i) => (
        <span key={i + it.text} className="heard-it" data-i={i}>
          <Sticker id={it.icon} /><span className="org-tx">{withMentions(it)}</span><Chips it={it} day={date} />
        </span>
      ))}
      <button type="button" className="heard-go" onMouseDown={e => e.preventDefault()} onClick={() => void take()}>
        {L('放到要做的事里', 'Move to the things to do')}<Kbd k="⌘ ↵" />
      </button>
    </>
  ), host);
  return { host, hooks, hint };
}
