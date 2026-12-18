/* Inkday's own icon set: one 24-unit grid, one round stroke, drawn to sit with the checkbox ring.
   `.f` shapes take a soft tint when an icon is solid; `.h` shapes are always filled. Every stroke is
   normalised to a length of 1 so any icon can draw itself on. */
const D = {
  add: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M7 7l10 10M17 7 7 17"/>',
  'arrow-right': '<path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5"/>',
  'arrow-up': '<path d="M12 19V5M6.5 10.5 12 5l5.5 5.5"/>',
  'arrow-down': '<path d="M12 5v14M6.5 13.5 12 19l5.5-5.5"/>',
  subtask: '<path d="M6 4.5v8a3.5 3.5 0 0 0 3.5 3.5H19"/><path d="M14.5 11.5 19 16l-4.5 4.5"/>',
  'chevron-left': '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  'chevron-right': '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  'chevron-down': '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
  check: '<path d="M5 12.5 9.5 17 19 7.5"/>',
  'check-circle': '<circle class="f" cx="12" cy="12" r="8.75"/><path d="M8.2 12.2l2.6 2.6 5-5.3"/>',
  todo: '<circle cx="12" cy="12" r="8.75"/>',
  'todo-dash': '<circle cx="12" cy="12" r="8.75" stroke-dasharray="2.4 3.1"/>',
  doing: '<circle cx="12" cy="12" r="8.75"/><path class="h" d="M12 5.75a6.25 6.25 0 0 1 0 12.5z"/>',
  search: '<circle class="f" cx="11" cy="11" r="6.75"/><path d="M16.2 16.2 20 20"/>',
  link: '<path d="M10.2 13.8a4 4 0 0 0 5.6 0l2.9-2.9a4 4 0 0 0-5.6-5.6l-1 1"/><path d="M13.8 10.2a4 4 0 0 0-5.6 0l-2.9 2.9a4 4 0 0 0 5.6 5.6l1-1"/>',
  user: '<circle class="f" cx="12" cy="8" r="4"/><path class="f" d="M4.5 20.5c.4-4 3.6-7 7.5-7s7.1 3 7.5 7"/>',
  'user-add': '<circle class="f" cx="10" cy="8" r="4"/><path class="f" d="M3 20.5c.4-4 3.3-7 7-7 1.4 0 2.7.4 3.8 1.2"/><path d="M18.5 14v6.5M15.25 17.25h6.5"/>',
  'user-check': '<circle class="f" cx="10" cy="8" r="4"/><path class="f" d="M3 20.5c.4-4 3.3-7 7-7 1.4 0 2.7.4 3.8 1.2"/><path d="M15 17.6l2.2 2.2 4.3-4.6"/>',
  contacts: '<rect class="f" x="4.5" y="3" width="15" height="18" rx="4"/><circle cx="12" cy="10" r="2.6"/><path d="M8.3 16.6c.8-1.5 2.1-2.4 3.7-2.4s2.9.9 3.7 2.4"/>',
  time: '<circle class="f" cx="12" cy="12" r="8.75"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect class="f" x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  'calendar-month': '<rect class="f" x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.2h.01M12 17.2h.01"/>',
  enter: '<path d="M19 5v6.5a4 4 0 0 1-4 4H5.5"/><path d="M9.5 11.5l-4 4 4 4"/>',
  forward: '<path d="M5 19v-6.5a4 4 0 0 1 4-4h9.5"/><path d="M14.5 4.5l4 4-4 4"/>',
  offline: '<path d="M12 18.5h.01M8.8 15.3a4.6 4.6 0 0 1 6.4 0M5.6 12a9.3 9.3 0 0 1 3.7-2.2M18.4 12a9.2 9.2 0 0 0-2.5-1.7M2.6 8.7a13.8 13.8 0 0 1 3.8-2.6M21.4 8.7A13.8 13.8 0 0 0 11 5.1M4 4l16 16"/>',
  warning: '<path class="f" d="M10.3 4.3 3.2 16.8A2 2 0 0 0 4.9 19.8h14.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 16.6h.01"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.6 4.3v4.2h-4.2"/>',
  undo: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.9"/><path d="M4.4 4.3v4.6H9"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.9"/><path d="M4.4 4.3v4.6H9M12 8.2V12l2.7 1.7"/>',
  quill: '<path class="f" d="M19.5 4.5c-7.4 0-12.2 4.4-13.2 13.2 7.4 0 11.8-4.2 13.2-13.2z"/><path d="M4 20l8.5-8.5"/>',
  place: '<path class="f" d="M12 21s-6.75-5.7-6.75-11.25a6.75 6.75 0 0 1 13.5 0C18.75 15.3 12 21 12 21z"/><circle cx="12" cy="9.75" r="2.4"/>',
  laptop: '<rect class="f" x="4.5" y="5" width="15" height="10.5" rx="2.5"/><path d="M2.5 19h19"/>',
  grid: '<rect class="f" x="4" y="4" width="6.5" height="6.5" rx="2.2"/><rect class="f" x="13.5" y="4" width="6.5" height="6.5" rx="2.2"/><rect class="f" x="4" y="13.5" width="6.5" height="6.5" rx="2.2"/><rect class="f" x="13.5" y="13.5" width="6.5" height="6.5" rx="2.2"/>',
  github: '<path class="f" d="M12 3.2a8.8 8.8 0 0 0-2.8 17.1c.4.1.6-.2.6-.4v-1.6c-2.5.5-3-1.1-3-1.1-.4-1-1-1.3-1-1.3-.8-.6.1-.6.1-.6.9.1 1.4.9 1.4.9.8 1.4 2.1 1 2.6.8.1-.6.3-1 .6-1.2-2-.2-4-1-4-4.4 0-1 .3-1.8.9-2.4-.1-.2-.4-1.1.1-2.4 0 0 .8-.2 2.4.9a8.3 8.3 0 0 1 4.4 0c1.7-1.1 2.4-.9 2.4-.9.5 1.3.2 2.2.1 2.4.6.6.9 1.4.9 2.4 0 3.4-2 4.2-4 4.4.3.3.6.8.6 1.6v2.4c0 .2.2.5.6.4A8.8 8.8 0 0 0 12 3.2z"/>',
  cloud: '<path class="f" d="M7.2 18.5a4.3 4.3 0 0 1-.5-8.6 5.8 5.8 0 0 1 11.1 1.3 3.7 3.7 0 0 1-.3 7.3z"/>',
  bookmark: '<path class="f" d="M7 3.5h10a2 2 0 0 1 2 2v15l-7-4.3-7 4.3v-15a2 2 0 0 1 2-2z"/>',
  wallet: '<path class="f" d="M18.5 8V6.5a2.5 2.5 0 0 0-2.5-2.5H6.5a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h11.5a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2H5.5"/><path d="M16 14.2h.01"/>',
  walk: '<circle cx="13.5" cy="4.6" r="1.9"/><path d="M12.6 8.4 10.8 14l3.2 3 .9 4M10.8 14 8.5 21M7.5 12l3.2-3.6 2.9.4 1.8 3.2 2.6 1"/>',
  translate: '<path d="M3.5 6h9M8 4v2M5.5 6c.6 3 2.7 5.5 5.7 7M10.5 6c-.6 3.3-2.9 6.4-6.5 8"/><path d="M12.5 20.5l4-9.5 4 9.5M13.9 17.4h5.2"/>',
  transfer: '<path d="M4 8h15.5M15.5 4l4 4-4 4M20 16H4.5M8.5 12l-4 4 4 4"/>',
  sun: '<circle class="f" cx="12" cy="12" r="4"/><path d="M12 2.8v1.8M12 19.4v1.8M2.8 12h1.8M19.4 12h1.8M5.5 5.5l1.3 1.3M17.2 17.2l1.3 1.3M5.5 18.5l1.3-1.3M17.2 6.8l1.3-1.3"/>',
  sunrise: '<path class="f" d="M6.5 17a5.5 5.5 0 0 1 11 0"/><path d="M3 17h18M7.5 20.5h9M12 3v5M9.3 5.5 12 3l2.7 2.5M4.6 11.5l1.4 1M19.4 11.5l-1.4 1"/>',
  moon: '<path class="f" d="M19.8 14.6A8 8 0 1 1 9.4 4.2a6.4 6.4 0 0 0 10.4 10.4z"/>',
  'moon-stars': '<path class="f" d="M18.5 15.6A7.4 7.4 0 1 1 8.9 6a5.9 5.9 0 0 0 9.6 9.6z"/><path d="M17.5 3v3.6M15.7 4.8h3.6M20.5 9.2v.01"/>',
  sparkles: '<path class="f" d="M10 3.8l1.5 4.1a3 3 0 0 0 1.8 1.8l4.1 1.5-4.1 1.5a3 3 0 0 0-1.8 1.8L10 18.6l-1.5-4.1a3 3 0 0 0-1.8-1.8L2.6 11.2l4.1-1.5a3 3 0 0 0 1.8-1.8z"/><path d="M18.5 3v3.8M16.6 4.9h3.8M18.5 17v3M17 18.5h3"/>',
  bag: '<path class="f" d="M5.5 8h13l-.9 10.6a2 2 0 0 1-2 1.9H8.4a2 2 0 0 1-2-1.9z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>',
  settings: '<path class="f" d="M12 2.9l1.9 2.2 2.8-.6.6 2.8 2.2 1.9L18.6 12l.9 2.8-2.2 1.9-.6 2.8-2.8-.6L12 21.1l-1.9-2.2-2.8.6-.6-2.8-2.2-1.9.9-2.8-.9-2.8 2.2-1.9.6-2.8 2.8.6z"/><circle cx="12" cy="12" r="3"/>',
  question: '<circle class="f" cx="12" cy="12" r="8.75"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.6v.3M12 16.7h.01"/>',
  info: '<circle class="f" cx="12" cy="12" r="8.75"/><path d="M12 11v5.2M12 7.8h.01"/>',
  image: '<rect class="f" x="3.5" y="4.5" width="17" height="15" rx="3.5"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4.2 17.2l4.4-4.4 3.6 3.6 2.4-2.4 5.2 5.2"/>',
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path class="f" d="M9.5 4.5v15"/><path d="M6 8.5h1M6 11.5h1"/>',
  keyboard: '<rect class="f" x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
  'git-merge': '<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle class="f" cx="17.5" cy="12" r="2"/><path d="M6.5 7.5v9M6.5 7.5c0 3 3 4.5 9 4.5"/>',
  'git-branch': '<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle class="f" cx="17.5" cy="6.5" r="2"/><path d="M6.5 7.5v9M17.5 8.5c0 4.5-11 3.2-11 8"/>',
  'git-commit': '<circle class="f" cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/>',
  game: '<path class="f" d="M7.6 7h8.8a4.4 4.4 0 0 1 4.3 5.4l-.8 3.6a2.4 2.4 0 0 1-4 1.2L14 15.5h-4l-1.9 1.7a2.4 2.4 0 0 1-4-1.2l-.8-3.6A4.4 4.4 0 0 1 7.6 7z"/><path d="M8 10.3v3.2M6.4 11.9h3.2M15.6 10.8h.01M17.2 12.8h.01"/>',
  folder: '<path class="f" d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.1a2 2 0 0 1 1.5.7l1.4 1.6h6a2.5 2.5 0 0 1 2.5 2.5v7.7a2.5 2.5 0 0 1-2.5 2.5H6a2.5 2.5 0 0 1-2.5-2.5z"/>',
  'folder-open': '<path d="M3.5 17V7.5A2.5 2.5 0 0 1 6 5h3.1a2 2 0 0 1 1.5.7l1.4 1.6h5a2.5 2.5 0 0 1 2.5 2.5v.5"/><path class="f" d="M3.7 18.2l2.1-6.3a2 2 0 0 1 1.9-1.4h12.4a1.5 1.5 0 0 1 1.4 2l-2 5.8a2 2 0 0 1-1.9 1.4H5.1a1.5 1.5 0 0 1-1.4-1.5z"/>',
  fire: '<path class="f" d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3.4-2.3-5.9-3.9-8.4-.5 1.9-1.4 2.9-2.6 3.3C12 6.6 10.6 4.6 9 3c.3 3.5-3.5 6-3.5 11.5A6.5 6.5 0 0 0 12 21z"/><path d="M12 21a2.7 2.7 0 0 1-2.7-2.7c0-1.9 2.7-3.6 2.7-3.6s2.7 1.7 2.7 3.6A2.7 2.7 0 0 1 12 21z"/>',
  file: '<path class="f" d="M7 3.5h6.3L19 9.2v9.3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"/><path d="M13 3.7v5.5h5.8"/>',
  edit: '<path class="f" d="M15.6 4.6a2.1 2.1 0 0 1 3 3L8 18.2l-4 1 1-4z"/><path d="M13.6 6.6l3 3"/>',
  disc: '<circle class="f" cx="12" cy="12" r="8.75"/><circle cx="12" cy="12" r="2.2"/><path d="M7.4 10a5 5 0 0 1 2.6-2.7"/>',
  music: '<path d="M9 18V6.2l10-2.2v11.8"/><circle class="f" cx="6.5" cy="18" r="2.5"/><circle class="f" cx="16.5" cy="15.8" r="2.5"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path class="f" d="M6 6.5l.9 12.1a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 6.5"/><path d="M10 10.5v6M14 10.5v6"/>',
  board: '<rect class="f" x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M9.2 4.5v15M14.8 4.5v15"/>',
  command: '<path d="M9 9h6v6H9zM9 9V6.5A2.5 2.5 0 1 0 6.5 9H9M15 9V6.5A2.5 2.5 0 1 1 17.5 9H15M15 15v2.5a2.5 2.5 0 1 0 2.5-2.5H15M9 15v2.5A2.5 2.5 0 1 1 6.5 15H9"/>',
  film: '<rect class="f" x="3.5" y="9" width="17" height="11" rx="2.5"/><path d="M3.9 8.6 3.4 6.4a1.5 1.5 0 0 1 1.1-1.8L16.8 1.7a1.5 1.5 0 0 1 1.8 1.1l.5 2.2zM8.4 3.6l2.3 3.3M13.3 2.4l2.3 3.3"/>',
  book: '<path class="f" d="M5 18.5V6a2.5 2.5 0 0 1 2.5-2.5H19v13H7.5A2.5 2.5 0 0 0 5 19a2 2 0 0 0 2 1.5h12"/><path d="M9 8h6"/>',
  celebrate: '<path class="f" d="M4 20l3.6-11 7.4 7.4z"/><path d="M13 4.5c.5 1.5 0 3-1.5 4M19.5 11c-1.5-.5-3 0-4 1.5M16 3.5h.01M20.5 7.5h.01M20 16h.01"/>',
  inbox: '<path class="f" d="M3.5 13.5l2.6-7.2A2 2 0 0 1 8 5h8a2 2 0 0 1 1.9 1.3l2.6 7.2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/>',
  food: '<path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7.5V13H17"/>',
  bill: '<path class="f" d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z"/><path d="M9 8.5h6M9 12h6M9 15.5h3"/>',
  building: '<path class="f" d="M5 20.5v-15a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v15"/><path d="M16 10h1.5a2 2 0 0 1 2 2v8.5M3 20.5h18M8.5 8h4M8.5 11.5h4M8.5 15h4"/>',
  notebook: '<rect class="f" x="5" y="3.5" width="14" height="17" rx="3"/><path d="M3.5 8h3M3.5 12h3M3.5 16h3M10.5 8h5"/>',
} as const;

export type IconName = keyof typeof D;

const cache = new Map<IconName, string>();
/** The svg markup for an icon; strokes without a dash pattern get a unit length for draw-on motion. */
export function svgOf(n: IconName) {
  let s = cache.get(n);
  if (!s) {
    s = `<svg viewBox="0 0 24 24" aria-hidden="true">${D[n].replace(/<(path|circle|rect)(?![^>]*dasharray)/g, '<$1 pathLength="1"')}</svg>`;
    cache.set(n, s);
  }
  return s;
}

export const iconClass = (solid?: boolean, extra?: string) =>
  ['ico', solid && 'solid', extra].filter(Boolean).join(' ');

/** For code that builds DOM by hand (toasts, editor widgets). */
export function iconEl(n: IconName, opts: { solid?: boolean; className?: string } = {}) {
  const i = document.createElement('i');
  i.className = iconClass(opts.solid, opts.className);
  i.dataset.i = n;
  i.innerHTML = svgOf(n);
  return i;
}
