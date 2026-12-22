/** The sky is printed, not blended: a few flat inks with stippled seams, repainted when the light changes. */
import { hex, lab, unlab, type RGB } from './color';

export interface SkyArt { sky: [string, string, string]; stars: boolean; disc: string; /** centre and radius of the sun or moon, CSS px; the glow is printed around it */ glow: { x: number; y: number; r: number; k: number } | null; horizon: number }
const H = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function paintSky(c: HTMLCanvasElement, w: number, h: number, a: SkyArt) {
  const px = 1.35, W = Math.ceil(w / px), Hh = Math.ceil(h / px); c.width = W; c.height = Hh; const g = c.getContext('2d')!, im = g.createImageData(W, Hh), d = new Uint32Array(im.data.buffer), N = 11;
  const stops = a.sky.map((s) => lab(hex(s))), tone = (t: number): RGB => { const k = t < 0.55 ? 0 : 1, f = k ? (t - 0.55) / 0.45 : t / 0.55; return unlab(stops[k].map((v, i) => v + (stops[k + 1][i] - v) * f) as RGB); };
  const pack = (r: RGB) => (255 << 24) | (Math.round(r[2] * 255) << 16) | (Math.round(r[1] * 255) << 8) | Math.round(r[0] * 255), bands = Array.from({ length: N + 1 }, (_, i) => pack(tone(i / N))), glow = pack(hex(a.disc));
  for (let y = 0; y < Hh; y++) {
    const t = Math.min(1, (y * px) / (h * a.horizon)) ** 1.6;
    for (let x = 0; x < W; x++) {
      const n = H(x, y); let col = bands[Math.min(N, Math.floor(t * N + n))];
      if (a.glow) { const dx = x * px - a.glow.x, dy = y * px - a.glow.y, q = Math.hypot(dx, dy) / a.glow.r; if (q < 3.4 && n < a.glow.k * Math.max(0, 1 - (q - 1) / 2.4) ** 2.2) col = glow; }
      d[y * W + x] = col;
    }
  }
  if (a.stars) for (let i = 0; i < 150; i++) { const x = Math.floor(H(i, 7) * W), y = Math.floor(H(i, 31) ** 1.4 * Hh * a.horizon * 0.94), big = H(i, 53) > 0.86; d[y * W + x] = 0xffd2f0ff; if (big) for (const [u, v] of [[1, 0], [0, 1], [1, 1]]) if (x + u < W) d[(y + v) * W + x + u] = 0xffd2f0ff; }
  g.putImageData(im, 0, 0);
}
