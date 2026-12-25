/* A thing that goes somewhere else on the page hops there: its sticker first, the letters after it one by one. What stands
   around it slides aside or closes up. Everything is measured, changed and set going within one frame, on copies laid
   over the page; the real words stay hidden until theirs have landed. */
import { flushSync } from 'react-dom';
import { $, $$, fading, reduced } from './fx';
import { pair, pieceOf, runs, type Glyph, type Piece, type Pic } from './pieces';

export interface Job {
  /** The thing's id, or the element it is read from. */
  from: string | Element;
  /** Its id afterwards, when that is a new one. */
  to?: string;
  /** The day it goes to, for when that is not on the page: it then drops into that day's dot in the strip. */
  day?: string;
}
interface Cast { el: Element; layer: HTMLElement; parts: { e: HTMLElement; gs: Glyph[] }[]; pics: { e: HTMLElement; p: Pic }[]; anchor: Element; x: number; y: number; box: DOMRect; slid: number; stop: () => void }

const FLY = 460, SQUASH = 180, SLIDE = 'cubic-bezier(0.3, 0, 0.1, 1)';
/** More letters than this hop a few at a time. */
const MANY = 90;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const mid = (g: { x: number; y: number; w: number; h: number }) => ({ x: g.x + g.w / 2, y: g.y + g.h / 2 });

/* ---------- where things are ---------- */
const find = (id: string) => $(`#page [data-id="${CSS.escape(id)}"], #page [data-task="${CSS.escape(id)}"]`);
/** What is hidden while copies stand in for it. In the sentence that takes the comma after it along. */
const holderOf = (el: Element) => (el.matches('.st-it') && el.closest('.stream > span > *')) || el.querySelector('.line, .backlog-txt') || el;
/** The dot of day `k` in the strip over the page. */
export const cellOf = (k: string) => $(`#page .week [data-day="${k}"]`);
const onPage = (r: Pick<DOMRect, 'width' | 'top' | 'bottom'>) => r.width > 0 && r.bottom > -innerHeight && r.top < innerHeight * 2;

/** As it looks right now, wherever its copies have got to. */
function seen(el: Element, box = false): Piece {
  const p = pieceOf(el, box), c = casts.get(el);
  if (!c) return p;
  const at = new Map<string, { r: DOMRect; g0: Glyph; g: Glyph }>(), key = (g: Glyph) => `${g.own}${g.at}${g.text}`;
  for (const { e, gs } of c.parts) { const r = e.getBoundingClientRect(); for (const g of gs) at.set(key(g), { r, g0: gs[0], g }); }
  return {
    glyphs: p.glyphs.map(g => { const v = at.get(key(g)); if (!v) return g; const k = v.r.height / v.g0.h; return { ...g, x: v.r.x + (v.g.x - v.g0.x) * k, y: v.r.y, w: g.w * k, h: g.h * k, size: g.size * k }; }),
    pics: p.pics.map((q, i) => { const r = c.pics[i]?.e.getBoundingClientRect(); return r ? { ...q, x: r.x, y: r.y, w: r.width, h: r.height } : q; }),
  };
}

interface Unit { el: HTMLElement; at: string; piece: Piece }
/** The sentence, thing by thing. */
function unitsOf(live: boolean) {
  const out = new Map<string, Unit>();
  for (const el of $$('#page .stream > span > *')) {
    const p = pieceOf(el), id = el.querySelector<HTMLElement>('[data-id]')?.dataset.id;
    out.set(id ?? `${el.parentElement!.className} ${el.textContent}`, { el, at: p.glyphs.map(g => `${Math.round(g.x)},${Math.round(g.y)},${g.size}`).join(), piece: live && casts.has(el) ? seen(el) : p });
  }
  return out;
}

const REST = '#page :is(.tasks > [data-id], .card[data-id], .card-f, .notes, .day-later, .dcard > .sec-label, .col-day, .backlog-row[data-task])';
const sliding = new WeakMap<Element, Animation>();
const keyOf = (e: HTMLElement): unknown => e.dataset.id ?? (e.dataset.task ? 'task ' + e.dataset.task : e.matches('.col-day') ? e.closest('.col')?.className.replace('is-drop-over', '').trim() + e.textContent! : e);
const restOf = () => new Map($$(REST).map(e => [keyOf(e), { e, r: e.getBoundingClientRect() }] as const));

