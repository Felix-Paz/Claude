/**
 * Turns 45 years of reanalysis into what the app ships:
 *  - normals: 53 weeks of smoothed climatology per place
 *  - enso: how a warm or cold Pacific has shifted each season there
 *  - winters: every ski season at Cerro Catedral since 1981, rebuilt hour by hour
 * tsx climate.ts eraDir out.json obs2025 obs2026
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PLACES } from '../src/engine/places';
import { snowShare, snowRatio } from '../src/engine/snow';
import { STATIONS } from '../src/engine/places';
import { solve } from '../src/engine/skill';
import { parseGhcnh } from './lib/ghcnh';

const [dir, out, ...obsDirs] = process.argv.slice(2);
interface Part { t0: number; step: number; d: (number | null)[][] }
const load = (f: string): Part[] => JSON.parse(readFileSync(`${dir}/${f}.json`, 'utf8'));
const H = 36e5, D = 24 * H, T0 = Date.UTC(1981, 0, 1);
const N = Math.floor((Date.UTC(2026, 11, 15) - T0) / H);

/** One continuous hourly (or 6-hourly) series per point. Later files win where they overlap. */
function series(parts: Part[], k: number) {
  const step = parts[0].step, a = new Float32Array(Math.ceil(N / step)).fill(NaN);
  for (const p of parts) p.d[k].forEach((v, i) => { const j = Math.round((p.t0 - T0) / H / step) + i; if (v !== null && j >= 0 && j < a.length) a[j] = v; });
  return a;
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (i - l); };
const r1 = (x: number) => Math.round(x * 10) / 10, r2 = (x: number) => Math.round(x * 100) / 100;
const corr = (x: number[], y: number[]) => { const a = mean(x), b = mean(y); let sxy = 0, sx = 0, sy = 0; x.forEach((v, i) => { sxy += (v - a) * (y[i] - b); sx += (v - a) ** 2; sy += (y[i] - b) ** 2; }); return sxy / Math.sqrt(sx * sy); };

const files = { t: load('places-temperature_2m'), p: load('places-precipitation'), g: load('places-wind_gusts_10m'), c: load('places-cloud_cover') };

// Monthly climate indices from the same reanalysis.
const months = (parts: Part[], pts: number[]) => {
  const S = pts.map((k) => series(parts, k)), step = parts[0].step, acc: Record<string, number[]> = {};
  for (let i = 0; i < S[0].length; i++) { const v = mean(S.map((s) => s[i])); if (Number.isFinite(v)) (acc[new Date(T0 + i * step * H).toISOString().slice(0, 7)] ??= []).push(v); }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, mean(v)]));
};
/** Anomaly against a 1991–2020 month mean, with the warming trend taken out so El Niño isn't confused with it. */
const anomalies = (m: Record<string, number>, scale: boolean) => {
  const o: Record<string, number> = {};
  for (let mo = 1; mo <= 12; mo++) {
    const ks = Object.keys(m).filter((k) => +k.slice(5) === mo), xs = ks.map((k) => +k.slice(0, 4)), ys = ks.map((k) => m[k]);
    const mx = mean(xs), my = mean(ys), b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    const res = ys.map((y, i) => y - my - b * (xs[i] - mx)), sd = Math.sqrt(mean(res.map((r) => r * r)));
    ks.forEach((k, i) => (o[k] = scale ? res[i] / sd : res[i]));
  }
  return o;
};
const nino = anomalies(months(load('nino-temperature_2m'), [...Array(12).keys()]), false);
const ring = load('rings-pressure_msl'), mid = anomalies(months(ring, [0, 1, 2, 3, 4, 5, 6, 7]), true), pol = anomalies(months(ring, [8, 9, 10, 11, 12, 13, 14, 15]), true);
const sam = Object.fromEntries(Object.keys(mid).map((k) => [k, (mid[k] - pol[k]) / 1.8]));

