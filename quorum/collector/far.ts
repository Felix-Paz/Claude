/**
 * Weeks and months ahead, from the European Centre's long-range runs in Open-Meteo's public bucket:
 * EC46 (six weeks, new every day) and SEAS5 (seven months, new on the 5th). Both come as departures
 * from the model's own normal, so its habits cancel out. No quota is spent.
 */
import type { LongRange, Tilt } from '../src/engine/outlook';
import { json, points, type Pt } from './lib/om';

interface Meta { reference_time: string; valid_times: string[]; variables: string[]; crs_wkt: string }
const root = (model: string, iso: string) => `data_run/${model}/${iso.slice(0, 10).replaceAll('-', '/')}/${iso.slice(11, 13)}00Z/`;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), r2 = (x: number) => Math.round(x * 100) / 100;

async function grab(model: string, vars: string[], pts: Pt[]) {
  const meta = await json<Meta>(`data_run/${model}/latest.json`); if (!meta) throw new Error(`${model} is not there`);
  const got = await Promise.all(vars.map((v) => (meta.variables.includes(v) ? points(`${root(model, meta.reference_time)}${v}.om`, meta, pts) : null)));
  return { meta, v: Object.fromEntries(vars.map((k, i) => [k, got[i]])) as Record<string, Float32Array[] | null> };
}
/** Share above or below normal. Months that normally see almost nothing say nothing. */
const ratio = (mean: number | undefined, anom: number | undefined, floor: number) => { if (mean == null || anom == null || !Number.isFinite(mean + anom)) return undefined; const usual = mean - anom; return usual < floor ? undefined : r2(clamp(anom / usual, -0.8, 1.5)); };

function tilts(g: Awaited<ReturnType<typeof grab>>, i: number): Tilt[] {
  const at = (k: string, j: number) => { const x = g.v[k]?.[i]?.[j]; return x != null && Number.isFinite(x) ? x : undefined; };
  return g.meta.valid_times.flatMap((from, j) => {
    const t = at('temperature_2m_anomaly', j); if (t == null) return [];
    const pt = at('temperature_2m_anomaly_gt0', j) ?? at('surface_temperature_anomaly_gt0', j), pr = at('precipitation_anomaly_gt0', j), s = ratio(at('snowfall_water_equivalent_mean', j), at('snowfall_water_equivalent_anomaly', j), 15);
    return [{ from: from.slice(0, 10), t: r2(t), r: ratio(at('precipitation_mean', j), at('precipitation_anomaly', j), 1) ?? 0, ...(pt != null && { pt: r2(pt / 100) }), ...(pr != null && { pr: r2(pr / 100) }), ...(s != null && { s }) }];
  });
}
const COMMON = ['temperature_2m_anomaly', 'precipitation_mean', 'precipitation_anomaly', 'snowfall_water_equivalent_mean', 'snowfall_water_equivalent_anomaly'];
export async function farAhead(places: (Pt & { id: string })[]): Promise<Record<string, LongRange>> {
  const [w, m] = await Promise.all([grab('ecmwf_ec46_weekly', [...COMMON, 'temperature_2m_anomaly_gt0', 'precipitation_anomaly_gt0'], places), grab('ecmwf_seas5_monthly', COMMON, places)]), made = Math.floor(Date.now() / 1000);
  return Object.fromEntries(places.map((p, i) => [p.id, { made, weekly: tilts(w, i), monthly: tilts(m, i) }]));
}

/**
 * How warm the central Pacific is this month, on the scale the climate file uses. That file measures it from
 * reanalysis; the seasonal model runs warmer against its own normal, by a factor found from three months of overlap.
 */
export const PACIFIC = 0.6;
export async function pacific(month?: string): Promise<[string, number] | null> {
  const pts: Pt[] = []; for (let lat = -4.5; lat <= 4.5; lat += 1.5) for (let lon = -168; lon <= -122; lon += 4) pts.push({ lat, lon });
  const meta = month ? await json<Meta>(`${root('ecmwf_seas5_monthly', `${month}-01T00`)}meta.json`) : await json<Meta>('data_run/ecmwf_seas5_monthly/latest.json'); if (!meta) return null;
  const a = await points(`${root('ecmwf_seas5_monthly', meta.reference_time)}sea_surface_temperature_anomaly.om`, meta, pts); if (!a) return null;
  return [meta.reference_time.slice(0, 7), r2((a.reduce((s, x) => s + x[0], 0) / a.length) * PACIFIC)];
}
