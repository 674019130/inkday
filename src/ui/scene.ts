/* Changing the look plays a short scene instead of a crossfade. Night falls from the top with the
   sun setting ahead of it; morning rises from the bottom with the sun; rain rolls in under a cloud
   bank and leaves a rainbow; the quiet places come out of a bank of mist; summer blooms out of where you clicked; the plain page spreads like a
   drop of ink. The new look is revealed through a moving mask on the view-transition image, and a
   decorative layer (.scene, styles/scene.css) uses the same duration and easing so its actors ride
   the moving edge. Any click, key or scroll skips straight to the end. */
import { flushSync } from 'react-dom';
import type { Pal } from '../app/store';

export type SceneKind = 'dusk' | 'dawn' | 'rain' | 'mist' | 'summer' | 'ink';
export interface Look { dark: boolean; pal: Pal }
type Curve = readonly [number, number, number, number];
type Pt = { x: number; y: number };

/** Weather wins over day and night: a new palette is the bigger change of scenery. */
export function sceneFor(from: Look, to: Look): SceneKind | null {
  if (from.pal !== to.pal) return ({ base: 'ink', storm: 'rain', summer: 'summer', shade: 'mist', lake: 'mist', snow: 'mist' } as const)[to.pal];
  if (from.dark !== to.dark) return to.dark ? 'dusk' : 'dawn';
  return null;
}

export const SWEEP: Curve = [0.55, 0, 0.25, 1];
export const BLOOM: Curve = [0.4, 0.05, 0.2, 1];
const cssCurve = (c: Curve) => `cubic-bezier(${c.join(', ')})`;

const bezier = (c: Curve, s: number): [number, number] => {
  const u = 1 - s, a = 3 * u * u * s, b = 3 * u * s * s, d = s * s * s;
  return [a * c[0] + b * c[2] + d, a * c[1] + b * c[3] + d];
};
/** The fraction of the duration at which an eased progress first reaches `p` (curves with y in 0–1). */
export function timeAt(c: Curve, p: number) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (bezier(c, m)[1] < p) lo = m; else hi = m; }
  return bezier(c, (lo + hi) / 2)[0];
}

/* A sweep mask is 2.5 screens tall, with its soft edge between 40% and 60%; the middle of that edge
   travels from a quarter screen above the window to a quarter below it (or back up). */
export const passDown = (y: number) => timeAt(SWEEP, (y + 0.25) / 1.5);
export const passUp = (y: number) => timeAt(SWEEP, (1.25 - y) / 1.5);

/** `lead`: the ink drop lands before the page starts to change. */
const PLAN: Record<SceneKind, { reveal: number; life: number; lead: number }> = {
  dusk: { reveal: 1150, life: 2100, lead: 0 },
  dawn: { reveal: 1150, life: 2150, lead: 0 },
  rain: { reveal: 1250, life: 2300, lead: 0 },
  mist: { reveal: 1250, life: 2100, lead: 0 },
  summer: { reveal: 1050, life: 1900, lead: 0 },
  ink: { reveal: 900, life: 1650, lead: 220 },
};
/** Opaque share of the radius in the bloom and ink masks (scene.css). Masks start at 1px: a layer
    of size 0 is dropped and the whole new look shows at once. */
const SOLID = { summer: 0.72, ink: 0.96 };
/** Ink blobs: centre offset as a share of the blob's size, final size, size early in the spread. */
const BLOBS = [[0, 0, 1, 0.6], [0.1, -0.06, 0.62, 1], [-0.09, 0.07, 0.66, 0.95], [0.06, 0.1, 0.58, 0.9], [-0.07, -0.09, 0.6, 0.85]] as const;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const ms = (n: number) => `${Math.round(n)}ms`;
const i = (cls: string, vars: Record<string, string | number> = {}, inner = '') =>
  `<i class="${cls}" style="${Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(';')}">${inner}</i>`;
