/**
 * Lightning over the Americas, read straight from NOAA's public GOES-19 archive (no key, open to any web page).
 *
 * The satellite's lightning camera files what it saw every 20 seconds, and the file is public within the minute. Each weighs
 * some 300 KB, of which the positions are 4 KB, so only those are asked for. The files are HDF5: this reads what it needs
 * of the format, looks the positions up by name if they have moved, and throws if they are not there.
 */
export const BUCKET = 'https://noaa-goes19.s3.amazonaws.com/';
export type Get = (url: string, init?: RequestInit) => Promise<Response>;
/** Flashes seen in the last twenty minutes. `files` is how many of the sixty files were read. */
export interface Flashes { /** the middle of that stretch, unix seconds */ at: number; files: number; spots: [lat: number, lon: number][] }

const ODD = 'lightning file has a new layout', two = (n: number, k = 2) => String(n).padStart(k, '0');
const stamp = (s: number) => { const d = new Date(s * 1000), day = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1; return { y: d.getUTCFullYear(), d: two(day, 3), h: two(d.getUTCHours()), m: two(d.getUTCMinutes()) }; };
async function bytes(key: string, from: number, size: number, get: Get, signal?: AbortSignal): Promise<DataView> {
  const r = await get(BUCKET + key, { headers: { range: `bytes=${from}-${from + size - 1}` }, signal }); if (r.status !== 206) throw new Error(`lightning ${r.status}`);
  return new DataView(await r.arrayBuffer());
}
const inflate = async (b: Uint8Array) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const word = (v: DataView, at: number) => Number(v.getBigUint64(at, true));

/** Where a list lives in the file: its length, the page that indexes its blocks, the size of a block, and how the blocks are packed. */
interface List { length: number; index: number; block: number; zipped: boolean; shuffled: boolean }
/** Reads the description of a list of 4-byte numbers. */
export function describe(v: DataView): List {
  if (v.byteLength < 64 || v.getUint32(0) !== 0x4f484452) throw new Error(ODD); // "OHDR"
  const flags = v.getUint8(5), wide = 1 << (flags & 3); let p = 6 + (flags & 32 ? 16 : 0) + (flags & 16 ? 4 : 0); const end = Math.min(v.byteLength, p + wide + (wide === 1 ? v.getUint8(p) : wide === 2 ? v.getUint16(p, true) : v.getUint32(p, true))); p += wide;
  const l: Partial<List> = { zipped: false, shuffled: false };
  while (p + 4 <= end) {
    const kind = v.getUint8(p), size = v.getUint16(p + 1, true); p += 4 + (flags & 4 ? 2 : 0); if (p + size > v.byteLength) break;
    if (kind === 1 && v.getUint8(p) === 2) l.length = word(v, p + 4);
    if (kind === 8 && v.getUint8(p) === 3 && v.getUint8(p + 1) === 2 && v.getUint32(p + 15, true) === 4) { l.index = word(v, p + 3); l.block = v.getUint32(p + 11, true); }
    if (kind === 11 && v.getUint8(p) === 2) for (let i = 0, q = p + 2; i < v.getUint8(p + 1); i++) { const id = v.getUint16(q, true); if (id === 1) l.zipped = true; else if (id === 2) l.shuffled = true; else throw new Error(ODD); q += 6 + 4 * v.getUint16(q + 4, true); }
    p += size;
  }
  if (l.length == null || !l.index || !l.block) throw new Error(ODD); return l as List;
}
/** A name in the file's table of contents, followed by the address of what it names. */
export function lookUp(v: DataView, name: string): number | null {
  const n = [name.length, ...[...name].map((c) => c.charCodeAt(0))];
  for (let i = 0; i + n.length + 8 <= v.byteLength; i++) if (n.every((c, k) => v.getUint8(i + k) === c)) { const a = word(v, i + n.length); if (a > 0 && a < 1e9) return a; }
  return null;
}
async function values(key: string, l: List, get: Get, signal?: AbortSignal): Promise<Float32Array> {
  const out = new Float32Array(l.length); if (!l.length) return out;
  const t = await bytes(key, l.index, 24 + 32 * Math.ceil(l.length / l.block), get, signal); if (t.getUint32(0) !== 0x54524545 || t.getUint8(4) !== 1 || t.getUint8(5) !== 0) throw new Error(ODD); // "TREE"
  // Each entry of the index: size in bytes, a filter mask, the first number it holds, a zero, and an address.
  await Promise.all(Array.from({ length: t.getUint16(6, true) }, async (_, i) => {
    const p = 24 + 32 * i; if (p + 32 > t.byteLength) throw new Error(ODD); const first = word(t, p + 8), raw = new Uint8Array((await bytes(key, word(t, p + 24), t.getUint32(p, true), get, signal)).buffer), b = l.zipped ? await inflate(raw) : raw; if (b.length !== 4 * l.block) throw new Error(ODD);
    const at = (q: number, k: number) => (l.shuffled ? b[k * l.block + q] : b[4 * q + k]), f = new DataView(new ArrayBuffer(4)); // shuffled: all first bytes, then all second bytes…
    for (let q = 0; q < l.block && first + q < l.length; q++) { for (let k = 0; k < 4; k++) f.setUint8(k, at(q, k)); out[first + q] = f.getFloat32(0, true); }
  }));
  return out;
}

