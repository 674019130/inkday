/* Toast stack. Imperative so a toast can morph in place (spinner → result) without remounting. */
import { L } from '../app/store';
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
interface Item {
  el: HTMLDivElement;
  o: ToastOpts;
  remain: number;
  startedAt: number;
  timer?: ReturnType<typeof setTimeout>;
}
const stack: Item[] = [];
let boundHost: HTMLElement | null = null;
let paused = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function clearTimer(t: Item) {
  if (t.timer != null) { clearTimeout(t.timer); t.timer = undefined; }
}

function armTimer(t: Item) {
  clearTimer(t);
  if (paused || t.o.life === 0 || t.o.spin || t.remain <= 0) return;
  t.startedAt = Date.now();
  t.timer = setTimeout(() => dismiss(t), t.remain);
}

function pauseAll() {
  if (paused) return;
  paused = true;
  const now = Date.now();
  for (const t of stack) {
    if (t.timer != null) {
      t.remain = Math.max(250, t.remain - (now - t.startedAt));
      clearTimer(t);
    }
  }
}

function resumeAll() {
  if (!paused) return;
  paused = false;
  for (const t of stack) armTimer(t);
}

function bindHost(host: HTMLElement) {
  if (boundHost === host) return;
  boundHost = host;
  paused = false;
  host.addEventListener('pointerenter', pauseAll);
  host.addEventListener('pointerleave', () => {
    if (!host.matches(':focus-within')) resumeAll();
  });
  host.addEventListener('focusin', pauseAll);
  host.addEventListener('focusout', () => {
    requestAnimationFrame(() => {
      if (!host.matches(':hover') && !host.matches(':focus-within')) resumeAll();
    });
  });
}

function fill(t: Item) {
  const { o, el: host } = t;
  clearTimer(t);
  host.dataset.type = o.type || 'info';
  if (o.type === 'bad') host.setAttribute('role', 'alert');
  else host.removeAttribute('role');
  const life = o.life ?? 4200;
  host.style.setProperty('--life', life + 'ms');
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
    b.type = 'button';
    if (o.action.kbd) b.append(el('kbd', undefined, o.action.kbd));
    b.addEventListener('click', () => { o.action!.fn(); dismiss(t); });
    host.append(b);
  }
  if (o.life !== 0 && !o.spin) {
    t.remain = life;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'timer');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    for (const cls of ['', 'run']) {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '10'); c.setAttribute('cy', '10'); c.setAttribute('r', '7');
      if (cls) { c.setAttribute('class', cls); c.setAttribute('pathLength', '1'); }
      svg.append(c);
    }
    host.append(svg);
    armTimer(t);
  } else if (!o.spin) {
    t.remain = 0;
    const closeBtn = el('button', 't-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', L('关闭通知', 'Dismiss notification'));
    closeBtn.append(iconEl('close'));
    closeBtn.addEventListener('click', () => dismiss(t));
    host.append(closeBtn);
  } else {
    t.remain = 0;
  }
}

function layout() {
  let y = 0;
  stack.forEach((t, i) => {
    t.el.style.setProperty('--i', String(i));
    t.el.style.setProperty('--ey', `${-y}px`);
    t.el.style.zIndex = String(10 - i);
    y += (t.el.offsetHeight || 48) + 8;
  });
}

function dismiss(t: Item) {
  clearTimer(t);
  const i = stack.indexOf(t);
  if (i < 0) return;
  stack.splice(i, 1);
  t.el.classList.add('out');
  setTimeout(() => t.el.remove(), 220);
  if (boundHost && !stack.length) paused = false;
  layout();
}

export function toast(o: ToastOpts) {
  const host = $('#toasts');
  if (!host) return { update(_n: Partial<ToastOpts>) {}, close() {} };
  bindHost(host);
  while (stack.length >= 3) dismiss(stack[stack.length - 1]);
  const t: Item = { el: document.createElement('div'), o: { ...o }, remain: o.life ?? 4200, startedAt: Date.now() };
  t.el.className = 'toast';
  fill(t);
  host.append(t.el);
  stack.unshift(t);
  layout();
  return {
    update(n: Partial<ToastOpts>) {
      Object.assign(t.o, n);
      if (!n.spin) t.o.spin = false;
      fill(t);
      t.el.classList.remove('morph'); void t.el.offsetWidth; t.el.classList.add('morph');
      layout();
    },
    close: () => dismiss(t),
  };
}
export const dismissWhere = (f: (o: ToastOpts) => boolean) => [...stack].filter(t => f(t.o)).forEach(dismiss);