const farthest = (o: Pt, w: number, h: number) => Math.max(Math.hypot(o.x, o.y), Math.hypot(w - o.x, o.y), Math.hypot(o.x, h - o.y), Math.hypot(w - o.x, h - o.y));
const BIRD = '<svg viewBox="0 0 24 10"><path d="M1 7Q6 1 12 7Q18 1 23 7"/></svg>';

/** The cloud riding the edge of a sweep. */
const bank = () => Array.from({ length: 9 }, (_, n) => i('sc-puff', { x: `${n * 12.5 - 2 + rnd(-3, 3)}vw`, y: `${50 + rnd(-7, 5)}%`, w: `${rnd(26, 40)}vw` })).join('');

interface Ctx { o: Pt; w: number; h: number; size: number; dark: boolean; pal: Pal; reveal: number }

/** When a radial reveal reaches a point, in ms. */
const reach = (c: Ctx, x: number, y: number, solid: number) => timeAt(BLOOM, Math.hypot(x - c.o.x, y - c.o.y) / (solid * c.size / 2)) * c.reveal;

const ART: Record<SceneKind, (c: Ctx) => string> = {
  dusk: c => {
    let s = i('sc-band', {}, i('sc-sun'));
    for (let n = 0; n < 38; n++) {
      const y = 72 * Math.random() ** 1.35, big = n % 8 === 0;
      s += i(big ? 'sc-star big' : 'sc-star', { x: `${rnd(2, 98)}vw`, y: `${y}vh`, s: `${big ? rnd(9, 13) : rnd(1.4, 2.8)}px`, d: ms(passDown(y / 100) * c.reveal + rnd(40, 200)), t: `${rnd(0.9, 1.8).toFixed(2)}s` });
    }
    // a photo has its own moon, or none that could be seen
    return s + (c.pal === 'base' ? i('sc-moon', { d: ms(passDown(0.13) * c.reveal) }) : '') + i('sc-shoot');
  },
  dawn: c => {
    let s = '';
    for (let n = 0; n < 34; n++) {
      const y = 70 * Math.random() ** 1.3, big = n % 9 === 0;
      s += i(big ? 'sc-star big' : 'sc-star', { x: `${rnd(2, 98)}vw`, y: `${y}vh`, s: `${big ? rnd(8, 12) : rnd(1.4, 2.6)}px`, a: rnd(0.35, 0.85).toFixed(2), d: ms(passUp(y / 100) * c.reveal - 120) });
    }
    s += i('sc-band') + i('sc-sunbox', {}, i('sc-rays') + i('sc-disc'));
    [[24, 420, 1], [27.5, 500, 0.8], [22.5, 560, 0.72]].forEach(([y, d, k]) => { s += i('sc-bird', { y: `${y}vh`, d: ms(d), s: k }, BIRD); });
    return s;
  },
  rain: c => {
    let s = i('sc-band', {}, bank());
    const from = passDown(0.05) * c.reveal;
    for (let n = 0; n < 64; n++) s += i('sc-drop', { x: `${rnd(-2, 122)}vw`, l: `${rnd(34, 72)}px`, t: ms(rnd(520, 760)), d: ms(rnd(from, c.reveal + 150)) });
    for (let n = 0; n < 9; n++) s += i('sc-ripple', { x: `${rnd(6, 94)}vw`, y: `${rnd(90, 98)}vh`, d: ms(passDown(0.95) * c.reveal + rnd(-250, 450)) });
    return c.dark || c.pal === 'storm' ? s : s + i('sc-bow');
  },
  mist: c => {
    let s = i('sc-band', {}, bank());
    if (c.pal !== 'snow') return s;
    for (let n = 0; n < 46; n++) {
      const y = rnd(-6, 78), big = n % 5 === 0;
      s += i('sc-flake', { x: `${rnd(-2, 104)}vw`, y: `${y}vh`, s: `${big ? rnd(7, 11) : rnd(2.5, 5)}px`, a: rnd(0.5, 0.95).toFixed(2), dx: `${rnd(-70, -16)}px`, d: ms(passDown(Math.max(0, y) / 100) * c.reveal + rnd(-60, 160)) });
    }
    return s;
  },
  summer: c => {
    let s = i('sc-glow');
    const motes = (cls: string, n: number, drift: () => Record<string, string>) => {
      for (let k = 0; k < n; k++) {
        const x = rnd(0.03, 0.97) * c.w, y = rnd(0.05, 0.92) * c.h;
        s += i(cls, { x: `${Math.round(x)}px`, y: `${Math.round(y)}px`, s: `${rnd(3, 7).toFixed(1)}px`, d: ms(reach(c, x, y, SOLID.summer) + rnd(0, 160)), ...drift() });
      }
    };
    if (c.dark) {
      s += i('sc-bloom');
      motes('sc-fly', 18, () => ({ dx: `${rnd(-40, 40)}px`, dy: `${rnd(-36, 10)}px`, ex: `${rnd(-60, 60)}px`, ey: `${rnd(-70, -10)}px` }));
      return s;
    }
    s += i('sc-rays') + i('sc-flare');
    const mid = { x: c.w / 2, y: c.h / 2 };
    const ghosts: [number, number, string, boolean][] = [[0.45, 26, 'rgb(255 220 140 / 0.55)', false], [0.9, 64, 'rgb(140 220 255 / 0.3)', true], [1.35, 18, 'rgb(255 170 120 / 0.5)', false], [1.75, 96, 'rgb(190 160 255 / 0.22)', false]];
    ghosts.forEach(([k, size, col, hex]) => {
      s += i(hex ? 'sc-ghost hex' : 'sc-ghost', { gx: `${Math.round(c.o.x + (mid.x - c.o.x) * k)}px`, gy: `${Math.round(c.o.y + (mid.y - c.o.y) * k)}px`, s: `${size}px`, c: col });
    });
    motes('sc-mote', 22, () => ({ dx: `${rnd(-30, 50)}px`, dy: `${rnd(-70, -24)}px` }));
    return s;
  },
  ink: () => {
    let s = i('sc-inkdrop');
    for (let n = 0; n < 11; n++) {
      const a = (n / 11) * Math.PI * 2 + rnd(-0.22, 0.22), r = rnd(28, 92);
      s += i('sc-spl', { tx: `${Math.round(Math.cos(a) * r)}px`, ty: `${Math.round(Math.sin(a) * r)}px`, s: `${rnd(3, 8).toFixed(1)}px`, d: ms(PLAN.ink.lead + rnd(0, 50)) });
    }
    return s + i('sc-wet', { d: ms(PLAN.ink.lead) }) + i('sc-wet', { d: ms(PLAN.ink.lead + 150) });
  },
};

