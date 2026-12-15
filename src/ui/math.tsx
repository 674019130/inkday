/* KaTeX is only fetched the first time a line with math is shown. */
import { useEffect, useState } from 'react';

type Katex = typeof import('katex').default;
let katex: Katex | null = null;
let loading: Promise<Katex> | null = null;
const load = () => (loading ||= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => (katex = m.default)));

/** The loaded KaTeX, or null while it has not been fetched yet. */
export const katexNow = () => katex;
/** Fetches KaTeX once; callers redraw when it resolves. */
export const loadKatex = () => load();

export function Math({ src, display }: { src: string; display?: boolean }) {
  const [k, setK] = useState<Katex | null>(katex);
  useEffect(() => { if (!k) void load().then(setK); }, [k]);
  if (!k) return <span className="math-src">{display ? `$$${src}$$` : `$${src}$`}</span>;
  let html: string;
  try { html = k.renderToString(src, { displayMode: !!display, throwOnError: false, output: 'html' }); }
  catch { return <span className="math-src err">{src}</span>; }
  return <span className={display ? 'math block' : 'math'} dangerouslySetInnerHTML={{ __html: html }} />;
}
