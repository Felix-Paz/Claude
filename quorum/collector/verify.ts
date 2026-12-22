/** What happens once the weather has happened. The backtest and the hourly collector both learn through these, and only these. */
import { SkillBook, daypart, type Context, type Var } from '../src/engine/skill';
import type { Obs } from './lib/ghcnh';
import { learnRain, smear, type RainVote } from '../src/engine/rain';

export type Row = (number | null)[];
export interface Said { id: string; t?: Row; p?: Row; w?: Row; pop?: Row }
export interface HourTruth { t: number | null; w: number | null; wet: number | null }
export interface DaySaid { id: string; mm?: number | null; pop?: number | null; hi?: number | null; lo?: number | null }
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

export const hourVotes = (src: Said[], h: number): RainVote[] => src.flatMap((x) => { const y = x.p ? smear(x.p, h) : null, pop = x.pop?.[h] ?? null; return y == null && pop == null ? [] : [{ id: x.id, mm: y, pop }]; });
export const hourContext = (src: Said[], h: number): Context[] => (mean(src.map((x) => x.p?.[h] ?? 0)) > 0.3 ? ['wet'] : []);

/** One hour at one station. Neighbouring hours fail together, so each counts for a quarter. */
export function learnHour(book: SkillBook, place: string, lead: number, lh: number, src: Said[], h: number, truth: HourTruth, weight = 0.25) {
  const part = daypart(lh), ctx = hourContext(src, h);
  for (const [v, k] of [['t', 't'], ['w', 'w']] as [Var, 't' | 'w'][]) {
    const y = truth[k]; if (y == null) continue; const errs = src.flatMap((x) => { const s = x[k]?.[h]; return s == null ? [] : [[x.id, s - y] as [string, number]]; }); if (errs.length > 1) book.learn(v, lead, place, part, errs, ctx, weight);
  }
  if (truth.wet != null) { const votes = hourVotes(src, h); if (votes.length > 1) learnRain(book, 'h', lead, place, part, votes, !!truth.wet, ctx, weight); }
}
export const dayVotes = (src: DaySaid[]): RainVote[] => src.flatMap((x) => (x.mm == null && x.pop == null ? [] : [{ id: x.id, mm: x.mm ?? null, pop: x.pop ?? null }]));
export const dayContext = (votes: RainVote[]): Context[] => (mean(votes.map((q) => q.mm ?? 0)) > 3 ? ['wet'] : []);
/** One day at one station: did it rain at all, how warm, how cold. */
export function learnDay(book: SkillBook, place: string, lead: number, src: DaySaid[], truth: { wet: boolean | null; hi: number | null; lo: number | null }) {
  const votes = dayVotes(src); if (truth.wet != null && votes.length > 1) learnRain(book, 'd', lead, place, 2, votes, truth.wet, dayContext(votes));
  for (const v of ['hi', 'lo'] as const) { const y = truth[v]; if (y == null) continue; const errs = src.flatMap((x) => (x[v] == null ? [] : [[x.id, x[v]! - y] as [string, number]])); if (errs.length > 1) book.learn(v, lead, place, 2, errs); }
}
/** How much fell. Dry days nobody expected to be wet teach nothing about amounts. */
export const amountCounts = (totals: { mm: number }[], mm: number) => totals.length > 1 && (mm >= 0.5 || mean(totals.map((q) => q.mm)) >= 0.5);
export function learnAmount(book: SkillBook, place: string, lead: number, totals: { id: string; mm: number }[], mm: number) {
  if (amountCounts(totals, mm)) book.learn('amt', lead, place, 2, totals.map((q) => [q.id, Math.log1p(q.mm) - Math.log1p(mm)]));
}

/** Did it rain at the airport that local day, by the observer or by the gauge. */
export function rainedThatDay(o: Obs, h0: number): boolean | null {
  let seen = 0, wetH = 0, mm = 0, gauges = 0;
  for (let i = 0; i < 24; i++) { const w = o.wet[h0 + i]; if (w != null) { seen++; wetH += w; } const r = o.r6[h0 + i + 1]; if (r != null) { mm += r; gauges++; } }
  if (seen < 18) return null;
  return wetH >= 1 || mm >= 0.2;
}
/**
 * How much fell in a local day. No single record here is good enough: the airports' six-hour gauges are patchy and
 * full of zeros on days with hours of reported rain, and the reanalysis invents storms that missed the station.
 * So the observer decides whether it rained, and the gauge and reanalysis together decide how much.
 */
export function fellThatDay(o: Obs, era: (number | null)[], h0: number): number | null {
  const wet = o.wet.slice(h0 + 1, h0 + 25).filter((x) => x != null); if (wet.length < 18) return null;
  const g = [9, 15, 21, 27].reduce((s, q) => s + (o.r6[h0 + q] ?? 0), 0), e = era.slice(h0 + 1, h0 + 25); if (e.length < 24 || e.some((x) => x == null)) return null;
  const mm = e.reduce<number>((s, x) => s + x!, 0), n = wet.reduce<number>((s, x) => s + x!, 0);
  if (!n) return g >= 0.5 ? g : 0;
  return g >= 0.2 && mm >= 0.2 ? Math.sqrt(g * mm) : Math.max(g, mm, 0.15 * n);
}
