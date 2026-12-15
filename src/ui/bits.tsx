import type { CSSProperties, ReactNode } from 'react';
import type { Person } from '../core/model';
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

export function Box({ onToggle }: { onToggle: (alt: boolean) => void }) {
  return (
    <button
      className="box"
      aria-label={L('完成', 'Done')}
      data-tip={L('完成 · ⌥ 点按标为进行中', 'Done · ⌥-click for in progress')}
      onClick={e => { e.stopPropagation(); onToggle(e.altKey); }}
    >
      <svg viewBox="0 0 20 20">
        <circle className="burst" cx="10" cy="10" r="9.25" />
        <circle className="ring" cx="10" cy="10" r="9.25" />
        <circle className="arc" cx="10" cy="10" r="3.3" pathLength={1} />
        <path className="tick" d="M6.2 10.3l2.6 2.6 5.2-5.6" pathLength={1} />
      </svg>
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
