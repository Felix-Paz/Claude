/**
 * Replays the archive a day at a time. Each day the engine forecasts using only what it had
 * already seen, then learns from what the stations reported. Nothing peeks ahead.
 *   tsx backtest.ts runsDir obsDir stations-precipitation.json [out.json]
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { STATIONS, PLACES, type StationId } from '../src/engine/places';
import { SkillBook, daypart, type Context, type Var } from '../src/engine/skill';
import { amountRange, poolRain, reaches, solo, type RainVote } from '../src/engine/rain';
import { amountCounts, dayContext, dayVotes, hourContext, hourVotes, learnAmount, learnDay, learnHour, type DaySaid, type Said } from './verify';
import { parseGhcnh } from './lib/ghcnh';

const [runsDir, obsDir, eraFile, out] = process.argv.slice(2);
type Run = { day: string; h: number[]; v: Record<string, (number | null)[][]> };
const H = 240, st = Object.keys(STATIONS) as StationId[];
const TZ: Record<StationId, number> = { SADF: -3, SABE: -3, SAZS: -3, SAWE: -3, SULS: -3, SAZR: -3 };

/** Archived names on the left, the ids the app uses on the right. */
export const NAMES: Record<string, string> = {
  ecmwf_ifs025: 'ecmwf', ecmwf_aifs025_single: 'aifs', ncep_gfs013: 'gfs', ncep_aigfs025: 'aigfs', ncep_hgefs025_ensemble_mean: 'hgefs',
  dwd_icon: 'icon', cmc_gem_gdps_15km: 'gem', ukmo_global_deterministic_10km: 'ukmo', meteofrance_arpege_world025: 'arpege', jma_gsm: 'jma', cma_grapes_global: 'cma', ecmwf_ifs: 'hres', dwd_icon_global_native: 'icon', dwd_aicon_global_native: 'aicon',
};

const t0 = Date.parse('2026-09-19'), tEnd = Date.parse('2026-12-16T18:00Z');
const obs = Object.fromEntries(st.map((s) => [s, parseGhcnh(`${obsDir}/${STATIONS[s].ghcnh}.psv`, t0, tEnd)]));

/** Bring 1, 3 and 6 hour steps onto one hourly grid. */
function hourly(h: number[], y: (number | null)[], sum: boolean): (number | null)[] {
  const o: (number | null)[] = new Array(H).fill(null);
  for (let k = 1; k < h.length; k++) {
    const a = h[k - 1], b = h[k];
    if (sum) { if (y[k] != null) for (let i = a + 1; i <= b && i < H; i++) o[i] = Math.max(0, y[k]!) / (b - a); continue; }
    if (y[k] == null || y[k - 1] == null) continue;
    const m = (p: number, q: number) => (p < 0 || q >= h.length || y[p] == null || y[q] == null ? 0 : (y[q]! - y[p]!) / (h[q] - h[p]));
    const m0 = m(k - 2, k), m1 = m(k - 1, k + 1), dt = b - a; // smooth curve through the points, keeps the afternoon peak
    for (let i = a; i <= b && i < H; i++) { const s = (i - a) / dt, s2 = s * s, s3 = s2 * s; o[i] = (2 * s3 - 3 * s2 + 1) * y[k - 1]! + (s3 - 2 * s2 + s) * dt * m0 + (3 * s2 - 2 * s3) * y[k]! + (s3 - s2) * dt * m1; }
  }
  return o;
}
type Series = { t?: (number | null)[]; p?: (number | null)[]; w?: (number | null)[]; g?: (number | null)[] };
const F: Record<string, Record<string, Series[]>> = {}; // day -> source -> station
for (const f of readdirSync(runsDir)) {
  const m = f.replace('.json', ''); if (!NAMES[m] && m !== 'ncep_gfs025') continue;
  for (const r of JSON.parse(readFileSync(`${runsDir}/${f}`, 'utf8')) as Run[]) {
    const id = NAMES[m] ?? 'gfs', d = ((F[r.day] ??= {})[id] ??= st.map(() => ({})));
    st.forEach((_, s) => {
      if (r.v.t) d[s].t = hourly(r.h, r.v.t[s], false);
      if (r.v.p) d[s].p = hourly(r.h, r.v.p[s], true);
      if (r.v.w) d[s].w = hourly(r.h, r.v.w[s], false).map((x) => x == null ? x : x * 3.6);
      if (r.v.u && r.v.v) { const u = hourly(r.h, r.v.u[s], false), v = hourly(r.h, r.v.v[s], false); d[s].w = u.map((x, i) => (x == null || v[i] == null ? null : Math.hypot(x, v[i]!) * 3.6)); }
      if (r.v.g) d[s].g = Array.from({ length: H }, (_, i) => { const k = r.h.findIndex((q) => q >= i); const y = k >= 0 ? r.v.g[s][k] : null; return y == null ? null : y * 3.6; });
    });
  }
}
const days = Object.keys(F).sort(), book = new SkillBook();

