/* Boundaries without lines. Where a list runs on past its frame, the last stretch melts through a
   progressive blur (styles/edges.css); where nothing is hidden there is nothing to see. */
import { useEffect, useLayoutEffect, type RefObject } from 'react';

/** Marks `host` with which way its scroller still has something to show. */
export function markEdges(el: HTMLElement, host: Element | null) {
  host?.classList.toggle('more-above', el.scrollTop > 12);
  host?.classList.toggle('more-below', el.scrollHeight - el.scrollTop - el.clientHeight > 12);
}

/** Keeps the marks right as the content or the window changes size. `key` names the content on show. */
export function useEdges(scroller: RefObject<HTMLElement | null>, key: string | number) {
  useLayoutEffect(() => { const el = scroller.current; if (el) markEdges(el, el.parentElement); });
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => markEdges(el, el.parentElement));
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [scroller, key]);
}

/** One edge: four blurs, each stronger and shorter than the last, then a breath of the page colour. */
export const Melt = ({ at }: { at: 'top' | 'bottom' }) => <div className={`melt ${at}`} aria-hidden><i /><i /><i /><i /><b /></div>;
