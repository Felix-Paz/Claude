/**
 * The weather services that need a server to ask them, each boiled down to the same thing: hourly rows on one clock,
 * in degrees, millimetres and km/h. Everything they get wrong about units, clocks or missing hours is dealt with here.
 */
import type { Field, Voice } from '../src/engine/fuse';
import { SOURCES } from '../src/data/sources';
import type { Feed } from './quota';

export interface Point { id: string; lat: number; lon: number; elev: number }
export interface Clock { /** first hour, unix seconds */ start: number; hours: number }
export class Refused extends Error { constructor(message: string, readonly status: number) { super(message); } }
type Row = (number | null)[];
type Get = (url: string, init?: RequestInit) => Promise<Response>;
export interface Service extends Feed { /** name of the secret that holds its key; none means it is open */ key?: string; ask(p: Point, c: Clock, key: string, get: Get): Promise<Voice> }

const HOUR = 3600, num = (x: unknown): number | null => { const n = typeof x === 'string' && x.trim() ? Number(x) : x; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
async function read(get: Get, url: string, init?: RequestInit): Promise<any> {
  const r = await get(url, { ...init, signal: AbortSignal.timeout(20000) }); if (r.ok) return r.json();
  throw new Refused(`HTTP ${r.status} ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 100)}`, r.status);
}

/** Collects loose readings and lays them on the hourly clock. */
export class Sheet {
  private pts: Partial<Record<Field, [number, number][]>> = {}; private sums: [number, number, number][] = []; private odds: [number, number, number][] = [];
  days: NonNullable<Voice['days']> = {};
  constructor(private c: Clock) {}
  /** A value at a moment. */
  at(f: Field, t: number, v: number | null) { if (v != null) (this.pts[f] ??= []).push([t, v]); return this; }
  /** Rain that falls between two moments, and the chance of any. */
  rain(from: number, to: number, mm: number | null, pop?: number | null) { if (mm != null && mm >= 0) this.sums.push([from, to, mm]); if (pop != null) this.odds.push([from, to, Math.min(1, Math.max(0, pop))]); return this; }
  day(date: string, d: { hi?: number | null; lo?: number | null; mm?: number | null; pop?: number | null }) { this.days[date] = Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)) as never; return this; }
  voice(id: string, made?: number): Voice {
    const { start, hours } = this.c, v: Voice['v'] = {}, ix = (t: number) => (t - start) / HOUR;
    for (const [f, ps] of Object.entries(this.pts) as [Field, [number, number][]][]) {
      const row: Row = Array(hours).fill(null), a = ps.sort((x, y) => x[0] - y[0]);
      for (let k = 0; k < a.length; k++) {
        const i = ix(a[k][0]), j = k + 1 < a.length ? ix(a[k + 1][0]) : i; if (Number.isInteger(i) && i >= 0 && i < hours) row[i] = a[k][1];
        if (j - i > 1 && j - i <= 6.01) for (let h = Math.max(0, Math.ceil(i)); h < Math.min(hours, j); h++) { const q = (h - i) / (j - i); if (f === 'wd') { const d = ((a[k + 1][1] - a[k][1] + 540) % 360) - 180; row[h] = (a[k][1] + d * q + 360) % 360; } else row[h] = a[k][1] + (a[k + 1][1] - a[k][1]) * q; }
      }
      if (row.some((x) => x != null)) v[f] = row.map((x) => (x == null ? null : Math.round(x * 100) / 100));
    }
    // Rain in hour h is what fell in the hour before it, the way the models report it.
    const spread = (list: [number, number, number][], share: (v: number, n: number) => number) => { const row: Row = Array(hours).fill(null); for (const [a, b, x] of list.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))) { const n = Math.max(1, Math.round((b - a) / HOUR)); for (let h = Math.round(ix(a)) + 1; h <= Math.round(ix(b)); h++) if (h >= 0 && h < hours) row[h] = Math.round(share(x, n) * 1000) / 1000; } return row; };
    if (this.sums.length) v.p = spread(this.sums, (x, n) => x / n);
    if (this.odds.length) v.pop = spread(this.odds, (x, n) => 1 - (1 - Math.min(0.99, x)) ** (1 / (1 + (n - 1) * 0.35))); // wet hours cluster, so six hours at 60% is not six coin flips
    const s = SOURCES.find((q) => q.id === id)!; return { id, name: s.name, kind: s.kind, made: made ?? Math.floor(Date.now() / 1000), v, ...(Object.keys(this.days).length && { days: this.days }) };
  }
}
const u = (s: string) => Math.floor(Date.parse(s) / 1000), at4 = (p: Point) => [p.lat.toFixed(4), p.lon.toFixed(4)];
/** MET Norway asks every program to say what it is. Nothing here identifies a person. */
export const AGENT = 'quorum-weather/1.0 (personal, non-commercial)';

