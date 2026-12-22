/**
 * The Argentine weather service's own 4 km model, from its public S3 bucket (CC BY 2.5 AR). Each run is 73 hourly
 * files of some 35 MB covering the whole country, so files are read one by one, a few points kept, and the rest thrown away.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Voice } from '../src/engine/fuse';
import { pool } from './lib/om';
import { Sheet, type Clock, type Point } from './feeds';

const BUCKET = 'https://smn-ar-wrf.s3.amazonaws.com/', pad = (n: number, k = 2) => String(n).padStart(k, '0');
const folder = (ms: number) => { const d = new Date(ms); return `DATA/WRF/DET/${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${pad(d.getUTCHours())}/`; };
const file = (ms: number, h: number) => { const d = new Date(ms); return `${folder(ms)}WRFDETAR_01H_${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}_${pad(h, 3)}.nc`; };

/** The newest run that has finished uploading, midnight or noon UTC only. */
export async function latestRun(now = Date.now(), hours = 72): Promise<number | null> {
  for (let t = Math.floor(now / 432e5) * 432e5, i = 0; i < 4; i++, t -= 432e5) if ((await fetch(BUCKET + file(t, hours), { method: 'HEAD' }).catch(() => null))?.ok) return t;
  return null;
}

interface H5 { get(k: string): { value: Float32Array } | null; close(): void }
export async function argentine(run: number, pts: Point[], clock: Clock, hours = 72, width = 6): Promise<Record<string, Voice>> {
  const h5 = (await import('h5wasm/node')) as unknown as { ready: Promise<unknown>; File: new (p: string, m: string) => H5 }; await h5.ready;
  const dir = mkdtempSync(join(tmpdir(), 'wrf-')), sheets = pts.map(() => new Sheet(clock)); let near: { i: number; ground: number }[] | null = null, missed = 0;
  try {
    await pool(Array.from({ length: hours + 1 }, (_, h) => h), width, async (h) => {
      const t = run / 1000 + h * 3600; if (t < clock.start) return;
      const r = await fetch(BUCKET + file(run, h), { signal: AbortSignal.timeout(90000) }).catch(() => null), body = r?.ok ? await r.arrayBuffer().catch(() => null) : null; if (!body) { missed++; return; }
      const path = join(dir, `${h}.nc`); writeFileSync(path, new Uint8Array(body)); const f = new h5.File(path, 'r');
      try {
        const nx = 999, v = (k: string) => f.get(k)?.value; if (!near) near = cellsOf(v('lat')!, v('lon')!, v('PSFC'), pts);
        const T = v('T2'), RH = v('HR2'), P = v('PP'), W = v('magViento10'), D = v('dirViento10'), Z = v('Freezing_level'), ok = (x?: number) => (x != null && Number.isFinite(x) && Math.abs(x) < 1e5 ? x : null);
        near.forEach(({ i }, k) => {
          // At 4 km a shower can miss the point by one square, so rain is averaged over a 12 km patch.
          let s = 0, n = 0; for (const a of [-nx, 0, nx]) for (const b of [-1, 0, 1]) { const q = ok(P?.[i + a + b]); if (q != null) { s += q; n++; } }
          const wind = ok(W?.[i]); sheets[k].at('t', t, ok(T?.[i])).at('rh', t, ok(RH?.[i])).at('w', t, wind == null ? null : wind * 3.6).at('wd', t, ok(D?.[i])).at('fz', t, ok(Z?.[i])); if (h && n) sheets[k].rain(t - 3600, t, s / n);
        });
      } finally { f.close(); rmSync(path, { force: true }); }
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  if (missed > 3) throw new Error(`${missed} hours of the Argentine model did not arrive`);
  return Object.fromEntries(pts.map((p, k) => [p.id, sheets[k].voice('smn', run / 1000)]));
}
/** Closest square whose air pressure fits the point's real height; the files carry no terrain. */
function cellsOf(lat: Float32Array, lon: Float32Array, ps: Float32Array | undefined, pts: Point[]) {
  return pts.map((p) => {
    const cs = Math.cos((p.lat * Math.PI) / 180); let near: { i: number; d: number }[] = [];
    for (let i = 0; i < lat.length; i++) { const dy = lat[i] - p.lat; if (dy > 0.08 || dy < -0.08) continue; const d = Math.hypot(dy, (lon[i] - p.lon) * cs); if (d < 0.08) near.push({ i, d }); }
    near.sort((a, b) => a.d - b.d); near = near.slice(0, 9); if (!near.length) throw new Error(`${p.id} is outside the Argentine model`);
    const high = (i: number) => (ps ? 8430 * Math.log(1013.25 / ps[i]) : p.elev), best = p.elev > 500 ? near.reduce((a, b) => (Math.abs(high(b.i) - p.elev) < Math.abs(high(a.i) - p.elev) ? b : a)) : near[0];
    return { i: best.i, ground: high(best.i) };
  });
}
