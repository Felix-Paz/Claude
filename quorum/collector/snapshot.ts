/**
 * Builds responses in the shape of the Open-Meteo forecast API from its public S3 bucket.
 * Used for development, and by the collector as a fallback when the API is down or a quota is spent.
 *   tsx snapshot.ts outDir
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { json, points, pool } from './lib/om';
import { PLACES } from '../src/engine/places';

/** bucket name -> API model name. GFS is stored in two halves. */
const MODELS: [string, string[]][] = [
  ['ecmwf_ifs025', ['ecmwf_ifs025']], ['ecmwf_aifs025_single', ['ecmwf_aifs025_single']], ['gfs_global', ['ncep_gfs013', 'ncep_gfs025']],
  ['ncep_aigfs025', ['ncep_aigfs025']], ['ncep_hgefs025_ensemble_mean', ['ncep_hgefs025_ensemble_mean']], ['gem_global', ['cmc_gem_gdps_15km']],
  ['ukmo_global_deterministic_10km', ['ukmo_global_deterministic_10km']], ['ecmwf_ifs', ['ecmwf_ifs']], ['icon_global', ['dwd_icon_global_native']], ['dwd_aicon_global_native', ['dwd_aicon_global_native']], ['jma_gsm', ['jma_gsm']], ['cma_grapes_global', ['cma_grapes_global']], ['meteofrance_arpege_world025', ['meteofrance_arpege_world025']],
];
/** API variable -> bucket variables; `sum` spreads totals over the step. */
const VARS: [string, string[], ('sum' | 'step')?][] = [
  ['temperature_2m', ['temperature_2m']], ['relative_humidity_2m', ['relative_humidity_2m']], ['precipitation', ['precipitation'], 'sum'],
  ['cloud_cover', ['cloud_cover']], ['wind_speed_10m', ['wind_speed_10m']], ['wind_direction_10m', ['wind_direction_10m']], ['wind_gusts_10m', ['wind_gusts_10m'], 'step'],
  ['pressure_msl', ['pressure_msl']], ['cape', ['cape']], ['uv_index', ['uv_index']], ['visibility', ['visibility']], ['freezing_level_height', ['freezing_level_height']],
  ['u', ['wind_u_component_10m']], ['v', ['wind_v_component_10m']],
];
/** Wind at 850 and 700 hPa, blended to 800 hPa: about 2000 m, the height of the upper lifts. */
const RIDGE: [string, string[], ('sum' | 'step')?][] = ['u', 'v'].flatMap((c) => [850, 700].map((h) => [`${c}${h}`, [`wind_${c}_component_${h}hPa`]] as [string, string[]]));
const HOURS = 384;