const metno: Service = {
  id: 'metno', limits: [{ per: 'hour', n: 60 }, { per: 'day', n: 600 }], cycle: 3, cost: 1,
  async ask(p, c, _, get) {
    const [lat, lon] = at4(p), j = await read(get, `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}&altitude=${Math.round(p.elev)}`, { headers: { 'User-Agent': AGENT } }), s = new Sheet(c);
    for (const x of j.properties.timeseries) {
      const t = u(x.time), i = x.data.instant.details; s.at('t', t, num(i.air_temperature)).at('rh', t, num(i.relative_humidity)).at('w', t, i.wind_speed == null ? null : i.wind_speed * 3.6).at('g', t, i.wind_speed_of_gust == null ? null : i.wind_speed_of_gust * 3.6).at('wd', t, num(i.wind_from_direction)).at('c', t, num(i.cloud_area_fraction)).at('uv', t, num(i.ultraviolet_index_clear_sky));
      const one = x.data.next_1_hours?.details, six = x.data.next_6_hours?.details; if (one) s.rain(t, t + HOUR, num(one.precipitation_amount), one.probability_of_precipitation == null ? null : one.probability_of_precipitation / 100); else if (six && new Date(t * 1000).getUTCHours() % 6 === 0) s.rain(t, t + 6 * HOUR, num(six.precipitation_amount), six.probability_of_precipitation == null ? null : six.probability_of_precipitation / 100);
    }
    return s.voice('metno', u(j.properties.meta.updated_at));
  },
};
const pirate: Service = {
  id: 'pirate', key: 'PIRATE_WEATHER_KEY', limits: [{ per: 'month', n: 10000 }], cycle: 3, cost: 1,
  async ask(p, c, key, get) {
    const j = await read(get, `https://api.pirateweather.net/forecast/${key}/${at4(p).join(',')}?units=ca&extend=hourly&version=2&exclude=minutely,alerts`), s = new Sheet(c);
    for (const h of j.hourly.data) s.at('t', h.time, num(h.temperature)).at('rh', h.time, h.humidity == null ? null : h.humidity * 100).at('w', h.time, num(h.windSpeed)).at('g', h.time, num(h.windGust)).at('wd', h.time, num(h.windBearing)).at('c', h.time, h.cloudCover == null ? null : h.cloudCover * 100).at('uv', h.time, num(h.uvIndex)).at('vis', h.time, h.visibility == null ? null : h.visibility * 1000).rain(h.time, h.time + HOUR, num(h.precipIntensity), num(h.precipProbability));
    return s.voice('pirate');
  },
};
const vc: Service = {
  id: 'vc', key: 'VISUAL_CROSSING_KEY', limits: [{ per: 'day', n: 1000 }], cycle: 4, cost: 1,
  async ask(p, c, key, get) {
    const j = await read(get, `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${at4(p).join(',')}?unitGroup=metric&include=days,hours&options=nonulls&contentType=json&key=${key}`), s = new Sheet(c);
    for (const d of j.days) for (const h of d.hours ?? []) if (h.source !== 'obs') { const t = h.datetimeEpoch; s.at('t', t, num(h.temp)).at('rh', t, num(h.humidity)).at('w', t, num(h.windspeed)).at('g', t, num(h.windgust)).at('wd', t, num(h.winddir)).at('c', t, num(h.cloudcover)).at('uv', t, num(h.uvindex)).at('vis', t, h.visibility == null ? null : h.visibility * 1000).rain(t, t + HOUR, num(h.precip) ?? 0, h.precipprob == null ? null : h.precipprob / 100); }
    return s.voice('vc');
  },
};
const wapi: Service = {
  id: 'wapi', key: 'WEATHERAPI_KEY', limits: [{ per: 'month', n: 100000 }], cycle: 3, cost: 1,
  async ask(p, c, key, get) {
    const j = await read(get, `https://api.weatherapi.com/v1/forecast.json?key=${key}&q=${at4(p).join(',')}&days=3&aqi=no&alerts=no`), s = new Sheet(c);
    for (const d of j.forecast.forecastday) for (const h of d.hour) { const t = h.time_epoch; s.at('t', t, num(h.temp_c)).at('rh', t, num(h.humidity)).at('w', t, num(h.wind_kph)).at('g', t, num(h.gust_kph)).at('wd', t, num(h.wind_degree)).at('c', t, num(h.cloud)).at('uv', t, num(h.uv)).at('vis', t, h.vis_km == null ? null : h.vis_km * 1000).rain(t, t + HOUR, num(h.precip_mm), Math.max(num(h.chance_of_rain) ?? 0, num(h.chance_of_snow) ?? 0) / 100); }
    return s.voice('wapi');
  },
};
const tio: Service = {
  id: 'tio', key: 'TOMORROW_KEY', limits: [{ per: 'hour', n: 25 }, { per: 'day', n: 500 }], cycle: 3, cost: 1,
  async ask(p, c, key, get) {
    const j = await read(get, `https://api.tomorrow.io/v4/weather/forecast?location=${at4(p).join(',')}&timesteps=1h&units=metric&apikey=${key}`), s = new Sheet(c);
    for (const h of j.timelines.hourly) { const t = u(h.time), x = h.values, wet = ['rainAccumulation', 'snowAccumulationLwe', 'sleetAccumulationLwe'].reduce((a, k) => a + (num(x[k]) ?? 0), 0); s.at('t', t, num(x.temperature)).at('rh', t, num(x.humidity)).at('w', t, x.windSpeed == null ? null : x.windSpeed * 3.6).at('g', t, x.windGust == null ? null : x.windGust * 3.6).at('wd', t, num(x.windDirection)).at('c', t, num(x.cloudCover)).at('uv', t, num(x.uvIndex)).at('vis', t, x.visibility == null ? null : x.visibility * 1000).rain(t, t + HOUR, wet, x.precipitationProbability == null ? null : x.precipitationProbability / 100); }
    return s.voice('tio');
  },
};
const wbit: Service = {
  id: 'wbit', key: 'WEATHERBIT_KEY', limits: [{ per: 'day', n: 50 }], cycle: 8, cost: 1,
  async ask(p, c, key, get) {
    const [lat, lon] = at4(p), j = await read(get, `https://api.weatherbit.io/v2.0/forecast/daily?lat=${lat}&lon=${lon}&days=7&units=M&key=${key}`), s = new Sheet(c);
    for (const d of j.data) s.day(d.valid_date, { hi: num(d.high_temp ?? d.max_temp), lo: num(d.low_temp ?? d.min_temp), mm: num(d.precip), pop: d.pop == null ? null : d.pop / 100 });
    return s.voice('wbit');
  },
};
const owm: Service = {
  id: 'owm', key: 'OPENWEATHER_KEY', limits: [{ per: 'hour', n: 1000 }, { per: 'month', n: 1000000 }], cycle: 3, cost: 1,
  async ask(p, c, key, get) {
    const [lat, lon] = at4(p), j = await read(get, `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&units=metric&appid=${key}`), s = new Sheet(c);
    for (const x of j.list) s.at('t', x.dt, num(x.main.temp)).at('rh', x.dt, num(x.main.humidity)).at('w', x.dt, x.wind?.speed == null ? null : x.wind.speed * 3.6).at('g', x.dt, x.wind?.gust == null ? null : x.wind.gust * 3.6).at('wd', x.dt, num(x.wind?.deg)).at('c', x.dt, num(x.clouds?.all)).at('vis', x.dt, num(x.visibility)).rain(x.dt - 3 * HOUR, x.dt, (num(x.rain?.['3h']) ?? 0) + (num(x.snow?.['3h']) ?? 0), num(x.pop));
    return s.voice('owm');
  },
};
export const SERVICES: Service[] = [metno, pirate, vc, wapi, tio, wbit, owm];
/** Services that can be asked right now: the open ones, and those whose key is set. */
export const ready = (env: Record<string, string | undefined>) => SERVICES.filter((s) => !s.key || env[s.key]?.trim());
