import { describe, expect, it, vi } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';

vi.mock('./tokens', async () => {
  const { Plugin } = await import('prosemirror-state');
  return { tokens: () => new Plugin({}) };
});

const { lineAll, lineDoc, lineText, wrap } = await import('./line');

const at = (text: string, from: number, to = from) => {
  const doc = lineDoc(text);
  return EditorState.create({ doc, selection: TextSelection.create(doc, from + 1, to + 1) });
};
const run = (s: EditorState, m: string) => {
  let out = s;
  wrap(m)(s, tr => { out = s.apply(tr); });
  return out;
};
const picked = (s: EditorState) => s.doc.textBetween(s.selection.from, s.selection.to);

describe('task line editor', () => {
  it('holds exactly the text of the line', () => {
    expect(lineText(EditorState.create({ doc: lineDoc('看《海街日记》和 @Leo 15:00') }))).toBe('看《海街日记》和 @Leo 15:00');
    expect(lineText(EditorState.create({ doc: lineDoc('') }))).toBe('');
    const doc = lineDoc('abc');
    expect(doc.textBetween(lineAll(doc).from, lineAll(doc).to)).toBe('abc');
  });

  it('⌘B wraps the selection in ** and keeps it selected', () => {
    const s = run(at('a b c', 2, 3), '**');
    expect(lineText(s)).toBe('a **b** c');
    expect(picked(s)).toBe('b');
  });

  it('⌘B on text already wrapped takes the ** away', () => {
    const s = run(run(at('a b c', 2, 3), '**'), '**');
    expect(lineText(s)).toBe('a b c');
    expect(picked(s)).toBe('b');
  });

  it('⌘B with only a caret leaves it between the markers', () => {
    const s = run(at('ab', 2), '**');
    expect(lineText(s)).toBe('ab****');
    expect(s.selection.from).toBe(1 + 4);
  });
});