/** Where the two lists have been since mid-2026. When they move, they are looked up once and remembered. */
let where: [lat: number, lon: number] = [11452, 12009];
async function lists(key: string, get: Get, signal?: AbortSignal): Promise<[List, List]> {
  const read = async (w: [number, number]) => (await Promise.all(w.map(async (a) => describe(await bytes(key, a, 600, get, signal))))) as [List, List];
  try { return await read(where); } catch (e) {
    if (!(e instanceof Error) || e.message !== ODD) throw e; const top = await bytes(key, 0, 131072, get, signal), a = lookUp(top, 'flash_lat'), b = lookUp(top, 'flash_lon'); if (!a || !b) throw e; where = [a, b]; return read(where);
  }
}
/** Every flash in one file. */
export async function flashesIn(key: string, get: Get = fetch, signal?: AbortSignal): Promise<[lat: number, lon: number][]> {
  const [a, b] = await lists(key, get, signal), [lat, lon] = await Promise.all([values(key, a, get, signal), values(key, b, get, signal)]); if (lat.length !== lon.length) throw new Error(ODD);
  return Array.from(lat, (y, i) => { if (!(Math.abs(y) <= 90 && Math.abs(lon[i]) <= 180)) throw new Error(ODD); return [y, lon[i]]; });
}
/** The last twenty minutes, from a few files spread evenly over them. */
export async function lightning(now: number, want = 8, get: Get = fetch, signal?: AbortSignal): Promise<Flashes | null> {
  const s = stamp(now - 1200), r = await get(`${BUCKET}?list-type=2&max-keys=70&prefix=GLM-L2-LCFA%2F&start-after=${encodeURIComponent(`GLM-L2-LCFA/${s.y}/${s.d}/${s.h}/OR_GLM-L2-LCFA_G19_s${s.y}${s.d}${s.h}${s.m}`)}`, { signal }); if (!r.ok) throw new Error(`lightning list ${r.status}`);
  const all = [...(await r.text()).matchAll(/<Key>([^<]*_s(\d{4})(\d{3})(\d\d)(\d\d)(\d\d)[^<]*)<\/Key>/g)].map((m) => ({ key: m[1], at: Date.UTC(+m[2], 0, +m[3], +m[4], +m[5], +m[6]) / 1000 })).filter((x) => x.at <= now).sort((a, b) => a.at - b.at); if (all.length < want) return null;
  const pick = Array.from({ length: want }, (_, i) => all[Math.round((i * (all.length - 1)) / (want - 1))]), got = (await Promise.allSettled(pick.map(async (x) => ({ at: x.at, f: await flashesIn(x.key, get, signal) })))).flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])); if (got.length < want / 2) throw new Error('lightning files did not arrive');
  return { at: Math.round(got.reduce((a, x) => a + x.at, 0) / got.length), files: got.length, spots: got.flatMap((x) => x.f) };
}
