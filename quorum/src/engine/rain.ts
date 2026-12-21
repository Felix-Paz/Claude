/**
 * Rain, the question this app exists to answer.
 *
 * A source saying "0.4 mm" is not a probability, and "40%" from one service is not "40%" from
 * another. So nothing is averaged directly. Each source casts a ballot:
 *
 *   any    does it say it rains at all            (0..1)
 *   real   does it say rain you would notice      (0..1)
 *   size   how much, on a log scale
 *
 * Ballots are combined using the votes each source has earned (see skill.ts), and the combined
 * ballot is turned into a chance by a small logistic model that keeps learning from what the
 * gauges and the airport observers report. Few parameters, shared by every source, so it learns
 * fast and does not chase luck. In the backtest a richer per-source model did worse.
 */
import { SkillBook, leadBucket, type Context } from './skill';

export const logit = (p: number) => Math.log(p / (1 - p));
export const expit = (x: number) => 1 / (1 + Math.exp(-x));
const clamp = (p: number, e = 0.01) => Math.min(1 - e, Math.max(e, p));

export type Scale = 'h' | 'd'; // one hour, one day
/** mm for the period, and the source's own probability when it gives one. */
export interface RainVote { id: string; mm: number | null; pop?: number | null }

const REAL: Record<Scale, number> = { h: 0.6, d: 1.5 };
const TRACE: Record<Scale, number> = { h: 0.08, d: 0.18 };
/** Smooth step in log space: half way at the threshold, no cliff between 0.19 and 0.21 mm. */
const says = (mm: number, at: number) => (mm <= 0.01 ? 0 : 1 / (1 + (at / mm) ** 2.2));

export interface Ballot { any: number; real: number; size: number }
export function ballot(scale: Scale, v: RainVote): Ballot {
  const mm = v.mm ?? (v.pop != null ? (scale === 'h' ? 1.2 : 5) * v.pop ** 1.6 : 0);
  const any = says(mm, TRACE[scale]), real = says(mm, REAL[scale]);
  // A service that offers a probability knows more than its single amount says. Meet half way.
  if (v.pop != null) return { any: v.mm == null ? v.pop : 0.35 * any + 0.65 * v.pop, real: v.mm == null ? v.pop ** 1.5 : 0.5 * real + 0.5 * v.pop ** 1.5, size: Math.log1p(mm) };
  return { any, real, size: Math.log1p(mm) };
}

const DIM = 4;
/** Starting coefficients [base, any, real, size], per lead group. Rounded from a fit on three of the six stations. */
const THETA: Record<Scale, number[][]> = {
  h: [[-3, 2.6, 1.6, 0.9], [-2.9, 2.5, 1.5, 0.8], [-2.8, 2.4, 1.4, 0.7], [-2.6, 2.1, 1.2, 0.6]],
  d: [[-1.7, 2.6, 0.9, 0.4], [-1.7, 2.5, 0.9, 0.4], [-1.6, 2.3, 0.9, 0.4], [-1.3, 1.9, 0.8, 0.3]],
};
const lg = (lead: number) => Math.min(3, leadBucket(lead));

interface Fit { th: number[]; P: number[]; off: number }
/** Coefficients and their uncertainty live in one flat array inside the skill file. */
function fit(b: SkillBook, scale: Scale, lead: number, place: string): Fit {
  const k = b.platt[`${scale}${lg(lead)}`], th0 = THETA[scale][lg(lead)];
  const off = b.platt[`${scale}@${place}`]?.[0] ?? 0;
  if (k) return { th: k.slice(0, DIM), P: k.slice(DIM), off };
  const P = new Array(DIM * DIM).fill(0); for (let i = 0; i < DIM; i++) P[i * DIM + i] = [0.25, 0.4, 0.4, 0.15][i];
  return { th: [...th0], P, off };
}

export interface Pooled { p: number; w: number[]; ballots: Ballot[]; x: number[] }
export function poolRain(b: SkillBook, scale: Scale, lead: number, place: string, part: number, votes: RainVote[], ctx: Context[] = []): Pooled | null {
  if (!votes.length) return null;
  const ballots = votes.map((v) => ballot(scale, v));
  const w = b.votes(scale === 'h' ? 'rh' : 'rd', lead, place, part, votes.map((s) => s.id), ctx);
  const x = [1, 0, 0, 0];
  ballots.forEach((q, i) => { x[1] += w[i] * q.any; x[2] += w[i] * q.real; x[3] += w[i] * q.size; });
  const f = fit(b, scale, lead, place);
  return { p: clamp(expit(f.off + x.reduce((a, v, i) => a + v * f.th[i], 0))), w, ballots, x };
}

/** What a source would have earned alone: its ballot through the shared model. */
export function solo(b: SkillBook, scale: Scale, lead: number, place: string, v: RainVote): number {
  const q = ballot(scale, v), f = fit(b, scale, lead, place);
  return clamp(expit(f.off + f.th[0] + f.th[1] * q.any + f.th[2] * q.real + f.th[3] * q.size));
}

