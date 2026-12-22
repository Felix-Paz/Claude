/** The German models live on a mesh of triangles. This finds the right triangle for every known point, once. tsx icon-cells.ts out.json */
import { writeFileSync } from 'node:fs';
import { OmDataType } from '@openmeteo/file-reader';
import { PLACES, PRACTICE, STATIONS } from '../src/engine/places';
import { open } from './lib/om';
const pts = [...PLACES, ...Object.values(STATIONS), ...Object.values(PRACTICE)], base = 'data/dwd_icon_global_native/static/', C = (await open(base + 'coordinates.om'))!, H = (await open(base + 'HSURF.om'))!;
const hd = H.getDimensions(), n = Math.max(...hd);
const read = async (r: typeof C, ranges: [number, number][]) => (await r.read({ type: OmDataType.FloatArray, ranges: ranges.map(([start, end]) => ({ start, end })) } as never)) as unknown as Float32Array;
const [lat, lon] = await Promise.all([0, 1].map(async (k) => read((await C.getChild(k))!, [[0, 1], [0, n]])));
const out: Record<string, [number, number | null]> = {};
for (const p of pts) {
  const near: { i: number; km: number }[] = []; const cs = Math.cos(p.lat / 57.29578);
  for (let i = 0; i < n; i++) { const dy = lat[i] - p.lat; if (Math.abs(dy) > 0.3) continue; const dx = (((lon[i] - p.lon + 540) % 360) - 180) * cs; const km = Math.hypot(dx, dy) * 111; if (km < 30) near.push({ i, km }); }
  near.sort((x, y) => x.km - y.km); const list = near.slice(0, 7), z = await Promise.all(list.map(async (q) => (await read(H, hd.map((m) => (m === n ? [q.i, q.i + 1] : [0, m])) as [number, number][]))[0])), ok = (v: number) => Number.isFinite(v) && v > -900;
  let k = 0; if (!(ok(z[0]) && Math.abs(z[0] - p.elev) <= 100)) { let best = Infinity; z.forEach((v, i) => { if (ok(v) && Math.abs(v - p.elev) < best) { best = Math.abs(v - p.elev); k = i; } }); }
  out[`${p.lat},${p.lon}`] = [list[k].i, ok(z[k]) ? Math.round(z[k]) : null]; console.log(p.name.padEnd(20), p.elev, 'm; model', z.map((v) => Math.round(v)).join(' '), '->', list[k].km.toFixed(1), 'km', out[`${p.lat},${p.lon}`]);
}
writeFileSync(process.argv[2], JSON.stringify(out));