/* ---------- copies over the page ---------- */
const casts = new Map<Element, Cast>();
let raf = 0;
/** Copies go where the page goes, when it scrolls or its head moves, and are gone as soon as the page is. */
function follow() {
  const at = new Map<Element, DOMRect>();
  for (const c of [...casts.values()]) {
    if (!c.el.isConnected) { c.stop(); continue; }
    const r = at.get(c.anchor) ?? c.anchor.getBoundingClientRect(); at.set(c.anchor, r);
    c.layer.style.translate = `${r.x - c.x}px ${r.y - c.y}px`;
  }
  raf = casts.size ? requestAnimationFrame(follow) : 0;
}
let waiting: (() => void)[] = [];
/** When nothing is in the air. A redraw that can wait does, so the words do not move away from under what is landing. */
export const landed = () => (casts.size ? new Promise<void>(r => waiting.push(r)) : Promise.resolve());

function cast(el: HTMLElement, hidden = true): Cast {
  const layer = document.createElement('div'), key = hidden ? el : layer, anchor = el.closest('.day-body, .col-body') ?? $('#page')!, r = anchor.getBoundingClientRect();
  casts.get(key)?.stop();
  layer.className = 'fly'; layer.setAttribute('aria-hidden', 'true');
  if (hidden) el.style.setProperty('opacity', '0', 'important');
  const c: Cast = {
    el, layer, parts: [], pics: [], anchor, x: r.x, y: r.y, box: el.getBoundingClientRect(), slid: 0,
    stop: () => {
      if (casts.get(key) !== c) return;
      casts.delete(key);
      layer.remove();
      if (hidden) el.style.removeProperty('opacity');
      if (!casts.size) { waiting.forEach(f => f()); waiting = []; }
    },
  };
  document.body.append(layer);
  casts.set(key, c);
  raf ||= requestAnimationFrame(follow);
  return c;
}
/** Ends with an animation of its own, so it keeps time with the others. */
const until = (c: Cast, ms: number, then = c.stop) => void c.layer.animate([{ opacity: 1 }, { opacity: 1 }], ms).finished.then(then, () => {});

function letters(c: Cast, gs: Glyph[]) {
  const e = document.createElement('span'), g = gs[0], z = gs[gs.length - 1];
  e.textContent = g.text.slice(g.at, z.at + z.ch.length);
  e.style.cssText = `font:${g.css};letter-spacing:${g.gap};line-height:${g.h}px;height:${g.h}px;color:${g.color};${g.mark}`;
  c.layer.append(e); c.parts.push({ e, gs });
  return e;
}
function picture(c: Cast, p: Pic) {
  const e = document.createElement('span'), d = p.el.cloneNode(true) as HTMLElement;
  d.style.cssText += ';width:100%;height:100%;margin:0;animation:none;display:block;opacity:1';
  e.style.cssText = `width:${p.w}px;height:${p.h}px`;
  e.append(d); c.layer.append(e); c.pics.push({ e, p });
  return e;
}

