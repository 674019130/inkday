/* Inkday's own words inside the editor: @people, #tags, 《works》, dates, money, links and math.
   They are decorations over the plain Markdown, never nodes, so the text under the caret stays
   exactly what the file holds and selecting across them selects the real characters. */
import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import type { Node as PMNode } from 'prosemirror-model';
import { src as tokenSrc, tokenize, type Tok } from '../../core/inline';
import { hue } from '../../core/files';
import { S, L, personOf, projOf } from '../../app/store';
import { avatarUrl, go, jumpList, lex, openPerson } from '../../app/actions';
import type { WorkKind } from '../../core/model';
import { openUrl } from '../open';
import { KINDS, tagHue } from '../Tok';
import { katexNow, loadKatex } from '../math';
import { iconEl, type IconName } from '../icons';

/** A paragraph that is nothing but `$$…$$` is one rendered block of math. */
const DISPLAY = /^\s*\$\$([^$]+)\$\$\s*$/;

function mathEl(tex: string, display: boolean): HTMLElement {
  const el = document.createElement('span');
  const k = katexNow();
  if (!k) {
    el.className = 'n-tex';
    el.textContent = display ? `$$${tex}$$` : `$${tex}$`;
    return el;
  }
  el.className = display ? 'n-math block' : 'n-math';
  try {
    el.innerHTML = k.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
  } catch {
    el.className = 'n-tex err';
    el.textContent = tex;
  }
  return el;
}

/** The rendered form stands in for the source until the caret comes near; clicking it puts the caret inside. */
const mathWidget = (tex: string, display: boolean, caret: number) => (view: EditorView) => {
  if (!katexNow()) void loadKatex().then(() => view.dispatch(view.state.tr.setMeta('katex', true)));
  const el = mathEl(tex, display);
  el.addEventListener('mousedown', e => {
    e.preventDefault();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, caret)));
    view.focus();
  });
  return el;
};

const META = 'n-tok n-meta';

/** The front of a token (its icon, faces or badge) drawn inside the very `.tok` box the rendered line
    uses, so it lands on the same pixels. The zero-width space gives the box its text baseline. */
const lead = (at: number, cls: string, fill: (el: HTMLElement) => void, key: string, h?: number) =>
  Decoration.widget(at, () => {
    const el = document.createElement('span');
    el.className = `tok ${cls} t-lead`;
    if (h != null) el.style.setProperty('--h', String(h));
    fill(el);
    el.append('\u200b');
    return el;
  }, { side: 1, key: `${cls}:${key}:${h ?? ''}` });

const icon = (at: number, cls: string, ic: IconName, h?: number, solid?: boolean) =>
  lead(at, cls, el => el.append(iconEl(ic, { solid })), ic + (solid ? ':s' : ''), h);

const faces = (at: number, ps: Array<{ name: string; url: string | null }>) =>
  lead(at, ps.length > 1 ? 'who duo' : 'who', el => {
    for (const p of ps) {
      const av = document.createElement('i');
      av.className = p.url ? 'av img' : 'av';
      av.style.setProperty('--h', String(hue(p.name)));
      if (p.url) av.style.backgroundImage = `url("${p.url}")`;
      else av.textContent = ([...p.name][0] ?? '?').toUpperCase();
      el.append(av);
    }
  }, ps.map(p => p.url ?? p.name).join('|'));

const badge = (at: number, name: string, h: number) =>
  lead(at, 'proj', el => {
    const b = document.createElement('b');
    b.className = 'pj';
    b.textContent = [...name][0] ?? '';
    el.append(b);
  }, name, h);

const comma = (at: number) =>
  Decoration.widget(at, () => {
    const el = document.createElement('span');
    el.className = 't-sep';
    el.textContent = L('、', ', ');
    return el;
  }, { side: 1, key: `sep:${L('、', ', ')}` });
/** `plain` is a single task line: it also draws **bold**, *em*, `code`, link text and icons the way the
    rendered line does, hiding their syntax until the caret comes near. */
