/** Rebuilds this year's snowpack at Cerro Catedral from reanalysis, so the tracker starts from something real. tsx pack.ts eraDir out.json */
import { readFileSync, writeFileSync } from 'node:fs';
import { PLACES } from '../src/engine/places';
import { newPack, stepPack, surface, type Band, type Pack } from '../src/engine/snow';
const [dir, out] = process.argv.slice(2), H = 36e5, GROUND = 1283, pl = PLACES.find((p) => p.ski)!, ci = PLACES.indexOf(pl), a = Date.UTC(2026, 3, 1);
const load = (f: string) => { const o: number[] = []; for (const p of JSON.parse(readFileSync(`${dir}/${f}.json`, 'utf8')) as { t0: number; step: number; d: (number | null)[][] }[]) p.d[ci].forEach((v, i) => { const j = (p.t0 - a) / H / p.step + i; if (v != null && j >= 0) o[Math.round(j)] = v; }); return o; };
const T = load('places-temperature_2m'), P = load('places-precipitation'), G = load('places-wind_gusts_10m'); const n = Math.min(T.length, P.length);
const packs = { base: newPack(), mid: newPack(), top: newPack() } as Record<Band, Pack>, total = { base: 0, mid: 0, top: 0 }, t = { base: 0, mid: 0, top: 0 };
for (let i = 0; i < n; i++) for (const b of ['base', 'mid', 'top'] as Band[]) { t[b] = (T[i] ?? T[i - 1]) - (6.2 * (pl.ski![b] - GROUND)) / 1000; const s = stepPack(packs[b], t[b], 85, P[i] ?? 0, (G[i] ?? 5) * 3.6 * 0.8); packs[b] = s.pack; total[b] += s.cm; }
for (const b of ['base', 'mid', 'top'] as Band[]) console.log(b, Math.round(packs[b].swe), 'mm', Math.round(total[b]), 'cm fell', surface(packs[b], t[b]));
writeFileSync(out, JSON.stringify({ at: (a + n * H) / 1000, packs, fell: total }, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)));
