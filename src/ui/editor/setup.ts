/* Keys, Markdown shortcuts and the checkbox. Nothing here draws chrome: the page is the editor. */
import { gapCursor } from 'prosemirror-gapcursor';
import { history, redo, undo } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, chainCommands, exitCode, lift, setBlockType, toggleMark } from 'prosemirror-commands';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { Plugin, TextSelection, type Command } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view';
import type { MarkType, Node as PMNode, ResolvedPos } from 'prosemirror-model';
import { L } from '../../app/store';
import { pop } from '../cheer';
import { schema } from './markdown';
import { tokens } from './tokens';

const item = schema.nodes.list_item;

function itemAt($p: ResolvedPos) {
  for (let d = $p.depth; d > 0; d--) {
    if ($p.node(d).type === item) return { node: $p.node(d), pos: $p.before(d), depth: d };
  }
  return null;
}

/** Enter inside a checked item starts the next one unchecked. */
const splitItem: Command = (state, dispatch) => {
  const it = itemAt(state.selection.$from);
  if (!it) return false;
  return splitListItem(item, it.node.attrs.checked != null ? { checked: 0 } : undefined)(state, dispatch);
};

/** Enter on an empty item steps out one level: a nested item moves up, a top-level one leaves the list. */
const leaveItem: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.content.size || $from.depth < 2 || $from.node(-1).type !== item || $from.node(-1).childCount !== 1) return false;
  return liftListItem(item)(state, dispatch);
};

const lineBreak: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type.spec.code) return false;
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView());
  return true;
};

/** Backspace at the head of a checked item takes the checkbox off before it touches the text. */
const unCheck: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  const it = itemAt($from);
  if (!it || it.node.attrs.checked == null || $from.index(it.depth) !== 0) return false;
  dispatch?.(state.tr.setNodeMarkup(it.pos, undefined, { ...it.node.attrs, checked: null }));
  return true;
};

/** Backspace at the very start of a heading, code block, list item or quote undoes that block first,
    the way Typora does, instead of gluing it onto the line above. */
const unBlock: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  const t = $from.parent.type;
  if (t === schema.nodes.heading || t === schema.nodes.code_block) return setBlockType(schema.nodes.paragraph)(state, dispatch);
  if ($from.depth < 2 || $from.index($from.depth - 1) !== 0) return false;
  const up = $from.node($from.depth - 1).type;
  if (up === item) return liftListItem(item)(state, dispatch);
  if (up === schema.nodes.blockquote) return lift(state, dispatch);
  return false;
};

/** Tab indents a list and is swallowed there; elsewhere it still moves on, the way a page should. */
const indent: Command = (state, dispatch) => sinkListItem(item)(state, dispatch) || !!itemAt(state.selection.$from);

const leave: Command = (_state, _dispatch, view) => {
  view?.dom.blur();
  return true;
};

const keys: Record<string, Command> = {
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleMark(schema.marks.strong),
  'Mod-i': toggleMark(schema.marks.em),
  'Mod-e': toggleMark(schema.marks.code),
  Enter: chainCommands(splitItem, leaveItem),
  'Shift-Enter': lineBreak,
  'Mod-Enter': exitCode,
  Tab: indent,
  'Shift-Tab': liftListItem(item),
  Backspace: chainCommands(undoInputRule, unCheck, unBlock),
  Escape: leave,
};

/** `**bold**`, `*quiet*` and `` `code` `` turn into the thing itself as you close them. */
const markRule = (find: RegExp, mark: MarkType, n: number) =>
  new InputRule(find, (state, match, start, end) => {
    const body = match[1];
    if (!body) return null;
    const at = start + match[0].length - body.length - n;
    return state.tr
      .delete(at + body.length, end)
      .delete(at - n, at)
      .addMark(at - n, at - n + body.length, mark.create())
      .removeStoredMark(mark);
  });

