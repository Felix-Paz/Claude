/** Catedral in profile, printed the same way as the landscapes: three flat tones per ink and a stippled seam between them. */
import { mix, type RGB } from './color';
import type { Theme } from './theme';
import { noise2 } from './noise';

/** The skyline, left (car park) to right (the needles). x from 0 to 1, metres above the sea. */
export const LINE: [number, number][] = [[0, 1030], [0.08, 1052], [0.17, 1180], [0.23, 1215], [0.31, 1400], [0.36, 1436], [0.45, 1640], [0.5, 1665], [0.57, 1850], [0.61, 1872], [0.665, 2050], [0.7, 1985], [0.745, 2185], [0.775, 2090], [0.8, 2240], [0.825, 2110], [0.862, 2330], [0.888, 2170], [0.915, 2270], [0.945, 2090], [1, 1960]];
export const heightAt = (x: number) => { const i = Math.max(0, LINE.findIndex(([a], k) => a <= x && x <= (LINE[k + 1]?.[0] ?? 1))), [a, u] = LINE[i], [b, v] = LINE[i + 1] ?? LINE[i]; return u + ((v - u) * (x - a)) / Math.max(1e-6, b - a); };
const H2 = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** `cover`: height above which snow lies unbroken. `patch`: height above which old patches survive. */
export function paintSlope(c: HTMLCanvasElement, w: number, h: number, yOf: (m: number) => number, t: Theme, cover: number, patch: number) {
  const px = 1.35, W = Math.ceil(w / px), Hh = Math.ceil(h / px); c.width = W; c.height = Hh; const g = c.getContext('2d')!, im = g.createImageData(W, Hh), d = new Uint32Array(im.data.buffer);
  const pack = (r: RGB) => (255 << 24) | (Math.round(r[2] * 255) << 16) | (Math.round(r[1] * 255) << 8) | Math.round(r[0] * 255), { stone, leaf, snow, grass } = t.ramps, ink = (r: RGB[]) => r.map(pack), S = ink(stone), L = ink([grass[1], mix(grass[1], leaf[2], 0.5), mix(grass[2], leaf[2], 0.6)]), N = ink(snow);
  const peaks = LINE.filter(([, m], i) => i && i < LINE.length - 1 && m >= LINE[i - 1][1] && m > LINE[i + 1][1]).map(([x]) => x).concat([0.17, 0.31, 0.45, 0.57]).sort((a, b) => a - b), y0 = yOf(1500), y1 = yOf(1000), mPer = 500 / (y1 - y0);
  for (let i = 0; i < W; i++) {
    const x = (i * px) / w, top = yOf(heightAt(x) + noise2(x * 60, 3) * 26);
    for (let j = Math.max(0, Math.floor(top / px)); j < Hh; j++) {
      const y = j * px, m = 1500 - (y - y0) / 1 * mPer, deep = (y - top) / h, n = H2(i, j), wob = (noise2(y * 0.05, 9) - 0.5) * 0.05 + (noise2(y * 0.16, 4) - 0.5) * 0.022;
      let near = 9, side = 0; for (const p of peaks) { const q = x - (p + wob * (0.3 + deep * 2.4) - deep * 0.09); if (Math.abs(q) < Math.abs(near)) { near = q; side = Math.sign(q); } }
      // Lit from the left; shade lies on the right flank of every rib and thins out downhill.
      const rib = Math.min(1, Math.abs(near) / 0.05), shade = side > 0 ? 0.95 - rib * 0.5 - deep * 0.5 : 0.12 + rib * 0.3 + deep * 0.2, k = shade + (n - 0.5) * 0.34, tone = k > 0.62 ? 2 : k > 0.3 ? 1 : 0;
      const e = m + (noise2(x * 34, y * 0.07) - 0.5) * 240, trees = m < 1640 + (noise2(x * 30, 2) - 0.5) * 130 + (n - 0.5) * 40;
      const patchy = e > patch && noise2(x * 46 + y * 0.02, y * 0.16) > 0.6 && side >= 0, on = e > cover || patchy; let col = (on ? N : trees ? L : S)[tone];
      const fade = (y - (h - 46)) / 46; if (fade > 0 && n < fade ** 1.3) col = 0; d[j * W + i] = col;
    }
  }
  g.putImageData(im, 0, 0);
  // Lenga and pine, back to front, thinning out at the tree line. On a covered slope they carry snow on the lit side.
  const k = 1 / px, stops: { x: number; y: number; s: number; m: number }[] = []; let seed = 5; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let q = 0; q < w * 1.5; q++) { const x = R(), m = 1000 + R() ** 1.15 * 690, line = heightAt(x); if (m > line - 14 || (m > 1560 && R() > 0.4)) continue; const y = yOf(m); stops.push({ x: x * w, y, s: 7.5 + ((h - y) < 120 ? (120 - (h - y)) / 9 : 0) * 0.8 + R() * 3, m }); }
  for (const { x, y, s, m } of stops.sort((a, b) => a.y - b.y)) { if (y > h - 26) continue; const wide = s * 0.36, tri = (a: number, b: number, c0: RGB) => { g.fillStyle = `rgb(${c0.map((v) => Math.round(v * 255)).join()})`; g.beginPath(); g.moveTo(x * k, (y - s) * k); g.lineTo((x + a) * k, y * k); g.lineTo((x + b) * k, y * k); g.fill(); }; tri(-wide, wide, leaf[2]); tri(-wide, -wide * 0.05, m > cover ? snow[1] : leaf[1]); }
}
