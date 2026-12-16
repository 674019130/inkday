/* Toast stack. Imperative so a toast can morph in place (spinner → result) without remounting. */
import { $ } from './fx';
import { iconEl, type IconName } from './icons';

export interface ToastOpts {
  /** `sun` is for the day turning out well: finishing everything that mattered most. */
  type?: 'info' | 'ok' | 'warn' | 'bad' | 'sun';
  icon?: IconName;
  spin?: boolean;
  title: string;
  sub?: string;
  /** Inline code fragment shown before `sub`, e.g. a commit hash. */
  code?: string;
  action?: { label: string; kbd?: string; fn: () => void };
  life?: number;
}
interface Item { el: HTMLDivElement; o: ToastOpts }
const stack: Item[] = [];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function fill(t: Item) {
  const { o, el: host } = t;
  host.dataset.type = o.type || 'info';
  host.style.setProperty('--life', (o.life ?? 4200) + 'ms');
  host.replaceChildren();
  const ic = el('span', 't-ic');
  ic.append(o.spin ? el('i', 'spin') : iconEl(o.icon || 'info', { solid: true, className: 'draw' }));
  const msg = el('span', 't-msg');
  msg.append(el('span', undefined, o.title));
  if (o.sub || o.code) {
    const small = el('small');
    if (o.code) small.append(el('code', undefined, o.code), ' ');
    if (o.sub) small.append(o.sub);
    msg.append(small);
  }
  host.append(ic, msg);
  if (o.action) {
    const b = el('button', 't-act', o.action.label);
    if (o.action.kbd) b.append(el('kbd', undefined, o.action.kbd));
    b.addEventListener('click', () => { o.action!.fn(); dismiss(t); });
    host.append(b);
  }
  if (o.life !== 0) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'timer'); svg.setAttribute('viewBox', '0 0 20 20');
    for (const cls of ['', 'run']) {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '10'); c.setAttribute('cy', '10'); c.setAttribute('r', '7');
      if (cls) { c.setAttribute('class', cls); c.setAttribute('pathLength', '1'); c.addEventListener('animationend', () => dismiss(t)); }
      svg.append(c);
    }
    host.append(svg);
  }
}

function layout() {
  stack.forEach((t, i) => {
    t.el.style.setProperty('--i', String(i));
    t.el.style.zIndex = String(10 - i);
    if (i >= 3) dismiss(t);
  });
}
function dismiss(t: Item) {
  const i = stack.indexOf(t);
  if (i < 0) return;
  stack.splice(i, 1);
  t.el.classList.add('out');
  setTimeout(() => t.el.remove(), 220);
  layout();
}

export function toast(o: ToastOpts) {
  const host = $('#toasts');
  const t: Item = { el: document.createElement('div'), o: { ...o } };
  t.el.className = 'toast';
  fill(t);
  host?.append(t.el);
  stack.unshift(t);
  layout();
  return {
    update(n: Partial<ToastOpts>) {
      Object.assign(t.o, n);
      if (!n.spin) t.o.spin = false;
      fill(t);
      t.el.classList.remove('morph'); void t.el.offsetWidth; t.el.classList.add('morph');
    },
    close: () => dismiss(t),
  };
}
export const dismissWhere = (f: (o: ToastOpts) => boolean) => stack.filter(t => f(t.o)).forEach(dismiss);
