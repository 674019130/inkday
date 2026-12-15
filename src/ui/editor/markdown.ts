/* The notes section is a Markdown document, not a stack of inputs.
   The vault stays plain Markdown, so this schema holds only what a journal needs and the
   serializer writes back the same shapes the files already use (`- `, `1. `, `- [ ]`, `> `, `---`). */
import MarkdownIt from 'markdown-it';
import { MarkdownParser, MarkdownSerializer, type MarkdownSerializerState } from 'prosemirror-markdown';
import { Schema, type Node as PMNode } from 'prosemirror-model';

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    blockquote: { content: 'block+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    heading: {
      attrs: { level: { default: 1 } }, content: 'inline*', group: 'block', defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map(level => ({ tag: `h${level}`, attrs: { level } })),
      toDOM: n => [`h${n.attrs.level as number}`, 0],
    },
    code_block: {
      content: 'text*', marks: '', group: 'block', code: true, defining: true,
      attrs: { params: { default: '' } },
      parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
      toDOM: () => ['pre', ['code', 0]],
    },
    ordered_list: {
      content: 'list_item+', group: 'block', attrs: { order: { default: 1 }, tight: { default: true } },
      parseDOM: [{ tag: 'ol', getAttrs: el => ({ order: +(el.getAttribute('start') ?? 1) || 1 }) }],
      toDOM: n => (n.attrs.order === 1 ? ['ol', 0] : ['ol', { start: n.attrs.order as number }, 0]),
    },
    bullet_list: {
      content: 'list_item+', group: 'block', attrs: { tight: { default: true } },
      parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0],
    },
    list_item: {
      content: 'paragraph block*', defining: true,
      /** null for a plain item; 0 `[ ]`, 1 `[/]`, 2 `[x]` for one with a checkbox. */
      attrs: { checked: { default: null } },
      /* The state rides along in copied HTML, and a GitHub-style `<input type=checkbox>` reads as one too. */
      parseDOM: [{
        tag: 'li',
        getAttrs: el => {
          if (el.dataset.checked != null) return { checked: Number(el.dataset.checked) };
          const box = el.querySelector<HTMLInputElement>(':scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox]');
          return { checked: box ? (box.checked ? 2 : 0) : null };
        },
      }],
      toDOM: n => (n.attrs.checked == null ? ['li', 0] : ['li', { 'data-checked': String(n.attrs.checked as number) }, 0]),
    },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
  },
  marks: {
    em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em'] },
    strong: { parseDOM: [{ tag: 'b' }, { tag: 'strong' }], toDOM: () => ['strong'] },
    code: { parseDOM: [{ tag: 'code' }], toDOM: () => ['code', { class: 'ic-code' }] },
    link: {
      attrs: { href: {}, title: { default: null } }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: el => ({ href: el.getAttribute('href'), title: el.getAttribute('title') }) }],
      toDOM: n => ['a', { href: n.attrs.href as string, title: n.attrs.title as string | null, class: 'n-tok n-link', 'data-href': n.attrs.href as string }, 0],
    },
  },
});

const CHECK = /^\[([ xX/])\](\s+|$)/;

const md = new MarkdownIt('commonmark', { html: false });
/* `![alt](src)` stays the plain text it is in the file: notes show pictures by link, not inline.
   Backslashes and entities are left alone so LaTeX (`$x\,dx$`) and `&` survive a round trip. */
md.disable(['image', 'escape', 'entity']);
/* A leading `[ ]` / `[/] `/ `[x]` is the item's state, not its text. */
md.core.ruler.before('inline', 'inkday_task', state => {
  const ts = state.tokens;
  for (let i = 0; i + 2 < ts.length; i++) {
    if (ts[i].type !== 'list_item_open' || ts[i + 1].type !== 'paragraph_open' || ts[i + 2].type !== 'inline') continue;
    const m = CHECK.exec(ts[i + 2].content);
    if (!m) continue;
    ts[i + 2].content = ts[i + 2].content.slice(m[0].length);
    ts[i].attrSet('checked', m[1] === ' ' ? '0' : m[1] === '/' ? '1' : '2');
  }
});

