import type { Day, Forecast } from '../engine/fuse';
import { dayPick, windUnit } from './store';
import { weekday } from '../engine/brief';

export const shownDay = (f: Forecast): Day => f.days.find((d) => d.date === dayPick.value) ?? f.days[0];
export const windNum = (kmh: number) => Math.round(windUnit.value === 'knots' ? kmh / 1.852 : windUnit.value === 'm/s' ? kmh / 3.6 : kmh);
export const wind = (kmh: number) => `${windNum(kmh)} ${windUnit.value}`;
export const dayName = (f: Forecast, d: Day, short = false) => { const i = f.days.indexOf(d); return i === 0 ? 'Today' : i === 1 && !short ? 'Tomorrow' : weekday(d.date, short); };
export const cls = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
