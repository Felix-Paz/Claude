import type { Field, Kind, Voice } from '../engine/fuse';

/** Everything the app can hear from. `api` is the Open-Meteo model name; the rest arrive through the collector. */
export interface Source { id: string; name: string; kind: Kind; api?: string }
export const SOURCES: Source[] = [
  { id: 'ecmwf', name: 'ECMWF', kind: 'physics', api: 'ecmwf_ifs025' }, // European Centre. The European model. The usual benchmark worldwide.
  { id: 'hres', name: 'ECMWF 9 km', kind: 'physics', api: 'ecmwf_ifs' }, // European Centre. The same European model at full detail. The best single source here for hourly wind.
  { id: 'aifs', name: 'AIFS', kind: 'ai', api: 'ecmwf_aifs025_single' }, // European Centre. The European Centre’s machine-learned model.
  { id: 'gfs', name: 'GFS', kind: 'physics', api: 'gfs_global' }, // NOAA, United States. The American model behind many phone apps.
  { id: 'aigfs', name: 'AIGFS', kind: 'ai', api: 'ncep_aigfs025' }, // NOAA, United States. NOAA’s machine-learned version of GFS.
  { id: 'hgefs', name: 'HGEFS', kind: 'blend', api: 'ncep_hgefs025_ensemble_mean' }, // NOAA, United States. The average of 62 American runs, half of them machine-learned.
  { id: 'icon', name: 'ICON', kind: 'physics', api: 'icon_global' }, // DWD, Germany. The German model. The best single source for hourly temperature.
  { id: 'aicon', name: 'AICON', kind: 'ai', api: 'dwd_aicon_global_native' }, // DWD, Germany. Germany’s machine-learned model. The best single source for tomorrow’s high.
  { id: 'gem', name: 'GEM', kind: 'physics', api: 'gem_global' }, // ECCC, Canada. The Canadian model. Reliable on overnight lows here.
  { id: 'ukmo', name: 'UKMO', kind: 'physics', api: 'ukmo_global_deterministic_10km' }, // Met Office, United Kingdom. The British model, seven days ahead.
  { id: 'arpege', name: 'ARPEGE', kind: 'physics', api: 'meteofrance_arpege_world025' }, // Météo-France. The French model, four days ahead.
  { id: 'jma', name: 'GSM', kind: 'physics', api: 'jma_gsm' }, // JMA, Japan. The Japanese model.
  { id: 'cma', name: 'GRAPES', kind: 'physics', api: 'cma_grapes_global' }, // CMA, China. The Chinese model.
  { id: 'ecmwf-ens', name: 'ECMWF ensemble', kind: 'ensemble', api: 'ecmwf_ifs025_ensemble' }, // European Centre. 51 runs with slightly different starting points. Good at chances.
  { id: 'gefs', name: 'GEFS', kind: 'ensemble', api: 'ncep_gefs_seamless' }, // NOAA, United States. 31 American runs.
  { id: 'geps', name: 'GEPS', kind: 'ensemble', api: 'gem_global_ensemble' }, // ECCC, Canada. 21 Canadian runs.
  { id: 'icon-eps', name: 'ICON-EPS', kind: 'ensemble', api: 'icon_seamless_eps' }, // DWD, Germany. 40 German runs.
  { id: 'wn2', name: 'WeatherNext 2', kind: 'ensemble', api: 'google_weathernext2_ensemble' }, // Google DeepMind. 64 machine-learned runs from Google.
  { id: 'aifs-ens', name: 'AIFS ensemble', kind: 'ensemble', api: 'ecmwf_aifs025_ensemble' }, // European Centre. 51 machine-learned runs.
  { id: 'aigefs', name: 'AIGEFS', kind: 'ensemble', api: 'ncep_aigefs025' }, // NOAA, United States. 31 machine-learned American runs.
  { id: 'mogreps', name: 'Met Office ensemble', kind: 'ensemble', api: 'ukmo_global_ensemble_20km' }, // Met Office, United Kingdom. 18 British runs, nine days ahead.
  { id: 'smn', name: 'SMN WRF', kind: 'local' }, // Servicio Meteorológico Nacional, Argentina. Argentina’s own 4 km model. The only one that sees the hills and the river breeze.
  { id: 'metno', name: 'Yr', kind: 'blend' }, // MET Norway. The Norwegian service behind yr.no.
  { id: 'pirate', name: 'Pirate Weather', kind: 'blend' }, // Pirate Weather. An open rebuild of Dark Sky.
  { id: 'vc', name: 'Visual Crossing', kind: 'blend' }, // Visual Crossing. A commercial blend with station data.
  { id: 'wapi', name: 'WeatherAPI', kind: 'blend' }, // WeatherAPI.com. A commercial blend, three days ahead.
  { id: 'tio', name: 'Tomorrow.io', kind: 'blend' }, // Tomorrow.io. A commercial service with its own satellites.
  { id: 'wbit', name: 'Weatherbit', kind: 'blend' }, // Weatherbit. A commercial blend, daily values.
  { id: 'owm', name: 'OpenWeather', kind: 'blend' }, // OpenWeather. The default in thousands of apps.
];

export interface OmResponse { latitude: number; longitude: number; elevation: number; utc_offset_seconds: number; timezone: string; hourly: Record<string, (number | null)[]>; runs?: Record<string, number> }
export const OM_FIELDS: Record<string, Field> = {
  temperature_2m: 't', relative_humidity_2m: 'rh', precipitation: 'p', wind_speed_10m: 'w', wind_gusts_10m: 'g', wind_direction_10m: 'wd', cloud_cover: 'c',
  uv_index: 'uv', visibility: 'vis', freezing_level_height: 'fz', cape: 'cape', wind_speed_800hPa: 'ridge',
};
export function voicesFromOpenMeteo(r: OmResponse): Voice[] {
  return SOURCES.filter((s) => s.api).flatMap((s) => {
    const v: Voice['v'] = {};
    for (const [k, f] of Object.entries(OM_FIELDS)) { const row = r.hourly[`${k}_${s.api}`]; if (row?.some((x) => x != null)) v[f] = row; }
    return v.t || v.p ? [{ id: s.id, name: s.name, kind: s.kind, made: r.runs?.[s.api!], v }] : [];
  });
}
