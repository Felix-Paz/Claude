/**
 * Two weeks to four months out. No one can say what the weather will be on a given day that far
 * ahead, and this does not pretend to. It starts from what is normal for each week of the year at
 * each place, then leans it by whatever the long-range models and the Pacific have to say,
 * trusted only as far as that kind of forecast has earned.
 */
import type { Forecast } from './fuse';
import { month, tr } from './words';

export interface Climate { made: string; fields: string[]; places: Record<string, { weeks: number[][]; enso: { hi: number; rain: number; rHi: number; rRain: number; mm: number }[] }>; winters: import('./snow').Winter[]; nino: [string, number][]; sam: [string, number][] }
/** Departures from the long-range model's own normal. Weekly from EC46, monthly from SEAS5. `r` is a ratio: 0.2 = 20% wetter. */
export interface Tilt { from: string; t: number; r: number; /** chance of being warmer / wetter than normal, when the model gives one */ pt?: number; pr?: number; /** snowfall, as a ratio */ s?: number }
export interface LongRange { made: number; weekly: Tilt[]; monthly: Tilt[] }

const D = 864e5, iso = (ms: number) => new Date(ms).toISOString().slice(0, 10), ms = (d: string) => Date.parse(d + 'T12:00Z');
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), cdf = (z: number) => 1 / (1 + Math.exp(-1.7 * z));

/** Normal values for any date, sliding between the weekly entries. */
export function normal(c: Climate, id: string, date: string): number[] {
  const p = c.places[id], d = new Date(ms(date)), doy = (d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1, 12)) / D, w = doy / 7, i = Math.floor(w) % 52, f = w - Math.floor(w);
  return p.weeks[i].map((x, k) => x + (p.weeks[(i + 1) % 52][k] - x) * f);
}
const season4 = (m: number) => (m === 11 || m < 2 ? 0 : m < 5 ? 1 : m < 8 ? 2 : 3);

/** How far a stretch leans from normal, with every hint discounted by how reliable it is at that distance. */
export function lean(c: Climate, id: string, date: string, today: string, lr?: LongRange | null): { dt: number; dr: number; know: number } {
  const lead = (ms(date) - ms(today)) / D, m = new Date(ms(date)).getUTCMonth(), e = c.places[id].enso[season4(m)], nino = c.nino.at(-1)![1] * clamp(1 - Math.max(0, lead - 60) / 260, 0.45, 1);
  // The Pacific alone: regression slope times its own explained share, so noisy links shrink to nothing.
  let dt = e.hi * nino * Math.abs(e.rHi), dr = e.rain * nino * Math.abs(e.rRain), know = 0.12 + Math.max(Math.abs(e.rHi), Math.abs(e.rRain)) * 0.25;
  const w = lr?.weekly.findLast((x) => ms(x.from) <= ms(date) && ms(date) < ms(x.from) + 7 * D);
  if (w) { const k = lead < 14 ? 0.62 : lead < 21 ? 0.42 : lead < 28 ? 0.3 : 0.2; dt = w.t * k + dt * (1 - k); dr = w.r * k * 0.7 + dr * (1 - k); know = Math.max(know, k); }
  const mo = lr?.monthly.find((x) => x.from.slice(0, 7) === date.slice(0, 7));
  if (mo && !(w && lead < 28)) { const k = lead < 40 ? 0.35 : lead < 75 ? 0.27 : 0.2; dt = mo.t * k + dt * (1 - k); dr = mo.r * k * 0.7 + dr * (1 - k); know = Math.max(know, k); }
  return { dt: clamp(dt, -4, 4), dr: clamp(dr, -0.5, 0.6), know };
}

/** One day far ahead: what it usually brings there, leaned as far as the hints can be trusted. */
export interface Far { date: string; hi: number; lo: number; hi0: number; hi1: number; /** chance of at least 1 mm */ wet: number; mm: number; g: number; c: number; dt: number; dr: number; /** 0 only the calendar, 1 a good forecast */ know: number }
/** Every day from tomorrow on. The ten-day forecast speaks where it reaches, then hands over. */
export function daysAhead(c: Climate, id: string, today: string, n: number, lr?: LongRange | null, f?: Forecast | null): Far[] {
  return Array.from({ length: n }, (_, i) => {
    const date = iso(ms(today) + (i + 1) * D), N = normal(c, id, date), L = lean(c, id, date, today, lr), d = f?.days.find((x) => x.date === date), k = d ? (i < 5 ? 0.9 : i < 8 ? 0.7 : 0.45) : 0, mix = (a: number, b: number | undefined) => a + ((b ?? a) - a) * k;
    const wet = clamp(N[6] * (1 + L.dr * 0.7), 0.02, 0.9), hi = mix(N[0] + L.dt, d?.hi), lo = mix(N[1] + L.dt * 0.8, d?.lo), w = mix(wet, d?.p1);
    return { date, hi, lo, hi0: mix(N[2] + L.dt * 0.8, d?.hi0), hi1: mix(N[3] + L.dt * 0.8, d?.hi1), wet: w, mm: mix(wet * N[7], d?.mm), g: mix(N[9], d?.g), c: mix(N[10], d?.c), dt: hi - N[0], dr: w / Math.max(0.03, N[6]) - 1, know: d ? Math.max(L.know, k) : L.know };
  });
}

