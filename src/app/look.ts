/* What the window should look like right now: light or dark, and how far into the night, out of the appearance setting
   and the clock. Only a sky has moments in between; light and dark chosen by hand are noon and midnight. */
import { outside, turns, type Outside } from '../core/daylight';
import { S, saveSettings, type Pal, type Theme } from './store';

/** How long before sunset it is already dusk under each sky, in minutes. */
const EARLY: Record<Pal, number> = { storm: 100, summer: 35, shade: 60, lake: 45, snow: 45, base: 0 };

/** The clock on the wall. `?at=17:40` holds it still, for looking at one moment of the day. */
export function clock(): Date {
  const now = new Date(), at = new URLSearchParams(location.search).get('at');
  if (at) { const [h, m] = at.split(':').map(Number); now.setHours(h, m || 0, 0, 0); }
  return now;
}

export function lookFor(theme: Theme, pal: Pal): Outside {
  if (theme === 'sky') {
    const o = outside(clock(), EARLY[pal]);
    return { dark: o.dark, night: Math.round(o.night * 100) / 100 };
  }
  const dark = theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
  return { dark, night: dark ? 1 : 0 };
}

/** Leaves a note for public/theme.js, which has to pick light or dark before any of this has loaded. */
export function noteTurns(pal: Pal) {
  try { localStorage.setItem('inkday.sun', JSON.stringify(turns(clock(), EARLY[pal]))); } catch { /* private window */ }
}

export const chooseTheme = (theme: Theme) => saveSettings({ theme, look: 1, skyBack: undefined });

/** The first sky anyone picks brings its own time of day along; an appearance settled since then is left alone. */
export const choosePal = (pal: Pal) =>
  saveSettings(pal !== 'base' && !S.settings.look ? { pal, theme: 'sky', look: 1 } : { pal });

export function toggleTheme() {
  const { theme, pal, skyBack } = S.settings;
  const dark = document.documentElement.dataset.theme !== 'dark';
  if (theme !== 'sky' && skyBack && lookFor('sky', pal).dark === dark) return saveSettings({ theme: 'sky', skyBack: undefined });
  saveSettings({ theme: dark ? 'dark' : 'light', look: 1, skyBack: theme === 'sky' || skyBack || undefined });
}
