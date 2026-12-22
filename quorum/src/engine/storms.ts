/**
 * Thunder. Two things decide it: how much storm energy the models see, for every hour of the forecast, and where lightning
 * is striking right now, for the next four. Every number here was fitted on 19 September to 16 December 2026 at six airports
 * and then checked on January and February 2026, which it had not seen (docs/PLAN.md).
 */

/** Of the hours when it rains, the share that thunder. Around the Río de la Plata it takes very little energy (J/kg). */
export const thunderShare = (cape: number) => 0.02 + 0.45 * (1 - Math.exp(-Math.max(0, cape) / 150));
/** Chance of thunder at some point in a run of hours. Neighbouring hours repeat each other, so they count for about half. */
export const anyThunder = (storm: number[]) => 1 - Math.sqrt(storm.reduce((q, s) => q * (1 - s), 1));

/** Recent lightning around one place, in km east and north of it, and the way the storms travel, in km/h. */
export interface Lightning { /** when it was seen, unix seconds */ at: number; flashes: [east: number, north: number][]; /** how many flashes each one stands for, against the 15 samples the numbers below were fitted on */ each: number; move: [east: number, north: number] }

const logit = (p: number) => Math.log(p / (1 - p)), odds = (x: number) => 1 / (1 + Math.exp(-x)), hold = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** How much lightning would be over the place after `tau` hours. The further ahead, the wider the net. */
function over(l: Lightning, tau: number, r: number) { let s = 0; for (const [e, n] of l.flashes) s += Math.exp(-((e + l.move[0] * tau) ** 2 + (n + l.move[1] * tau) ** 2) / (2 * r * r)); return Math.log1p(s * l.each); }
/**
 * Corrects the chance of rain and of thunder `tau` hours after the lightning was seen. `far` says how little the nearest airport
 * can tell about this spot, from 0 (it reports from here) to 1 (nothing near): next to an airport lightning adds nothing about rain.
 */
export function withLightning(p: number, storm: number, l: Lightning, tau: number, far: number): { p: number; storm: number } {
  const w = Math.exp(-tau / 2.8), s = Math.min(0.85, odds(-3.1 * w + (1 - 0.54 * w) * logit(hold(storm, 0.001, 0.95)) + 1.65 * w * over(l, tau, 35 + 7 * tau)));
  const wet = tau < 2.4 ? Math.max(p, Math.min(0.92, odds(logit(hold(p, 0.004, 0.99)) + far * 2.3 * Math.exp(-tau / 1.25) * over(l, tau, 11 + 7 * tau)))) : p;
  return { p: Math.max(wet, 0.7 * s), storm: s };
}

/** How far out the little map on the front page looks, in km. */
export const SCOPE = 160;
/** The nearest lightning worth mentioning. `soon` is the hours until it could arrive, or null when it is not heading here. */
export interface Nearby { km: number; from: number; soon: number | null; /** some of the flashes, in km east and north of the place */ spots: [number, number][] }
export function nearby(l: Lightning, now: number): Nearby | null {
  if (l.flashes.length < 3) return null; const age = Math.max(0, (now - l.at) / 3600), at = (h: number) => l.flashes.map(([e, n]) => [e + l.move[0] * (age + h), n + l.move[1] * (age + h)] as const).map(([e, n]) => ({ e, n, d: Math.hypot(e, n) })).sort((a, b) => a.d - b.d);
  // The third nearest, so that one stray flash does not raise an alarm.
  const here = at(0), km = here[2].d, soon = [0.5, 1, 1.5, 2, 2.5, 3].find((h) => at(h)[2].d < 20) ?? null; if (km > (soon == null ? 60 : 160)) return null;
  const near = here.filter((x) => x.d <= km + 15), e = near.reduce((s, x) => s + x.e, 0), n = near.reduce((s, x) => s + x.n, 0), wide = here.filter((x) => x.d < SCOPE), step = Math.max(1, Math.ceil(wide.length / 70)); return { spots: wide.filter((_, i) => i < 3 || i % step === 0).map((x) => [x.e, x.n]), km, from: ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360, soon };
}
