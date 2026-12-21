/**
 * Two weeks to four months out. No one can say what the weather will be on a given day that far
 * ahead, and this does not pretend to. It starts from what is normal for each week of the year at
 * each place, then leans it by whatever the long-range models and the Pacific have to say,
 * trusted only as far as that kind of forecast has earned.
 */
import type { Forecast } from './fuse';

export interface Climate { made: string; fields: string[]; places: Record<string, { weeks: number[][]; enso: { hi: number; rain: number; rHi: number; rRain: number; mm: number }[] }>; winters: import('./snow').Winter[]; nino: [string, number][]; sam: [string, number][] }
/** Departures from the long-range model's own normal. Weekly from EC46, monthly from SEAS5. `r` is a ratio: 0.2 = 20% wetter. */
export interface Tilt { from: string; t: number; r: number; /** chance of being warmer / wetter than normal, when the model gives one */ pt?: number; pr?: number; /** snowfall, as a ratio */ s?: number }
export interface LongRange { made: number; weekly: Tilt[]; monthly: Tilt[] }

export interface Week {
  from: string; to: string; /** weeks from today */ lead: number; hi: number; lo: number; hi0: number; hi1: number; lo0: number; lo1: number;
  /** chance of rain on any one day, and days out of seven */ wet: number; wetDays: number; mm: number; gust: number; cloud: number;
  /** degrees and share from normal, already discounted */ dt: number; dr: number; /** chance the week ends warmer / wetter than usual */ warm: number; wetter: number; /** 0 only the calendar, 1 a good forecast */ know: number;
}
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

export function weeksAhead(c: Climate, id: string, today: string, n = 16, lr?: LongRange | null, f?: Forecast | null): Week[] {
  const t0 = ms(today), mon = t0 - ((new Date(t0).getUTCDay() + 6) % 7) * D, out: Week[] = [];
  for (let i = 1; i <= n; i++) {
    const from = iso(mon + i * 7 * D), to = iso(mon + (i * 7 + 6) * D), mid = iso(mon + (i * 7 + 3) * D), N = normal(c, id, mid), L = lean(c, id, mid, today, lr);
    let hi = N[0] + L.dt, lo = N[1] + L.dt * 0.8, wet = clamp(N[6] * (1 + L.dr * 0.7), 0.02, 0.9), dt = L.dt, dr = L.dr, know = L.know;
    // Where the ten-day forecast still reaches, let it speak.
    const ds = f?.days.filter((d) => d.date >= from && d.date <= to) ?? []; const k = (ds.length / 7) * 0.75;
    if (k > 0.1) { const H = ds.reduce((s, d) => s + d.hi, 0) / ds.length, Lo = ds.reduce((s, d) => s + d.lo, 0) / ds.length, W = ds.reduce((s, d) => s + d.p1, 0) / ds.length; hi += (H - hi) * k; lo += (Lo - lo) * k; wet += (W - wet) * k; dt = hi - N[0]; dr = wet / Math.max(0.03, N[6]) - 1; know = Math.max(know, 0.45 + k * 0.45); }
    const sdT = Math.max(1.2, (N[3] - N[2]) / 2.56 / 2.2), mm = N[6] * N[7] * 7 * (1 + dr);
    out.push({ from, to, lead: i, hi, lo, hi0: N[2] + dt * 0.8, hi1: N[3] + dt * 0.8, lo0: N[4] + dt * 0.6, lo1: N[5] + dt * 0.6, wet, wetDays: wet * 7, mm, gust: N[9], cloud: N[10], dt, dr, warm: clamp(cdf(dt / sdT), 0.1, 0.9), wetter: clamp(cdf(dr / 0.55), 0.12, 0.88), know });
  }
  return out;
}