const rules = inputRules({
  rules: [
    wrappingInputRule(/^\s*>\s$/, schema.nodes.blockquote),
    wrappingInputRule(/^(\d+)[.)]\s$/, schema.nodes.ordered_list, m => ({ order: +m[1] }),
      (m, node) => node.childCount + (node.attrs.order as number) === +m[1]),
    wrappingInputRule(/^\s*([-+*])\s$/, schema.nodes.bullet_list),
    textblockTypeInputRule(/^(#{1,6})\s$/, schema.nodes.heading, m => ({ level: m[1].length })),
    textblockTypeInputRule(/^```(\S*)\s$/, schema.nodes.code_block, m => ({ params: m[1] })),
    /* `[ ] `, `[/] ` or `[x] ` at the head of an item gives it a checkbox. */
    new InputRule(/^\[([ xX/]?)\]\s$/, (state, match, start, end) => {
      const $s = state.doc.resolve(start);
      const it = itemAt($s);
      if (!it || it.node.attrs.checked != null || $s.parentOffset !== 0) return null;
      const c = match[1] === '/' ? 1 : match[1].toLowerCase() === 'x' ? 2 : 0;
      return state.tr.delete(start, end).setNodeMarkup(it.pos, undefined, { ...it.node.attrs, checked: c });
    }),
    /* A line of `---` becomes the rule it draws, with a fresh line under it. */
    new InputRule(/^(?:---|\*\*\*)$/, (state, _match, start, end) => {
      const $s = state.doc.resolve(start);
      if ($s.parent.type !== schema.nodes.paragraph || $s.parent.content.size !== end - start) return null;
      const tr = state.tr.replaceWith(start - 1, end + 1, [schema.nodes.horizontal_rule.create(), schema.nodes.paragraph.create()]);
      return tr.setSelection(TextSelection.create(tr.doc, start + 1));
    }),
    markRule(/\*\*([^\s*][^*]*)\*\*$/, schema.marks.strong, 2),
    markRule(/(?:^|[^*])\*([^\s*][^*]*)\*$/, schema.marks.em, 1),
    markRule(/`([^`]+)`$/, schema.marks.code, 1),
  ],
});

/** The hint shown in an empty note; the text itself comes from `--ph` on the page. */
const placeholder = new Plugin({
  props: {
    decorations(state) {
      const first = state.doc.firstChild;
      if (state.doc.childCount !== 1 || !first || first.type !== schema.nodes.paragraph || first.content.size) return null;
      return DecorationSet.create(state.doc, [Decoration.node(0, first.nodeSize, { class: 'is-ph' })]);
    },
  },
});

export const plugins = (today: string): Plugin[] => [
  rules,
  keymap(keys),
  keymap(baseKeymap),
  history(),
  gapCursor(),
  tokens(today),
  placeholder,
];

const BOX = '<svg viewBox="0 0 20 20"><circle class="ring" cx="10" cy="10" r="9.25"/><circle class="arc" cx="10" cy="10" r="3.3" pathLength="1"/><path class="tick" d="M6.2 10.3l2.6 2.6 5.2-5.6" pathLength="1"/></svg>';

/** A checked item draws the same checkbox as the rest of the app, and cycles the same way. */
export function itemView(node: PMNode, view: EditorView, getPos: () => number | undefined): NodeView {
  const li = document.createElement('li');
  let st = node.attrs.checked as number | null;
  if (st == null) return { dom: li, contentDOM: li, update: next => next.type === node.type && next.attrs.checked == null };

  const box = document.createElement('button');
  box.type = 'button';
  box.className = 'box';
  box.contentEditable = 'false';
  box.innerHTML = BOX;
  const paint = () => {
    li.className = `n-task st-${st}`;
    li.style.setProperty('--p', st === 1 ? '0.5' : '0');
    const lbl = st === 2 ? L('重新打开', 'Reopen') : st === 1 ? L('标为完成', 'Mark done') : L('完成', 'Done');
    box.setAttribute('aria-label', lbl);
    box.setAttribute('aria-pressed', st === 2 ? 'true' : st === 1 ? 'mixed' : 'false');
    box.setAttribute('data-tip', st === 2 ? lbl : L('完成 · ⌥ 点按标为进行中', 'Done · ⌥-click for in progress'));
  };
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const pos = getPos();
    const cur = pos == null ? null : view.state.doc.nodeAt(pos);
    if (pos == null || !cur) return;
    const next = e.altKey ? 1 : cur.attrs.checked === 2 ? 0 : 2;
    view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, checked: next }));
    if (next === 2) pop(box);
  });
  const body = document.createElement('div');
  body.className = 'n-body';
  paint();
  li.append(box, body);
  return {
    dom: li,
    contentDOM: body,
    update(next) {
      if (next.type !== node.type || next.attrs.checked == null) return false;
      st = next.attrs.checked as number;
      paint();
      return true;
    },
    // the box answers a click on its own; read as an edit, that would draw the whole line anew and cut it short
    ignoreMutation: m => m.type !== 'selection' && box.contains(m.target),
  };
}
