import { expect, it } from 'vitest';
import script from '../../public/theme.js?raw';
import { WEATHERS } from '../core/windows';

/** public/theme.js runs before the app and cannot import from it, so its list of places is kept by hand. */
it('the script that runs before the first paint knows every place', () => {
  const run = new Function('localStorage', 'location', 'document', 'matchMedia', 'URLSearchParams', script);
  const palFor = (pal: string) => {
    const dataset: Record<string, string> = {};
    run({ getItem: (k: string) => (k === 'inkday.settings' ? JSON.stringify({ pal, theme: 'light', look: 1 }) : null) }, { search: '' }, { documentElement: { dataset } }, () => ({ matches: false }), URLSearchParams);
    return dataset.pal;
  };
  for (const w of ['base', ...WEATHERS]) expect(palFor(w)).toBe(w);
  expect(palFor('rain')).toBe('storm');
});
