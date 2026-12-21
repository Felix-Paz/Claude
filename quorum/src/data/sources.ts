import type { Field, Kind, Voice } from '../engine/fuse';

/** Everything the app can hear from. `api` is the Open-Meteo model name; the rest arrive through the collector. */
export interface Source { id: string; name: string; who: string; kind: Kind; api?: string; note: string; /** who and note, in Spanish */ es: [string, string] }
export const SOURCES: Source[] = [
  { id: 'ecmwf', name: 'ECMWF', who: 'European Centre', kind: 'physics', api: 'ecmwf_ifs025', note: 'The European model. The usual benchmark worldwide.', es: ['Centro Europeo', 'El modelo europeo. La referencia habitual en todo el mundo.'] },
  { id: 'hres', name: 'ECMWF 9 km', who: 'European Centre', kind: 'physics', api: 'ecmwf_ifs', note: 'The same European model at full detail. The best single source here for hourly wind.', es: ['Centro Europeo', 'El mismo modelo europeo con todo el detalle. La mejor fuente individual acá para el viento por hora.'] },
  { id: 'aifs', name: 'AIFS', who: 'European Centre', kind: 'ai', api: 'ecmwf_aifs025_single', note: 'The European Centre’s machine-learned model.', es: ['Centro Europeo', 'El modelo del Centro Europeo basado en aprendizaje automático.'] },
  { id: 'gfs', name: 'GFS', who: 'NOAA, United States', kind: 'physics', api: 'gfs_global', note: 'The American model behind many phone apps.', es: ['NOAA, Estados Unidos', 'El modelo estadounidense que usan muchas apps.'] },
  { id: 'aigfs', name: 'AIGFS', who: 'NOAA, United States', kind: 'ai', api: 'ncep_aigfs025', note: 'NOAA’s machine-learned version of GFS.', es: ['NOAA, Estados Unidos', 'La versión de GFS basada en aprendizaje automático.'] },
  { id: 'hgefs', name: 'HGEFS', who: 'NOAA, United States', kind: 'blend', api: 'ncep_hgefs025_ensemble_mean', note: 'The average of 62 American runs, half of them machine-learned.', es: ['NOAA, Estados Unidos', 'El promedio de 62 corridas estadounidenses, la mitad de aprendizaje automático.'] },
  { id: 'icon', name: 'ICON', who: 'DWD, Germany', kind: 'physics', api: 'icon_global', note: 'The German model. The best single source for hourly temperature.', es: ['DWD, Alemania', 'El modelo alemán. La mejor fuente individual para la temperatura por hora.'] },
  { id: 'aicon', name: 'AICON', who: 'DWD, Germany', kind: 'ai', api: 'dwd_aicon_global_native', note: 'Germany’s machine-learned model. The best single source for tomorrow’s high.', es: ['DWD, Alemania', 'El modelo alemán de aprendizaje automático. La mejor fuente individual para la máxima de mañana.'] },
  { id: 'gem', name: 'GEM', who: 'ECCC, Canada', kind: 'physics', api: 'gem_global', note: 'The Canadian model. Reliable on overnight lows here.', es: ['ECCC, Canadá', 'El modelo canadiense. Confiable acá para las mínimas.'] },
  { id: 'ukmo', name: 'UKMO', who: 'Met Office, United Kingdom', kind: 'physics', api: 'ukmo_global_deterministic_10km', note: 'The British model, seven days ahead.', es: ['Met Office, Reino Unido', 'El modelo británico, hasta siete días.'] },
  { id: 'arpege', name: 'ARPEGE', who: 'Météo-France', kind: 'physics', api: 'meteofrance_arpege_world025', note: 'The French model, four days ahead.', es: ['Météo-France', 'El modelo francés, hasta cuatro días.'] },
  { id: 'jma', name: 'GSM', who: 'JMA, Japan', kind: 'physics', api: 'jma_gsm', note: 'The Japanese model.', es: ['JMA, Japón', 'El modelo japonés.'] },
  { id: 'cma', name: 'GRAPES', who: 'CMA, China', kind: 'physics', api: 'cma_grapes_global', note: 'The Chinese model.', es: ['CMA, China', 'El modelo chino.'] },
  { id: 'ecmwf-ens', name: 'ECMWF ensemble', who: 'European Centre', kind: 'ensemble', api: 'ecmwf_ifs025_ensemble', note: '51 runs with slightly different starting points. Good at chances.', es: ['Centro Europeo', '51 corridas que arrancan de puntos apenas distintos. Buena para las probabilidades.'] },
  { id: 'gefs', name: 'GEFS', who: 'NOAA, United States', kind: 'ensemble', api: 'ncep_gefs_seamless', note: '31 American runs.', es: ['NOAA, Estados Unidos', '31 corridas estadounidenses.'] },
  { id: 'geps', name: 'GEPS', who: 'ECCC, Canada', kind: 'ensemble', api: 'gem_global_ensemble', note: '21 Canadian runs.', es: ['ECCC, Canadá', '21 corridas canadienses.'] },
  { id: 'icon-eps', name: 'ICON-EPS', who: 'DWD, Germany', kind: 'ensemble', api: 'icon_seamless_eps', note: '40 German runs.', es: ['DWD, Alemania', '40 corridas alemanas.'] },
  { id: 'wn2', name: 'WeatherNext 2', who: 'Google DeepMind', kind: 'ensemble', api: 'google_weathernext2_ensemble', note: '64 machine-learned runs from Google.', es: ['Google DeepMind', '64 corridas de aprendizaje automático de Google.'] },
  { id: 'smn', name: 'SMN WRF', who: 'Servicio Meteorológico Nacional, Argentina', kind: 'local', note: 'Argentina’s own 4 km model. The only one that sees the hills and the river breeze.', es: ['Servicio Meteorológico Nacional, Argentina', 'El modelo argentino de 4 km. El único que ve los cerros y la brisa del río.'] },
  { id: 'metno', name: 'Yr', who: 'MET Norway', kind: 'blend', note: 'The Norwegian service behind yr.no.', es: ['MET Norway', 'El servicio noruego detrás de yr.no.'] },
  { id: 'pirate', name: 'Pirate Weather', who: 'Pirate Weather', kind: 'blend', note: 'An open rebuild of Dark Sky.', es: ['Pirate Weather', 'Una reconstrucción abierta de Dark Sky.'] },
  { id: 'vc', name: 'Visual Crossing', who: 'Visual Crossing', kind: 'blend', note: 'A commercial blend with station data.', es: ['Visual Crossing', 'Una mezcla comercial con datos de estaciones.'] },
  { id: 'wapi', name: 'WeatherAPI', who: 'WeatherAPI.com', kind: 'blend', note: 'A commercial blend, three days ahead.', es: ['WeatherAPI.com', 'Una mezcla comercial, hasta tres días.'] },
  { id: 'tio', name: 'Tomorrow.io', who: 'Tomorrow.io', kind: 'blend', note: 'A commercial service with its own satellites.', es: ['Tomorrow.io', 'Un servicio comercial con satélites propios.'] },
  { id: 'wbit', name: 'Weatherbit', who: 'Weatherbit', kind: 'blend', note: 'A commercial blend, daily values.', es: ['Weatherbit', 'Una mezcla comercial, valores diarios.'] },
  { id: 'owm', name: 'OpenWeather', who: 'OpenWeather', kind: 'blend', note: 'The default in thousands of apps.', es: ['OpenWeather', 'La que viene por defecto en miles de apps.'] },
];
export const source = (id: string) => SOURCES.find((s) => s.id === id);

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