/** After the fact: move votes and coefficients toward what happened. */
export function learnRain(b: SkillBook, scale: Scale, lead: number, place: string, part: number, votes: RainVote[], wet: boolean, ctx: Context[] = [], weight = 1) {
  const now = poolRain(b, scale, lead, place, part, votes, ctx);
  if (!now) return;
  const o = wet ? 1 : 0;
  b.learn(scale === 'h' ? 'rh' : 'rd', lead, place, part, votes.map((v) => [v.id, solo(b, scale, lead, place, v) - o]), ctx, weight);
  // Kalman step for a logistic model: big moves while unsure, small ones once settled.
  const f = fit(b, scale, lead, place), v = Math.max(0.02, now.p * (1 - now.p)), x = now.x;
  const Px = Array.from({ length: DIM }, (_, i) => x.reduce((a, xj, j) => a + f.P[i * DIM + j] * xj, 0));
  const den = 1 / (weight * v) + x.reduce((a, xi, i) => a + xi * Px[i], 0), K = Px.map((q) => q / den);
  const th = f.th.map((t, i) => t + (K[i] * (o - now.p)) / v);
  const P = f.P.map((q, i) => q - K[Math.floor(i / DIM)] * Px[i % DIM]);
  for (let i = 0; i < DIM; i++) P[i * DIM + i] += 2e-5 * weight; // never fully certain, so it can follow the seasons
  b.platt[`${scale}${lg(lead)}`] = [...th, ...P];
  const l = (b.platt[`${scale}@${place}`] ??= [0]);
  l[0] = Math.max(-0.7, Math.min(0.7, l[0] + 0.012 * weight * (o - now.p) - 0.0004 * weight * l[0]));
}

/** Timing is the hardest part of a rain forecast, so neighbours in time count a little. */
export const smear = (p: ArrayLike<number | null>, h: number): number | null => {
  const c = p[h]; if (c == null) return null;
  return 0.5 * c + 0.25 * (p[h - 1] ?? c) + 0.25 * (p[h + 1] ?? c);
};

/** Given that it rains, how likely it is to reach so many millimetres. Leans on `usual`, how often it does, when few sources saw it coming. */
export function reaches(xs: { mm: number; w: number }[], at: number, usual = 0.6, blur = 0.55) {
  const wet = xs.filter((x) => x.mm >= 0.15), tot = wet.reduce((a, x) => a + x.w, 0), k = 0.3;
  return (wet.reduce((a, x) => a + x.w / (1 + Math.exp((-1.7 * (Math.log(x.mm + 0.05) - Math.log(at))) / blur)), 0) + k * usual) / (tot + k);
}
/** Weighted quantile of log amounts, each source blurred a little so three sources don't look like three spikes. */
export function amountRange(xs: { mm: number; w: number }[], lo: number, hi: number, blur = 0.42): [number, number] {
  const wet = xs.filter((x) => x.mm >= 0.15); if (!wet.length) return [0, 1];
  const tot = wet.reduce((a, x) => a + x.w, 0), pts = wet.flatMap((x) => [-1.28, -0.67, 0, 0.67, 1.28].map((z) => ({ v: Math.log(x.mm + 0.3) + z * blur, w: x.w / tot / 5 }))).sort((a, b) => a.v - b.v);
  const q = (p: number) => { let s = 0; for (const x of pts) { s += x.w; if (s >= p) return Math.max(0, Math.exp(x.v) - 0.3); } return Math.max(0, Math.exp(pts.at(-1)!.v) - 0.3); };
  return [q(lo), q(hi)];
}


/** What a few sources see far above all the others: tonight two say 70 mm and twelve say 0 to 25. */
export interface Tail { n: number; mm: number }
/**
 * The likely range, and separately any small group standing well clear of it. One range stretched over
 * both would read "4 to 70 mm", which is true and tells you nothing.
 */
export function amounts(xs: { mm: number; w: number }[], lo = 0.27, hi = 0.87): { mm0: number; mm1: number; tail: Tail | null } {
  const wet = xs.filter((x) => x.mm >= 0.15).sort((a, b) => a.mm - b.mm), tot = wet.reduce((a, x) => a + x.w, 0); let up = 0;
  for (let i = wet.length - 1; i >= 3; i--) {
    up += wet[i].w; if (wet[i].mm < 25 || up > 0.38 * tot || wet.length - i > 4) break;
    if (wet[i].mm > 1.9 * wet[i - 1].mm && (wet.length - i > 1 || wet[i].mm >= 40)) { const top = wet.slice(i), [mm0, mm1] = amountRange(wet.slice(0, i), 0.22, 0.87); return { mm0, mm1, tail: { n: top.length, mm: top.reduce((a, x) => a + x.mm, 0) / top.length } }; }
  }
  const [mm0, mm1] = amountRange(xs, lo, hi); return { mm0, mm1, tail: null };
}
