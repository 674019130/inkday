/* Full screen should read like the default window, only bigger. Inside the app the whole page
   zooms with the window through WebKit's page zoom, so layout, hit-testing and measured
   positions stay in step: 1× up to about 1440×930, rising smoothly to 1.2× at full screen on
   a 16-inch display. The browser demo keeps 1×. */
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';

const BASE_W = 1440, BASE_H = 930, MAX = 1.2;
/** A change this large (entering or leaving full screen) is eased over a few frames. */
const JUMP = 0.04, EASE_MS = 320;

export const zoomFor = (width: number, height: number) =>
  Math.round(Math.min(MAX, Math.max(1, Math.min(width / BASE_W, height / BASE_H))) * 100) / 100;

/** The zoom `p` (0–1) of the way from `from` to `to`, easing out. */
export const zoomBetween = (from: number, to: number, p: number) =>
  Math.round((from + (to - from) * (1 - (1 - Math.min(1, Math.max(0, p))) ** 3)) * 1000) / 1000;

export async function fitToWindow() {
  if (!('__TAURI_INTERNALS__' in window)) return;
  const win = getCurrentWindow(), view = getCurrentWebview();
  let z = 1, busy = false, again = false;
  const apply = async (v: number) => {
    // the title strip stays at the system's height so it lines up with the traffic lights
    document.documentElement.style.setProperty('--z', String(v));
    await view.setZoom(v);
  };
  const fit = async () => {
    const size = (await win.innerSize()).toLogical(await win.scaleFactor());
    const next = zoomFor(size.width, size.height), from = z;
    if (next === from) return;
    z = next;
    if (Math.abs(next - from) < JUMP || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply(next);
    const t0 = performance.now();
    for (let p = 0; p < 1; ) {
      await new Promise(requestAnimationFrame);
      p = (performance.now() - t0) / EASE_MS;
      await apply(zoomBetween(from, next, p));
    }
  };
  // a live resize fires many events; run one fit at a time and finish on the latest size
  const schedule = () => {
    if (busy) { again = true; return; }
    busy = true;
    fit().catch(e => console.warn('fit window', e)).finally(() => {
      busy = false;
      if (again) { again = false; schedule(); }
    });
  };
  await win.onResized(schedule);
  await win.onScaleChanged(schedule);
  schedule();
}
