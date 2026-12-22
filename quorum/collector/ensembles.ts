/** Whole families of runs from one model. The share of them that rain is a real chance, not a guess at one. */
import { SOURCES } from '../src/data/sources';
import { ENS } from '../src/data/openmeteo';
import type { Voice } from '../src/engine/fuse';
import type { Clock, Point } from './feeds';

type Hourly = Record<string, (number | null)[]>;
/** Members arrive as precipitation, precipitation_member01, ... with the model's name behind them when several are asked at once. */
export function family(h: Hourly, name: string, model = ''): (number | null)[][] { const is = new RegExp(`^${name}(_member\\d+)?(_${model})?$`); return Object.entries(h).filter(([k]) => is.test(k)).map(([, v]) => v); }
export function gather(id: string, h: Hourly, clock: Clock, utc: number): Voice | null {
  const api = SOURCES.find((x) => x.id === id)!.api, T = family(h, 'temperature_2m', api), P = family(h, 'precipitation', api), at = Math.round((clock.start - (h.time as number[])[0]) / 3600); if (P.length < 5) return null;
  const row = (f: (i: number) => number | null) => Array.from({ length: clock.hours }, (_, i) => (i + at < 0 ? null : f(i + at))), vals = (m: (number | null)[][], i: number) => m.map((x) => x[i]).filter((x): x is number => x != null), avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const v: Voice['v'] = { t: row((i) => { const a = vals(T, i); return a.length ? Math.round(avg(a) * 10) / 10 : null; }), p: row((i) => { const a = vals(P, i); return a.length ? Math.round(avg(a) * 100) / 100 : null; }), pop: row((i) => { const a = vals(P, i); return a.length ? Math.round((a.filter((x) => x >= 0.1).length / a.length) * 100) / 100 : null; }) };
  const days: NonNullable<Voice['days']> = {}; for (let a = 0; a + 25 <= clock.hours; a += 24) { const s = P.map((m) => { let q = 0; for (let i = a + at + 1; i <= a + at + 24; i++) { const x = m[i]; if (x == null) return null; q += x; } return q; }).filter((x): x is number => x != null); if (s.length >= 5) days[new Date((clock.start + a * 3600 + utc) * 1000).toISOString().slice(0, 10)] = { mm: Math.round(avg(s) * 10) / 10, pop: Math.round((s.filter((x) => x >= 0.2).length / s.length) * 100) / 100 }; }
  const s = SOURCES.find((x) => x.id === id)!; return { id, name: s.name, kind: 'ensemble', made: Math.floor(Date.now() / 1000), v, days };
}
export async function ensembles(pts: Point[], clock: Clock, utc: number, get: typeof fetch = fetch, rest = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
  const out: Record<string, Voice[]> = {}, failed: string[] = []; let rests = 0;
  // Together they ask for more than a free minute holds. When the service says to try again in a minute, do that, three times at most a round.
  const ask = async (q: URLSearchParams): Promise<Response> => {
    const go = () => get(`${ENS}?${q}`, { signal: AbortSignal.timeout(45000) }), r = await go().catch(async () => { await rest(3e3); return go(); }); if (r.ok) return r; // a dropped connection gets one more try
    const why = ((await r.json().catch(() => null)) as { reason?: string } | null)?.reason ?? `HTTP ${r.status}`; if (!/minutely/i.test(why) || rests >= 3) throw new Error(why);
    rests++; await rest(62e3); return ask(q);
  };
  for (const s of SOURCES.filter((x) => x.kind === 'ensemble')) {
    const q = new URLSearchParams({ latitude: pts.map((p) => p.lat).join(','), longitude: pts.map((p) => p.lon).join(','), elevation: pts.map((p) => Math.round(p.elev)).join(','), hourly: 'temperature_2m,precipitation', models: s.api!, forecast_days: '15', timeformat: 'unixtime', timezone: 'GMT' });
    try { const j = await (await ask(q)).json(), list = (Array.isArray(j) ? j : [j]) as { hourly: Hourly }[]; pts.forEach((p, i) => { const v = list[i] && gather(s.id, list[i].hourly, clock, utc); if (v) (out[p.id] ??= []).push(v); }); }
    catch (e) { failed.push(`${s.id}: ${(e as Error).message}`); }
  }
  return { out, failed };
}
