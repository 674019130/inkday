/* Small imperative motion helpers. React owns structure; these only add transient classes and inline motion. */
import { flushSync } from 'react-dom';

export const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<E>(s as string) as E | null;
export const $$ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<E>(s as string)] as E[];
export const afterPaint = (fn: () => void) => (typeof requestAnimationFrame === 'undefined' ? 0 : requestAnimationFrame(() => requestAnimationFrame(fn)));
export const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** How long a closing surface stays mounted: --m-out in styles/tokens.css. */
export const OUT_MS = 150;
export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function restart(el: Element | null | undefined, cls: string, ms?: number) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  if (ms) setTimeout(() => el.classList.remove(cls), ms);
}
export const shake = (el: Element | null | undefined) => restart(el, 'shake', 400);
export const ping = (el: Element | null | undefined) => restart(el, 'ping', 1000);

export function collapseOut(el: HTMLElement, done: () => void, delay = 0) {
  if (reduced()) { done(); return; }
  el.style.height = el.offsetHeight + 'px';
  setTimeout(() => {
    el.classList.add('removing');
    el.style.height = '0px';
    setTimeout(() => {
      done();
      el.classList.remove('removing');
      el.style.height = '';
    }, 260);
  }, delay);
}

/** Mirror of collapseOut: an item coming back opens its own space so neighbours slide instead of jumping. */
export function growIn(id: string, cls = 'born') {
  const el = $(`#page [data-id="${id}"]`);
  if (!el) return;
  if (reduced()) { el.scrollIntoView({ block: 'nearest' }); return; }
  const h = el.offsetHeight;
  el.classList.add('growing', 'grow-0', cls);
  el.style.height = '0px';
  void el.offsetHeight;
  el.classList.remove('grow-0');
  el.style.height = h + 'px';
  setTimeout(() => { el.style.height = ''; el.classList.remove('growing'); }, 380);
  const r = el.getBoundingClientRect(), s = $('#scroller')?.getBoundingClientRect();
  if (s && (r.top < s.top + 60 || r.top + h > s.bottom - 40)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/** FLIP: measure, change, then slide everything with a data-id from where it was. */
export function flip(sel: string, mutate: () => void) {
  if (typeof document === 'undefined' || reduced()) { mutate(); return; }
  const before = new Map($$(`${sel} [data-id]`).map(e => [e.dataset.id, e.getBoundingClientRect()]));
  mutate();
  afterPaint(() => {
    $$(`${sel} [data-id]`).forEach(e => {
      const b = before.get(e.dataset.id);
      if (!b) return;
      const a = e.getBoundingClientRect();
      const dx = b.left - a.left, dy = b.top - a.top;
      if (!dx && !dy) return;
      e.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    });
  });
}

/** Readies a fading copy of a line that is about to go, shown where it stood once it has. `but` is left out of it. */
export function fading(el: HTMLElement) {
  const parent = el.parentElement!, ghost = el.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-id');
  ghost.querySelectorAll('[data-id]').forEach(n => n.removeAttribute('data-id'));
  ghost.setAttribute('aria-hidden', 'true');
  const prev = parent.style.position, plain = getComputedStyle(parent).position === 'static';
  if (plain) parent.style.position = 'relative';
  ghost.style.cssText = `position:absolute;left:${el.offsetLeft}px;top:${el.offsetTop}px;width:${el.offsetWidth}px;margin:0;pointer-events:none;z-index:2;`;
  parent.style.position = prev;
  return (but?: string) => {
    if (but) $$(but, ghost).forEach(n => { n.style.visibility = 'hidden'; });
    if (plain) parent.style.position = 'relative';
    parent.append(ghost);
    ghost.animate(
      [{ opacity: 1, scale: 1, translate: '0 0' }, { opacity: 0, scale: 0.97, translate: '0 -4px' }],
      { duration: 180, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    ).onfinish = () => {
      ghost.remove();
      if (!parent.querySelector(':scope > [aria-hidden="true"]')) parent.style.position = prev;
    };
  };
}

/** Synchronous removal/move with an in-place fading ghost and FLIP glide for remaining siblings. */
export function leaveTask(id: string, mutate: () => void) {
  if (typeof document === 'undefined' || reduced()) { mutate(); return; }
  const el = $(`#page [data-id="${id}"]`);
  const parent = el?.parentElement;
  if (!el || !parent) { mutate(); return; }
  const before = new Map($$('#page [data-id]').map(e => [e.dataset.id, e.getBoundingClientRect()]));
  fading(el)();
  flushSync(mutate);
  afterPaint(() => {
    $$('#page [data-id]').forEach(e => {
      const b = before.get(e.dataset.id);
      if (!b) return;
      const a = e.getBoundingClientRect();
      const dx = b.left - a.left, dy = b.top - a.top;
      if (!dx && !dy) return;
      e.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    });
  });
}

/** Numbers count like an odometer: the old value leaves the way the new one arrives from. */
export function roll(e: HTMLElement, from: string) {
  const to = e.dataset.v ?? e.textContent ?? '';
  if (reduced()) { e.textContent = to; return; }
  const dir = parseFloat(to) > parseFloat(from) ? 1 : -1;
  e.innerHTML = '';
  const n = document.createElement('span'); n.className = 'r-n'; n.textContent = to;
  const o = document.createElement('span'); o.className = 'r-o'; o.textContent = from; o.setAttribute('aria-hidden', 'true');
  e.append(n, o);
  o.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-dir * 0.6}em)`, opacity: 0 }], { duration: 240, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => { o.remove(); e.textContent = to; };
  n.animate([{ transform: `translateY(${dir * 0.6}em)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: 70, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' });
  restart(e.closest('.sv') || e, 'bump', 900);
}
