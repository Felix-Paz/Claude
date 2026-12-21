/** What really happened: airport reports for hours, reanalysis for how much rain fell. */
import { OmDataType } from '@openmeteo/file-reader';
import type { Report } from '../src/engine/fuse';
import { gridFrom, json, open, points, type Pt } from './lib/om';

/** One hour at one airport, keyed by hours since 1970. */
export interface Seen { t: number | null; w: number | null; g: number | null; wet: 0 | 1; storm?: 1; at: number }
export type Log = Record<string, Record<string, Seen>>;
interface Metar { icaoId: string; obsTime: number; temp?: number | null; wspd?: number | null; wgst?: number | null; wxString?: string | null }

/** Rain falling at the airport now. "VC" is in the vicinity and "RE" is recent: neither is rain here. */
export const isWet = (wx?: string | null) => (wx ?? '').split(/\s+/).some((x) => x && !/^(VC|RE)/.test(x) && /(RA|DZ|SN|SG|GR|GS|PL|SH|UP)/.test(x));
const isStorm = (wx?: string | null) => (wx ?? '').split(/\s+/).some((x) => /TS/.test(x) && !/^(VC|RE)/.test(x));
export async function reports(ids: string[], hours: number, get: typeof fetch = fetch): Promise<Metar[]> {
  const r = await get(`https://aviationweather.gov/api/data/metar?ids=${ids.join(',')}&format=json&hours=${hours}`, { headers: { 'User-Agent': 'quorum-weather/1.0' }, signal: AbortSignal.timeout(20000) });
  if (r.status === 204) return []; if (!r.ok) throw new Error(`Airport reports: HTTP ${r.status}`); return r.json();
}
export function note(log: Log, list: Metar[]) {
  for (const m of [...list].sort((a, b) => a.obsTime - b.obsTime)) {
    const h = String(Math.round(m.obsTime / 3600)), day = (log[m.icaoId] ??= {}), had = day[h], num = (x: number | null | undefined, k = 1) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * k * 10) / 10 : null), g = num(m.wgst, 1.852);
    const wet = isWet(m.wxString) || isStorm(m.wxString) ? 1 : 0;
    day[h] = { t: had?.t ?? num(m.temp), w: had?.w ?? num(m.wspd, 1.852), g: g == null ? had?.g ?? null : Math.max(g, had?.g ?? 0), wet: (had?.wet || wet ? 1 : 0) as 0 | 1, ...((had?.storm || isStorm(m.wxString)) && { storm: 1 as const }), at: m.obsTime };
  }
}
export function forget(log: Log, before: number) { for (const s of Object.values(log)) for (const h of Object.keys(s)) if (+h < before) delete s[h]; }
export function lastReport(log: Log, id: string, st: { elev: number; name: string }, now: number): Report | null {
  const hs = Object.keys(log[id] ?? {}).map(Number).sort((a, b) => b - a), s = hs.length ? log[id][hs[0]] : null; if (!s || now - s.at > 5400) return null;
  return { at: s.at, t: s.t, w: s.w, g: s.g, wet: !!s.wet, storm: !!s.storm, elev: st.elev, name: st.name };
}
/** Wet hours in a local day, or null when the airport was silent for too much of it. */
export function wetHours(log: Log, id: string, h0: number): number | null { let seen = 0, wet = 0; for (let i = 0; i < 24; i++) { const s = log[id]?.[h0 + i]; if (s) { seen++; wet += s.wet; } } return seen < 18 ? null : wet; }
export function extremes(log: Log, id: string, h0: number): { hi: number | null; lo: number | null } { const t = Array.from({ length: 24 }, (_, i) => log[id]?.[h0 + i]?.t).filter((x): x is number => x != null); return t.length >= 20 ? { hi: Math.max(...t), lo: Math.min(...t) } : { hi: null, lo: null }; }

const CHUNK = 504, LAND: Record<string, Pt> = { SAWE: { lat: -53.75, lon: -68 }, SULS: { lat: -34.75, lon: -55 } };
/** Hourly reanalysis since a given hour. Arrives about five days late. Rain in hour h fell in the hour before it. */
export async function reanalysis(name: string, pts: (Pt & { id: string })[], from: number, to: number): Promise<Record<string, Map<number, number>>> {
  const meta = (await json<{ crs_wkt: string }>('data/copernicus_era5/static/meta.json'))!, out = Object.fromEntries(pts.map((p) => [p.id, new Map<number, number>()]));
  for (let n = Math.floor(from / CHUNK); n <= Math.floor(to / CHUNK); n++) {
    const r = await open(`data/copernicus_era5/${name}/chunk_${n}.om`); if (!r) continue; const [ny, nx, nt] = r.getDimensions(), g = gridFrom(meta, ny, nx)!;
    await Promise.all(pts.map(async (q) => { const p = LAND[q.id] ?? q, y = Math.round((p.lat - g.latMin) / g.dLat), x = Math.round((p.lon - g.lonMin) / g.dLon) % nx, a = (await r.read({ type: OmDataType.FloatArray, ranges: [{ start: y, end: y + 1 }, { start: x, end: x + 1 }, { start: 0, end: nt }] } as never)) as unknown as Float32Array; a.forEach((v, i) => { const h = n * CHUNK + i; if (h >= from && h <= to && Number.isFinite(v)) out[q.id].set(h, v); }); }));
  }
  return out;
}
/** The observer decides whether it rained. The reanalysis, which sometimes invents storms that missed, only decides how much. */
export const fallen = (wet: number, era: number) => (wet ? Math.max(era, 0.15 * wet) : 0);

/** Fills days the reanalysis has not reached yet with the first hours of each day's European run. Temperature in °C, rain in mm, wind in km/h. */
export async function recent(p: Pt & { elev: number }, from: number, to: number) {
  const out = new Map<number, { t: number; mm: number; w: number }>();
  for (let d = Math.floor(from / 24); d <= Math.floor(to / 24); d++) {
    const base = `data_run/ecmwf_ifs/${new Date(d * 864e5).toISOString().slice(0, 10).replaceAll('-', '/')}/0000Z/`, meta = await json<{ crs_wkt: string; valid_times: string[] }>(base + 'meta.json').catch(() => null); if (!meta) continue;
    const [T, P, G] = await Promise.all(['temperature_2m', 'precipitation', 'wind_gusts_10m'].map((v) => points(`${base}${v}.om`, meta, [p]).catch(() => null))); if (!T || !P) continue; const n = meta.valid_times.length, at = (a: Float32Array, i: number) => a[i - (n - a.length)];
    for (let i = 0; i < 24; i++) { const h = Date.parse(meta.valid_times[i]) / 36e5; if (h >= from && h < to) out.set(h, { t: at(T[0], i), mm: Math.max(0, at(P[0], i) || 0), w: (G ? at(G[0], i) || 0 : 0) * 3.6 * 0.8 }); }
  }
  return out;
}
