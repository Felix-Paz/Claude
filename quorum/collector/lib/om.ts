/**
 * Reads single points out of Open-Meteo's public S3 archive (CC BY 4.0).
 * Used for backtesting and climatology. The live collector uses the JSON API.
 */
import { OmFileReader, OmDataType } from '@openmeteo/file-reader';
import ICON from '../icon-cells.json';

const BUCKET = 'https://openmeteo.s3.amazonaws.com/';

async function get(url: string, headers?: Record<string, string>, tries = 4): Promise<Response | null> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers });
      if (r.status === 404 || r.status === 403) return null;
      if (r.ok) return r;
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 250 * 2 ** i));
    }
  }
}

/** Range-request backend that rounds reads up to blocks, so a point costs 2 or 3 requests. */
class RangeBackend {
  private blocks = new Map<number, Promise<Uint8Array>>();
  constructor(private url: string, private size: number, private block = 64 * 1024) {}
  async count() { return this.size; }
  private load(i: number) {
    let p = this.blocks.get(i);
    if (!p) {
      const a = i * this.block, b = Math.min(this.size, a + this.block) - 1;
      p = get(this.url, { Range: `bytes=${a}-${b}` }).then(async (r) => new Uint8Array(await r!.arrayBuffer()));
      this.blocks.set(i, p);
    }
    return p;
  }
  async getBytes(offset: number, size: number) {
    const out = new Uint8Array(size);
    const a = Math.floor(offset / this.block), b = Math.floor((offset + size - 1) / this.block);
    const parts = await Promise.all(Array.from({ length: b - a + 1 }, (_, k) => this.load(a + k)));
    parts.forEach((p, k) => {
      const start = (a + k) * this.block;
      const from = Math.max(offset, start), to = Math.min(offset + size, start + p.length);
      out.set(p.subarray(from - start, to - start), from - offset);
    });
    return out;
  }
  async close() {}
}

export interface Pt { lat: number; lon: number }
export interface Grid { latMin: number; lonMin: number; dLat: number; dLon: number; ny: number; nx: number }

