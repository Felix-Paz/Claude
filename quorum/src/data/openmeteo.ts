/** Everything asked of Open-Meteo, from the phone or from the collector. Free, no key, CC BY 4.0. */
import type { Tilt, LongRange } from '../engine/outlook';
import { OM_FIELDS, SOURCES, type OmResponse } from './sources';

export interface Spot { lat: number; lon: number; elev?: number; tz?: string; ski?: unknown }
export const HOST = 'https://api.open-meteo.com/v1/forecast', ENS = 'https://ensemble-api.open-meteo.com/v1/ensemble', SEAS = 'https://seasonal-api.open-meteo.com/v1/seasonal', GEO = 'https://geocoding-api.open-meteo.com/v1/search', ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
export const MODELS = SOURCES.filter((s) => s.api && s.kind !== 'ensemble').map((s) => s.api!);
const q = (o: Record<string, string | number | undefined>) => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&').replaceAll('%2C', ',');

/** The upper lifts sit near 2000 m, between the two heights the models report. */
function ridge(o: OmResponse): OmResponse { for (const k of Object.keys(o.hourly)) { const m = /^wind_speed_850hPa_(.+)$/.exec(k)?.[1], hi = m && o.hourly[`wind_speed_700hPa_${m}`]; if (hi) { o.hourly[`wind_speed_800hPa_${m}`] = o.hourly[k].map((x, i) => (x == null || hi[i] == null ? null : 0.69 * x + 0.31 * hi[i]!)); delete o.hourly[k]; delete o.hourly[`wind_speed_700hPa_${m}`]; } } return o; }

