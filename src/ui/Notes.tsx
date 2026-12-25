import {attach,linkView} from './editor/attachment';
/* 随记 is one Markdown document per day. You select, copy and paste across lines the way you
   would in any editor; headings, lists, quotes and math render in place, and Inkday's words
   (@people, #tags, 《works》) are coloured without ever leaving the text. ⌘-click follows them. */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Fragment, Slice } from 'prosemirror-model';
import 'prosemirror-view/style/prosemirror.css';
import 'prosemirror-gapcursor/style/gapcursor.css';
import { S, L } from '../app/store';
import { addTask, adoptMentions, setNotes } from '../app/actions';
import { parseMd, schema, toMd } from './editor/markdown';
import { itemView, plugins } from './editor/setup';
import { follow } from './editor/tokens';
import { cx, Icon, vars } from './bits';
import { heard, useHeard } from './Heard';

const stored = (md: string) => (md ? md + '\n' : '');

/** The first words typed on an empty day swap the empty page for the full one, which mounts a new
    editor for the same note; the caret is handed over so typing carries on. */
let handoff: { date: string; at: number; t: number } | null = null;
const bare = (md: string) => md.replace(/\n+$/, '');

export function NotesEditor({ date, empty }: { date: string; empty?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  /** The note as the store holds it and as the editor would write it. Comparing against `md` keeps a
      click that changes nothing from rewriting `* item` as `- item`; comparing against `raw` lets a
      store update that only echoes our own write leave the caret alone. */
  const saved = useRef({ raw: '', md: '' });
  const { host: under, hooks, hint } = useHeard(date, view);
  const notes = S.vault.days[date]?.notes ?? '';

  /* A layout effect: the note is on screen in the first frame, and on the way out the editor still
     sits in the page, so it can tell whether it held the caret. */
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const raw = S.vault.days[date]?.notes ?? '';
    const doc = parseMd(raw);
    saved.current = { raw, md: toMd(doc) };
    const v = new EditorView(el, {
      state: EditorState.create({ doc, plugins: [heard(under, hooks), ...plugins(date)] }),
      attributes: { class: 'n-doc', spellcheck: 'false', 'aria-label': L('随记', 'Notes') },
      markViews: {link:linkView},
      handlePaste(view,e){
        const files=Array.from(e.clipboardData?.files??[]);
        if(!files.length)return false;
        void attach(view,files);
        return true;
      },
      handleDrop(view,e){
        const files=Array.from(e.dataTransfer?.files??[]);
        if(!files.length)return false;
        const at=view.posAtCoords({left:e.clientX,top:e.clientY});
        if(at)view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
        void attach(view,files);
        return true;
      },
      nodeViews: { list_item: itemView },
      /* Plain text pasted in is read as Markdown, so lists and quotes from elsewhere keep their shape. */
      clipboardTextParser(text) {
        const pasted = parseMd(text.replace(/\r\n?/g, '\n'));
        const first = pasted.firstChild;
        if (pasted.childCount === 1 && first?.type === schema.nodes.paragraph) return new Slice(first.content, 0, 0);
        return new Slice(pasted.content, 0, 0);
      },
      /* Copying out gives Markdown, the same text the file holds. */
      clipboardTextSerializer(slice) {
        let frag = slice.content;
        if (frag.firstChild?.type === schema.nodes.list_item) frag = Fragment.from(schema.nodes.bullet_list.create(null, frag));
        const doc = schema.topNodeType.createAndFill(null, frag);
        return doc ? toMd(doc) : frag.textBetween(0, frag.size, '\n\n', '\n');
      },
      handleDOMEvents: {
        mousedown: follow,
        /* Notes save on every keystroke; contacts wait until the writer leaves, so a half-typed @na is not one. */
        blur: () => {
          setTimeout(() => {
            if (!v.hasFocus()) adoptMentions([date]);
          }, 250);
          return false;
        },
        /* Pinyin and other IMEs write half-typed letters into the page; only the chosen words are saved. */
        compositionend: () => {
          setTimeout(save, 0);
          return false;
        },
      },
      dispatchTransaction(tr) {
        v.updateState(v.state.apply(tr));
        if (tr.docChanged && !tr.getMeta('external') && !v.composing) save();
      },
    });
    function save() {
      const md = toMd(v.state.doc);
      if (md === saved.current.md) return;
      saved.current = { raw: stored(md), md };
      setNotes(date, saved.current.raw);
    }
    view.current = v;
    if (handoff?.date === date && performance.now() - handoff.t < 1000) {
      const at = Math.min(handoff.at, v.state.doc.content.size);
      v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(at))));
      v.focus();
    }
    handoff = null;
    return () => {
      if (v.hasFocus()) handoff = { date, at: v.state.selection.head, t: performance.now() };
      v.destroy();
      view.current = null;
    };
  }, [date, under, hooks]);

  /* Undo from the app, a sync pull or another window can change the note underneath us. */
  useEffect(() => {
    const v = view.current;
    if (!v || bare(notes) === bare(saved.current.raw)) return;
    const doc = parseMd(notes);
    saved.current = { raw: notes, md: toMd(doc) };
    const tr = v.state.tr.replace(0, v.state.doc.content.size, new Slice(doc.content, 0, 0));
    v.dispatch(tr.setMeta('external', true).setMeta('addToHistory', false));
  });

  /* Holding ⌘ turns the pointer into a hand over things a click would follow. */
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const mod = (e: KeyboardEvent | MouseEvent) => el.classList.toggle('cmd', e.metaKey || e.ctrlKey);
    const off = () => el.classList.remove('cmd');
    window.addEventListener('keydown', mod);
    window.addEventListener('keyup', mod);
    window.addEventListener('blur', off);
    el.addEventListener('mousemove', mod);
    return () => {
      window.removeEventListener('keydown', mod);
      window.removeEventListener('keyup', mod);
      window.removeEventListener('blur', off);
      el.removeEventListener('mousemove', mod);
    };
  }, []);

  /** Clicking the empty space under the last line continues the note there. */
  const toEnd = () => {
    const v = view.current;
    if (!v) return;
    let tr = v.state.tr;
    const last = tr.doc.lastChild;
    if (!last || last.type !== schema.nodes.paragraph || last.content.size) tr = tr.insert(tr.doc.content.size, schema.nodes.paragraph.create());
    v.dispatch(tr.setSelection(TextSelection.atEnd(tr.doc)).scrollIntoView());
    v.focus();
  };

  return (
    <>
    <div
      ref={host}
      className={cx('notes-ed', empty && 'is-empty')}
      style={vars({ '--ph': JSON.stringify(empty ? L('或者，先随手写几句…', 'Or just scribble a few lines…') : L('写什么都行…', 'Anything on your mind…')) })}
      onKeyDownCapture={e => {
        const state = view.current?.state;
        if (!state || e.nativeEvent.isComposing || !e.metaKey || !e.shiftKey || e.key !== 'Enter') return;
        const { from, to } = state.selection;
        const text = state.doc.textBetween(from, to, ' ').trim();
        if (!text) return;
        e.preventDefault();
        e.stopPropagation();
        const task = addTask(date, 'first', text);
        requestAnimationFrame(() => document.querySelector(`[data-id="${task.id}"]`)?.scrollIntoView({ block: 'nearest' }));
      }}
      onMouseDown={e => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        toEnd();
      }}
    />
    {hint}
    <label className="attach-pick" onMouseDown={e => e.preventDefault()}><Icon n="attach" />{L('添加附件','Attach files')}<input type="file" multiple onChange={e=>{
      const files=Array.from(e.target.files??[]);
      if(files.length&&view.current)void attach(view.current,files);
      e.target.value='';
    }}/></label>
    </>
  );
}
