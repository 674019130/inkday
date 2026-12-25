/* What was outside the window each day: the weather, and how dark it had got when that day was last written in. The vault
   only holds words, so this is kept apart from it; a day that was never noted gets a plausible view of its own, the
   same one every time. */
import { addDays, isKey } from './dates';

export const WEATHERS = ['summer', 'storm', 'shade', 'lake', 'snow'] as const;
export type Weather = (typeof WEATHERS)[number];
export type Seen = readonly [weather: Weather, night: number];
export type Windows = Record<string, Seen>;

/** A made-up day is only given these two: a calendar already looked at must not change when a place is added. */
const SKIES: Weather[] = ['summer', 'storm'];
/** Days are mostly written in the evening, so most of the made-up ones are seen after sunset. */
const HOURS = [0.62, 0, 0.85, 0.5, 1, 0.08, 0.7];

/** An even scatter of whole numbers from a day, the same on every machine. */
function scatter(k: string, salt: number) {
  let h = salt;
  for (const c of k) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

const LONGEST = 5;
/** Weather comes in spells: a new one starts every third day or so, and none lasts longer than five. */
function weatherOn(k: string): Weather {
  let start = k;
  for (let i = 1; i < LONGEST && scatter(start, 17) % 3; i++) start = addDays(start, -1);
  return SKIES[scatter(start, 91) % SKIES.length];
}

export const seenOn = (all: Windows, k: string): Seen => all[k] ?? [weatherOn(k), HOURS[scatter(k, 53) % HOURS.length]];

/** Reads what was stored, leaving out anything that is not a view of a day. Days noted under 雨后, which is gone, had rain
    outside too. */
export function readWindows(raw: string | null): Windows {
  let data: unknown;
  try { data = JSON.parse(raw || '{}'); } catch { return {}; }
  if (!data || typeof data !== 'object') return {};
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) && v[0] === 'rain' ? ['storm', v[1]] : v] as const).filter(([k, v]) =>
    isKey(k) && Array.isArray(v) && WEATHERS.includes(v[0]) && typeof v[1] === 'number' && v[1] >= 0 && v[1] <= 1)) as Windows;
}

/** `YYYY-MM` moved by `n` months. */
export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number), at = y * 12 + m - 1 + n;
  return `${String(Math.floor(at / 12)).padStart(4, '0')}-${String((at % 12) + 1).padStart(2, '0')}`;
}

/** The days of a month, and how many places before the first are empty in a week that starts on Monday. */
export function monthDays(ym: string): { days: string[]; lead: number } {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  return { days: Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`), lead: (new Date(y, m - 1, 1).getDay() + 6) % 7 };
}
