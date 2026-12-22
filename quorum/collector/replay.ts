/**
 * Lives through the past: every day since February 2024 the engine forecasts one to seven days ahead with only what it
 * had learned by that morning, is marked against the airports, and learns from it.
 *   tsx replay.ts prevDir obsDir era5File [--until 2026-09-18] [--from 2024-03-15] [--out skill.json] [--step 1] [--json report.json]
 *     [--begin day] start with an empty head on that day   [--start skill.json] or walk in with this one   [--daily file] scores day by day
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { STATIONS, type StationId } from '../src/engine/places';
import { SOURCES } from '../src/data/sources';
import { SkillBook, TUNE, daypart, type Var } from '../src/engine/skill';
import { atLeast, poolRain } from '../src/engine/rain';
import { amountCounts, dayContext, dayVotes, hourContext, hourVotes, learnAmount, learnDay, learnHour, rainedThatDay, fellThatDay, type DaySaid, type Said } from './verify';
import { sane } from '../src/engine/sane';
import { parseGhcnh } from './lib/ghcnh';

const [prevDir, obsDir, eraFile, ...rest] = process.argv.slice(2), opt = (k: string, d: string) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; };
const T0 = Date.parse('2024-02-01'), until = Date.parse(opt('until', '2026-12-15')), from = Date.parse(opt('from', '2024-04-01')), STEP = +opt('step', '1'), AHEAD = opt('ahead', '1,2,3,5,7').split(',').map(Number);
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('TUNE_')) (TUNE as Record<string, number>)[k.slice(5)] = +v!;
const st = Object.keys(STATIONS) as StationId[], N = Math.round((until - T0) / 36e5) + 24 * 9, TZ = -3;
const obs = st.map((s) => parseGhcnh(`${obsDir}/${STATIONS[s].ghcnh}.psv`, T0, T0 + N * 36e5));
const era = st.map((_, k) => { const a: (number | null)[] = []; for (const f of JSON.parse(readFileSync(eraFile, 'utf8')) as { t0: number; d: (number | null)[][] }[]) f.d[k].forEach((v, i) => { const j = Math.round((f.t0 - T0) / 36e5) + i; if (j >= 0) a[j] = v; }); return a; });
/** said[station][lead] = every source's series, hour by hour from T0. */
const said: Said[][][] = st.map((s) => { const all = SOURCES.filter((x) => existsSync(`${prevDir}/${x.id}.${s}.json`)).map((x) => ({ id: x.id, ...(JSON.parse(readFileSync(`${prevDir}/${x.id}.${s}.json`, 'utf8')) as { from: string; rows: Record<string, (number | null)[]> }) }));
  return AHEAD.map((n) => sane(all.flatMap((x) => { if (Date.parse(x.from) !== T0) throw new Error('start'); const r = (k: string) => (x.rows[k + n]?.some((v) => v != null) ? x.rows[k + n] : undefined), t = r('t'), p = r('p'), w = r('w'); return t || p || w ? [{ id: x.id, t, p, w }] : []; }))); });

/** The archive starts a day ahead, so what is learned there also stands in for the first 24 hours until those have a record of their own. */
const LEADS = (n: number, h: number) => (n === 1 ? [h, 24 + h] : [n * 24 + h]);
const book = opt('start', '') ? SkillBook.load(JSON.parse(readFileSync(opt('start', ''), 'utf8'))) : new SkillBook(), begin = Date.parse(opt('begin', '2024-02-01')), daily: Record<string, Record<string, [number, number]>> = {}, mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
type Cell = [number, number]; const sheet: Record<string, Record<string, Record<string, Cell>>> = {};
const put = (metric: string, who: string, when: string, x: number) => { const c = (((sheet[metric] ??= {})[who] ??= {})[when] ??= [0, 0]); c[0]++; c[1] += x; };
const perDay = (metric: string, who: string, n: number, D: number, x: number) => { if (who !== 'QUORUM' && who !== 'average') return; const c = ((daily[`${metric}|${who}|${n}`] ??= {})[D] ??= [0, 0]); c[0]++; c[1] += x; };
const rel: Record<string, number[][]> = {}; const mark = (k: string, p: number, y: number) => { const b = Math.min(9, Math.floor(p * 10)), r = ((rel[k] ??= Array.from({ length: 10 }, () => [0, 0, 0]))[b]); r[0]++; r[1] += p; r[2] += y; };
const dumped: string[] = []; /** One line per forecast, for studying the rain model elsewhere. */
const dump = (k: 'h' | 'd', s: string, n: number, at: number, y: number, r: { p: number; x: number[]; w: number[] }, votes: { id: string; mm: number | null }[], near: number[], mm: number | null = null) => { if (opt('dump', '')) dumped.push(JSON.stringify([k, s, n, at, y, +r.p.toFixed(4), r.x.slice(1).map((q) => +q.toFixed(4)), Object.fromEntries(votes.map((v, i) => [v.id, [+v.mm!.toFixed(2), +r.w[i].toFixed(3)]])), near.map((q) => +q.toFixed(3)), mm])); };
let queue: { due: number; fn: () => void }[] = [];