function build(state: EditorState, today: string, focused: boolean, math: boolean, plain: boolean): DecorationSet {
  const out: Decoration[] = [];
  const lx = lex();
  const hot = today === S.today;
  const sel = state.selection;
  /* A caret on a token, or a selection edge inside one, shows its source. A selection that merely
     sweeps across a token leaves it drawn, so select-all does not make the page jump. */
  const near = (a: number, b: number) =>
    focused && (sel.empty ? sel.from >= a && sel.from <= b : (sel.from > a && sel.from < b) || (sel.to > a && sel.to < b));
  /* People next to each other read as one group, the way the rendered line shows them: their faces
     first, then their names. With the caret among them, the group opens up to `@name @name`. */
  const people = (toks: Tok[], at: number[], i: number): number => {
    let j = i;
    while (j + 2 < toks.length && toks[j + 1].t === 'text' && /^\s+$/.test(tokenSrc(toks[j + 1])) && toks[j + 2].t === 'who') j += 2;
    const open = near(at[i], at[j + 1]);
    const ps: Array<{ name: string; url: string | null }> = [];
    for (let k = i; k <= j; k += 2) {
      const w = toks[k] as Extract<Tok, { t: 'who' }>;
      const p = personOf(w.id ?? w.v);
      ps.push({ name: p?.name ?? w.v, url: avatarUrl(p) });
      out.push(Decoration.inline(at[k], at[k] + 1, { class: open ? 'n-sg' : 'n-off' }));
      out.push(Decoration.inline(at[k], at[k + 1], { class: 'n-tok n-who', 'data-who': w.id ?? w.v }));
      if (k < j && !open) out.push(Decoration.inline(at[k + 1], at[k + 2], { class: 'n-off' }), comma(at[k + 1]));
    }
    if (!open) out.push(faces(at[i], ps));
    return j;
  };
  const hide = (from: number, to: number, tex: string, display: boolean) => {
    if (near(from, to)) { out.push(Decoration.inline(from, to, { class: 'n-tex' })); return; }
    out.push(Decoration.inline(from, to, { class: 'n-off' }));
    out.push(Decoration.widget(to, mathWidget(tex, display, to - (display ? 2 : 1)), { key: `${display ? 'd' : 'i'}${katexNow() ? '+' : '-'}${tex}`, side: 1 }));
  };

  state.doc.descendants((node: PMNode, pos: number) => {
    if (node.type.spec.code) return false;
    if (node.isTextblock) {
      const m = math ? DISPLAY.exec(node.textContent) : null;
      if (m && node.childCount === 1) {
        hide(pos + 1, pos + 1 + node.textContent.length, m[1], true);
        return false;
      }
      return true;
    }
    if (!node.isText) return true;
    if (!node.text) return false;
    if (node.marks.some(mk => mk.type.name === 'code' || mk.type.name === 'link')) return false;
    const toks = tokenize(node.text, lx, { today, math });
    const at = [pos];
    for (const tk of toks) at.push(at[at.length - 1] + tokenSrc(tk).length);
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i], from = at[i], to = at[i + 1];
      switch (tk.t) {
        case 'text':
          break;
        case 'bold': case 'em': case 'code': {
          if (!plain) break;
          const n = tk.t === 'bold' ? 2 : 1;
          const mk = near(from, to) ? 'n-mk' : 'n-off';
          out.push(Decoration.inline(from, from + n, { class: mk }), Decoration.inline(to - n, to, { class: mk }));
          out.push(Decoration.inline(from + n, to - n, { class: tk.t === 'bold' ? 'n-b' : tk.t === 'em' ? 'n-i' : 'ic-code' }));
          break;
        }
        case 'math':
          hide(from, to, tk.v, false);
          break;
        case 'who': {
          if (plain) {
            i = people(toks, at, i);
            break;
          }
          const p = personOf(tk.id ?? tk.v);
          const url = avatarUrl(p);
          const name = p?.name ?? tk.v;
          const ini = ([...name][0] ?? '?').replace(/["\\]/g, '');
          /* Away from the caret the `@` is drawn as the person's avatar. */
          out.push(Decoration.inline(from, from + 1, { class: near(from, to) ? 'n-sg' : 'n-at' }));
          out.push(Decoration.inline(from, to, {
            class: url ? 'n-tok n-who img' : 'n-tok n-who',
            style: url ? `--av:url("${url}")` : `--h:${hue(name)};--ini:"${ini}"`,
            'data-who': tk.id ?? tk.v,
          }));
          break;
        }
        case 'tag':
          out.push(Decoration.inline(from, from + 1, { class: 'n-sg' }));
          out.push(Decoration.inline(from, to, { class: 'n-tok n-tag', style: `--h:${tagHue(tk.v)}`, 'data-tag': tk.v }));
          break;
        case 'work': {
          /* A game reads as its icon and name; the 《》 come back when the caret does. */
          const game = plain && tk.kind === 'game';
          const qm = game && !near(from, to) ? 'n-off' : 'n-qm';
          if (game) out.push(icon(from, 'work', KINDS.game.icon, KINDS.game.h, true));
          out.push(Decoration.inline(from, from + 1, { class: qm }));
          out.push(Decoration.inline(to - 1, to, { class: qm }));
          out.push(Decoration.inline(from, to, { class: 'n-tok n-work', style: `--h:${KINDS[tk.kind].h}`, 'data-work': tk.kind }));
          break;
        }
        case 'place':
          if (plain) out.push(icon(from, 'work', KINDS.place.icon, KINDS.place.h, true));
          out.push(Decoration.inline(from, to, { class: 'n-tok n-work', style: `--h:${KINDS.place.h}`, 'data-work': 'place' }));
          break;
        case 'proj': {
          const p = projOf(tk.id);
          if (plain && p) out.push(badge(from, p.name, p.h));
          out.push(Decoration.inline(from, to, { class: 'n-tok n-proj', style: `--h:${p?.h ?? 250}`, 'data-proj': tk.id }));
          break;
        }
        case 'url': case 'link': {
          if (plain) {
            out.push((/github\.com/.test(tk.href) ? icon(from, 'link', 'github', undefined, true) : icon(from, 'link', 'link')));
            /* Away from the caret a link shows what the rendered line shows: its words, or the address without https://. */
            if (!near(from, to)) {
              if (tk.t === 'link') {
                out.push(Decoration.inline(from, from + 1, { class: 'n-off' }), Decoration.inline(from + 1 + tk.v.length, to, { class: 'n-off' }));
              } else {
                const head = /^https?:\/\/(?:www\.)?/i.exec(tk.v)?.[0].length ?? 0;
                if (head) out.push(Decoration.inline(from, from + head, { class: 'n-off' }));
                if (tk.v.endsWith('/') && to - 1 > from + head) out.push(Decoration.inline(to - 1, to, { class: 'n-off' }));
              }
            }
          }
          out.push(Decoration.inline(from, to, { class: 'n-tok n-link', 'data-href': tk.href, 'data-tip': tk.href }));
          break;
        }
        case 'time':
          if (plain) out.push(icon(from, hot ? 'time hot' : 'time', 'time'));
          out.push(Decoration.inline(from, to, { class: hot ? `${META} n-time hot` : `${META} n-time` }));
          break;
        case 'date':
          if (plain) out.push(icon(from, 'date', 'calendar'));
          out.push(Decoration.inline(from, to, tk.key ? { class: `${META} n-date`, 'data-day': tk.key } : { class: `${META} n-date` }));
          break;
        case 'money':
          out.push(Decoration.inline(from, to, { class: `${META} n-money` }));
          break;
        case 'carry':
          if (plain) {
            out.push(icon(from, 'carry', 'enter'));
            out.push(Decoration.inline(from, from + 1, { class: near(from, to) ? 'n-mk' : 'n-off' }));
          }
          out.push(Decoration.inline(from, to, { class: `${META} n-carry` }));
          break;
      }
    }
    return false;
  });
  return DecorationSet.create(state.doc, out);
}