interface Day { doy: number; y: number; ym: string; hi: number; lo: number; mm: number; g: number; c: number }
const GROUND = 1283; // height of the reanalysis cell over Cerro Catedral
/** Yearly wave [mean, cos, sin] of station minus reanalysis for daily highs and lows. */
function stationOffset(id: keyof typeof STATIONS, days: Day[]) {
  const rows: { a: number; hi: number; lo: number }[] = [];
  obsDirs.forEach((dir, k) => {
    const y = 2025 + k, t0 = Date.UTC(y, 0, 1), o = parseGhcnh(`${dir}/${STATIONS[id].ghcnh}.psv`, t0, Math.min(Date.UTC(y + 1, 0, 1), Date.UTC(2026, 11, 14)));
    for (const d of days) { if (d.y !== y) continue; const x = o.t.slice(d.doy * 24 + 3, d.doy * 24 + 27).filter((v): v is number => v != null); if (x.length >= 20) rows.push({ a: (2 * Math.PI * d.doy) / 365.25, hi: Math.max(...x) - d.hi, lo: Math.min(...x) - d.lo }); }
  });
  const fit = (f: (r: typeof rows[0]) => number) => { const X = rows.map((r) => [1, Math.cos(r.a), Math.sin(r.a)]); return solve([0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((s, x) => s + x[i] * x[j], 0))), [0, 1, 2].map((i) => X.reduce((s, x, n) => s + x[i] * f(rows[n]), 0))); };
  const r = { hi: fit((x) => x.hi), lo: fit((x) => x.lo) };
  console.log('  offset', id, rows.length, 'days', r.hi.map((x) => x.toFixed(1)).join(' '), '|', r.lo.map((x) => x.toFixed(1)).join(' '));
  return r;
}
const places: Record<string, unknown> = {};
PLACES.forEach((pl, k) => {
  const t = series(files.t, k), p = series(files.p, k), g = series(files.g, k).map((x) => x * 3.6), c = series(files.c, k);
  const days: Day[] = [];
  for (let i = 3; i + 24 <= N; i += 24) { // local midnight is 03 UTC everywhere here
    const s = (a: Float32Array) => Array.from(a.subarray(i, i + 24)).filter(Number.isFinite);
    const tt = s(t), pp = s(p), gg = s(g), cc = s(c); if (tt.length < 24 || pp.length < 24) continue;
    const dt = new Date(T0 + i * H - 3 * H), y = dt.getUTCFullYear();
    days.push({ y, ym: dt.toISOString().slice(0, 7), doy: Math.floor((dt.getTime() - Date.UTC(y, 0, 1)) / D), hi: Math.max(...tt), lo: Math.min(...tt), mm: pp.reduce((a, b) => a + b, 0), g: gg.length ? Math.max(...gg) : NaN, c: cc.length ? mean(cc) : NaN });
  }
  // The reanalysis averages a 25 km square. Two years of thermometer readings show how the real spot differs, by season.
  // An airport on the river says little about open country an hour inland, so there the reanalysis stands as it is.
  const st = STATIONS[pl.station], away = Math.hypot(st.lat - pl.lat, (st.lon - pl.lon) * Math.cos((pl.lat * Math.PI) / 180)) * 111;
  const off = away > 40 && !pl.ski ? { hi: [0, 0, 0], lo: [0, 0, 0] } : pl.ski ? { hi: [0.0065 * (GROUND - pl.elev), 0, 0], lo: [0.0045 * (GROUND - pl.elev), 0, 0] } : stationOffset(pl.station, days);
  for (const d of days) { const a = (2 * Math.PI * d.doy) / 365.25; d.hi += off.hi[0] + off.hi[1] * Math.cos(a) + off.hi[2] * Math.sin(a); d.lo += off.lo[0] + off.lo[1] * Math.cos(a) + off.lo[2] * Math.sin(a); }
  const recent = days.filter((d) => d.y >= 1996); // thirty years: the climate you actually live in
  const weeks = Array.from({ length: 53 }, (_, w) => {
    const near = recent.filter((d) => { const x = Math.abs(d.doy - w * 7); return Math.min(x, 365 - x) <= 10; });
    const wet = near.filter((d) => d.mm >= 1), cl = near.map((d) => d.c).filter(Number.isFinite);
    return [r1(mean(near.map((d) => d.hi))), r1(mean(near.map((d) => d.lo))), r1(q(near.map((d) => d.hi), .1)), r1(q(near.map((d) => d.hi), .9)), r1(q(near.map((d) => d.lo), .1)), r1(q(near.map((d) => d.lo), .9)),
      r2(wet.length / near.length), r1(mean(wet.map((d) => d.mm))), r1(q(wet.map((d) => d.mm), .9)), Math.round(mean(near.map((d) => d.g).filter(Number.isFinite))), Math.round(mean(cl))];
  });
  // Season response to the Pacific: slope per +1 °C of Niño 3.4 and how reliable it has been (correlation).
  const enso = ['12 01 02', '03 04 05', '06 07 08', '09 10 11'].map((s) => {
    const ms = s.split(' '), rows: { n: number; hi: number; mm: number }[] = [];
    for (let y = 1982; y <= 2026; y++) {
      const ks = ms.map((m) => `${m === '12' ? y - 1 : y}-${m}`), dd = days.filter((d) => ks.includes(d.ym)); if (dd.length < 85) continue;
      rows.push({ n: mean(ks.map((x) => nino[x])), hi: mean(dd.map((d) => d.hi)), mm: dd.reduce((a, d) => a + d.mm, 0) });
    }
    const slope = (f: (r: typeof rows[0]) => number) => { const mx = mean(rows.map((r) => r.n)), my = mean(rows.map(f)); return rows.reduce((a, r) => a + (r.n - mx) * (f(r) - my), 0) / rows.reduce((a, r) => a + (r.n - mx) ** 2, 0); };
    const mm = mean(rows.map((r) => r.mm));
    return { hi: r2(slope((r) => r.hi)), rain: r2(slope((r) => r.mm) / mm), rHi: r2(corr(rows.map((r) => r.n), rows.map((r) => r.hi))), rRain: r2(corr(rows.map((r) => r.n), rows.map((r) => r.mm))), mm: Math.round(mm) };
  });
  places[pl.id] = { weeks, enso };
  console.log(pl.name.padEnd(15), 'Jan', weeks[2].slice(0, 2).join('/'), 'Jul', weeks[28].slice(0, 2).join('/'), 'rain/yr', Math.round(days.reduce((a, d) => a + d.mm, 0) / 45.9), 'ENSO rain DJF/MAM/JJA/SON', enso.map((e) => `${e.rain}(${e.rRain})`).join(' '));
});

