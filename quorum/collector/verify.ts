/** What happens once the weather has happened. The backtest and the hourly collector both learn through these, and only these. */
import { SkillBook, daypart, type Context, type Var } from '../src/engine/skill';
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
