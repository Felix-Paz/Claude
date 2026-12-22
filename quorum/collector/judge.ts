/** Marks filed forecasts against what happened, one hour and one day at a time, and never twice. */
import type { SkillBook } from '../src/engine/skill';
import { amountCounts, dayVotes, learnAmount, learnDay, learnHour, type DaySaid, type Said } from './verify';
import type { Log } from './observe';

type Ints = (number | null)[];
export interface Filed { id: string; t?: Ints; p?: Ints; w?: Ints; pop?: Ints; days?: Record<string, { hi?: number; lo?: number; mm?: number; pop?: number }> }
export interface Own { t: Ints; w: Ints; days: { p: number; p1: number; mm: number; hi: number; lo: number }[] }
export interface Owed { place: string; h0: number; lead: number; d: number; wet: number; mm: number; totals: { id: string; mm: number }[] }
/** `hour` and `days` say how far marking has got. `owed` waits for the reanalysis. */
export interface Issue { day: string; start: number; base: number; at: Record<string, { src: Filed[]; own: Own }>; hour: number; days: number; owed?: Owed[] }
export interface Sheet { from: string; to: string; stations: number; sheet: Record<string, Record<string, [number, number][]>>; rel: number[][] }
interface Truths { wetHours(l: Log, id: string, h0: number): number | null; extremes(l: Log, id: string, h0: number): { hi: number | null; lo: number | null }; fallen(wet: number, era: number): number }

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, UTC = -3;
export function judge(book: SkillBook, i: Issue, log: Log, upto: number, sheet: Sheet, era: Record<string, Map<number, number>> | null, truth: Truths): number {
  const put = (m: string, who: string, d: number, x: number) => { const a = ((sheet.sheet[m] ??= {})[who] ??= Array.from({ length: 10 }, () => [0, 0] as [number, number])); if (a[d]) { a[d][0]++; a[d][1] += x; } };
  const h0 = Math.round(i.start / 3600), end = Math.min(upto - h0, 240); let n = 0; const real = new Map(Object.entries(i.at).map(([id, a]) => [id, a.src.map((s): Said => ({ id: s.id, t: s.t?.map((x) => (x == null ? null : x / 10)), p: s.p?.map((x) => (x == null ? null : x / 100)), w: s.w, pop: s.pop?.map((x) => (x == null ? null : x / 100)) }))]));
  for (let h = Math.max(i.hour, i.base) + 1; h <= end; h++) for (const [id, a] of Object.entries(i.at)) {
    const s = log[id]?.[h0 + h], src = real.get(id)!; if (!s || h >= (a.own.t.length ?? 0)) continue; const lead = h - i.base, ld = Math.floor(lead / 24), lh = (((h0 + h + UTC) % 24) + 24) % 24;
    if (id in STATION_SCORE) for (const [m, k, own] of [['t', 't', a.own.t[h] == null ? null : a.own.t[h]! / 10], ['w', 'w', a.own.w[h]]] as const) { const y = s[k], have = src.flatMap((x) => (x[k]?.[h] == null ? [] : [[x.id, x[k]![h]!] as const])); if (y == null || own == null || have.length < 2) continue; put(m, 'QUORUM', ld, Math.abs(own - y)); put(m, 'mean of all', ld, Math.abs(mean(have.map((x) => x[1])) - y)); for (const [who, v] of have) put(m, who, ld, Math.abs(v - y)); }
    learnHour(book, id, lead, lh, src, h, { t: s.t, w: s.w, wet: s.wet }); n++;
  }
  i.hour = Math.max(i.hour, end);
  for (; i.days < 10 && h0 + (i.days + 1) * 24 + 2 <= upto; i.days++) {
    const d = i.days, a0 = d * 24, lead = Math.max(0, a0 + 12 - i.base), date = new Date((i.start + a0 * 3600 + UTC * 3600) * 1000).toISOString().slice(0, 10);
    for (const [id, a] of Object.entries(i.at)) {
      const src = real.get(id)!, whole = (r: (number | null)[] | undefined, from: number) => { const q = r?.slice(from, from + 24); return q && q.length === 24 && q.every((x) => x != null) ? (q as number[]) : null; };
      const said = src.map((x, k): DaySaid => { const p = whole(x.p, a0 + 1), t = whole(x.t, a0), q = a.src[k].days?.[date]; return { id: x.id, mm: p ? p.reduce((s, y) => s + y, 0) : q?.mm ?? null, pop: q?.pop ?? null, hi: t ? Math.max(...t) : q?.hi ?? null, lo: t ? Math.min(...t) : q?.lo ?? null }; });
      const wet = truth.wetHours(log, id, h0 + a0), ex = truth.extremes(log, id, h0 + a0), votes = dayVotes(said), own = a.own.days[d];
      if (id in STATION_SCORE && own) {
        if (wet != null && votes.length > 1) { const y = wet ? 1 : 0, says = (q: { mm?: number | null; pop?: number | null }) => (q.mm == null ? (q.pop ?? 0) >= 0.5 : q.mm >= 0.2), f = votes.filter(says).length / votes.length; put('rainDay', 'QUORUM', d, (own.p - y) ** 2); put('rainDayHit', 'QUORUM', d, own.p >= 0.5 === !!y ? 1 : 0); put('rainDay', 'mean of all', d, (f - y) ** 2); put('rainDayHit', 'mean of all', d, f >= 0.5 === !!y ? 1 : 0); for (const q of votes) { put('rainDay', q.id, d, ((says(q) ? 1 : 0) - y) ** 2); put('rainDayHit', q.id, d, says(q) === !!y ? 1 : 0); } if (d < 5) { const b = sheet.rel[Math.min(9, Math.floor(own.p * 10))]; b[0]++; b[1] += own.p; b[2] += y; } }
        for (const v of ['hi', 'lo'] as const) { const y = ex[v], have = said.flatMap((x) => (x[v] == null ? [] : [[x.id, x[v]!] as const])); if (y == null || have.length < 2) continue; put(v, 'QUORUM', d, Math.abs(own[v] - y)); put(v, 'mean of all', d, Math.abs(mean(have.map((x) => x[1])) - y)); for (const [who, x] of have) put(v, who, d, Math.abs(x - y)); }
      }
      learnDay(book, id, lead, said, { wet: wet == null ? null : wet > 0, ...ex }); n++;
      if (wet != null) (i.owed ??= []).push({ place: id, h0: h0 + a0, lead, d, wet, mm: own?.mm ?? 0, totals: said.flatMap((x) => (x.mm == null ? [] : [{ id: x.id, mm: Math.round(x.mm * 10) / 10 }])) });
    }
  }
  if (era) i.owed = i.owed?.filter((o) => {
    let s = 0; for (let h = o.h0 + 1; h <= o.h0 + 24; h++) { const v = era[o.place]?.get(h); if (v == null) return true; s += v; }
    const mm = truth.fallen(o.wet, s); if (o.place in STATION_SCORE && amountCounts(o.totals, mm)) { put('mm', 'QUORUM', o.d, Math.abs(o.mm - mm)); put('mm', 'mean of all', o.d, Math.abs(mean(o.totals.map((x) => x.mm)) - mm)); for (const q of o.totals) put('mm', q.id, o.d, Math.abs(q.mm - mm)); }
    learnAmount(book, o.place, o.lead, o.totals, mm); n++; return false;
  });
  return n;
}
/** Only the six real stations go on the scoreboard. Practice airports teach but do not count. */
const STATION_SCORE = { SADF: 1, SABE: 1, SAZS: 1, SAWE: 1, SULS: 1, SAZR: 1 };
