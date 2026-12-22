import { describe, expect, it } from 'vitest';
import { SERVICES, Refused, Sheet, ready } from '../collector/feeds';
import { answer, budget, newLedger, plan, refuse, spend, type Feed } from '../collector/quota';
import { extremes, fallen, lastReport, note, wetHours, type Log } from '../collector/observe';
import { isWet } from '../src/data/metar';
import { ensembles, family, gather } from '../collector/ensembles';
import { judge, type Issue, type Sheet as Marks } from '../collector/judge';
import { SkillBook } from '../src/engine/skill';
import { SOURCES } from '../src/data/sources';

const start = Date.UTC(2026, 11, 21, 3) / 1000, clock = { start, hours: 96 }, at = { id: 'benavidez', lat: -34.41, lon: -58.69, elev: 4 }, H = 3600, iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 19) + 'Z';
const hours = (n: number, f: (t: number, i: number) => unknown) => Array.from({ length: n }, (_, i) => f(start + i * H, i));
/** What each service sends, cut down to the fields that are read. Rain: 2 mm between the 5th and 6th hour, 80 %. */
const BODY: Record<string, unknown> = {
  metno: { properties: { meta: { updated_at: iso(start) }, timeseries: hours(60, (t, i) => ({ time: iso(t), data: { instant: { details: { air_temperature: 20 + i / 10, relative_humidity: 70, wind_speed: 5, wind_speed_of_gust: 9, wind_from_direction: 180, cloud_area_fraction: 40 } }, ...(i < 48 ? { next_1_hours: { details: { precipitation_amount: i === 5 ? 2 : 0, probability_of_precipitation: i === 5 ? 80 : 5 } } } : {}) } })) } },
  pirate: { hourly: { data: hours(60, (time, i) => ({ time, temperature: 20 + i / 10, humidity: 0.7, windSpeed: 18, windGust: 32.4, windBearing: 180, cloudCover: 0.4, precipIntensity: i === 5 ? 2 : 0, precipProbability: i === 5 ? 0.8 : 0.05, visibility: 10 })) } },
  vc: { days: [0, 1, 2].map((d) => ({ hours: Array.from({ length: 24 }, (_, h) => ({ datetimeEpoch: start + (d * 24 + h) * H, temp: 20 + (d * 24 + h) / 10, humidity: 70, windspeed: 18, windgust: 32.4, winddir: 180, cloudcover: 40, precip: d * 24 + h === 5 ? 2 : 0, precipprob: d * 24 + h === 5 ? 80 : 5, source: 'fcst' })) })) },
  wapi: { forecast: { forecastday: [0, 1, 2].map((d) => ({ hour: Array.from({ length: 24 }, (_, h) => ({ time_epoch: start + (d * 24 + h) * H, temp_c: 20 + (d * 24 + h) / 10, humidity: 70, wind_kph: 18, gust_kph: 32.4, wind_degree: 180, cloud: 40, precip_mm: d * 24 + h === 5 ? 2 : 0, chance_of_rain: d * 24 + h === 5 ? 80 : 5, chance_of_snow: 0 })) })) } },
  tio: { timelines: { hourly: hours(60, (t, i) => ({ time: iso(t), values: { temperature: 20 + i / 10, humidity: 70, windSpeed: 5, windGust: 9, windDirection: 180, cloudCover: 40, rainAccumulation: i === 5 ? 2 : 0, precipitationProbability: i === 5 ? 80 : 5 } })) } },
  owm: { list: Array.from({ length: 20 }, (_, i) => ({ dt: start + (i * 3 + 3) * H, main: { temp: 20 + (i * 3 + 3) / 10, humidity: 70 }, wind: { speed: 5, gust: 9, deg: 180 }, clouds: { all: 40 }, pop: i === 1 ? 0.8 : 0, ...(i === 1 ? { rain: { '3h': 6 } } : {}) })) },
  wbit: { data: [{ valid_date: '2026-12-22', high_temp: 30, low_temp: 18, precip: 4.2, pop: 65 }] },
};
const send = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe('services', () => {
  it.each(SERVICES.map((s) => [s.id, s] as const))('%s lands on the same clock and units', async (id, s) => {
    let asked = ''; const v = await s.ask(at, clock, 'KEY', async (u) => { asked = u; return send(BODY[id])(); }); expect(asked).toMatch(/^https:/); expect(v.id).toBe(id);
    if (id === 'wbit') { expect(v.days!['2026-12-22']).toEqual({ hi: 30, lo: 18, mm: 4.2, pop: 0.65 }); return; }
    expect(v.v.t![6]).toBeCloseTo(20.6, 1); expect(v.v.w![6]).toBeCloseTo(18, 1); expect(v.v.g![6]).toBeCloseTo(32.4, 1); expect(v.v.rh![6]).toBeCloseTo(70, 1); expect(v.v.p![6]).toBeCloseTo(2, 2); expect(v.v.p![8]).toBeCloseTo(0, 2); expect(v.v.pop![6]!).toBeGreaterThan(0.45);
  });
  it('reports a refusal with its reason', async () => { await expect(SERVICES[1].ask(at, clock, 'KEY', send({ message: 'limit' }, 429))).rejects.toBeInstanceOf(Refused); });
  it('only wakes services that have a key', () => { expect(ready({}).map((s) => s.id)).toEqual(['metno']); expect(ready({ WEATHERAPI_KEY: 'x', TOMORROW_KEY: ' ' }).map((s) => s.id)).toEqual(['metno', 'wapi']); });
  it('shares six hours of rain between six hours', () => { const v = new Sheet(clock).rain(start, start + 6 * H, 12, 0.6).voice('metno'); expect(v.v.p!.slice(0, 8)).toEqual([null, 2, 2, 2, 2, 2, 2, null]); expect(v.v.pop![3]!).toBeLessThan(0.6); expect(v.v.pop![3]!).toBeGreaterThan(0.14); });
  it('turns the short way round when wind crosses north', () => { const v = new Sheet(clock).at('wd', start, 350).at('wd', start + 2 * H, 10).voice('metno'); expect(v.v.wd![1]! % 360).toBeCloseTo(0, 1); });
});

