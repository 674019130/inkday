import type { CSSProperties, ReactNode } from 'react';
import type { Person, St } from '../core/model';
import { hue } from '../core/files';
import { personOf, L } from '../app/store';
import { avatarUrl } from '../app/actions';
import { iconClass, svgOf, type IconName } from './icons';

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
export const vars = (o: Record<string, string | number>) => o as CSSProperties;

export function Avatar({ p, name, size }: { p?: Person; name?: string; size?: 'lg' | 'xl' | 'xxl' }) {
  const person = p ?? personOf(name);
  const n = person?.name ?? name ?? '?';
  const url = avatarUrl(person);
  return (
    <i
      className={cx('av', size, url && 'img')}
      data-pid={person?.id}
      style={vars({ '--h': hue(n), ...(url ? { backgroundImage: `url("${url}")` } : {}) })}
    >
      {url ? '' : [...n][0]?.toUpperCase()}
    </i>
  );
}

export function Pie({ p, cls, ...rest }: { p: number; cls?: string; [k: `data-${string}`]: string }) {
  return <b className={cx('pie', p >= 1 && 'full', cls)} style={vars({ '--p': p })} {...rest} />;
}

/** The drawing inside a checkbox, for places that show a task without offering to change it. */
export const BoxMark = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <circle className="ring" cx="10" cy="10" r="9.25" />
    <circle className="arc" cx="10" cy="10" r="3.3" pathLength={1} />
    <path className="tick" d="M5.9 10.5c1.3.6 2.2 1.5 2.9 2.7 1.3-2.7 3.1-4.7 5.6-6.2" pathLength={1} />
  </svg>
);

export function Box({ st = 0, sub, onToggle }: { st?: St; sub?: boolean; onToggle: (alt: boolean) => void }) {
  const lbl = st === 2 ? L('重新打开', 'Reopen') : st === 1 ? L('标为完成', 'Mark done') : L('完成', 'Done');
  const tip = st === 2 ? lbl : sub ? L('完成', 'Done') : L('完成 · ⌥ 点按标为进行中', 'Done · ⌥-click for in progress');
  return (
    <button
      type="button"
      className="box"
      aria-label={lbl}
      aria-pressed={st === 2 ? true : st === 1 ? 'mixed' : false}
      data-tip={tip}
      onClick={e => { e.stopPropagation(); onToggle(e.altKey); }}
    >
      <BoxMark />
    </button>
  );
}

export function Kbd({ k }: { k: string }) {
  return <span className="kbd-group">{k.split(' ').map((x, i) => <kbd key={i}>{x}</kbd>)}</span>;
}

export function Icon({ n, solid, className }: { n: IconName; solid?: boolean; className?: string }) {
  return <i className={iconClass(solid, className)} data-i={n} aria-hidden dangerouslySetInnerHTML={{ __html: svgOf(n) }} />;
}

export const Fragmented = ({ children }: { children: ReactNode }) => <>{children}</>;
