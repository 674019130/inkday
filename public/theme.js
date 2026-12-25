/* Runs before the first paint so a dark window never opens white. The app takes over in ui/App.tsx (useTheme). */
(function () {
  var read = function (k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  var s = read('inkday.settings'), sun = read('inkday.sun');
  var q = new URLSearchParams(location.search), root = document.documentElement;
  var known = function (p) { return ['base', 'summer', 'shade', 'lake', 'snow'].indexOf(p) < 0 ? 'storm' : p; };
  var kept = known(s.pal), pal = q.has('pal') ? known(q.get('pal')) : kept;
  var t = q.get('t') || (!s.look && kept !== 'base' ? 'sky' : s.theme) || 'system';
  var now = new Date(), at = q.get('at'), min = now.getHours() * 60 + now.getMinutes();
  if (at) min = at.split(':')[0] * 60 + Number(at.split(':')[1] || 0);
  // the app writes down when today turns light and dark (app/look.ts); this only has to be right until it starts
  root.dataset.theme = t === 'sky' ? (min >= (sun.light || 420) && min < (sun.dark || 1050) ? 'light' : 'dark')
    : t === 'light' || t === 'dark' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.dataset.pal = pal;
})();