describe('quota', () => {
  const small: Feed = { id: 'wbit', limits: [{ per: 'day', n: 50 }], cycle: 8, cost: 1 }, big: Feed = { id: 'pirate', limits: [{ per: 'month', n: 10000 }], cycle: 3, cost: 1 };
  const targets = [...Array.from({ length: 7 }, (_, i) => ({ id: 'p' + i, rank: i, doubt: 0.5 })), ...Array.from({ length: 12 }, (_, i) => ({ id: 'x' + i, rank: i, doubt: 0.6, practice: true }))], one = () => 1;
  it.each([['fifty a day', small, 1], ['ten thousand a month', big, 31], ['twenty-five an hour', { id: 'tio', limits: [{ per: 'hour', n: 25 }, { per: 'day', n: 500 }], cycle: 3, cost: 1 } as Feed, 1]] as const)('never goes over %s', (_, f, days) => {
    const l = newLedger(); let t = Date.UTC(2026, 11, 1, 0, 23), total = 0, practice = 0; const seen = new Map<string, number>();
    for (let h = 0; h < days * 24; h++, t += 3600e3) for (const a of plan([f], targets, l, t, one)) { spend(l, f.id, f.cost, t); l.asked[`${f.id}@${a.target}`] = t; total++; if (a.practice) practice++; else seen.set(a.target, (seen.get(a.target) ?? 0) + 1); }
    expect(total).toBeLessThanOrEqual(f.limits.at(-1)!.n); expect(seen.size).toBe(7); if (f === big) { expect(practice).toBeGreaterThan(50); expect(total).toBeGreaterThan(1500); }
  });
  it('asks first where the answer is most in doubt', () => { const l = newLedger(); const a = plan([small], [{ id: 'sure', rank: 0, doubt: 0 }, { id: 'open', rank: 0, doubt: 1 }], l, Date.UTC(2026, 11, 1, 9), one); expect(a[0].target).toBe('open'); });
  it('leaves a service alone after it refuses, for longer each time', () => { const l = newLedger(), t = Date.UTC(2026, 11, 1, 9); refuse(l, 'wbit', 'HTTP 429', t); expect(plan([small], targets, l, t + 60e3, one)).toHaveLength(0); expect(plan([small], targets, l, t + 3600e3, one).length).toBeGreaterThan(0); refuse(l, 'wbit', 'HTTP 429', t); refuse(l, 'wbit', 'HTTP 429', t); expect(l.rest.wbit.until - t).toBeGreaterThan(20 * 3600e3); answer(l, 'wbit'); expect(l.rest.wbit).toBeUndefined(); });
  it('stops at the hard limit', () => { const l = newLedger(), t = Date.UTC(2026, 11, 1, 9); spend(l, 'wbit', 47, t); expect(budget(l, small, t).hard).toBe(0); expect(plan([small], targets, l, t, one)).toHaveLength(0); });
});

