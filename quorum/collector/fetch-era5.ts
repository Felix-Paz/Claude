/** Climate input: ERA5 hourly reanalysis, 1981 to now, at the built-in places plus index points. tsx fetch-era5.ts out var set */
import { writeFileSync } from 'node:fs';
import { json, open, gridFrom, pool, type Pt } from './lib/om';
import { OmDataType } from '@openmeteo/file-reader';
import { PLACES, STATIONS } from '../src/engine/places';

const [out, name, set] = process.argv.slice(2);
// Two of the places sit on what the reanalysis calls sea; use the first land cell inland.
const LAND: Record<string, Pt> = { 'rio-grande': { lat: -53.75, lon: -68 }, 'punta-del-este': { lat: -34.75, lon: -55 } };
const pts: Pt[] = set === 'places' ? PLACES.map((p) => ({ ...p, ...LAND[p.id] }))
  : set === 'stations' ? Object.values(STATIONS)
  : set === 'nino' ? [-3, 0, 3].flatMap((lat) => [-165, -150, -135, -125].map((lon) => ({ lat, lon }))) // Niño 3.4 box
  : [-40, -65].flatMap((lat) => [-180, -135, -90, -45, 0, 45, 90, 135].map((lon) => ({ lat, lon })));   // Antarctic Oscillation rings
const step = set === 'places' || set === 'stations' ? 1 : 6;
const meta = (await json<{ crs_wkt: string }>('data/copernicus_era5/static/meta.json'))!;
const files = set === 'stations' ? Array.from({ length: 51 }, (_, i) => 940 + i).map((n) => ({ key: `chunk_${n}`, t0: n * 504 * 36e5 })) : [
  ...Array.from({ length: 41 }, (_, i) => ({ key: `year_${1981 + i}`, t0: Date.UTC(1981 + i, 0, 1) })),
  ...Array.from({ length: 87 }, (_, i) => ({ key: `chunk_${904 + i}`, t0: (904 + i) * 504 * 36e5 })),
];
const res = await pool(files, 24, async (f) => {
  const r = await open(`data/copernicus_era5/${name}/${f.key}.om`); if (!r) return null;
  const [ny, nx, nt] = r.getDimensions(), g = gridFrom(meta, ny, nx)!;
  const d = await Promise.all(pts.map(async (p) => {
    const y = Math.round((p.lat - g.latMin) / g.dLat), x = Math.round((p.lon - g.lonMin) / g.dLon) % nx;
    const a = await r.read({ type: OmDataType.FloatArray, ranges: [{ start: y, end: y + 1 }, { start: x, end: x + 1 }, { start: 0, end: nt }] } as never) as unknown as Float32Array;
    return Array.from(a).filter((_, i) => i % step === 0).map((v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null));
  }));
  return { t0: f.t0, step, d };
});
writeFileSync(`${out}/${set}-${name}.json`, JSON.stringify(res.filter(Boolean)));
console.log(set, name, res.filter(Boolean).length, 'files');
if (set === 'places' && name === 'temperature_2m') { // model ground height, for the mountain correction
  const r = (await open('data/copernicus_era5/static/HSURF.om'))!, [ny, nx] = r.getDimensions(), g = gridFrom(meta, ny, nx)!;
  for (const p of pts) { const y = Math.round((p.lat - g.latMin) / g.dLat), x = Math.round((p.lon - g.lonMin) / g.dLon); const a = await r.read({ type: OmDataType.FloatArray, ranges: [{ start: y, end: y + 1 }, { start: x, end: x + 1 }] } as never) as unknown as Float32Array; console.log((p as { name?: string }).name, 'ERA5 ground', Math.round(a[0])); }
}
