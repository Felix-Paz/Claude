/**
 * Decides who gets asked, where, and when.
 *
 * Every service has a free allowance. Some are generous, some are fifty questions a day. Each hour
 * every possible question (this service, at this place) is given a worth:
 *
 *   worth = vote x staleness x doubt x place
 *
 *   vote       how much this service's answer moves the forecast here
 *   staleness  1 - exp(-age / how often it really has something new)
 *   doubt      how open the forecast is: rain at 50% is worth asking about, rain at 2% is not
 *   place      favourites first
 *
 * The best questions are asked first, within a budget that lets the allowance last the period. When
 * a day or month is about to end with calls to spare, the rest goes to practice airports: places
 * nobody is looking at, where the answer is known a day later. That is how a new service earns or
 * loses its vote quickly without costing anything.
 */
export interface Limit { per: 'hour' | 'day' | 'month'; n: number }
export interface Feed { id: string; limits: Limit[]; /** hours between answers that are really new */ cycle: number; /** calls per question */ cost: number }
export interface Spent { [key: string]: number }
export interface Ledger { spent: Record<string, Spent>; asked: Record<string, number>; /** a service that refuses is left alone until then */ rest: Record<string, { until: number; why: string; strikes: number }> }
export const newLedger = (): Ledger => ({ spent: {}, asked: {}, rest: {} });
export interface Target { id: string; rank: number; doubt: number; practice?: boolean }
export interface Ask { feed: string; target: string; worth: number; practice: boolean }

const HOUR = 3600e3, KEEP = 0.94; // never plan to the very last call
const stamp = (per: Limit['per'], t: number) => { const s = new Date(t).toISOString(); return per === 'hour' ? s.slice(0, 13) : per === 'day' ? s.slice(0, 10) : s.slice(0, 7); };
/** Hours from t to the end of the period, and its length. */
export function span(per: Limit['per'], t: number): { left: number; all: number } {
  const d = new Date(t); if (per === 'hour') return { left: 1 - d.getUTCMinutes() / 60, all: 1 };
  if (per === 'day') return { left: 24 - d.getUTCHours() - d.getUTCMinutes() / 60, all: 24 };
  const a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth()), b = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1); return { left: (b - t) / HOUR, all: (b - a) / HOUR };
}
export const used = (l: Ledger, feed: string, lim: Limit, t: number) => l.spent[feed]?.[stamp(lim.per, t)] ?? 0;
export function spend(l: Ledger, feed: string, n: number, t: number) {
  const s = (l.spent[feed] ??= {}); for (const per of ['hour', 'day', 'month'] as const) { const k = stamp(per, t); s[k] = (s[k] ?? 0) + n; }
  for (const k of Object.keys(s)) if (![stamp('hour', t), stamp('day', t), stamp('month', t)].includes(k)) delete s[k];
}
/** Calls that may go now: what is left, and the share of it that keeps an even pace. */
export function budget(l: Ledger, f: Feed, t: number, step = 1): { hard: number; pace: number; spare: number } {
  let hard = Infinity, pace = Infinity, spare = Infinity;
  for (const lim of f.limits) {
    const left = Math.max(0, Math.floor(lim.n * KEEP) - used(l, f.id, lim, t)), sp = span(lim.per, t); hard = Math.min(hard, left);
    if (lim.per === 'hour') { pace = Math.min(pace, left); spare = Math.min(spare, left); continue; }
    // An even share for this hour, with room to run ahead when it matters: up to four hours' worth at once.
    pace = Math.min(pace, Math.max((left / Math.max(step, sp.left)) * 4 * step, sp.left < 3 ? left : 0));
    // Near the end of the period, whatever normal use will not get through is free to spend.
    const last = lim.per === 'month' ? 48 : 5, usual = (Math.floor(lim.n * KEEP) - left) / Math.max(1, sp.all - sp.left), over = left - usual * sp.left;
    spare = Math.min(spare, sp.left <= last ? Math.max(0, over) / Math.max(1, sp.left / step) : 0);
  }
  return { hard, pace: Math.max(f.cost, Math.floor(pace)), spare: Math.floor(spare) };
}
export const staleness = (f: Feed, askedAt: number | undefined, t: number) => (askedAt ? 1 - Math.exp(-Math.max(0, t - askedAt) / HOUR / f.cycle) : 1);

export function plan(feeds: Feed[], targets: Target[], l: Ledger, t: number, vote: (feed: string, target: string) => number): Ask[] {
  const out: Ask[] = [];
  for (const f of feeds) {
    if ((l.rest[f.id]?.until ?? 0) > t) continue;
    const b = budget(l, f, t); let main = Math.min(b.hard, b.pace), hard = b.hard;
    const worth = (x: Target) => vote(f.id, x.id) * staleness(f, l.asked[`${f.id}@${x.id}`], t) * (0.35 + 0.65 * x.doubt) * (x.practice ? 1 : 1 / (1 + 0.12 * x.rank));
    const rank = (a: Target[]) => a.map((x) => ({ x, w: worth(x), s: staleness(f, l.asked[`${f.id}@${x.id}`], t) })).filter((q) => q.s > 0.4).sort((p, q) => q.w - p.w);
    for (const q of rank(targets.filter((x) => !x.practice))) { if (main < f.cost || hard < f.cost) break; out.push({ feed: f.id, target: q.x.id, worth: q.w, practice: false }); main -= f.cost; hard -= f.cost; }
    let spare = Math.min(b.spare, hard); // practice only ever uses what would have expired
    for (const q of rank(targets.filter((x) => x.practice)).filter((q) => q.s > 0.9)) { if (spare < f.cost) break; out.push({ feed: f.id, target: q.x.id, worth: q.w, practice: true }); spare -= f.cost; }
  }
  return out.sort((a, b) => Number(a.practice) - Number(b.practice) || b.worth - a.worth);
}
/** Back off after a refusal: an hour, then four, then a day. */
export function refuse(l: Ledger, feed: string, why: string, t: number) { const k = (l.rest[feed]?.strikes ?? 0) + 1; l.rest[feed] = { strikes: k, why: why.slice(0, 140), until: t + [1, 4, 24][Math.min(2, k - 1)] * HOUR - 5 * 60e3 }; }
export const answer = (l: Ledger, feed: string) => { delete l.rest[feed]; };