describe('what happened', () => {
  it('knows rain at the airport from rain nearby', () => { expect(['-RA', 'TSRA BR', '+SHRA', '-DZ FG', 'SHSN'].map(isWet)).toEqual([true, true, true, true, true]); expect(['VCSH', 'RERA', 'BR', 'FG', 'VCTS', '', null, undefined].map(isWet)).toEqual(Array(8).fill(false)); });
  it('keeps one line per hour and never loses a wet report', () => {
    const l: Log = {}, m = (min: number, wx: string | null, temp = 20) => ({ icaoId: 'SADF', obsTime: start + min * 60, temp, wspd: 10, wxString: wx }); note(l, [m(0, null), m(12, '-RA'), m(60, null, 21)]); note(l, [m(0, null)]);
    const h0 = start / H; expect(l.SADF[h0].wet).toBe(1); expect(l.SADF[h0].t).toBe(20); expect(l.SADF[h0 + 1]).toMatchObject({ t: 21, wet: 0, w: 18.5 }); expect(lastReport(l, 'SADF', { elev: 3, name: 'San Fernando' }, start + 4000)).toMatchObject({ t: 21, wet: false }); expect(lastReport(l, 'SADF', { elev: 3, name: 'San Fernando' }, start + 5 * H)).toBeNull();
  });
  it('will not judge a day it barely saw', () => { const l: Log = {}; note(l, Array.from({ length: 10 }, (_, i) => ({ icaoId: 'SAZR', obsTime: start + i * H, temp: 20 }))); expect(wetHours(l, 'SAZR', start / H)).toBeNull(); expect(extremes(l, 'SAZR', start / H).hi).toBeNull(); });
  it('lets the observer decide whether, and the reanalysis how much', () => { expect(fallen(0, 9)).toBe(0); expect(fallen(4, 7)).toBe(7); expect(fallen(4, 0)).toBeCloseTo(0.6); });
});

describe('ensembles', () => {
  const time = Array.from({ length: 96 }, (_, i) => start - 3 * H + i * H), mk = (wet: number) => Object.fromEntries(Array.from({ length: 10 }, (_, m) => [m ? `precipitation_member${String(m).padStart(2, '0')}_gem_global_ensemble` : 'precipitation_gem_global_ensemble', time.map((_, i) => (m < wet && i >= 30 && i < 33 ? 2 : 0))]));
  it('finds every member under either naming', () => { expect(family({ precipitation: [], precipitation_member01: [], precipitation_probability: [], temperature_2m: [] }, 'precipitation')).toHaveLength(2); expect(family({ precipitation_gem_global_ensemble: [], precipitation_member01_gem_global_ensemble: [], precipitation_hours: [] }, 'precipitation', 'gem_global_ensemble')).toHaveLength(2); });
  it('waits its turn when the free minute is used up, and gives up on a longer limit', async () => {
    const all = SOURCES.filter((x) => x.kind === 'ensemble').length, no = (reason: string) => new Response(JSON.stringify({ reason }), { status: 429 }), plain = Object.fromEntries(Object.entries(mk(6)).map(([k, v]) => [k.replace('_gem_global_ensemble', ''), v])), yes = () => new Response(JSON.stringify({ hourly: { time, ...plain } }));
    let n = 0, slept = 0; const slow = await ensembles([at], clock, -10800, (async () => (++n === 3 || n === 6 ? no('Minutely API request limit exceeded. Please try again in one minute.') : yes())) as typeof fetch, async (ms) => { slept += ms; });
    expect(slow.failed).toEqual([]); expect(slow.out.benavidez.length).toBe(all); expect(slept).toBeGreaterThanOrEqual(120e3);
    n = 0; slept = 0; const shut = await ensembles([at], clock, -10800, (async () => (n++, no('Daily API request limit exceeded.'))) as typeof fetch, async (ms) => { slept += ms; }); expect(shut.failed.length).toBe(all); expect(n).toBe(all); expect(slept).toBe(0);
    n = 0; const cut = await ensembles([at], clock, -10800, (async () => { if (++n === 2) throw new TypeError('fetch failed'); return yes(); }) as typeof fetch, async () => {}); expect(cut.failed).toEqual([]); expect(cut.out.benavidez.length).toBe(all);
    n = 0; const stuck = await ensembles([at], clock, -10800, (async () => (n++, no('Minutely API request limit exceeded.'))) as typeof fetch, async () => {}); expect(stuck.failed.length).toBe(all); expect(n).toBe(all + 3);
  });
  it('counts the members that rain', () => { const v = gather('geps', { time, ...mk(6) } as never, clock, -10800)!; expect(v.v.pop![28]).toBeCloseTo(0.6); expect(v.v.p![28]).toBeCloseTo(1.2); expect(v.days!['2026-12-22']).toEqual({ mm: 3.6, pop: 0.6 }); });
});

