/** Snow physics shared by the forecast, the snowpack tracker and the winter archive. */

/** Share of precipitation that lands as snow at an air temperature (°C), a little warmer in dry air. */
export const snowShare = (t: number, rh = 85) => {
  const tw = wetBulb(t, rh);
  return Math.min(1, Math.max(0, (1.6 - tw) / 1.9));
};
/** Stull (2011) wet-bulb approximation. */
export const wetBulb = (t: number, rh: number) =>
  t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) + 0.00391838 * rh ** 1.5 * Math.atan(0.023101 * rh) - 4.686035;
/** Fresh snow depth per unit of water. Patagonian snow is maritime: heavy near zero, never as light as Utah's. */
export const snowRatio = (t: number) => (t >= 0 ? 7 : t > -12 ? 7 + -t * 0.8 : 15);

/* ---------- The mountain, hour by hour ---------- */
import type { Forecast } from './fuse';
import { tr } from './words';

export type Band = 'base' | 'mid' | 'top';
export const BANDS: Band[] = ['top', 'mid', 'base'];
export type Surface = 'none' | 'patchy' | 'powder' | 'heavy' | 'wind' | 'packed' | 'wet' | 'corn' | 'ice';
/** What it is called, and what it is like to ski, in English and Spanish. */
const SURFACES: Record<Surface, [string, string, string, string]> = {
  none: ['No snow', 'Bare ground.', 'Sin nieve', 'Suelo pelado.'],
  patchy: ['Patches', 'Old snow in the gullies, not enough to ski.', 'Manchones', 'Nieve vieja en las canaletas, no alcanza para esquiar.'],
  powder: ['Powder', 'Dry, light and untouched where the wind left it alone.', 'Polvo', 'Seca, liviana e intacta donde el viento no llegó.'],
  heavy: ['Heavy fresh snow', 'New but damp. Slower turns, tired legs.', 'Nieve nueva pesada', 'Nueva pero húmeda. Giros más lentos, piernas cansadas.'],
  wind: ['Wind-packed', 'The wind has moved and pressed it. Firm on the ridges, deeper in the lee.', 'Venteada', 'El viento la movió y la apretó. Dura en los filos, más honda a reparo.'],
  packed: ['Packed powder', 'Firm, grippy, easy to ski.', 'Polvo compacta', 'Firme, con agarre, fácil de esquiar.'],
  wet: ['Wet snow', 'Thawing or rained on. Heavy and slow.', 'Nieve húmeda', 'Derretida o llovida. Pesada y lenta.'],
  corn: ['Spring corn', 'Frozen overnight, softened by the sun. Best late morning.', 'Nieve primavera', 'Se congela de noche y el sol la ablanda. Mejor a media mañana.'],
  ice: ['Icy', 'Thawed and froze again. Sharpen the edges.', 'Hielo', 'Se derritió y volvió a congelar. Conviene afilar los cantos.'],
};
export const surfaceWord = (s: Surface) => tr(SURFACES[s][0], SURFACES[s][2]), surfaceSay = (s: Surface) => tr(SURFACES[s][1], SURFACES[s][3]);
/** Everything the tracker needs to remember about a height. `swe` is the pack as millimetres of water. */
export interface Pack { swe: number; fresh: number; since: number; thaw: number; cycles: number; blown: number; frozen: boolean; rain: number }
export const newPack = (swe = 0): Pack => ({ swe, fresh: 0, since: 999, thaw: 0, cycles: 0, blown: 0, frozen: true, rain: 0 });
/** One hour of weather on the snowpack. Melt is about 2.8 mm of water per degree-day, the same rate used for the winter archive. */
export function stepPack(p: Pack, t: number, rh: number, mm: number, wind: number): { pack: Pack; cm: number } {
  const share = snowShare(t, rh), s = mm * share, cm = (s * snowRatio(t)) / 10, wet = mm * (1 - share), q = { ...p };
  q.swe = Math.max(0, p.swe + s - Math.max(0, t) * 0.115); q.fresh = p.fresh * 0.985 + cm; q.since = cm > 0.3 ? 0 : p.since + 1; q.rain = p.rain * 0.9 + wet;
  if (cm > 0.3) { q.thaw = 0; q.cycles = 0; if (p.since > 24) q.blown = 0; }
  if (t > 1) q.thaw = Math.min(48, q.thaw + 1);
  if (wind >= 45 && t < 0) q.blown = Math.min(24, q.blown + 1);
  const f = t < -1.2 ? true : t > 0.6 ? false : p.frozen; if (f && !p.frozen && q.thaw >= 3) q.cycles++; q.frozen = f; return { pack: q, cm };
}
export function surface(p: Pack, t: number): Surface {
  if (p.swe < 18) return 'none'; if (p.swe < 70) return 'patchy';
  if (p.rain > 1.5 || (t > 2 && p.cycles < 3)) return 'wet';
  if (p.cycles >= 3) return t > 0.3 ? 'corn' : 'ice';
  if (p.thaw >= 4 && p.frozen) return 'ice';
  if (p.fresh >= 8 && p.since < 60) return p.blown >= 5 ? 'wind' : t > -2 ? 'heavy' : 'powder';
  return p.blown >= 10 ? 'wind' : p.swe < 18 ? 'none' : 'packed';
}
/** Air temperature at a height, using the reported freezing level where there is one. */
export function atHeight(t: number, elev: number, z: number, fz: number | null): number {
  let lapse = 6.2; if (fz != null && fz > elev + 400 && t > 1) lapse = 0.5 * lapse + 0.5 * Math.min(9, Math.max(3.5, (t / (fz - elev)) * 1000));
  return t - (lapse * (z - elev)) / 1000;
}
/** How far you can see, in km: cloud on the slope, falling snow, and snow picked up by the wind. */
export function sight(t: number, rh: number, c: number, snowMm: number, wind: number, z: number, elev: number, tBase: number, loose: boolean): number {
  const td = tBase - (100 - rh) / 5, cloudBase = elev + Math.max(0, tBase - td) * 125; let v = 30;
  if (snowMm > 0.05) v = Math.min(v, 1.05 / snowMm ** 0.72);
  if (c > 70 && z > cloudBase + 60) v = Math.min(v, 0.15 + (100 - c) * 0.02);
  if (loose && t < -1 && wind > 45) v = Math.min(v, 0.9 * Math.exp(-(wind - 45) / 18));
  return Math.max(0.05, v);
}

