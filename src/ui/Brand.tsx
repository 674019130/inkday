/* The brand doll and the wordmark. The doll is the letter i: a day (the dot) over a drop of ink, which together
   make the teru teru bozu that hangs in the app's sky. Sources and rules: design/brand, docs/BRAND.md.
   index.html carries a still copy of the doll for the first frame, so change both together. */
import { cx } from './bits';

/** 0 waiting, 1 under way, 2 cleared: the same three states a task has. */
export type Mood = 0 | 1 | 2;

const CLOTH = 'M24.5 36.3q7.5 3.6 15 0C41 44 45.5 50.5 54 55.5c-6.5.2-10.5 1.7-14.5 3.5-5.5 2.4-10 2.2-14.5 0-4.5-2.1-8.5-2.3-14 .5C18.5 53 22.8 44.5 24.5 36.3z';

/** The drawing alone, on its 64-unit grid, for use inside another svg. */
export const DollShape = () => (
  <>
    <path className="cloth" d={CLOTH} />
    <circle className="head" cx="32" cy="18" r="14.5" />
    <g className="face f0"><path d="M22.8 19.6h5.6M35.6 19.6h5.6M30 26q2-1.5 4 0" /></g>
    <g className="face f1"><circle cx="25.8" cy="19.2" r="1.7" /><circle cx="38.2" cy="19.2" r="1.7" /><path d="M30.2 25.4h3.6" /></g>
    <g className="face f2"><path d="M22.8 20q3-4 6 0M35.2 20q3-4 6 0M29.3 25.3q2.7 2.3 5.4 0" /></g>
  </>
);

export const Doll = ({ mood = 2, className }: { mood?: Mood; className?: string }) => (
  <svg className={cx('doll', className)} data-mood={mood} viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
    <g transform="rotate(-6 32 0)"><DollShape /></g>
  </svg>
);

export const Wordmark = ({ className }: { className?: string }) => (
  <svg className={cx('wordmark', className)} viewBox="0 6 312 100" role="img" aria-label="Inkday">
    <g transform="rotate(-5 20 14)" fill="currentColor">
      <circle cx="20" cy="26" r="12.5" />
      <path stroke="currentColor" strokeWidth="4" strokeLinejoin="round" d="M14.5 44.5q5.5 2.7 11 0C26.5 58 30 69 37 77.5c-6 .2-8.7 1.3-11.5 2.3-4 1.4-7.5 1.3-11 .1-3.7-1.2-6.5-1.3-11 .6C10.5 70 13.5 58 14.5 44.5z" />
    </g>
    <g fill="none" stroke="currentColor" strokeWidth="10.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M57 80V44M57 58a15 15 0 0 1 30 0V80M111 18V80M134 43.5 113 63M121.5 57 137 80M190.5 18V80M246.5 43V80M270 43V64a15.5 15.5 0 0 0 31 0V43M301 43V80a15.5 15.5 0 0 1-28 9" />
      <circle cx="172" cy="61.5" r="18.5" /><circle cx="228" cy="61.5" r="18.5" />
    </g>
  </svg>
);
