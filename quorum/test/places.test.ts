import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ICON from '../collector/icon-cells.json';
import { FIRST_SEVEN, PLACES, PRACTICE, STATIONS, nearest, withNew, type Place } from '../src/engine/places';
import { season, seasonNear, type Winter } from '../src/engine/snow';
import type { Climate } from '../src/engine/outlook';
import { SCENES } from '../src/scene/places';

const climate = JSON.parse(readFileSync(new URL('../public/data/climate.json', import.meta.url), 'utf8')) as Climate;

describe('every built-in place', () => {
  it('has what the rest of the app needs from it', () => { for (const p of PLACES) { expect(STATIONS[p.station]).toBeTruthy(); expect(SCENES[p.scene]).toBeTypeOf('function'); expect(climate.places[p.id]?.weeks, p.name).toHaveLength(53); } });
  // One point without a cell makes the German models drop out for all of them.
  it('has its cell on the German mesh', () => { for (const p of [...PLACES, ...Object.values(STATIONS), ...Object.values(PRACTICE)]) expect(ICON, p.name).toHaveProperty([`${p.lat},${p.lon}`]); });
});

describe('a saved list of places', () => {
  const old = PLACES.filter((p) => FIRST_SEVEN.includes(p.id)), all = PLACES.map((p) => p.id), ids = (l: Place[]) => l.map((p) => p.id);
  it('is the built-in one to begin with', () => expect(withNew([], FIRST_SEVEN)).toBe(PLACES));
  it('gets a new place once, at the end, and keeps its own order', () => { const mine = [...old].reverse(); expect(ids(withNew(mine, FIRST_SEVEN))).toEqual([...ids(mine), 'el-chaja']); });
  it('never brings back one that was removed', () => { expect(ids(withNew(old, all))).toEqual(ids(old)); expect(ids(withNew(old.slice(2), FIRST_SEVEN))).toEqual([...ids(old.slice(2)), 'el-chaja']); });
  it('takes the latest details of a built-in place', () => { const stale = { ...old[0], scene: 'delta' } as unknown as Place; expect(withNew([stale], all)[0].scene).toBe('barrio'); });
});

describe('the ski season', () => {
  const W = climate.winters as unknown as Winter[];
  it('is only talked about from March until the hill closes', () => expect(['2026-12-22', '2027-02-28', '2027-03-01', '2027-08-10', '2027-10-14', '2027-10-15'].map(seasonNear)).toEqual([false, false, true, true, true, false]));
  it('starts from normal, whatever the Pacific is doing', () => { const s = season(W, 2027); expect(s.expect).toBeCloseTo(s.normal, 6); expect(s.below).toBeCloseTo(1 / 3, 1); expect(s.below + s.near + s.above).toBeCloseTo(1, 9); });
  it('counts the snow that has already fallen', () => {
    const usual = season(W, 2027, undefined, { cm: 0, day: 61 }).sofar!.usual, poor = season(W, 2027, undefined, { cm: usual * 0.3, day: 61 }), rich = season(W, 2027, undefined, { cm: usual * 1.7, day: 61 });
    expect(poor.expect).toBeLessThan(poor.normal * 0.75); expect(poor.below).toBeGreaterThan(0.7); expect(rich.above).toBeGreaterThan(0.7); expect(season(W, 2027, undefined, { cm: 400, day: 122 }).expect).toBeCloseTo(400, 6);
  });
  it('gets closer as the winter goes on', () => {
    const miss = (day: number | null) => W.reduce((a, w, i) => { const f = w.at.mid.fall!; return a + Math.abs(season(W.filter((_, j) => j !== i), w.y, undefined, day ? { cm: f[day / 7 - 1], day } : undefined).expect - w.at.mid.cm); }, 0) / W.length;
    const [before, june, july, august] = [null, 28, 56, 84].map(miss); expect(june).toBeLessThan(before * 0.8); expect(july).toBeLessThan(june); expect(august).toBeLessThan(before * 0.4);
  });
});

describe('opening where you are', () => {
  const at = (lat: number, lon: number, l = PLACES) => nearest(l, lat, lon)?.id ?? null;
  it('knows each place from the inside', () => { for (const p of PLACES) expect(at(p.lat, p.lon)).toBe(p.id); });
  it('takes the closest of several near ones', () => { expect([at(-34.4, -58.65), at(-34.47, -58.53), at(-34.58, -58.43), at(-41.13, -71.31)]).toEqual(['benavidez', 'san-isidro', 'buenos-aires', 'catedral']); });
  it('says nothing when nowhere is close, or the place was removed', () => { expect([at(-34.92, -57.95), at(-31.4, -64.2), at(0, 0), at(-34.95, -54.94, PLACES.filter((p) => p.id !== 'punta-del-este')), at(0, 0, [])]).toEqual([null, null, null, null, null]); });
});