export interface SkiHour { at: number; t: Record<Band, number>; cm: Record<Band, number>; wind: number; gust: number; see: number; surf: Record<Band, Surface> }
export interface SkiDay { date: string; at: number; cm: Record<Band, number>; /** likely range */ range: Record<Band, [number, number]>; line: number; wind: number; gust: number; see: number; hold: number; surf: Record<Band, Surface>; tMid: number; score: number }
export interface Mountain { hours: SkiHour[]; days: SkiDay[]; pack: Record<Band, Pack>; now: SkiHour }

export function mountain(f: Forecast, ski: Record<Band, number>, start: Record<Band, Pack>): Mountain {
  const hours: SkiHour[] = [], packs = { ...start }, i0 = f.nowIndex; let nowPack = { ...start };
  for (const h of f.hours) {
    const wind = Math.max(h.ridge ?? 0, h.w * 1.6 + 8), gust = Math.max(wind * 1.3, h.g * 1.15), t = {} as SkiHour['t'], cm = {} as SkiHour['cm'], surf = {} as SkiHour['surf'], ahead = hours.length >= i0;
    for (const b of BANDS) { t[b] = atHeight(h.t, f.where.elev, ski[b], h.fz); const s = stepPack(packs[b], t[b], h.rh, h.mm, b === 'base' ? h.w : wind); if (ahead) packs[b] = s.pack; cm[b] = s.cm; surf[b] = surface(packs[b], t[b]); }
    if (hours.length === i0) nowPack = { ...packs };
    hours.push({ at: h.at, t, cm, wind, gust, surf, see: sight(t.mid, h.rh, h.c, h.mm * snowShare(t.mid, h.rh), wind, ski.mid + 250, f.where.elev, h.t, packs.mid.fresh > 3) });
  }
  const days = f.days.map((d) => {
    const hs = hours.slice(...d.hours), src = f.hours.slice(...d.hours), open = hs.slice(9, 17), sum = (b: Band) => hs.reduce((s, x) => s + x.cm[b], 0), cm = { base: sum('base'), mid: sum('mid'), top: sum('top') };
    const wind = Math.max(...open.map((x) => x.wind)), gust = Math.max(...open.map((x) => x.gust)), see = [...open.map((x) => x.see)].sort((a, b) => a - b)[3], span = (b: Band): [number, number] => (d.mm > 0.1 ? [(d.mm0 * cm[b]) / d.mm, (d.mm1 * cm[b]) / d.mm] : [0, 0]);
    const wet = src.filter((x) => x.mm > 0.1), at = wet.length ? wet : src, zero = at.reduce((s, x) => s + (x.fz ?? f.where.elev + (x.t / 6.2) * 1000), 0) / at.length, line = Math.max(0, Math.round((zero - 250) / 50) * 50);
    const hold = Math.min(0.97, Math.max(0, (wind - 42) / 38)), surf = { base: open[4].surf.base, mid: open[4].surf.mid, top: open[4].surf.top };
    const q: Record<Surface, number> = { none: 0, patchy: 0.5, powder: 10, heavy: 7, wind: 6, packed: 8, wet: 4, corn: 8, ice: 3 };
    const score = q[surf.mid] <= 0.5 && q[surf.top] <= 0.5 ? 0 : Math.max(0, Math.min(10, (q[surf.mid] * 0.6 + q[surf.top] * 0.4) * (1 - hold * 0.6) * (see > 2 ? 1 : see > 0.7 ? 0.85 : 0.6)));
    return { date: d.date, at: d.at, cm, range: { base: span('base'), mid: span('mid'), top: span('top') }, line, wind, gust, see, hold, surf, tMid: open[4].t.mid, score };
  });
  return { hours, days, pack: nowPack, now: hours[i0] };
}

