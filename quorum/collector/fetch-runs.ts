/** Backtest input: archived 00Z runs at the verification stations. Usage: tsx fetch-runs.ts outDir from to model... */
import { writeFileSync } from 'node:fs';
import { json, points, pool } from './lib/om';
import { STATIONS } from '../src/engine/places';

const [out, from, to, ...models] = process.argv.slice(2);
const pts = Object.values(STATIONS);
const VARS: Record<string, string[]> = {
  t: ['temperature_2m'], p: ['precipitation'], g: ['wind_gusts_10m'],
  w: ['wind_speed_10m'], u: ['wind_u_component_10m'], v: ['wind_v_component_10m'], rh: ['relative_humidity_2m'],
};
const days: string[] = [];
for (let d = Date.parse(from); d <= Date.parse(to); d += 864e5) days.push(new Date(d).toISOString().slice(0, 10));

for (const model of models) {
  const t0 = Date.now();
  const runs = (await pool(days, 14, async (day) => {
    const base = `data_run/${model}/${day.replaceAll('-', '/')}/0000Z/`;
    const meta = await json<{ crs_wkt: string; valid_times: string[] }>(base + 'meta.json').catch(() => null);
    if (!meta) return null;
    const rec: { day: string; h: number[]; v: Record<string, (number | null)[][]> } = {
      day, h: meta.valid_times.map((x) => (Date.parse(x) - Date.parse(day)) / 36e5), v: {},
    };
    await Promise.all(Object.entries(VARS).map(async ([k, [name]]) => {
      const p = await points(base + name + '.om', meta, pts).catch(() => null);
      if (!p) return;
      // Accumulated fields skip hour zero; pad so every series lines up with valid_times.
      rec.v[k] = p.map((a) => [...Array(rec.h.length - a.length).fill(null), ...Array.from(a, (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null))]);
    }));
    return rec;
  })).filter(Boolean);
  writeFileSync(`${out}/${model}.json`, JSON.stringify(runs));
  console.log(model, runs.length, 'runs', ((Date.now() - t0) / 1000).toFixed(0) + 's', runs[0] && Object.keys(runs[0]!.v).join(','), runs[0]?.day);
}