/* ---------- running a scene ---------- */
const KINDS: SceneKind[] = ['dusk', 'dawn', 'rain', 'mist', 'summer', 'ink'];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (n: number) => new Promise(r => setTimeout(r, n));
const lookNow = (): Look => { const d = document.documentElement.dataset; return { dark: d.theme === 'dark', pal: (d.pal as Pal) || 'base' }; };
/* Masks on view-transition images need both: without the pseudo-element target, WAAPI would mask the page itself. */
const canScene = () => typeof KeyframeEffect !== 'undefined' && 'pseudoElement' in KeyframeEffect.prototype && CSS.supports('mask-image', 'linear-gradient(#000, #000)');

let tap = { x: 0, y: 0, t: -Infinity };
if (typeof window !== 'undefined') addEventListener('pointerdown', e => { tap = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
/** Radial scenes start where the user just clicked; from a shortcut they start where the sun would be. */
const originFor = (kind: SceneKind, w: number, h: number): Pt =>
  performance.now() - tap.t < 1500 ? { x: tap.x, y: tap.y } : kind === 'summer' ? { x: w * 0.8, y: h * 0.14 } : { x: w * 0.5, y: h * 0.42 };

interface Live { vt: ViewTransition | null; el: HTMLElement | null; timer: number; off: () => void }
let live: Live | null = null;

function clearRoot() { document.documentElement.classList.remove('vt-scene', 'vt-drift', ...KINDS.map(k => `vt-${k}`)); }

/** Ends the running scene at once: the new look is already in place underneath. */
function stop() {
  const run = live;
  if (!run) return;
  live = null;
  clearTimeout(run.timer);
  run.off();
  run.vt?.skipTransition();
  clearRoot();
  const el = run.el;
  if (!el) return;
  el.classList.add('leaving');
  setTimeout(() => el.remove(), 180);
}

function reveal(kind: SceneKind, c: Ctx) {
  const root = document.documentElement, { lead } = PLAN[kind];
  const on = (pseudo: 'old' | 'new', curve: string, duration = c.reveal): KeyframeAnimationOptions =>
    ({ duration, delay: lead, easing: curve, fill: 'both', pseudoElement: `::view-transition-${pseudo}(root)` });
  if (kind === 'dusk' || kind === 'rain' || kind === 'mist') root.animate({ maskPosition: ['0 100%', '0 0'] }, on('new', cssCurve(SWEEP)));
  else if (kind === 'dawn') root.animate({ maskPosition: ['0 0', '0 100%'] }, on('new', cssCurve(SWEEP)));
  else if (kind === 'summer') {
    const S = c.size, { x, y } = c.o;
    root.animate({ maskSize: ['1px 1px', `${S}px ${S}px`], maskPosition: [`${x}px ${y}px`, `${x - S / 2}px ${y - S / 2}px`] }, on('new', cssCurve(BLOOM)));
  } else {
    const frame = (offset: number, size: (b: (typeof BLOBS)[number]) => number): Keyframe => {
      const sz = BLOBS.map(size);
      return {
        offset,
        maskSize: sz.map(s => `${s}px ${s}px`).join(', '),
        maskPosition: BLOBS.map((b, k) => `${c.o.x + (b[0] - 0.5) * sz[k]}px ${c.o.y + (b[1] - 0.5) * sz[k]}px`).join(', '),
      };
    };
    root.animate([frame(0, () => 1), frame(0.3, b => 0.22 * c.size * b[3]), frame(1, b => c.size * b[2])], on('new', 'cubic-bezier(0.3, 0.7, 0.2, 1)'));
  }
  // the old look goes soft as it is covered; the new one comes into focus as it arrives
  root.animate({ filter: ['blur(0px)', 'blur(3px)'] }, on('old', 'ease-in'));
  root.animate({ filter: ['blur(5px)', 'blur(0px)'] }, on('new', cssCurve(BLOOM), c.reveal * 0.8));
}

const MODIFIERS = ['Meta', 'Shift', 'Control', 'Alt', 'CapsLock'];
const CONTROL = 'button, a[href], [role="button"], summary, label, input, textarea, select, [contenteditable="true"], [tabindex]';

/** During a view transition the page is not hit-tested, so a press lands on <html> and its click
    would be lost. The press ends the scene; the click it turns into goes to the control that was
    under the pointer. */
function forwardClick(down: PointerEvent) {
  const { clientX: x, clientY: y } = down;
  let timer = 0;
  const onClick = (e: MouseEvent) => {
    done();
    if (e.target !== document.documentElement) return;
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>(CONTROL);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.click();
  };
  const done = () => { clearTimeout(timer); removeEventListener('click', onClick, true); };
  timer = window.setTimeout(done, 1000);
  addEventListener('click', onClick, true);
}

/** Applies a look with every CSS transition held, or hundreds of elements would fade on their own clocks. */
const settling = (apply: () => void) => () => {
  const root = document.documentElement;
  root.classList.add('theming');
  apply();
  void root.offsetWidth;
  requestAnimationFrame(() => root.classList.remove('theming'));
};

/** The first click, key or scroll ends the run and still reaches what it was meant for. */
function skippable(run: Live) {
  const skip = (e: Event) => {
    if (e instanceof KeyboardEvent && MODIFIERS.includes(e.key)) return;
    if (e instanceof PointerEvent && e.type === 'pointerdown' && e.target === document.documentElement) forwardClick(e);
    stop();
  };
  addEventListener('pointerdown', skip, true);
  addEventListener('keydown', skip, true);
  addEventListener('wheel', skip, { capture: true, passive: true });
  run.off = () => {
    removeEventListener('pointerdown', skip, true);
    removeEventListener('keydown', skip, true);
    removeEventListener('wheel', skip, { capture: true });
  };
}

function play(apply: () => void) {
  stop();
  const root = document.documentElement, settle = settling(apply);
  if (!document.startViewTransition || reduced()) return settle();
  if (!canScene()) { document.startViewTransition(() => flushSync(settle)); return; }
  const from = lookNow();
  const run: Live = { vt: null, el: null, timer: 0, off: () => {} };
  let ctx: { kind: SceneKind; c: Ctx } | null = null;
  live = run;
  run.vt = document.startViewTransition(() => {
    // React redraws what follows the look (the sky) before the new look is captured
    flushSync(settle);
    const kind = sceneFor(from, lookNow());
    if (live !== run || !kind) return;
    const plan = PLAN[kind], w = innerWidth, h = innerHeight, o = originFor(kind, w, h);
    const size = kind === 'summer' || kind === 'ink' ? (2 * farthest(o, w, h)) / SOLID[kind] + 40 : 0;
    const c: Ctx = { o, w, h, size, ...lookNow(), reveal: plan.reveal };
    const el = document.createElement('div');
    el.className = `scene sc-${kind}`;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `--reveal:${plan.reveal}ms;--life:${plan.life}ms;--lead:${plan.lead}ms;--ox:${o.x}px;--oy:${o.y}px;--k:${size / 400};--sweep:${cssCurve(SWEEP)};--bloom:${cssCurve(BLOOM)}`;
    el.innerHTML = ART[kind](c);
    document.body.append(el);
    root.classList.add('vt-scene', `vt-${kind}`);
    run.el = el;
    run.timer = window.setTimeout(() => { if (live === run) { live = null; run.off(); el.remove(); } }, plan.life + plan.lead);
    skippable(run);
    ctx = { kind, c };
  });
  run.vt.ready.then(() => { if (ctx && live === run) reveal(ctx.kind, ctx.c); }).catch(() => {});
  void run.vt.finished.finally(() => { if (live === run || !live) clearRoot(); });
}

/** Applies a new theme or weather as one scene. `prepare` (decoding the new sky) gets a short head
    start so the scene never reveals a window without its photo; the old look stays live meanwhile. */
export function restyle(apply: () => void, prepare?: () => Promise<unknown>) {
  if (!prepare) return play(apply);
  void Promise.race([prepare().catch(() => undefined), wait(320)]).then(() => play(apply));
}

/** Day turning into dusk by itself: one slow fade, with nothing to watch. Nobody asked for it, so it gives way at once. */
export function drift(apply: () => void, prepare: () => Promise<unknown>) {
  void prepare().catch(() => undefined).then(() => {
    stop();
    const root = document.documentElement, settle = settling(apply);
    if (document.hidden || !document.startViewTransition || reduced() || root.classList.contains('vt-page')) return settle();
    const run: Live = { vt: null, el: null, timer: 0, off: () => {} };
    live = run;
    root.classList.add('vt-drift');
    run.vt = document.startViewTransition(() => flushSync(settle));
    skippable(run);
    void run.vt.finished.finally(() => { if (live === run) { run.off(); live = null; } if (!live) clearRoot(); });
  });
}