/** The sticker hops over and the letters hop after it. `into`: it goes into something small and is not written out there. */
function hop(c: Cast, a: Piece, b: Piece, wait: number, into?: () => void) {
  const own = b.glyphs.filter(g => g.own), all = pair(a.glyphs, own), size = Math.max(1, Math.ceil(all.length / MANY));
  const list: { a: Glyph; b: Glyph[]; born: boolean }[] = [];
  for (const { a: p, b: q, born } of all) {
    const tail = list[list.length - 1], z = tail?.b[tail.b.length - 1];
    if (z && tail.b.length < size && z.y === q.y && z.text === q.text) tail.b.push(q);
    else list.push({ a: p ?? a.pics[0] as unknown as Glyph ?? q, b: [q], born });
  }
  const from = mid(a.glyphs[0] ?? a.pics[0] ?? own[0] ?? b.pics[0]), to = mid(own[0] ?? b.pics[0]), dx = to.x - from.x;
  // going sideways the front end leaves first, or the letters would run through each other
  const flat = !into && Math.abs(dx) > Math.abs(to.y - from.y) * 1.5, n = Math.max(1, list.length), step = Math.min(flat ? 16 : 38, (flat ? 260 : 420) / n);
  const span = into ? FLY : FLY + SQUASH, frames = into ? 24 : 34;
  let end = 0;
  const go = (e: HTMLElement, p0: { x: number; y: number }, p1: { x: number; y: number }, w: number, h: number, s0: number, delay: number, born: boolean, lead = false) => {
    const high = Math.min(70, 26 + Math.hypot(p1.x - p0.x, p1.y - p0.y) * 0.09) * (lead ? 1.25 : 1);
    e.animate(Array.from({ length: frames + 1 }, (_, i) => {
      // otherwise sideways first, so each has a column to itself before it comes down
      const ms = (i / frames) * span, t = clamp(ms / FLY), q = t * t * (3 - 2 * t), x = flat ? q : 1 - (1 - t) ** 3, lift = Math.sin(Math.PI * t);
      const s = lerp(s0, into ? 0.3 : 1, q) * (1 + lift * (lead ? 0.3 : 0.05)), u = clamp((ms - FLY) / SQUASH), sq = Math.sin(u * Math.PI * 2) * (1 - u) * 0.2;
      return {
        // one property for all of it: WebKit drops the transform while a separate `scale` runs
        transform: `translate(${lerp(p0.x, p1.x, x) - w / 2}px, ${lerp(p0.y, p1.y, q) - h / 2 - high * lift + sq * h * 0.4}px) rotate(${(lead ? -16 : -7) * Math.sin(2 * Math.PI * t)}deg) scale(${s * (1 + sq * 0.7)}, ${s * (1 - sq)})`,
        opacity: born ? clamp(t * 5) : into && t > 0.85 ? (1 - t) / 0.15 : 1,
      };
    }), { duration: span, delay, fill: 'both' });
    end = Math.max(end, delay + span);
  };
  b.pics.forEach((p, i) => {
    const f = a.pics[i], g = a.glyphs[0];
    go(picture(c, p), f ? mid(f) : g ? { x: g.x - 8, y: g.y + g.h / 2 } : from, mid(p), p.w, p.h, f ? f.w / p.w : 0.5, wait + i * 60, !f, true);
  });
  list.forEach(({ a: g0, b: gs, born }, i) => {
    const g = gs[0], z = gs[gs.length - 1], w = z.x + z.w - g.x, k = (g0.size ?? 6) / g.size;
    go(letters(c, gs), { x: g0.x + (w * k) / 2, y: g0.y + g0.h / 2 }, into ? mid(g) : { x: g.x + w / 2, y: g.y + g.h / 2 }, w, g.h, k, wait + (b.pics.length ? 90 : 0) + (flat && dx > 0 ? n - 1 - i : i) * step, born);
  });
  // the words that lead into it, and the comma after it, come up in their place
  for (const r of runs([], b.glyphs.filter(g => !g.own))) letters(c, r.to).animate([{ transform: `translate(${r.to[0].x}px, ${r.to[0].y}px)`, opacity: 0 }, { transform: `translate(${r.to[0].x}px, ${r.to[0].y}px)`, opacity: 1 }], { duration: 240, delay: Math.max(0, end - 420), fill: 'both' });
  if (into) c.layer.animate([{ opacity: 1 }, { opacity: 1 }], wait + FLY - 40).finished.then(into, () => {});
  until(c, end);
}

/** What makes room slides over, the sentence line by line even when it changes size. */
function slide(u: Pick<Unit, 'el' | 'piece'>, was: Piece, delay = 0) {
  const c = cast(u.el), opt = { duration: FLY, delay, easing: SLIDE, fill: 'both' as const };
  for (const { to, from } of runs(was.glyphs, u.piece.glyphs)) {
    const g = to[0], e = letters(c, to), end = `translate(${g.x}px, ${g.y}px)`;
    e.style.transformOrigin = '0 0';
    e.animate(from ? [{ transform: `translate(${from.x}px, ${from.y}px) scale(${from.size / g.size})` }, { transform: end }] : [{ transform: end, opacity: 0 }, { transform: end, opacity: 1 }], opt);
  }
  u.piece.pics.forEach((p, i) => {
    const e = picture(c, p), f = was.pics[i] ?? p;
    e.style.transformOrigin = '0 0';
    e.animate([{ transform: `translate(${f.x}px, ${f.y}px) scale(${f.w / p.w})` }, { transform: `translate(${p.x}px, ${p.y}px)` }], opt);
  });
  until(c, FLY + delay);
  return c;
}