/** Whether the editor has focus: without a caret on screen, nothing should fall back to its source. */
const focusKey = new PluginKey<boolean>('focus');
const setFocus = (on: boolean) => (view: EditorView) => {
  if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(focusKey, on));
  return false;
};

/** Rebuilding costs a pass over one day of notes, so it only runs when the doc, the caret, focus or KaTeX moved. */
export function tokens(today: string, { math = true, plain = false }: { math?: boolean; plain?: boolean } = {}) {
  let last: { doc: PMNode; from: number; to: number; on: boolean; tex: boolean; set: DecorationSet } | null = null;
  return new Plugin<boolean>({
    key: focusKey,
    state: {
      init: () => false,
      apply: (tr, on) => (tr.getMeta(focusKey) as boolean | undefined) ?? on,
    },
    props: {
      handleDOMEvents: { focus: setFocus(true), blur: setFocus(false) },
      decorations(state) {
        const { from, to } = state.selection;
        const on = focusKey.getState(state) ?? false;
        const tex = katexNow() != null;
        if (last && last.doc === state.doc && last.from === from && last.to === to && last.on === on && last.tex === tex) return last.set;
        const set = build(state, today, on, math, plain);
        last = { doc: state.doc, from, to, on, tex, set };
        return set;
      },
    },
  });
}

/** ⌘-click on a person, tag, work, project, date or link goes there; a plain click only places the caret. */
export function follow(_view: EditorView, e: MouseEvent): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.button !== 0) return false;
  const el = (e.target as Element | null)?.closest<HTMLElement>('[data-who],[data-tag],[data-href],[data-proj],[data-work],[data-day]');
  if (!el) return false;
  e.preventDefault();
  const d = el.dataset;
  if (d.href) void openUrl(d.href);
  else if (d.who) openPerson(d.who);
  else if (d.proj) go('project', { proj: d.proj });
  else if (d.day) go('today', { day: d.day });
  else if (d.tag) jumpList('l-tags');
  else if (d.work === 'place') jumpList('l-place');
  else if (d.work) { S.ui.workKind = d.work as WorkKind; jumpList('l-works'); }
  return true;
}
