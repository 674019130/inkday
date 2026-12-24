/* Where the letters and pictures of a thing are on screen, and which letter becomes which when it is written elsewhere. */
export interface Glyph {
  ch: string; x: number; y: number; w: number; h: number; size: number;
  css: string; color: string; gap: string; mark: string;
  /** The text it was read from and where, so letters side by side can be drawn as one. */
  text: string; at: number;
  /** Part of the thing itself, not the comma after it or the words that lead into it. */
  own: boolean;
}
export interface Pic { el: Element; x: number; y: number; w: number; h: number }
export interface Piece { glyphs: Glyph[]; pics: Pic[] }
/** Letters that move as one, `from` where the first of them was; without it they were nowhere before. */
export interface Run { to: Glyph[]; from?: Glyph }

const SKIP = '.backlog-act, .org-chips, small, .ico, [hidden]';

export function pieceOf(el: Element, box = false): Piece {
  const glyphs: Glyph[] = [], range = document.createRange(), looks = new Map<Element, Omit<Glyph, 'ch' | 'x' | 'y' | 'w' | 'h' | 'text' | 'at'> | null>();
  const line = !!el.closest('.stream');
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement!;
    let look = looks.get(p);
    if (look === undefined) {
      const skip = p.closest(SKIP), c = getComputedStyle(p);
      look = skip && el.contains(skip) ? null : {
        css: `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`, color: c.color, size: parseFloat(c.fontSize), gap: c.letterSpacing,
        mark: p.matches('.st-w') && p.closest('.st-1, .st-2') ? `background-image:${c.backgroundImage};background-size:${c.backgroundSize};background-position:${c.backgroundPosition};background-repeat:no-repeat` : '',
        own: !line || !!p.closest('.st-it'),
      };
      looks.set(p, look);
    }
    if (!look) continue;
    const s = n.nodeValue!;
    for (let i = 0; i < s.length;) {
      const ch = String.fromCodePoint(s.codePointAt(i)!), at = i;
      i += ch.length;
      if (!ch.trim()) continue;
      range.setStart(n, at); range.setEnd(n, i);
      const r = range.getBoundingClientRect();
      if (r.width) glyphs.push({ ch, x: r.x, y: r.y, w: r.width, h: r.height, text: s, at, ...look });
    }
  }
  const pics = [...el.querySelectorAll(`.sticker, .av, img${box ? ', .box' : ''}`)].filter(e => !e.parentElement!.closest('.av')).map(e => {
    // the size it settles at, not the one it is popping in at: scaling is about its middle and leaves the computed width alone
    const r = e.getBoundingClientRect(), w = parseFloat(getComputedStyle(e).width) || r.width;
    return { el: e, x: r.x + (r.width - w) / 2, y: r.y + (r.height - w) / 2, w, h: w };
  }).filter(p => p.w);
  return { glyphs, pics };
}

/** Pairs what leaves with what arrives, in reading order. A letter with no match starts beside the last one that had, and
    is `born` there. */
export function pair(from: Glyph[], to: Glyph[]): { a: Glyph | undefined; b: Glyph; born: boolean }[] {
  let at = 0, last: Glyph | undefined = from[0];
  return to.map(b => {
    const i = from.findIndex((g, k) => k >= at && k < at + 6 && g.ch === b.ch);
    if (i >= 0) { at = i + 1; last = from[i]; }
    return { a: last, b, born: i < 0 };
  });
}

const beside = (a: Glyph, b: Glyph) => a.text === b.text && Math.abs(a.y - b.y) < 0.5 && b.x > a.x && a.css === b.css && a.color === b.color && a.mark === b.mark;

/** Letters that stay in a row the whole way are carried as one. The lead words and the commas come and go on their own. */
export function runs(was: Glyph[], now: Glyph[]): Run[] {
  const old = [true, false].map(own => was.filter(g => g.own === own)), next = [0, 0], out: Run[] = [];
  let prev: { a?: Glyph; b: Glyph } | undefined;
  for (const b of now) {
    const k = b.own ? 0 : 1, a0 = old[k][next[k]++], a = a0?.ch === b.ch ? a0 : undefined;
    const joined = prev && prev.b.own === b.own && beside(prev.b, b) && (a && prev.a ? beside(prev.a, a) : !a && !prev.a);
    if (joined) out[out.length - 1].to.push(b);
    else out.push({ to: [b], from: a });
    prev = { a, b };
  }
  return out;
}