// Score sheets: method -> lead day -> [n, sum]
const sheet: Record<string, Record<string, number[][]>> = {};
const put = (metric: string, who: string, ld: number, x: number) => { const a = ((sheet[metric] ??= {})[who] ??= Array.from({ length: 10 }, () => [0, 0])); a[ld][0]++; a[ld][1] += x; };
const rel: number[][] = Array.from({ length: 10 }, () => [0, 0, 0]);
const rel1: number[][] = Array.from({ length: 10 }, () => [0, 0, 0]);
const rel10: number[][] = Array.from({ length: 10 }, () => [0, 0, 0]);
const cover = [[0, 0, 0, 0], [0, 0, 0, 0]];
const WARM = 21;
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

/** Everything about one station and one run at one hour or day, so predict and learn see the same thing. */
function dayRain(o: ReturnType<typeof parseGhcnh>, h0: number): boolean | null {
  let seen = 0, wetH = 0, mm = 0, gauges = 0;
  for (let i = 0; i < 24; i++) { const w = o.wet[h0 + i]; if (w != null) { seen++; wetH += w; } const r = o.r6[h0 + i + 1]; if (r != null) { mm += r; gauges++; } }
  if (seen < 18) return null;
  return wetH >= 1 || mm >= 0.2;
}
const era = st.map((_, k) => { const a: (number | null)[] = []; for (const f of JSON.parse(readFileSync(eraFile, 'utf8')) as { t0: number; d: (number | null)[][] }[]) f.d[k].forEach((v, i) => { const j = Math.round((f.t0 - t0) / 36e5) + i; if (j >= 0) a[j] = v; }); return a; });
/**
 * How much fell in a local day. No single record here is good enough: the airports' six-hour gauges are patchy and
 * full of zeros on days with hours of reported rain, and the reanalysis invents storms that missed the station.
 * So the observer decides whether it rained, and the gauge and reanalysis together decide how much.
 */
function dayMm(o: typeof obs[string], k: number, h0: number): number | null {
  const wet = o.wet.slice(h0 + 1, h0 + 25).filter((x) => x != null); if (wet.length < 18) return null;
  const g = [9, 15, 21, 27].reduce((s, q) => s + (o.r6[h0 + q] ?? 0), 0), e = era[k].slice(h0 + 1, h0 + 25); if (e.length < 24 || e.some((x) => x == null)) return null;
  const mm = e.reduce<number>((s, x) => s + x!, 0), n = wet.reduce<number>((s, x) => s + x!, 0);
  if (!n) return g >= 0.5 ? g : 0;
  return g >= 0.2 && mm >= 0.2 ? Math.sqrt(g * mm) : Math.max(g, mm, 0.15 * n);
}

type Pending = { due: number; fn: () => void };
let queue: Pending[] = [];

