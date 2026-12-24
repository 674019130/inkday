/* What a line opens onto. It unrolls from where it is and rolls back the same way, and a press halfway turns it around.
   Where the window has no room for it, the page moves up along with it, and back down when it closes. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { $, reduced } from './fx';

const OPEN = { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }, SHUT = { duration: 240, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
/** Kept clear under it, where the window's lower edge blurs what runs on. */
const ROOM = 44;

/** Follows the fold with the page's scroll until `stop`. `lent` is how far the page has moved up for it so far. */
function follow(el: HTMLElement, open: boolean, lent: { by: number; at: number }) {
  const sc = $('#scroller');
  if (!sc) return () => {};
  // somebody who has scrolled since then is not taken back
  if (!open && Math.abs(sc.scrollTop - lent.at) > 2) lent.by = 0;
  const from = sc.scrollTop, by = lent.by, high = el.offsetHeight || 1;
  let raf = 0;
  const step = () => {
    if (open) {
      const over = el.getBoundingClientRect().bottom + ROOM - sc.getBoundingClientRect().bottom;
      if (over > 0) {
        const was = sc.scrollTop;
        sc.scrollTop = was + over;
        lent.by += sc.scrollTop - was;
      }
    } else if (by) {
      const back = by * (1 - el.offsetHeight / high);
      sc.scrollTop = from - back;
      lent.by = by - back;
    }
    lent.at = sc.scrollTop;
  };
  const loop = () => { step(); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); step(); };
}

export function Fold({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const was = useRef(open), lent = useRef({ by: 0, at: 0 });
  const run = useRef<{ anim: Animation; stop: () => void } | null>(null);
  const halt = () => { run.current?.stop(); run.current?.anim.cancel(); run.current = null; };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || was.current === open) return;
    was.current = open;
    const from = run.current || !open ? el.offsetHeight : 0;
    halt();
    const done = () => { run.current = null; delete el.dataset.moving; if (!open) setShown(false); };
    const stop = follow(el, open, lent.current);
    if (reduced()) { if (!open) el.style.display = 'none'; stop(); el.style.display = ''; return done(); }
    const to = open ? el.offsetHeight : 0;
    el.dataset.moving = open ? 'in' : 'out';
    const anim = el.animate({ height: [`${from}px`, `${to}px`] }, { ...(open ? OPEN : SHUT), fill: 'forwards' });
    run.current = { anim, stop };
    anim.onfinish = () => { stop(); done(); if (open) anim.cancel(); };
  }, [open]);
  useEffect(() => halt, []);

  return shown ? <div className="unroll" id={id} ref={box}>{children}</div> : null;
}