export function gridFrom(meta: { crs_wkt: string }, ny: number, nx: number): Grid | null {
  const m = /BBOX\[([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\]/.exec(meta.crs_wkt.replace(/\s/g, ''));
  if (!m) return null;
  const [s, w, n, e] = m.slice(1).map(Number);
  return { latMin: s, lonMin: w, dLat: (n - s) / (ny - 1), dLon: (e - w) / (nx - 1), ny, nx };
}

export async function json<T>(key: string): Promise<T | null> {
  const r = await get(BUCKET + key);
  return r ? ((await r.json()) as T) : null;
}

export async function open(key: string) {
  const h = await get(BUCKET + key, { Range: 'bytes=0-0' });
  if (!h) return null;
  await h.arrayBuffer();
  const size = Number(h.headers.get('content-range')!.split('/')[1]);
  return OmFileReader.create(new RangeBackend(BUCKET + key, size) as never);
}

/** ECMWF's native grids: rings of points that thin out toward the poles, stored as one long list from north to south. */
export function ring(lines: number, p: Pt): number {
  const dy = 180 / (2 * lines + 0.5), y = Math.max(0, Math.min(2 * lines - 1, Math.round(lines - 1 - (p.lat - dy / 2) / dy)));
  const n = y < lines ? 20 + y * 4 : (2 * lines - y - 1) * 4 + 20, m = 2 * lines - y, before = y < lines ? 2 * y * y + 18 * y : 4 * lines * (lines + 9) - (2 * m * m + 18 * m);
  return before + ((Math.round((((p.lon % 360) + 360) % 360) / (360 / n)) % n) + n) % n;
}
const RINGS: Record<number, number> = { 421120: 320, 6599680: 1280 };
const MESH = 2949120;
/** Neighbours on a ring grid: one step along the ring, and the closest points on the rings above and below. */
const around = (lines: number, p: Pt) => { const dy = 180 / (2 * lines + 0.5); return [0, 1, -1].flatMap((a) => [0, 1, -1].map((b) => ring(lines, { lat: p.lat + a * dy, lon: p.lon + b * (dy / Math.cos((p.lat * Math.PI) / 180)) }))); };

type Reader = NonNullable<Awaited<ReturnType<typeof open>>>;
const cut = async (r: Reader, ranges: [number, number][]) => (await r.read({ type: OmDataType.FloatArray, ranges: ranges.map(([start, end]) => ({ start, end })) } as never)) as unknown as Float32Array;
/** Where to read for a point, and how high the model thinks the ground is there. */
export interface Cell { y: number; x: number; ground: number | null }
const chosen = new Map<string, Promise<Cell[]>>();
/**
 * The nearest grid point can sit in the sea or halfway up a mountain. Follow the same rule as the Open-Meteo API, so that
 * what is learned from the archive also holds for live answers: keep the nearest point if its ground is within 100 m of
 * the real height, otherwise take whichever of its neighbours is closest in height.
 */
export function cells(model: string, dims: [number, number], g: Grid | null, pts: (Pt & { elev?: number })[]): Promise<Cell[]> {
  const key = `${model}|${dims}|${pts.map((p) => `${p.lat},${p.lon},${p.elev}`)}`, had = chosen.get(key); if (had) return had;
  const job = (async () => {
    // Triangles have no rows and columns, so these were looked up beforehand (see icon-cells.ts).
    if (dims[1] === MESH) return pts.map((p) => { const c = (ICON as unknown as Record<string, [number, number | null]>)[`${p.lat},${p.lon}`]; if (!c) throw new Error(`No ICON cell for ${p.lat}, ${p.lon}. Run icon-cells.ts.`); return { y: 0, x: c[0], ground: /icon_/.test(model) && !/aicon/.test(model) ? c[1] : null }; });
    const [ny, nx] = dims, rings = ny === 1 ? RINGS[nx] : 0, near = (p: Pt): Cell => (rings ? { y: 0, x: ring(rings, p), ground: null } : { y: Math.round((p.lat - g!.latMin) / g!.dLat), x: ((Math.round((p.lon - g!.lonMin) / g!.dLon) % nx) + nx) % nx, ground: null });
    const h = await open(`data/${model}/static/HSURF.om`).catch(() => null); if (!h || h.getDimensions().join() !== dims.join()) return pts.map(near);
    return Promise.all(pts.map(async (p) => {
      const c = near(p), ok = (z: number) => Number.isFinite(z) && z > -900, list = rings ? around(rings, p).map((x) => ({ y: 0, x })) : [0, 1, -1].flatMap((a) => [0, 1, -1].map((b) => ({ y: Math.min(ny - 1, Math.max(0, c.y + a)), x: (c.x + b + nx) % nx })));
      const z = await Promise.all(list.map(async (q) => (await cut(h, [[q.y, q.y + 1], [q.x, q.x + 1]]))[0])), aim = p.elev ?? z[0]; if (ok(z[0]) && Math.abs(z[0] - aim) <= 100) return { ...c, ground: z[0] };
      let b = -1; z.forEach((v, i) => { if (ok(v) && (b < 0 || Math.abs(v - aim) < Math.abs(z[b] - aim))) b = i; }); return b < 0 || Math.abs(z[b] - aim) > 900 ? { ...c, ground: ok(z[0]) ? z[0] : null } : { ...list[b], ground: z[b] };
    }));
  })();
  chosen.set(key, job); return job;
}
/** Warmer below the model's ground, cooler above it. */
export const lapse = (ground: number | null, elev: number | undefined) => (ground == null || elev == null ? 0 : (ground - elev) * 0.0065);

/** Series for each point. File layout is [lat, lon, time]. Temperatures are moved to the point's real height. */
export async function points(key: string, meta: { crs_wkt: string }, pts: (Pt & { elev?: number })[]): Promise<Float32Array[] | null> {
  const r = await open(key);
  if (!r) return null;
  const [ny, nx, nt] = r.getDimensions(), g = ny === 1 ? null : gridFrom(meta, ny, nx), model = key.split('/')[1];
  if (ny === 1 ? !RINGS[nx] && nx !== MESH : !g || ny < 10) return null;
  const at = await cells(model, [ny, nx], g, pts), warm = /\/temperature_2m\.om$/.test(key);
  return Promise.all(at.map(async (c, i) => { const d = await cut(r, [[c.y, c.y + 1], [c.x, c.x + 1], [0, nt]]), dt = warm ? lapse(c.ground, pts[i].elev) : 0; return dt ? d.map((x) => x + dt) : d; }));
}

/** Run async jobs with bounded parallelism. */
export async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