/** Names change as weather services rename their models. A model the server no longer knows is dropped and the rest still answer. */
const gone = new Set<string>();
export async function forecast(p: Spot, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<OmResponse> {
  const fields = Object.keys(OM_FIELDS).filter((f) => f !== 'wind_speed_800hPa'); if (p.ski) fields.push('wind_speed_850hPa', 'wind_speed_700hPa');
  for (let i = 0; i < 6; i++) {
    const models = MODELS.filter((m) => !gone.has(m)), r = await fetcher(`${HOST}?${q({ latitude: p.lat, longitude: p.lon, elevation: p.elev, hourly: fields.join(','), models: models.join(','), forecast_days: 16, timeformat: 'unixtime', timezone: p.tz ?? 'auto' })}`, { signal });
    if (r.ok) return ridge((await r.json()) as OmResponse); const why = ((await r.json().catch(() => null)) as { reason?: string } | null)?.reason ?? `HTTP ${r.status}`, bad = r.status === 400 && models.find((m) => why.includes(m)); if (!bad) throw new Error(why); gone.add(bad);
  }
  throw new Error('No models left');
}

/** Which way storms travel here right now, in km/h east and north: three quarters of the wind between 3 and 5.5 km up. */
export async function steering(p: Spot, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<[east: number, north: number]> {
  const f = ['wind_speed_700hPa', 'wind_direction_700hPa', 'wind_speed_500hPa', 'wind_direction_500hPa'], r = await fetcher(`${HOST}?${q({ latitude: p.lat, longitude: p.lon, hourly: f.join(','), models: 'gfs_seamless', forecast_hours: 1, timeformat: 'unixtime' })}`, { signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const h = ((await r.json()) as OmResponse).hourly, [a, da, b, db] = f.map((k) => h[k]?.[0]); if (a == null || da == null || b == null || db == null) throw new Error('No upper winds'); const go = (s: number, d: number) => [-s * Math.sin((d * Math.PI) / 180), -s * Math.cos((d * Math.PI) / 180)], x = go(a, da), y = go(b, db); return [0.375 * (x[0] + y[0]), 0.375 * (x[1] + y[1])];
}

interface Seasonal { weekly?: Record<string, (number | null)[]>; monthly?: Record<string, (number | null)[]> }
const day = (t: number | string) => (typeof t === 'number' ? new Date(t * 1000).toISOString().slice(0, 10) : t.slice(0, 10));
export function tilts(b: Record<string, (number | null)[]> | undefined): Tilt[] {
  if (!b?.time) return []; const T = b.temperature_2m_anomaly, A = b.precipitation_anomaly, M = b.precipitation_mean, pt = b.temperature_2m_anomaly_gt0, pr = b.precipitation_anomaly_gt0;
  return (b.time as (number | string)[]).flatMap((t, i) => {
    const dt = T?.[i], a = A?.[i], m = M?.[i]; if (dt == null) return []; const usual = a != null && m != null ? m - a : 0, pc = (x?: number | null) => (x == null ? undefined : x > 1 ? x / 100 : x);
    return [{ from: day(t), t: dt, r: usual > 0.05 && a != null ? Math.max(-0.8, Math.min(1.5, a / usual)) : 0, pt: pc(pt?.[i]), pr: pc(pr?.[i]) }];
  });
}
export async function longRange(p: Spot, fetcher: typeof fetch = fetch): Promise<LongRange> {
  const vars = 'temperature_2m_anomaly,precipitation_mean,precipitation_anomaly,temperature_2m_anomaly_gt0,precipitation_anomaly_gt0', ask = async (weekly?: string, monthly?: string): Promise<Seasonal> => { const r = await fetcher(`${SEAS}?${q({ latitude: p.lat, longitude: p.lon, weekly, monthly, timezone: p.tz ?? 'auto', timeformat: 'unixtime' })}`); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { reason?: string } | null)?.reason ?? `HTTP ${r.status}`); return r.json(); };
  const slim = 'temperature_2m_anomaly,precipitation_mean,precipitation_anomaly', [w, m] = await Promise.all([ask(vars).catch(() => ask(slim)), ask(undefined, slim)]);
  return { made: Math.floor(Date.now() / 1000), weekly: tilts(w.weekly), monthly: tilts(m.monthly) };
}

export interface Found { name: string; region: string; lat: number; lon: number; elev: number; tz: string }
export async function search(name: string, signal?: AbortSignal, language = 'en'): Promise<Found[]> {
  const r = await fetch(`${GEO}?${q({ name, count: 8, language })}`, { signal }); if (!r.ok) throw new Error('Search is not answering.');
  const j = (await r.json()) as { results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; elevation?: number; timezone?: string }[] };
  const all = (j.results ?? []).map((x) => ({ name: x.name, region: [x.admin1, x.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i && v !== x.name).join(', '), lat: Math.round(x.latitude * 100) / 100, lon: Math.round(x.longitude * 100) / 100, elev: x.elevation ?? 0, tz: x.timezone ?? 'auto' }));
  return all.filter((x, i) => all.findIndex((y) => y.name === x.name && y.region === x.region) === i); // the same town is sometimes listed twice, and the bigger entry comes first
}

/** Ten years of daily history, boiled down to the same weekly normals the built-in places ship with. */
export async function normalsFor(p: Spot): Promise<number[][]> {
  const y = new Date().getUTCFullYear(), r = await fetch(`${ARCHIVE}?${q({ latitude: p.lat, longitude: p.lon, start_date: `${y - 10}-01-01`, end_date: `${y - 1}-12-31`, daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max,cloud_cover_mean', timezone: p.tz ?? 'auto' })}`); if (!r.ok) throw new Error('No history for this place yet.');
  const d = ((await r.json()) as { daily: Record<string, (number | null)[]> & { time: string[] } }).daily, rows = (d.time as unknown as string[]).map((t, i) => ({ doy: Math.floor((Date.parse(t) - Date.parse(t.slice(0, 4) + '-01-01')) / 864e5), hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], mm: d.precipitation_sum[i] ?? 0, g: d.wind_gusts_10m_max?.[i] ?? 0, c: d.cloud_cover_mean?.[i] ?? 50 })).filter((x) => x.hi != null && x.lo != null) as { doy: number; hi: number; lo: number; mm: number; g: number; c: number }[];
  const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length), qt = (a: number[], k: number) => { const s = [...a].sort((x, z) => x - z); return s[Math.round((s.length - 1) * k)] ?? 0; }, r1 = (x: number) => Math.round(x * 10) / 10;
  return Array.from({ length: 53 }, (_, w) => { const n = rows.filter((x) => { const k = Math.abs(x.doy - w * 7); return Math.min(k, 365 - k) <= 14; }), wet = n.filter((x) => x.mm >= 1), hi = n.map((x) => x.hi), lo = n.map((x) => x.lo); return [avg(hi), avg(lo), qt(hi, 0.1), qt(hi, 0.9), qt(lo, 0.1), qt(lo, 0.9), wet.length / Math.max(1, n.length), avg(wet.map((x) => x.mm)), qt(wet.map((x) => x.mm), 0.9), avg(n.map((x) => x.g)), avg(n.map((x) => x.c))].map(r1).map((x, i) => (i === 6 ? Math.round((wet.length / Math.max(1, n.length)) * 100) / 100 : x)); });
}
