import { useEffect } from 'react';
import { useApp } from '../app/store';
import { vars } from './bits';
import summerDay from '../assets/sky/summer-day.jpg';
import summerNight from '../assets/sky/summer-night.jpg';
import rainDay from '../assets/sky/rain-day.jpg';
import rainDayClear from '../assets/sky/rain-day-clear.jpg';
import rainNight from '../assets/sky/rain-night.jpg';
import rainNightClear from '../assets/sky/rain-night-clear.jpg';

const PHOTOS = { summer: [summerDay, summerNight], rain: [rainDay, rainDayClear, rainNight, rainNightClear] } as const;

/** The weather fills the window. The day's first things clear it: in 雨后 the clouds part as they
    get done. The upper part of the page shows the photo itself; everywhere else the same scene
    continues as a small pre-blurred copy, so nothing is blurred live while it moves. */
export function Backdrop() {
  const s = useApp();
  const pal = s.settings.pal;
  const day = s.ui.view === 'today' ? s.ui.day : s.today;
  const first = s.vault.days[day]?.first ?? [];
  const clear = first.length ? first.filter(t => t.st === 2).length / first.length : 0;

  /* Decode both times of day up front, so switching theme never shows a frame without its sky. */
  useEffect(() => {
    if (pal === 'base') return;
    PHOTOS[pal].forEach(src => { const im = new Image(); im.src = src; void im.decode().catch(() => {}); });
  }, [pal]);

  if (pal === 'base') return null;
  return (
    <div className="backdrop" style={vars({ '--clear': clear })} aria-hidden>
      <i className="bd-soft bd-a" /><i className="bd-soft bd-b" />
      <i className="bd-sharp bd-a" /><i className="bd-sharp bd-b" />
    </div>
  );
}
