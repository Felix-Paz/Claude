/**
 * Reads single points out of Open-Meteo's public S3 archive (CC BY 4.0).
 * Used for backtesting and climatology. The live collector uses the JSON API.
 */
import { OmFileReader, OmDataType } from '@openmeteo/file-reader';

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

/** Series at the nearest grid cell for each point. File layout is [lat, lon, time]. */
export async function points(key: string, meta: { crs_wkt: string }, pts: Pt[]): Promise<Float32Array[] | null> {
  const r = await open(key);
  if (!r) return null;
  const [ny, nx, nt] = r.getDimensions();
  const g = gridFrom(meta, ny, nx);
  if (!g || ny < 10) return null;
  return Promise.all(pts.map(async (p) => {
    const y = Math.round((p.lat - g.latMin) / g.dLat), x = Math.round((p.lon - g.lonMin) / g.dLon) % nx;
    const d = await r.read({ type: OmDataType.FloatArray, ranges: [{ start: y, end: y + 1 }, { start: x, end: x + 1 }, { start: 0, end: nt }] } as never);
    return d as unknown as Float32Array;
  }));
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