describe('marking', () => {
  const h0 = start / H, row = (f: (h: number) => number) => Array.from({ length: 241 }, (_, h) => Math.round(f(h))), temp = (h: number) => 20 + 6 * Math.sin((h / 24) * 2 * Math.PI);
  const issue = (): Issue => ({ day: '2026-12-21', start, base: 9, hour: 9, days: 0, at: { SADF: { src: [{ id: 'gfs', t: row((h) => (temp(h) + (h % 2 ? 4 : -4)) * 10), p: row(() => 0), w: row(() => 10) }, { id: 'icon', t: row((h) => temp(h) * 10), p: row((h) => (h >= 30 && h < 34 ? 200 : 0)), w: row(() => 18) }], own: { t: row((h) => temp(h) * 10), w: row(() => 17), days: Array.from({ length: 10 }, (_, d) => ({ p: d === 1 ? 0.8 : 0.1, p1: d === 1 ? 0.7 : 0.05, mm: d === 1 ? 6 : 0, hi: 26, lo: 14 })) } } } });
  const log: Log = { SADF: Object.fromEntries(Array.from({ length: 80 }, (_, h) => [h0 + h, { t: temp(h), w: 18, g: null, wet: h >= 30 && h < 34 ? 1 : 0, at: start + h * H }])) }, truth = { wetHours, extremes, fallen }, marks = (): Marks => ({ from: '', to: '', stations: 6, sheet: {}, rel: Array.from({ length: 10 }, () => [0, 0, 0]) });
  it('marks each hour once, and each day once', () => { const b = new SkillBook(), i = issue(), s = marks(); expect(judge(b, i, log, h0 + 40, s, null, truth)).toBeGreaterThan(30); expect(judge(b, i, log, h0 + 40, s, null, truth)).toBe(0); expect(judge(b, i, log, h0 + 60, s, null, truth)).toBeGreaterThan(19); expect(i.days).toBe(2); expect(s.sheet.t.QUORUM[0][0]).toBe(23); });
  it('rewards the one that saw it coming', () => { const b = new SkillBook(), s = marks(); for (let n = 0; n < 12; n++) judge(b, issue(), log, h0 + 79, s, null, truth); const w = b.votes('t', 12, 'SADF', 1, ['gfs', 'icon']); expect(w[1]).toBeGreaterThan(w[0]); const r = b.votes('rd', 30, 'SADF', 2, ['gfs', 'icon']); expect(r[1]).toBeGreaterThan(r[0]); expect(s.sheet.rainDay.QUORUM[1][1] / s.sheet.rainDay.QUORUM[1][0]).toBeCloseTo(0.04, 3); });
  it('waits for the rain gauge, then settles the account', () => { const b = new SkillBook(), i = issue(), s = marks(); judge(b, i, log, h0 + 79, s, null, truth); expect(i.owed).toHaveLength(3); const era = { SADF: new Map(Array.from({ length: 49 }, (_, h) => [h0 + h, h >= 30 && h < 34 ? 1.5 : 0])) }; judge(b, i, log, h0 + 79, s, era, truth); expect(i.owed).toHaveLength(1); expect(s.sheet.mm.QUORUM[1]).toEqual([1, 0]); });
});