export async function snapshot(places: { id: string; lat: number; lon: number; elev: number; tz: string; ski?: unknown }[], now = Date.now()) {
  const t0 = Math.floor((now - 3 * 36e5) / 864e5) * 864e5 + 3 * 36e5; // local midnight at UTC-3
  const res = places.map((p) => ({ latitude: p.lat, longitude: p.lon, elevation: p.elev, utc_offset_seconds: -10800, timezone: p.tz, runs: {} as Record<string, number>, hourly: { time: Array.from({ length: HOURS }, (_, i) => t0 / 1000 + i * 3600) } as Record<string, (number | null)[]> }));
  const jobs = MODELS.flatMap(([api, dirs]) => dirs.map((dir) => ({ api, dir })));
  await pool(jobs, 6, async ({ api, dir }) => {
    const meta = await json<{ crs_wkt: string; valid_times: string[]; reference_time: string; variables: string[] }>(`data_run/${dir}/latest.json`);
    if (!meta || now - Date.parse(meta.reference_time) > 2 * 864e5) return console.warn('  no fresh run of', dir, meta?.reference_time ?? '');
    // The newest run, plus the last one from before local midnight so the day so far isn't blank.
    const ref = Date.parse(meta.reference_time), early = Math.floor(t0 / 432e5) * 432e5, runs = ref > t0 ? [ref, early] : [ref];
    for (const run of runs) {
    const iso = new Date(run).toISOString(), base = `data_run/${dir}/${iso.slice(0, 10).replaceAll('-', '/')}/${iso.slice(11, 13)}00Z/`;
    const mt = run === ref ? meta : await json<typeof meta>(base + 'meta.json').catch(() => null); if (!mt) continue;
    const h = mt.valid_times.map((x) => (Date.parse(x) - t0) / 36e5);
    const high = places.flatMap((p, i) => (p.ski ? [i] : []));
    await Promise.all([...VARS, ...(high.length ? RIDGE : [])].flatMap(([name, [src], kind]) => meta.variables.includes(src) ? [(async () => {
      const who = RIDGE.some((r) => r[0] === name) ? high : places.map((_, i) => i), p = await points(`${base}${src}.om`, meta, who.map((i) => places[i])).catch(() => null); if (!p) return;
      p.forEach((raw, k) => { const i = who[k];
        const y = [...Array(h.length - raw.length).fill(NaN), ...raw], o: (number | null)[] = Array(HOURS).fill(null);
        for (let k = 1; k < h.length; k++) {
          const a = h[k - 1], b = h[k];
          for (let x = Math.max(0, kind ? a + 1 : a); x <= b && x < HOURS; x++) {
            const v = kind === 'sum' ? Math.max(0, y[k]) / (b - a) : kind === 'step' ? y[k] : y[k - 1] + ((y[k] - y[k - 1]) * (x - a)) / (b - a);
            if (Number.isFinite(v)) o[x] = Math.round(v * (/^wind_(speed|gusts)/.test(name) ? 3.6 : 1) * 100) / 100;
          }
        }
        const had = res[i].hourly[`${name}_${api}`];
        res[i].hourly[`${name}_${api}`] = had ? had.map((x, j) => x ?? (j < (ref - t0) / 36e5 + 1 ? o[j] : null)) : o; res[i].runs[api] = ref / 1000;
      });
    })()] : []));
    }
  });
  for (const r of res) for (const [api] of MODELS) { // wind from components where that is all there is
    const u = r.hourly[`u_${api}`], v = r.hourly[`v_${api}`];
    if (u && v) {
      r.hourly[`wind_speed_10m_${api}`] ??= u.map((x, i) => (x == null || v[i] == null ? null : Math.round(Math.hypot(x, v[i]!) * 36) / 10));
      r.hourly[`wind_direction_10m_${api}`] ??= u.map((x, i) => (x == null || v[i] == null ? null : Math.round(((Math.atan2(-x, -v[i]!) * 180) / Math.PI + 360) % 360)));
    }
    const [a, b, c, d] = ['u850', 'v850', 'u700', 'v700'].map((k) => r.hourly[`${k}_${api}`]);
    if (a && b && c && d) r.hourly[`wind_speed_800hPa_${api}`] = a.map((x, i) => (x == null || b[i] == null || c[i] == null || d[i] == null ? null : Math.round(Math.hypot(0.69 * x + 0.31 * c[i]!, 0.69 * b[i]! + 0.31 * d[i]!) * 36) / 10));
    for (const k of ['u', 'v', 'u850', 'v850', 'u700', 'v700']) delete r.hourly[`${k}_${api}`];
  }
  return res;
}

if (process.argv[1]?.endsWith('snapshot.ts')) {
  const out = process.argv[2]; mkdirSync(out, { recursive: true });
  const r = await snapshot(PLACES);
  r.forEach((x, i) => writeFileSync(`${out}/${PLACES[i].id}.json`, JSON.stringify(x)));
  console.log(Object.keys(r[0].hourly).length, 'series', Object.entries(r[0].runs).map(([k, v]) => `${k} ${new Date(v * 1000).toISOString().slice(5, 13)}`).join(', '));
}
