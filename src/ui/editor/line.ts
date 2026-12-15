/* One task line as a tiny editor: the same words, drawn the same way, with a caret among them.
   The document is a single paragraph of plain text, so what you edit is exactly what the file holds. */
import { Schema, type Node as PMNode } from 'prosemirror-model';
import { Plugin, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { keymap } from 'prosemirror-keymap';
import { history, redo, undo } from 'prosemirror-history';
import { baseKeymap } from 'prosemirror-commands';
import { tokens } from './tokens';

export const lineSchema = new Schema({
  nodes: {
    doc: { content: 'paragraph' },
    paragraph: { content: 'text*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    text: {},
  },
});

export const lineDoc = (s: string): PMNode =>
  lineSchema.node('doc', null, [lineSchema.node('paragraph', null, s ? [lineSchema.text(s)] : [])]);

export const lineText = (state: EditorState) => state.doc.textContent;

/** The whole line, as a selection. */
export const lineAll = (doc: PMNode) => TextSelection.create(doc, 1, doc.content.size - 1);

/** ⌘B, ⌘I and ⌘E write the Markdown around the selection, or take it away when it is already there. */
export const wrap = (m: string): Command => (state, dispatch) => {
  const { from, to } = state.selection;
  const n = m.length, end = state.doc.content.size - 1;
  const before = state.doc.textBetween(Math.max(1, from - n), from);
  const after = state.doc.textBetween(to, Math.min(end, to + n));
  if (!dispatch) return true;
  if (before === m && after === m) {
    dispatch(state.tr.delete(to, to + n).delete(from - n, from).scrollIntoView());
    return true;
  }
  const tr = state.tr.insertText(m, to).insertText(m, from);
  dispatch(tr.setSelection(TextSelection.create(tr.doc, from + n, to + n)).scrollIntoView());
  return true;
};

/** The hint in an empty line; the words come from the component so they can change with it. */
const placeholder = (hint: () => string | undefined) =>
  new Plugin({
    props: {
      decorations(state) {
        const p = state.doc.firstChild;
        const t = hint();
        if (!p || p.content.size || !t) return null;
        return DecorationSet.create(state.doc, [Decoration.node(0, p.nodeSize, { class: 'is-ph', 'data-ph': t })]);
      },
    },
  });

export const linePlugins = (today: string, hint: () => string | undefined): Plugin[] => [
  keymap({
    'Mod-z': undo,
    'Shift-Mod-z': redo,
    'Mod-y': redo,
    'Mod-b': wrap('**'),
    'Mod-i': wrap('*'),
    'Mod-e': wrap('`'),
  }),
  keymap(baseKeymap),
  history(),
  tokens(today, { math: false, plain: true }),
  placeholder(hint),
];