for (let di = 0; di < days.length; di++) {
  const day = days[di], base = (Date.parse(day) - t0) / 36e5, scoring = di >= WARM;
  if (di) book.age(1);
  queue = queue.filter((q) => (q.due <= base ? (q.fn(), false) : true)); // learn only from weather that already happened
  st.forEach((s, si) => {
    const src: Said[] = Object.entries(F[day]).map(([id, a]) => ({ id, t: a[si].t, p: a[si].p, w: a[si].w })), o = obs[s], tz = TZ[s];
    for (let h = 1; h < H; h++) {
      const lh = (h + tz + 24) % 24, part = daypart(lh), ld = Math.floor(h / 24), at = base + h;
      if (at >= o.t.length) break;
      const truth = { t: o.t[at], w: o.w[at], wet: o.wet[at] };
      if (scoring) {
        const ctx = hourContext(src, h);
        for (const [v, k] of [['t', 't'], ['w', 'w']] as [Var, 't' | 'w'][]) {
          const y0 = truth[k]; if (y0 == null) continue;
          const have = src.filter((x) => x[k]?.[h] != null).map((x) => [x.id, x[k]![h]!] as [string, number]); if (have.length < 2) continue;
          const ids = have.map((x) => x[0]), w = book.votes(v, h, s, part, ids, ctx), fixed = have.map(([id, y]) => y - book.bias(v, h, s, part, id));
          put(k, 'QUORUM', ld, Math.abs(fixed.reduce((a, y, i) => a + y * w[i], 0) - y0));
          put(k, 'mean of all', ld, Math.abs(mean(have.map((x) => x[1])) - y0)); put(k, 'median of all', ld, Math.abs(median(have.map((x) => x[1])) - y0));
          for (const [id, y] of have) put(k, id, ld, Math.abs(y - y0));
        }
        const votes = hourVotes(src, h), wet = truth.wet;
        if (wet != null && votes.length > 1) {
          const r = poolRain(book, 'h', h, s, part, votes, ctx)!;
          put('rainHour', 'QUORUM', ld, (r.p - wet) ** 2); put('rainHour', 'mean of all', ld, (votes.filter((q) => q.mm! >= 0.1).length / votes.length - wet) ** 2);
          for (const q of votes) put('rainHour', q.id, ld, ((q.mm! >= 0.1 ? 1 : 0) - wet) ** 2);
        }
      }
      queue.push({ due: at + 1, fn: () => learnHour(book, s, h, lh, src, h, truth) });
    }
    for (let d = 0; d < 9; d++) { // local days, midnight to midnight
      const a = d * 24 + 3, lead = d * 24 + 12; if (base + a + 28 >= o.t.length) break;
      const sum = (p?: (number | null)[]) => { if (!p) return null; let q = 0; for (let i = 1; i <= 24; i++) { const y = p[a + i]; if (y == null) return null; q += y; } return q; };
      const ext = (r: (number | null)[] | undefined, pick: (...x: number[]) => number) => { const q = r?.slice(a, a + 24); return q && q.length === 24 && q.every((y) => y != null) ? pick(...(q as number[])) : null; };
      const said: DaySaid[] = src.map((x) => ({ id: x.id, mm: sum(x.p), hi: ext(x.t, Math.max), lo: ext(x.t, Math.min) })), votes = dayVotes(said);
      const ob = o.t.slice(base + a, base + a + 24).filter((x): x is number => x != null), full = ob.length >= 20, truth = { wet: votes.length > 1 ? dayRain(o, base + a) : null, hi: full ? Math.max(...ob) : null, lo: full ? Math.min(...ob) : null }, mm = dayMm(o, si, base + a);
      if (scoring && truth.wet != null) {
        const r = poolRain(book, 'd', lead, s, 2, votes, dayContext(votes))!, y = truth.wet ? 1 : 0;
        put('rainDay', 'QUORUM', d, (r.p - y) ** 2); put('rainDayHit', 'QUORUM', d, r.p >= 0.5 === truth.wet ? 1 : 0);
        const f = votes.filter((q) => q.mm! >= 0.2).length / votes.length; put('rainDay', 'mean of all', d, (f - y) ** 2); put('rainDayHit', 'mean of all', d, f >= 0.5 === truth.wet ? 1 : 0);
        for (const q of votes) { put('rainDay', q.id, d, ((q.mm! >= 0.2 ? 1 : 0) - y) ** 2); put('rainDayHit', q.id, d, q.mm! >= 0.2 === truth.wet ? 1 : 0); put('rainDayCal', q.id, d, (solo(book, 'd', lead, s, q) - y) ** 2); }
        if (d < 5) { const b = Math.min(9, Math.floor(r.p * 10)); rel[b][0]++; rel[b][1] += r.p; rel[b][2] += y; }
        put('baseRate', 'obs', d, y);
      }
      const totals = votes as { id: string; mm: number }[];
      if (mm != null && totals.length > 1 && scoring && d < 7) {
        const w = book.votes('amt', lead, s, 2, totals.map((q) => q.id)), p = poolRain(book, 'd', lead, s, 2, totals, [])!.p, p1 = p * reaches(totals.map((q, i) => ({ mm: q.mm, w: w[i] })), 1), y = mm >= 1 ? 1 : 0;
        const p10 = p * reaches(totals.map((q, i) => ({ mm: q.mm, w: w[i] })), 10, 0.15), y10 = mm >= 10 ? 1 : 0, b10 = Math.min(9, Math.floor(p10 * 10)); rel10[b10][0]++; rel10[b10][1] += p10; rel10[b10][2] += y10; put('rain10mm', 'QUORUM', d, (p10 - y10) ** 2); put('rain10mm', 'mean of all', d, (totals.filter((q) => q.mm >= 10).length / totals.length - y10) ** 2); for (const q of totals) put('rain10mm', q.id, d, ((q.mm >= 10 ? 1 : 0) - y10) ** 2);
        const b = Math.min(9, Math.floor(p1 * 10)); rel1[b][0]++; rel1[b][1] += p1; rel1[b][2] += y;
        if (mm >= 0.3 && p >= 0.3) { const [lo, hi] = amountRange(totals.map((q, i) => ({ mm: q.mm, w: w[i] })), 0.27, 0.87), c = cover[d < 3 ? 0 : 1]; c[0]++; c[1] += mm < lo ? 1 : 0; c[2] += mm > hi ? 1 : 0; c[3] += hi - lo; }
        put('rain1mm', 'QUORUM', d, (p1 - y) ** 2); put('rain1mm', 'mean of all', d, (totals.filter((q) => q.mm >= 1).length / totals.length - y) ** 2); for (const q of totals) put('rain1mm', q.id, d, ((q.mm >= 1 ? 1 : 0) - y) ** 2);
      }
      if (scoring && mm != null && amountCounts(totals, mm)) {
        const w = book.votes('amt', lead, s, 2, totals.map((q) => q.id));
        const saidMm = Math.expm1(totals.reduce((q, x, i) => q + w[i] * Math.max(0, Math.log1p(x.mm) - book.bias('amt', lead, s, 2, x.id)), 0));
        put('mm', 'QUORUM', d, Math.abs(saidMm - mm)); put('mmLog', 'QUORUM', d, Math.abs(Math.log1p(saidMm) - Math.log1p(mm)));
        put('mm', 'mean of all', d, Math.abs(mean(totals.map((q) => q.mm)) - mm)); put('mmLog', 'mean of all', d, Math.abs(Math.log1p(mean(totals.map((q) => q.mm))) - Math.log1p(mm)));
        for (const q of totals) { put('mm', q.id, d, Math.abs(q.mm - mm)); put('mmLog', q.id, d, Math.abs(Math.log1p(q.mm) - Math.log1p(mm))); }
      }
      if (scoring) for (const v of ['hi', 'lo'] as const) {
        const y0 = truth[v], have = said.filter((x) => x[v] != null).map((x) => [x.id, x[v]!] as [string, number]); if (y0 == null || have.length < 2) continue;
        const w = book.votes(v, lead, s, 2, have.map((x) => x[0]));
        put(v, 'QUORUM', d, Math.abs(have.reduce((q, [id, y], i) => q + w[i] * (y - book.bias(v, lead, s, 2, id)), 0) - y0)); put(v, 'mean of all', d, Math.abs(mean(have.map((x) => x[1])) - y0));
        for (const [id, y] of have) put(v, id, d, Math.abs(y - y0));
      }
      queue.push({ due: base + a + 26, fn: () => { learnDay(book, s, lead, said, truth); if (mm != null) learnAmount(book, s, lead, totals, mm); } });
    }
  });
}
queue.forEach((q) => q.fn());

