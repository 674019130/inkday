/* How dark it is outside, from nothing but the date and the clock. There is no location to ask for, so the sun is placed
   for a middling latitude in the hemisphere the time zone belongs to: right to within half an hour for most people, and
   close enough for a sky that changes slowly. */

const LAT = 28;
/** Where the sun stands highest, in standard time. Most time zones run a little ahead of it. */
const NOON = 12 * 60 + 10;
const DAY = 1440;
const rad = (d: number) => (d * Math.PI) / 180;

/** `night` goes from 0 (day) to 1 (deep night). The look is never in between: light keeps to 0–0.15, dark to 0.4–1. */
export interface Outside { dark: boolean; night: number }
export const DUSK = 0.4;

/** How far ahead of UTC the clock is in winter and in summer, which tells the hemisphere and whether clocks went forward. */
function clock(d: Date) {
  const y = d.getFullYear();
  const jan = -new Date(y, 0, 1).getTimezoneOffset(), jul = -new Date(y, 6, 1).getTimezoneOffset();
  return { south: jan > jul, ahead: -d.getTimezoneOffset() - Math.min(jan, jul) };
}

/** Sunrise and sunset, in minutes after midnight. */
export function sunTimes(d: Date): { rise: number; set: number } {
  const { south, ahead } = clock(d);
  const n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
  const tilt = rad(23.44) * Math.sin((2 * Math.PI * (284 + n)) / 365);
  const lat = rad(south ? -LAT : LAT);
  const half = Math.acos((Math.sin(rad(-0.83)) - Math.sin(lat) * Math.sin(tilt)) / (Math.cos(lat) * Math.cos(tilt))) * (12 / Math.PI) * 60;
  return { rise: Math.round(NOON + ahead - half), set: Math.round(NOON + ahead + half) };
}

/** When the look turns light and dark. `early` is how many minutes before sunset it is already dusk under this sky. */
export function turns(d: Date, early = 0): { light: number; dark: number } {
  const { rise, set } = sunTimes(d);
  return { light: rise + Math.round(early / 4), dark: set - early };
}

const part = (v: number) => Math.min(1, Math.max(0, v));

export function outside(d: Date, early = 0): Outside {
  const { light, dark } = turns(d, early);
  const now = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  if (now >= light && now < dark) {
    return { dark: false, night: 0.15 * Math.max(part(1 - (dark - now) / 60), part(1 - (now - light) / 60)) };
  }
  // dusk lingers, and gets dark for good two hours after sunset; morning comes quicker
  const since = (now - dark + DAY) % DAY, until = (light - now + DAY) % DAY;
  const fall = part(since / (early + 120)) ** 1.5, rise = part(until / 95);
  return { dark: true, night: DUSK + (1 - DUSK) * Math.min(fall, rise) };
}