/** A list is tight when markdown-it hid the paragraphs inside its items. */
function tight(tokens: { type: string; hidden: boolean }[], i: number): boolean {
  while (++i < tokens.length) if (tokens[i].type !== 'list_item_open') return tokens[i].hidden;
  return false;
}

const parser = new MarkdownParser(schema, md, {
  paragraph: { block: 'paragraph' },
  blockquote: { block: 'blockquote' },
  heading: { block: 'heading', getAttrs: tok => ({ level: +tok.tag.slice(1) }) },
  hr: { node: 'horizontal_rule' },
  code_block: { block: 'code_block', noCloseToken: true },
  fence: { block: 'code_block', getAttrs: tok => ({ params: tok.info || '' }), noCloseToken: true },
  bullet_list: { block: 'bullet_list', getAttrs: (_, tokens, i) => ({ tight: tight(tokens, i) }) },
  ordered_list: { block: 'ordered_list', getAttrs: (tok, tokens, i) => ({ order: +(tok.attrGet('start') ?? 1) || 1, tight: tight(tokens, i) }) },
  list_item: { block: 'list_item', getAttrs: tok => ({ checked: tok.attrGet('checked') == null ? null : Number(tok.attrGet('checked')) }) },
  softbreak: { node: 'hard_break' },
  hardbreak: { node: 'hard_break' },
  em: { mark: 'em' },
  strong: { mark: 'strong' },
  code_inline: { mark: 'code', noCloseToken: true },
  link: { mark: 'link', getAttrs: tok => ({ href: tok.attrGet('href'), title: tok.attrGet('title') || null }) },
});

const MARK = [' ', '/', 'x'];

const serializer = new MarkdownSerializer({
  paragraph(state, node) { state.renderInline(node); state.closeBlock(node); },
  heading(state, node) {
    state.write('#'.repeat(node.attrs.level as number) + ' ');
    state.renderInline(node, false);
    state.closeBlock(node);
  },
  blockquote(state, node) { state.wrapBlock('> ', null, node, () => state.renderContent(node)); },
  horizontal_rule(state, node) { state.write('---'); state.closeBlock(node); },
  code_block(state, node) {
    state.write('```' + (node.attrs.params as string) + '\n');
    state.text(node.textContent, false);
    state.ensureNewLine();
    state.write('```');
    state.closeBlock(node);
  },
  bullet_list(state, node) { state.renderList(node, '  ', () => '- '); },
  ordered_list(state, node) {
    const start = (node.attrs.order as number) || 1;
    const pad = String(start + node.childCount - 1).length;
    state.renderList(node, ' '.repeat(pad + 2), i => {
      const n = String(start + i);
      return ' '.repeat(pad - n.length) + n + '. ';
    });
  },
  list_item(state, node) {
    const c = node.attrs.checked as number | null;
    if (c != null) state.write(`[${MARK[c] ?? ' '}] `);
    state.renderContent(node);
  },
  /* A line break inside a paragraph stays a bare newline, the way the journal files are written. */
  hard_break(state: MarkdownSerializerState, node, parent, index) {
    for (let i = index + 1; i < parent.childCount; i++) {
      if (parent.child(i).type !== node.type) { state.text('\n', false); return; }
    }
  },
  /* Nothing is escaped: `#标签`, `《作品》`, `@名字` and `↩12-14` must survive a round trip unchanged. */
  text(state, node) { state.text(node.text ?? '', false); },
}, {
  em: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
  strong: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
  code: { open: '`', close: '`', escape: false },
  link: {
    open: '[',
    close: (_s, mark) => `](${mark.attrs.href as string}${mark.attrs.title ? ` "${mark.attrs.title as string}"` : ''})`,
  },
});

/** Markdown → document. Unreadable Markdown is kept verbatim rather than dropped. */
export function parseMd(src: string): PMNode {
  try {
    return parser.parse(src);
  } catch {
    const blocks = src.split(/\n{2,}/).filter(Boolean)
      .map(p => schema.nodes.paragraph.create(null, p ? schema.text(p.replace(/\n/g, ' ')) : null));
    return schema.topNodeType.createAndFill(null, blocks) ?? schema.topNodeType.createAndFill()!;
  }
}

/** Document → Markdown, with the trailing blank lines the vault does not keep. */
export function toMd(doc: PMNode): string {
  return serializer.serialize(doc, { tightLists: true }).replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
}
