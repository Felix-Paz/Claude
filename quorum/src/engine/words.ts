/**
 * Language, units and clock. Every number and every sentence in the app goes through here.
 * Sentences are written in both languages side by side, `tr(english, spanish)`, so neither can fall behind.
 */
/** The app's name, in one place. */
export const APP = 'Quorum';
export interface Prefs { lang: 'en' | 'es'; temp: 'C' | 'F'; wind: 'km/h' | 'mph' | 'knots' | 'm/s'; rain: 'mm' | 'in'; clock: 24 | 12 }
export const METRIC = { temp: 'C', wind: 'km/h', rain: 'mm' } as const, IMPERIAL = { temp: 'F', wind: 'mph', rain: 'in' } as const;
let read = (): Prefs => ({ lang: 'en', clock: 24, ...METRIC });
export const prefs = () => read();
/** The app points this at its settings; the collector and the tests keep the defaults. */
export const usePrefs = (f: () => Prefs) => { read = f; };
export const tr = <T,>(en: T, es: T): T => (read().lang === 'es' ? es : en);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- Numbers ---------- */
export const pct = (p: number) => Math.round(Math.min(0.97, Math.max(0.02, p)) * 20) * 5;
/** 4.2–51 mm reads better as 5–50. */
export const nice = (x: number) => (x < 1 ? Math.round(x * 2) / 2 : x < 10 ? Math.round(x) : x < 30 ? Math.round(x / 2) * 2 : Math.round(x / 5) * 5);
const dec = (x: number, n: number) => { const s = String(+x.toFixed(n)); return tr(s, s.replace('.', ',')); };
export const tempNum = (c: number) => { const x = Math.round(read().temp === 'F' ? c * 1.8 + 32 : c); return x === 0 ? 0 : x; };
export const deg = (c: number) => `${tempNum(c)}°`.replace('-', '−');
/** A difference between temperatures, not a temperature. */
export const degrees = (c: number, n = 0) => `${dec(Math.abs(read().temp === 'F' ? c * 1.8 : c), n)}°`;
const PER: Record<Prefs['wind'], number> = { 'km/h': 1, mph: 1.609, knots: 1.852, 'm/s': 3.6 };
export const windUnit = () => (read().wind === 'knots' ? tr('knots', 'nudos') : read().wind);
export const windNum = (kmh: number) => Math.round(kmh / PER[read().wind]);
export const wind = (kmh: number) => `${windNum(kmh)}\u00a0${windUnit()}`;
/** Rounded the way people say it. */
export const gusts = (kmh: number) => `${nice(kmh / PER[read().wind])}\u00a0${windUnit()}`;

const inch = () => read().rain === 'in', niceIn = (mm: number) => { const x = mm / 25.4; return x < 0.5 ? Math.round(x * 20) / 20 : x < 2 ? Math.round(x * 10) / 10 : Math.round(x * 2) / 2; };
export const rainUnit = () => (inch() ? 'in' : 'mm');
/** One amount of rain. */
export const rain = (mm: number) => (inch() ? `${dec(Math.max(0.05, niceIn(mm)), 2)}\u00a0in` : `${nice(mm)}\u00a0mm`);
export const rainTick = (mm: number) => (inch() ? dec(mm, 2) : String(mm));
/** A range of rain, in words that sit well after a comma. */
export function amount(a: number, b: number): string {
  if (b < 1.3) return inch() ? tr('under 0.05\u00a0in', 'menos de 0,05\u00a0in') : tr('under 1\u00a0mm', 'menos de 1\u00a0mm');
  const f = inch() ? niceIn : nice, x = f(a), y = f(b), u = rainUnit(), s = (v: number) => dec(v, 2);
  return x < (inch() ? 0.05 : 1) ? tr(`up to ${s(y)}\u00a0${u}`, `a lo sumo ${s(y)}\u00a0${u}`) : x === y ? tr(`about ${s(y)}\u00a0${u}`, `unos ${s(y)}\u00a0${u}`) : tr(`${s(x)} to ${s(y)}\u00a0${u}`, `de ${s(x)} a ${s(y)}\u00a0${u}`);
}
export const snowUnit = () => (inch() ? 'in' : 'cm');
export const snowNum = (cm: number) => { const x = inch() ? cm / 2.54 : cm; return x < 0.5 ? 0 : x < 10 ? Math.round(x) : Math.round(x / 5) * 5; };
export const snow = (cm: number) => `${snowNum(cm)}\u00a0${snowUnit()}`;
/** A whole winter's worth. */
export const snowTotal = (cm: number) => `${Math.round((inch() ? cm / 2.54 : cm) / 10) * 10}`;
export const snowRange = (a: number, b: number) => { const x = snowNum(a), y = snowNum(b), u = snowUnit(); return y < 1 ? tr('no new snow', 'sin nieve nueva') : x < 1 ? tr(`up to ${y}\u00a0${u}`, `a lo sumo ${y}\u00a0${u}`) : x === y ? tr(`about ${y}\u00a0${u}`, `unos ${y}\u00a0${u}`) : tr(`${x} to ${y}\u00a0${u}`, `de ${x} a ${y}\u00a0${u}`); };
export const height = (m: number) => (inch() ? `${Math.round((m * 3.281) / 100) * 100}\u00a0ft` : `${m}\u00a0m`);
export const far = (m: number) => (inch() ? (m < 1609 ? tr('under 1 mile', 'menos de 1 milla') : `${Math.round(m / 1609)} ${tr('miles', 'millas')}`) : m < 1000 ? tr('under 1 km', 'menos de 1 km') : `${Math.round(m / 1000)}\u00a0km`);