/** Any run of days, summed up. */
export interface Stretch { i: number; n: number; from: string; to: string; hi: number; lo: number; hi0: number; hi1: number; wetDays: number; mm: number; g: number; c: number; dt: number; dr: number; know: number; /** how good it is to be there, and the four parts of that */ score: number; parts: [dry: number, warm: number, calm: number, clear: number] }
/** Out of doors: dry, 23 to 29 in the afternoon, little wind, some sun. */
const comfort = (hi: number) => (hi < 23 ? clamp(1 - (23 - hi) / 18, 0, 1) : hi > 29 ? clamp(1 - (hi - 29) / 9, 0, 1) : 1);
export function stretch(days: Far[], i: number, n: number): Stretch {
  const r = days.slice(i, i + n), m = (f: (d: Far) => number) => r.reduce((s, d) => s + f(d), 0) / r.length;
  const parts: Stretch['parts'] = [0.42 * m((d) => 1 - d.wet), 0.33 * m((d) => comfort(d.hi)), 0.13 * m((d) => clamp((70 - d.g) / 45, 0, 1)), 0.12 * m((d) => 1 - d.c / 100)];
  return { i, n: r.length, from: r[0].date, to: r.at(-1)!.date, hi: m((d) => d.hi), lo: m((d) => d.lo), hi0: Math.min(...r.map((d) => d.hi0)), hi1: Math.max(...r.map((d) => d.hi1)), wetDays: r.reduce((s, d) => s + d.wet, 0), mm: r.reduce((s, d) => s + d.mm, 0), g: m((d) => d.g), c: m((d) => d.c), dt: m((d) => d.dt), dr: m((d) => d.dr), know: m((d) => d.know), score: parts.reduce((a, b) => a + b, 0), parts };
}
/** Every run of `n` days in a row, and the one worth travelling for. */
export function stretches(days: Far[], n = 15): { all: Stretch[]; best: Stretch } {
  const all = Array.from({ length: Math.max(1, days.length - n + 1) }, (_, i) => stretch(days, i, n)); return { all, best: all.reduce((a, b) => (b.score > a.score + 1e-6 ? b : a)) };
}

/** The month that holds most of it. */
export const mainMonth = (s: Stretch): string => month(iso((ms(s.from) + ms(s.to)) / 2));
/** What sets a run of days apart from the rest of what is on the chart. */
export function why(s: Stretch, all: Stretch[], best: Stretch): string {
  const avg = (f: (x: Stretch) => number) => all.reduce((a, x) => a + f(x), 0) / all.length, gain = s.parts.map((p, k) => p - avg((x) => x.parts[k])), hotter = s.hi > avg((x) => x.hi);
  const good = tr(['less rain', hotter ? 'warmer afternoons' : 'milder afternoons', 'less wind', 'clearer skies'], ['menos lluvia', hotter ? 'tardes más cálidas' : 'tardes más templadas', 'menos viento', 'cielos más despejados']), bad = tr(['more rain', hotter ? 'more heat' : 'cooler afternoons', 'more wind', 'more cloud'], ['más lluvia', hotter ? 'más calor' : 'tardes más frescas', 'más viento', 'más nubes']);
  const list = (w: string[]) => (w.length > 1 ? `${w[0]} ${tr('and', 'y')} ${w[1]}` : w[0]), pick = (sign: 1 | -1) => gain.map((g, k) => ({ g: g * sign, k })).filter((x) => x.g > 0.006).sort((a, b) => b.g - a.g).slice(0, 2).map((x) => (sign > 0 ? good : bad)[x.k]), up = pick(1), down = pick(-1);
  if (s.i === best.i) return up.length ? tr(`Picked for ${list(up)}.`, `Se destacan por ${list(up)}.`) : tr('These months are much alike here, so go whenever suits you.', 'Estos meses se parecen mucho acá: andá cuando te quede cómodo.');
  return best.score - s.score < 0.012 ? tr('Nearly as good as the best 15 days.', 'Casi tan buenos como los mejores 15 días.') : down.length ? tr(`Expect ${list(down)} than in the best 15 days.`, `Esperá ${list(down)} que en los mejores 15 días.`) : tr('A little behind the best 15 days.', 'Un poco por detrás de los mejores 15 días.');
}

/** "Warmer and a little wetter than usual", or null when there is nothing to say. */
export function leanWord(dt: number, dr: number): string | null {
  const a = dt >= 1.2 ? tr('warmer', 'más cálido') : dt >= 0.45 ? tr('a touch warmer', 'apenas más cálido') : dt <= -1.2 ? tr('cooler', 'más fresco') : dt <= -0.45 ? tr('a touch cooler', 'apenas más fresco') : '', b = dr >= 0.2 ? tr('wetter', 'más lluvioso') : dr >= 0.08 ? tr('a little wetter', 'algo más lluvioso') : dr <= -0.2 ? tr('drier', 'más seco') : dr <= -0.08 ? tr('a little drier', 'algo más seco') : '';
  return a || b ? `${[a, b].filter(Boolean).join(tr(' and ', ' y '))} ${tr('than usual', 'que lo normal')}` : null;
}