const cell = (a: number[] | undefined, d = 3) => (a && a[0] > 40 ? (a[1] / a[0]).toFixed(d) : '-').padStart(7);
for (const [m, rows] of Object.entries(sheet)) {
  console.log(`\n${m}`.padEnd(20) + [0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => `day ${d}`.padStart(7)).join(''));
  for (const who of Object.keys(rows).sort((a, b) => (a === 'QUORUM' ? -1 : b === 'QUORUM' ? 1 : (rows[a][1][1] / rows[a][1][0]) - (rows[b][1][1] / rows[b][1][0])))) console.log(who.padEnd(19) + rows[who].slice(0, 9).map((x) => cell(x)).join(''));
}
console.log('\nreliability (said -> happened, n)'); rel.forEach((r) => r[0] && console.log(`${(100 * r[1] / r[0]).toFixed(0)}% -> ${(100 * r[2] / r[0]).toFixed(0)}%  n=${r[0]}`));
console.log('\namount range: below, inside, above, width'); cover.forEach((c) => console.log((c[1] / c[0]).toFixed(2), (1 - (c[1] + c[2]) / c[0]).toFixed(2), (c[2] / c[0]).toFixed(2), (c[3] / c[0]).toFixed(1)));
console.log('\n1 mm or more (said -> happened)'); rel1.forEach((r) => r[0] && console.log(`${(100 * r[1] / r[0]).toFixed(0)}% -> ${(100 * r[2] / r[0]).toFixed(0)}%  n=${r[0]}`));
console.log('\n10 mm or more (said -> happened)'); rel10.forEach((r) => r[0] && console.log(`${(100 * r[1] / r[0]).toFixed(0)}% -> ${(100 * r[2] / r[0]).toFixed(0)}%  n=${r[0]}`));
if (out) {
  const d = book.dump(); writeFileSync(out, JSON.stringify(d)); console.log('\nskill file', (JSON.stringify(d).length / 1024).toFixed(0) + ' kB');
  writeFileSync(out.replace('.json', '.report.json'), JSON.stringify({ from: days[WARM], to: '2026-12-16', stations: st.length, sheet, rel, rel1 }));
}