/* ---------- Time ---------- */
const minutes = (at: number, utc: number) => Math.round(((((at + utc) % 86400) + 86400) % 86400) / 60) % 1440, two = (x: number) => String(x).padStart(2, '0');
export const hourOf = (at: number, utc: number) => Math.floor(minutes(at, utc) / 60);
export const clock = (at: number, utc: number) => { const m = minutes(at, utc), h = Math.floor(m / 60); return read().clock === 24 ? `${two(h)}:${two(m % 60)}` : `${h % 12 || 12}${m % 60 ? ':' + two(m % 60) : ''} ${h < 12 ? 'am' : 'pm'}`; };
/** Under a chart: "18 hs", or "6 pm". A bare 18 reads like a date. */
export const tick = (h: number) => (read().clock === 24 ? `${two(h % 24)}\u00a0hs` : `${h % 12 || 12} ${(h % 24 < 12 ? 'am' : 'pm')}`);
/** In a sentence. English: "midnight", "23:00". Spanish carries its article: "la medianoche", "las 23:00". */
export function when(at: number, utc: number): string {
  const m = minutes(at, utc); if (m === 0) return tr('midnight', 'la medianoche'); if (m === 720) return tr('noon', 'el mediodía');
  const c = clock(at, utc), h = Math.floor(m / 60); return tr(c, `${(read().clock === 24 ? h === 1 : h % 12 === 1) ? 'la' : 'las'} ${c}`);
}
/** "de el" and "a el" run together in Spanish. */
export const join = (s: string) => s.replace(/\bde el\b/g, 'del').replace(/\ba el\b/g, 'al');
const WD = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] };
const MO = { en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] };
const noon = (date: string) => new Date(date.slice(0, 10) + 'T12:00Z');
/** For use inside a sentence; wrap in `cap` when it stands alone. */
export const weekday = (date: string, short = false) => { const w = WD[read().lang][noon(date).getUTCDay()]; return short ? w.slice(0, 3) : w; };
export const month = (date: string, short = false) => { const m = MO[read().lang][noon(date).getUTCMonth()]; return short ? m.slice(0, 3) : m; };
export const dateWord = (date: string, short = false) => { const d = noon(date).getUTCDate(), m = month(date, short); return tr(`${d} ${m}`, short ? `${d} ${m}` : `${d} de ${m}`); };
/** "3 to 17 March", "27 February to 13 March". */
export const dates = (from: string, to: string, short = false): string => { const a = noon(from).getUTCDate(), b = noon(to).getUTCDate(); if (short) return from.slice(0, 7) === to.slice(0, 7) ? tr(`${a} to ${b} ${month(to)}`, `${a} al ${b} de ${month(to)}`) : tr(`${dateWord(from, true)} to ${dateWord(to, true)}`, `${dateWord(from, true)} al ${dateWord(to, true)}`); return from.slice(0, 7) === to.slice(0, 7) ? tr(`${a} to ${b} ${month(to)}`, `del ${a} al ${b} de ${month(to)}`) : tr(`${a} ${month(from)} to ${b} ${month(to)}`, `del ${a} de ${month(from)} al ${b} de ${month(to)}`); };
export const compass = (d: number) => tr(['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'])[Math.round(d / 45) % 8];
