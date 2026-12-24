/* The doll on its thread, hung where a lamp cord would be. A pull saves: it gives, holds back more the further it
   goes, clicks once it is far enough, and springs up when let go. A press or Enter is a short pull. */
import { useEffect, useRef, type PointerEvent } from 'react';
import { Doll, type Mood } from './Brand';
import { L } from '../app/store';
import { pop, tap } from './cheer';
import { reduced, restart } from './fx';

/** How far the thread can stretch, and where the pull is felt to have caught. */
const MOST = 72, CATCH = 26;
/** Let go, the doll is back at the top of its thread after this; a save is often quicker than that. */
const HOME_MS = 190;

export function Cord({ mood, cheers, onPull }: {
  mood: Mood;
  /** Counts up each time something asked for by hand has worked out. */
  cheers: number;
  onPull: () => void;
}) {
  const hang = useRef<HTMLDivElement>(null);
  const held = useRef<{ x: number; y: number; far: number; caught: boolean } | null>(null);
  const dragged = useRef(false), freed = useRef(0);

  const set = (pull: number, lean = 0) => {
    hang.current?.style.setProperty('--pull', pull.toFixed(1));
    hang.current?.style.setProperty('--lean', `${lean.toFixed(1)}deg`);
  };
  useEffect(() => {
    if (!cheers) return;
    const t = setTimeout(() => {
      restart(hang.current?.querySelector('.doll') ?? null, 'swinging', 1300);
      pop(hang.current?.querySelector('.head') ?? null, 3);
    }, Math.max(0, freed.current + HOME_MS - performance.now()));
    return () => clearTimeout(t);
  }, [cheers]);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { x: e.clientX, y: e.clientY, far: 0, caught: false };
    dragged.current = false;
    hang.current?.classList.add('is-held');
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const h = held.current;
    if (!h) return;
    const dy = e.clientY - h.y, dx = e.clientX - h.x;
    if (Math.hypot(dx, dy) > 4) dragged.current = true;
    h.far = dy > 0 ? MOST * (1 - Math.exp(-dy / MOST)) : dy * 0.12;
    set(h.far, Math.max(-14, Math.min(14, -dx * 0.1)));
    if (h.far >= CATCH !== h.caught) {
      h.caught = !h.caught;
      hang.current?.classList.toggle('is-caught', h.caught);
      tap(h.caught);
    }
  };
  const up = () => {
    const h = held.current;
    held.current = null;
    hang.current?.classList.remove('is-held', 'is-caught');
    set(0);
    freed.current = performance.now();
    if (h?.caught) onPull();
  };
  const press = () => {
    if (dragged.current) { dragged.current = false; return; }
    if (!reduced()) {
      hang.current?.classList.add('is-tugged');
      set(20);
      setTimeout(() => { hang.current?.classList.remove('is-tugged'); set(0); }, 110);
      freed.current = performance.now() + 110;
    }
    tap();
    onPull();
  };

  return (
    <div ref={hang} className="hang g-hang">
      <button type="button" className="g-doll" aria-label={L('现在就存', 'Save now')} data-tip={L('拉一下，现在就存', 'Pull to save now')} data-kbd="⌘ S"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={press}>
        <Doll mood={mood} />
      </button>
    </div>
  );
}
