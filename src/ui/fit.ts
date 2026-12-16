/* Full screen should read like the default window, only bigger. Inside the app the whole page
   zooms with the window through WebKit's page zoom, so layout, hit-testing and measured
   positions stay in step: 1× up to about 1440×930, rising smoothly to 1.2× at full screen on
   a 16-inch display. The browser demo keeps 1×. */
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';

const BASE_W = 1440, BASE_H = 930, MAX = 1.2;

export const zoomFor = (width: number, height: number) =>
  Math.round(Math.min(MAX, Math.max(1, Math.min(width / BASE_W, height / BASE_H))) * 100) / 100;

export async function fitToWindow() {
  if (!('__TAURI_INTERNALS__' in window)) return;
  const win = getCurrentWindow(), view = getCurrentWebview();
  let z = 1, busy = false, again = false;
  const fit = async () => {
    const size = (await win.innerSize()).toLogical(await win.scaleFactor());
    const next = zoomFor(size.width, size.height);
    if (next === z) return;
    z = next;
    // the title strip stays at the system's height so it lines up with the traffic lights
    document.documentElement.style.setProperty('--z', String(z));
    await view.setZoom(z);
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