/** Lines, cards and whatever stands below glide to their new place. */
function settle(was: ReturnType<typeof restOf>, now: ReturnType<typeof restOf>, delay: number) {
  const by = new Map<Element, number>();
  for (const [k, { e, r }] of now) {
    const o = was.get(k)?.r, host = e.matches('.backlog-row') ? by.get(e.closest('.day-later')!) ?? 0 : 0;
    // a line that was not there before shows up once the others have made way
    if (!o && onPage(r) && !e.matches('.col-day')) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 160, fill: 'backwards' });
    if (!o || (!onPage(o) && !onPage(r))) continue;
    const dx = o.left - r.left, dy = o.top - r.top;
    by.set(e, dy);
    if (Math.abs(dx) < 0.5 && Math.abs(dy - host) < 0.5) continue;
    const a = e.animate([{ translate: `${dx}px ${dy - host}px` }, { translate: '0 0' }], { duration: FLY, delay, fill: 'backwards', easing: SLIDE });
    sliding.set(e, a);
  }
}

/** Runs `mutate` and shows where each thing went. What went out of sight altogether fades where it stood. Returns the ids
    that are in the air, so nobody announces them a second time. */
export function travel(jobs: Job[], mutate: () => void): Set<string> {
  const up = new Set<string>();
  if (typeof document === 'undefined' || document.hidden || reduced()) { mutate(); return up; }
  const page = $('#page');
  const src = jobs.map(j => {
    const el = typeof j.from === 'string' ? find(j.from) : j.from;
    if (!el) return null;
    const dot = el.closest('.week')?.querySelector('.pie') ? el.querySelector('.pie') ?? el : null, hold = holderOf(el), r = (dot ?? hold).getBoundingClientRect();
    const piece = dot ? { glyphs: [], pics: [{ el: dot, x: r.x, y: r.y, w: r.width, h: r.height }] } : seen(hold);
    if (hold !== el && el.matches('.st-it')) piece.glyphs = piece.glyphs.filter(g => g.own);
    // with no sticker to lead, the box does
    const box = !dot && j.day ? $(':scope > .box', el) : null, b = box?.getBoundingClientRect();
    return { el, piece, r, dot, box: box && b ? { el: box, x: b.x, y: b.y, w: b.width, h: b.height } : null, fade: typeof j.from === 'string' && !el.matches('.backlog-row') ? fading(el as HTMLElement) : null };
  });
  const units = unitsOf(true), rest = restOf();
  for (const s of src) if (s) casts.get(holderOf(s.el))?.stop();
  flushSync(mutate);
  // the whole page is turning over, which is all there should be to see
  if (!page?.isConnected || document.documentElement.classList.contains('vt-page')) return up;

  $$(REST).forEach(e => { sliding.get(e)?.cancel(); sliding.delete(e); });
  const next = unitsOf(false), after = restOf(), gap = Math.min(90, 500 / Math.max(1, jobs.length));
  const plans = jobs.map((j, i) => {
    const s = src[i], id = j.to ?? (typeof j.from === 'string' ? j.from : '');
    if (!s) return null;
    const el = id ? find(id) : null;
    if (el) {
      const hold = holderOf(el) as HTMLElement, r = hold.getBoundingClientRect();
      if (!onPage(r) || (hold.isConnected && s.r.x === r.x && s.r.y === r.y)) return null;
      return { id, s, hold, b: pieceOf(hold) };
    }
    const cell = j.day ? cellOf(j.day) : null, r = cell && ($('.pie', cell) ?? cell).getBoundingClientRect();
    if (cell && r?.width) {
      const at = mid({ x: r.x, y: r.y, w: r.width, h: r.height }), lead = s.box ? [s.box] : s.piece.pics;
      s.piece.pics = lead;
      return { id, s, hold: cell, cell, b: { glyphs: s.piece.glyphs.map(g => ({ ...g, x: at.x - g.w / 2, y: at.y - g.h / 2 })), pics: lead.map(p => ({ ...p, x: at.x - p.w / 2, y: at.y - p.h / 2 })) } };
    }
    s.fade?.();
    return null;
  });
  const flown = new Set(plans.map(p => p?.hold));
  // copies already on their way to a place that has just moved with its line
  for (const [k, { e }] of after) {
    const o = rest.get(k), c = casts.get(holderOf(e));
    if (!o || !c || c.layer.childElementCount === 0) continue;
    const r = c.el.getBoundingClientRect(), a = c.anchor.getBoundingClientRect(), dy = r.y - c.box.y - (a.y - c.y);
    if (Math.abs(dy - c.slid) < 0.5) continue;
    c.layer.animate([{ transform: `translateY(${c.slid}px)` }, { transform: `translateY(${dy}px)` }], { duration: FLY, easing: SLIDE, fill: 'forwards' });
    c.slid = dy;
  }
  settle(rest, after, plans.some(p => p?.hold.closest('.stream')) ? 150 : 0);
  for (const [k, u] of next) {
    const o = units.get(k);
    if (o && o.at !== u.at && !flown.has(u.el)) slide(u, o.piece);
  }
  const strips = new Set<Element | null | undefined>();
  plans.forEach((p, i) => {
    if (!p) return;
    up.add(p.id);
    strips.add(p.cell?.closest('.day-more') ?? p.s.dot?.closest('.day-more'));
    if (!p.cell) return hop(cast(p.hold), p.s.piece, p.b, i * gap);
    p.s.fade?.('.line, :scope > .box');
    hop(cast(p.cell, false), p.s.piece, p.b, i * gap, () => {
      p.cell!.animate([{ scale: 1 }, { scale: 1.5, offset: 0.35 }, { scale: 1 }], { duration: 420, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    });
  });
  for (const e of strips) e?.classList.add('is-shown');
  // a moment to see the dot take it in
  if (up.size) void landed().then(() => setTimeout(() => { if (!casts.size) $('.day-more.is-shown')?.classList.remove('is-shown'); }, 350));
  return up;
}

/** The day turns from a sentence into a list, or back. Every thing keeps its words, which glide to where they are read
    next, and its sticker hops into the box or out of it. */
export function recast(mutate: () => void) {
  if (typeof document === 'undefined' || document.hidden || reduced() || document.documentElement.classList.contains('vt-page')) return mutate();
  const look = (live: boolean) => new Map($$('#page :is(.st-it, .tasks > .task)[data-id]').map(el => {
    const hold = holderOf(el) as HTMLElement, lead = $('.sticker, :scope > .box', el)!, piece = live ? seen(hold) : pieceOf(hold), own = piece.pics.find(p => p.el === lead), r = lead.getBoundingClientRect();
    return [el.dataset.id!, { hold, piece, lead: own ?? { el: lead, x: r.x, y: r.y, w: r.width, h: r.height } }] as const;
  }));
  const was = look(true), rest = restOf();
  for (const { hold } of was.values()) casts.get(hold)?.stop();
  flushSync(mutate);
  $$(REST).forEach(e => { sliding.get(e)?.cancel(); sliding.delete(e); });
  const now = look(false);
  settle(rest, restOf(), 0);
  let i = 0;
  for (const [id, { hold, piece, lead }] of now) {
    const o = was.get(id);
    if (!o || !onPage({ width: o.lead.w, top: o.lead.y, bottom: o.lead.y + o.lead.h }) || !onPage(hold.getBoundingClientRect())) continue;
    const delay = Math.min(200, i++ * 24), into = !lead.el.matches('.sticker'), pic = into ? o.lead : lead;
    const from = pair(o.piece.glyphs.filter(g => g.own), piece.glyphs.filter(g => g.own)).map(p => (p.born || !p.a ? { ...p.b, ch: '' } : p.a));
    const c = slide({ el: hold, piece: { glyphs: piece.glyphs, pics: piece.pics.filter(p => p.el !== lead.el) } }, { glyphs: from, pics: [] }, delay);
    if (!pic.el.matches('.sticker')) continue;
    const a = mid(o.lead), b = mid(lead), high = Math.min(44, 18 + Math.abs(b.y - a.y) * 0.16), box = (into ? lead : o.lead).w / pic.w;
    picture(c, pic).animate(Array.from({ length: 19 }, (_, n) => {
      const t = n / 18, q = t * t * (3 - 2 * t), s = into ? lerp(1, box, q) : lerp(box, 1, q);
      return { transform: `translate(${lerp(a.x, b.x, q) - pic.w / 2}px, ${lerp(a.y, b.y, q) - pic.h / 2 - high * Math.sin(Math.PI * t)}px) scale(${s})`, opacity: into ? clamp((1 - t) * 6) : clamp(t * 6) };
    }), { duration: FLY, delay, fill: 'both' });
  }
  // the words that lead into them come up once these have made way
  for (const e of $$('#page .stream > span > *, #page .st-clear')) if (!e.querySelector('[data-id]')) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 220, fill: 'backwards' });
}