for (let D = 0; D * 24 + 24 * 8 < N; D++) {
  const ms = T0 + D * 864e5; if (ms > until) break; if (ms < begin) continue; if (ms > begin) book.age(1);
  queue = queue.filter((q) => (q.due <= D ? (q.fn(), false) : true));
  const scoring = ms >= from, year = new Date(ms).toISOString().slice(0, 4), season = ['summer', 'autumn', 'winter', 'spring'][Math.floor(((new Date(ms).getUTCMonth() + 1) % 12) / 3)];
  st.forEach((s, si) => AHEAD.forEach((n, ni) => {
    const all = said[si][ni], base = (D + n) * 24, o = obs[si], tags = [`d${n}`, ...(n === 1 ? [year, season, s] : [])], each = (m: string, who: string, x: number) => { for (const t of tags) put(m, who, t, x); perDay(m, who, n, D, x); };
    for (let h = D % STEP; h < 24; h += STEP) {
      const at = base + h, lh = (h + TZ + 24) % 24, part = daypart(lh), lead = n * 24 + 3, src = all.filter((x) => x.t?.[at] != null || x.p?.[at] != null), truth = { t: o.t[at], w: o.w[at], wet: o.wet[at] }; if (src.length < 2) continue;
      if (scoring) {
        const ctx = hourContext(src, at);
        for (const [v, k] of [['t', 't'], ['w', 'w']] as [Var, 't' | 'w'][]) {
          const y0 = truth[k]; if (y0 == null) continue; const have = src.filter((x) => x[k]?.[at] != null).map((x) => [x.id, x[k]![at]!] as [string, number]); if (have.length < 2) continue;
          const w = book.votes(v, lead, s, part, have.map((x) => x[0]), ctx); each(k, 'QUORUM', Math.abs(have.reduce((a, [id, y], i) => a + w[i] * (y - book.bias(v, lead, s, part, id)), 0) - y0)); each(k, 'average', Math.abs(mean(have.map((x) => x[1])) - y0)); for (const [id, y] of have) each(k, id, Math.abs(y - y0));
        }
        const votes = hourVotes(src, at); if (truth.wet != null && votes.length > 1) { const r = poolRain(book, 'h', lead, s, part, votes, ctx)!, p = r.p, y = truth.wet; dump('h', s, n, at, y, r, votes, [-6, -3, -2, -1, 1, 2, 3, 6].map((q) => mean(src.map((z) => z.p?.[at + q]).filter((z): z is number => z != null).concat(0)))); each('rainHour', 'QUORUM', (p - y) ** 2); each('rainHour', 'average', (votes.filter((q) => q.mm! >= 0.1).length / votes.length - y) ** 2); for (const q of votes) each('rainHour', q.id, ((q.mm! >= 0.1 ? 1 : 0) - y) ** 2); each('rainHour', 'always', y); if (n < 4) mark('hour', p, y); }
      }
      queue.push({ due: D + n + 1, fn: () => LEADS(n, 3).forEach((l) => learnHour(book, s, l, lh, src, at, truth, Math.min(1, 0.25 * STEP))) });
    }
    const a = base + 3, lead = n * 24 + 12, has = (r?: (number | null)[]) => { if (!r) return null; const q = r.slice(a, a + 24); return q.every((x) => x != null) ? (q as number[]) : null; };
    const src: DaySaid[] = all.map((x) => { const t = has(x.t), p = x.p?.slice(a + 1, a + 25); return { id: x.id, mm: p?.length === 24 && p.every((q) => q != null) ? (p as number[]).reduce((q, y) => q + y, 0) : null, hi: t ? Math.max(...t) : null, lo: t ? Math.min(...t) : null }; }), votes = dayVotes(src);
    const ob = o.t.slice(a, a + 24).filter((x): x is number => x != null), full = ob.length >= 20, truth = { wet: votes.length > 1 ? rainedThatDay(o, a) : null, hi: full ? Math.max(...ob) : null, lo: full ? Math.min(...ob) : null }, mm = fellThatDay(o, era[si], a), totals = votes as { id: string; mm: number }[];
    if (scoring && truth.wet != null) {
      const r = poolRain(book, 'd', lead, s, 2, votes, dayContext(votes))!, p = r.p, y = truth.wet ? 1 : 0; dump('d', s, n, a, y, r, votes, [mean(all.map((z) => Array.from({ length: 6 }, (_, i) => z.p?.[a - i] ?? 0).reduce((u, v) => u + v, 0))), mean(all.map((z) => Array.from({ length: 6 }, (_, i) => z.p?.[a + 25 + i] ?? 0).reduce((u, v) => u + v, 0))), mean(all.map((z) => { let q = 0; for (let i = 1; i <= 24; i++) if ((z.p?.[a + i] ?? 0) >= 0.1) q++; return q; }))], mm);
      const f = votes.filter((q) => q.mm! >= 0.2).length / votes.length;
      each('rainDay', 'QUORUM', (p - y) ** 2); each('rainDay', 'average', (f - y) ** 2); each('rainDayHit', 'QUORUM', +(p >= 0.5 === truth.wet)); each('rainDayHit', 'average', +(f >= 0.5 === truth.wet)); for (const q of votes) { each('rainDay', q.id, ((q.mm! >= 0.2 ? 1 : 0) - y) ** 2); each('rainDayHit', q.id, +(q.mm! >= 0.2 === truth.wet)); } each('rainDay', 'always', y); if (n < 4) mark('day', p, y);
      if (mm != null && totals.length > 1) { const w = book.votes('amt', lead, s, 2, totals.map((q) => q.id)), xs = totals.map((q, i) => ({ mm: q.mm, w: w[i] })); for (const [k, lim] of [['mm1', 1], ['mm10', 10]] as const) { const pk = atLeast(lim, p, xs, lead), yk = +(mm >= lim); each(k, 'QUORUM', (pk - yk) ** 2); each(k, 'average', (totals.filter((q) => q.mm >= lim).length / totals.length - yk) ** 2); each(k, 'always', yk); for (const q of totals) each(k, q.id, (+(q.mm >= lim) - yk) ** 2); if (n < 4) mark(k, pk, yk); } }
    }
    if (scoring) for (const v of ['hi', 'lo'] as const) { const y0 = truth[v], have = src.filter((x) => x[v] != null).map((x) => [x.id, x[v]!] as [string, number]); if (y0 == null || have.length < 2) continue; const w = book.votes(v, lead, s, 2, have.map((x) => x[0])); each(v, 'QUORUM', Math.abs(have.reduce((q, [id, y], i) => q + w[i] * (y - book.bias(v, lead, s, 2, id)), 0) - y0)); each(v, 'average', Math.abs(mean(have.map((x) => x[1])) - y0)); for (const [id, y] of have) each(v, id, Math.abs(y - y0)); }
    queue.push({ due: D + n + 2, fn: () => { for (const l of LEADS(n, 12)) { learnDay(book, s, l, src, truth); if (mm != null) learnAmount(book, s, l, totals, mm); } } });
  }));
}
const only = opt('show', ''), cols = only ? only.split(',') : ['d1', 'd2', 'd3', 'd5', 'd7', '2024', '2025', '2026', 'summer', 'autumn', 'winter', 'spring', ...st];
for (const [m, who] of Object.entries(sheet)) {
  const names = Object.keys(who).sort((a, b) => (a === 'QUORUM' ? -1 : b === 'QUORUM' ? 1 : a === 'average' ? -1 : b === 'average' ? 1 : who[a].d1?.[1] / who[a].d1?.[0] - who[b].d1?.[1] / who[b].d1?.[0])), brief = opt('brief', '') ? names.slice(0, +opt('brief', '')) : names;
  console.log(`\n${m.padEnd(10)}` + cols.map((c) => c.padStart(8)).join('')); for (const w of brief) console.log(w.padEnd(10) + cols.map((c) => { const x = who[w][c]; return (x && x[0] > 60 ? (x[1] / x[0]).toFixed(m === 't' || m === 'w' || m === 'hi' || m === 'lo' ? 2 : 4) : '-').padStart(8); }).join(''));
}
if (opt('rel', '')) for (const [k, r] of Object.entries(rel)) console.log(`\n${k}: said -> happened (times)\n` + r.filter((x) => x[0] > 20).map((x) => `${Math.round((100 * x[1]) / x[0])}->${Math.round((100 * x[2]) / x[0])} (${x[0]})`).join('  '));
queue.forEach((q) => q.due * 864e5 + T0 <= until + 2 * 864e5 && q.fn());
if (opt('out', '')) writeFileSync(opt('out', ''), JSON.stringify(book.dump()));
if (opt('dump', '')) writeFileSync(opt('dump', ''), dumped.join('\n'));
if (opt('daily', '')) writeFileSync(opt('daily', ''), JSON.stringify(daily));
if (opt('json', '')) writeFileSync(opt('json', ''), JSON.stringify({ sheet, rel }));