export interface Trip { id: string; days: number; hi: number; lo: number; hi0: number; hi1: number; wet: number; dry: number; dt: number; dr: number; know: number; gust: number; cloud: number }
/** One place over any dates you like. */
export function trip(c: Climate, id: string, from: string, to: string, today: string, lr?: LongRange | null, f?: Forecast | null): Trip {
  const days = Math.max(1, Math.round((ms(to) - ms(from)) / D) + 1), rows = Array.from({ length: days }, (_, i) => {
    const date = iso(ms(from) + i * D), N = normal(c, id, date), L = lean(c, id, date, today, lr), d = f?.days.find((x) => x.date === date);
    return d ? { hi: d.hi, lo: d.lo, a: d.hi0, b: d.hi1, wet: d.p1, dt: d.hi - N[0], dr: d.p1 / Math.max(0.03, N[6]) - 1, know: 0.8, g: d.g, c: d.c } : { hi: N[0] + L.dt, lo: N[1] + L.dt * 0.8, a: N[2] + L.dt, b: N[3] + L.dt, wet: clamp(N[6] * (1 + L.dr * 0.7), 0.02, 0.9), dt: L.dt, dr: L.dr, know: L.know, g: N[9], c: N[10] };
  });
  const m = (k: keyof (typeof rows)[0]) => rows.reduce((s, r) => s + r[k], 0) / days;
  return { id, days, hi: m('hi'), lo: m('lo'), hi0: Math.min(...rows.map((r) => r.a)), hi1: Math.max(...rows.map((r) => r.b)), wet: m('wet'), dry: days * (1 - m('wet')), dt: m('dt'), dr: m('dr'), know: m('know'), gust: m('g'), cloud: m('c') };
}

const tenth = (x: number) => Math.round(x);
export const leanWord = (dt: number, dr: number): string => {
  const a = dt >= 1.2 ? 'warmer' : dt >= 0.45 ? 'a touch warmer' : dt <= -1.2 ? 'cooler' : dt <= -0.45 ? 'a touch cooler' : '', b = dr >= 0.2 ? 'wetter' : dr >= 0.08 ? 'a little wetter' : dr <= -0.2 ? 'drier' : dr <= -0.08 ? 'a little drier' : '';
  return a && b ? `${a} and ${b} than usual` : a || b ? `${a || b} than usual` : 'about as usual';
};
export function weekBrief(w: Week, before?: Week): string {
  const x = w.wetDays, a = Math.floor(x), r = x - a, wd = r < 0.25 ? `${a}` : r > 0.75 ? `${a + 1}` : `${a} or ${a + 1}`, dry2 = Math.round(((1 - w.wet) ** 2 * 100) / 5) * 5, out: string[] = [];
  out.push(x < 0.6 ? 'Rain is unusual at this time of year.' : `Expect ${wd} wet day${wd === '1' ? '' : 's'}, ${w.mm < 5 ? 'under 5' : `about ${Math.round(w.mm / 5) * 5}`} mm between them. The weekend has a ${dry2}% chance of staying dry on both days.`);
  out.push(`The hottest afternoon could reach ${tenth(w.hi1)}°, the coolest only ${tenth(w.hi0)}°.`);
  const step = before ? w.hi - before.hi : 0; if (Math.abs(step) >= 1) out.push(`A step ${step > 0 ? 'warmer' : 'cooler'} than the week before.`);
  if (w.gust >= 45) out.push(`Gusts usually reach ${Math.round(w.gust / 5) * 5} km/h.`);
  const s = leanWord(w.dt, w.dr), hot = Math.round(w.warm * 20) * 5, wet = Math.round(w.wetter * 20) * 5;
  if (s !== 'about as usual') { const t = Math.abs(hot - 50) >= 10 ? `${Math.max(hot, 100 - hot)}% chance it runs ${hot > 50 ? 'warmer' : 'cooler'} than normal` : '', q = Math.abs(wet - 50) >= 10 ? `${Math.max(wet, 100 - wet)}% chance it is ${wet > 50 ? 'wetter' : 'drier'}` : ''; out.push(t || q ? `${[t, q].filter(Boolean).join(', and ')}.` : `Leans ${s}, barely.`); }
  return out.join(' ');
}