// Every winter at Cerro Catedral, hour by hour, at three heights.
const ci = PLACES.findIndex((p) => p.ski), T = series(files.t, ci), P = series(files.p, ci), G = series(files.g, ci).map((x) => x * 3.6), ski = PLACES[ci].ski!;
const winters = [];
for (let y = 1981; y <= 2026; y++) {
  const a = Math.round((Date.UTC(y, 3, 1) - T0) / H), b = Math.round((Date.UTC(y, 9, 15) - T0) / H), at: Record<string, unknown> = {};
  for (const [name, z] of Object.entries(ski)) {
    let swe = 0, cm = 0, h24: number[] = [], powder = 0, first = '', last = '', deep = 0; const jun = Math.round((Date.UTC(y, 5, 1) - T0) / H), oct = Math.round((Date.UTC(y, 9, 1) - T0) / H); const curve: number[] = [], fall: number[] = [];
    for (let i = a; i < b; i++) {
      const tz = T[i] - 6.2 * (z - GROUND) / 1000, s = P[i] * snowShare(tz), fresh = s * snowRatio(tz) / 10;
      swe = Math.max(0, swe + s - Math.max(0, tz) * 0.115); // about 2.8 mm of melt per degree-day
      if (i >= jun && i < oct) cm += fresh;
      h24.push(fresh); if (h24.length > 24) h24.shift();
      if (i >= jun && i < oct && (i - jun) % 168 === 167) fall.push(Math.round(cm)); // snow fallen since 1 June, week by week
      if ((i - a) % 24 === 23) { const f = h24.reduce((x, v) => x + v, 0); if (f >= 15 && i >= jun && i < oct) powder++; const day = new Date(T0 + i * H).toISOString().slice(5, 10); if (swe >= 120) { deep++; first ||= day; last = day; } curve.push(Math.round(swe)); }
    }
    at[name] = { cm: Math.round(cm), powder, deep, first, last, peak: Math.max(...curve), curve: curve.filter((_, i) => i % 7 === 0), ...(name === 'mid' ? { fall } : {}) };
  }
  const win = [5, 6, 7, 8].map((m) => `${y}-0${m + 1}`), hold = (() => { let n = 0; for (let i = a + 61 * 24; i < b - 14 * 24; i += 24) if (Math.max(...G.subarray(i + 12, i + 21)) >= 70) n++; return n; })();
  winters.push({ y, nino: r2(mean(win.map((k) => nino[k]))), summer: r2(mean([`${y - 1}-12`, `${y}-01`, `${y}-02`].map((k) => nino[k]).filter((v) => v !== undefined))), sam: r2(mean(win.map((k) => sam[k]))), t: r2(mean(Array.from(T.subarray(a + 61 * 24, b - 14 * 24)))), hold, at });
}
type W = { y: number; nino: number; summer: number; sam: number; at: Record<string, { cm: number; powder: number; deep: number; first: string; peak: number }> };
const w = winters as unknown as W[], cm = w.map((x) => x.at.mid.cm);
console.log('mid cm mean', Math.round(mean(cm)), 'min/max', Math.min(...cm), Math.max(...cm), 'last ten mean', Math.round(mean(cm.slice(-10))));
console.log('snow vs: Niño', r2(corr(w.map((x) => x.nino), cm)), 'Niño summer before', r2(corr(w.slice(1).map((x) => x.summer), cm.slice(1))), 'SAM', r2(corr(w.map((x) => x.sam), cm)), 'year', r2(corr(w.map((x) => x.y), cm)));
console.log(w.map((x) => `${x.y}:${x.at.base.cm}/${x.at.mid.cm}/${x.at.top.cm} n${x.nino} s${x.sam} ${x.at.mid.first}`).join('\n'));
const last = Object.keys(nino).sort().slice(-14);
writeFileSync(out, JSON.stringify({ made: new Date().toISOString().slice(0, 10), fields: ['hi', 'lo', 'hi10', 'hi90', 'lo10', 'lo90', 'wet', 'mm', 'mm90', 'gust', 'cloud'], places, winters, nino: last.map((k) => [k, r2(nino[k])]), sam: last.map((k) => [k, r2(sam[k])]) }));
