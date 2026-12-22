import type { Day, Forecast } from '../engine/fuse';
import { dayPick } from './store';
import { cap, tr, weekday } from '../engine/words';

export const shownDay = (f: Forecast): Day => f.days.find((d) => d.date === dayPick.value) ?? f.days[0];
export const dayName = (f: Forecast, d: Day, short = false) => { const i = f.days.indexOf(d); return i === 0 ? tr('Today', 'Hoy') : i === 1 && !short ? tr('Tomorrow', 'Mañana') : cap(weekday(d.date, short)); };
export const cls = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
/** Temperature has one scale everywhere: blue near freezing, yellow at 19, red from 33. */
export const heat = (X: (t: number) => number) => `--c0:${X(1).toFixed(1)}%;--c1:${X(19).toFixed(1)}%;--c2:${X(33).toFixed(1)}%`;
