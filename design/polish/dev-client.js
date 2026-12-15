/* Live reload client for dev.py. Harmless when served by a plain static server. */
(() => {
  if (!window.EventSource) return;
  const es = new EventSource('/__events');
  es.addEventListener('css', () => {
    document.querySelectorAll('link[rel="stylesheet"]').forEach(l => {
      if (l.href.includes('vendor/')) return;
      const u = new URL(l.href); u.searchParams.set('t', Date.now());
      const n = l.cloneNode(); n.href = u.href;
      n.onload = () => l.remove();
      l.after(n);
    });
  });
  es.addEventListener('reload', () => {
    sessionStorage.setItem('inkday-dev-scroll', document.getElementById('scroller')?.scrollTop || 0);
    location.reload();
  });
  es.onerror = () => { if (es.readyState === 2) es.close(); };
  const y = sessionStorage.getItem('inkday-dev-scroll');
  if (y) { sessionStorage.removeItem('inkday-dev-scroll'); setTimeout(() => { const s = document.getElementById('scroller'); if (s) s.scrollTop = +y; }, 60); }
})();