/* ---------- The season ---------- */
export interface Winter { y: number; nino: number; summer: number; sam: number; t: number; hold: number; at: Record<Band, { cm: number; powder: number; deep: number; first: string; last: string; peak: number; curve: number[] }> }
export interface Season { year: number; normal: number; expect: number; lo: number; hi: number; below: number; near: number; above: number; like: Winter[]; summer: number; curve: { normal: number[]; low: number[]; high: number[]; like: number[] }; best: [number, number]; opens: string; powder: number; hold: number }
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length), quant = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
/**
 * What kind of winter is coming. Looks at every winter since 1981 that followed a similar Pacific,
 * then pulls that answer most of the way back to normal, because the link is real but weak.
 */
export function season(winters: Winter[], summerNino: number, year: number, anomaly?: { snow: number; skill: number }): Season {
  const cm = winters.map((w) => w.at.mid.cm), normal = mean(cm), kernel = winters.map((w) => (Number.isFinite(w.summer) ? Math.exp(-(((w.summer - summerNino) / 0.7) ** 2) / 2) : 0)), S = kernel.reduce((a, b) => a + b, 0) || 1;
  const n = S * S / (kernel.reduce((a, b) => a + b * b, 0) || 1), trust = Math.min(0.55, n / (n + 9)), analog = cm.reduce((a, x, i) => a + x * kernel[i], 0) / S; let expect = normal + (analog - normal) * trust;
  if (anomaly) expect *= 1 + anomaly.snow * anomaly.skill;
  const lowT = quant(cm, 1 / 3), highT = quant(cm, 2 / 3), share = (f: (x: number) => boolean) => cm.reduce((a, x, i) => a + (f(x) ? kernel[i] : 0), 0) / S, shift = anomaly ? anomaly.snow * anomaly.skill * 0.9 : 0;
  let below = share((x) => x < lowT) * trust + (1 - trust) / 3 - shift, above = share((x) => x > highT) * trust + (1 - trust) / 3 + shift; below = Math.min(0.85, Math.max(0.08, below)); above = Math.min(0.85, Math.max(0.08, above));
  const like = winters.map((w, i) => ({ w, k: kernel[i] })).filter((x) => x.k > 0.3).sort((a, b) => b.k - a.k).slice(0, 7).map((x) => x.w).sort((a, b) => a.y - b.y);
  const len = winters[0].at.mid.curve.length, wk = Array.from({ length: len }, (_, i) => i), line = (ws: Winter[], q: number) => wk.map((i) => Math.round(quant(ws.map((w) => w.at.mid.curve[i] ?? 0), q)));
  const solid = wk.map((i) => winters.filter((w) => (w.at.mid.curve[i] ?? 0) >= 150).length / winters.length), first = solid.findIndex((x) => x >= 0.75), lastI = solid.findLastIndex((x) => x >= 0.75), opens = [...winters.map((w) => w.at.mid.first).filter(Boolean)].sort();
  const spread = (quant(cm, 0.8) - quant(cm, 0.2)) / 2;
  return { year, normal, expect, lo: Math.max(120, expect - spread), hi: expect + spread, below, above, near: 1 - below - above, like, summer: summerNino, curve: { normal: line(winters, 0.5), low: line(winters, 0.2), high: line(winters, 0.8), like: like.length > 2 ? line(like, 0.5) : [] }, best: [first, lastI], opens: opens[opens.length >> 1] ?? '', powder: mean(winters.map((w) => w.at.mid.powder)), hold: mean(winters.map((w) => w.hold)) };
}
/** Weeks in the winter archive count from 1 April. */
export const winterWeek = (year: number, w: number) => new Date(Date.UTC(year, 3, 1 + w * 7)).toISOString().slice(0, 10);
