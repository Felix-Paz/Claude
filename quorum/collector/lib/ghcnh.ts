/** NOAA GHCNh station files (public domain): what actually happened. */
import { readFileSync } from 'node:fs';

export interface Obs {
  t0: number; // ms, first hour
  t: (number | null)[]; d: (number | null)[]; w: (number | null)[]; g: (number | null)[];
  /** 1 rain reported within the hour, 0 a report without rain, null no report. */
  wet: (number | null)[];
  storm: boolean[]; snow: boolean[];
  /** Gauge total for the six hours ending here, mm. */
  r6: (number | null)[];
}

const RAIN = /(RA|DZ|SN|SG|GR|PL|SH|TS)/;

export function parseGhcnh(file: string, from: number, to: number): Obs {
  const lines = readFileSync(file, 'utf8').split('\n'), head = lines[0].split('|');
  const ix = (n: string) => head.indexOf(n);
  const I = { date: ix('DATE'), t: ix('temperature'), d: ix('dew_point_temperature'), w: ix('wind_speed'), g: ix('wind_gust'), r: ix('precipitation'), r6: ix('precipitation_6_hour'), wx: ['pres_wx_MW1', 'pres_wx_MW2', 'pres_wx_AU1', 'pres_wx_AU2'].map(ix) };
  const n = Math.round((to - from) / 36e5) + 1, nul = () => new Array(n).fill(null);
  const o: Obs = { t0: from, t: nul(), d: nul(), w: nul(), g: nul(), wet: nul(), storm: new Array(n).fill(false), snow: new Array(n).fill(false), r6: nul() };
  const num = (s: string, lo: number, hi: number) => { if (!s) return null; const x = Number(s); return x >= lo && x <= hi ? x : null; };
  for (let k = 1; k < lines.length; k++) {
    const c = lines[k].split('|'); if (c.length < 50) continue;
    const ms = Date.parse(c[I.date] + 'Z'), h = Math.round((ms - from) / 36e5);
    if (h < 0 || h >= n) continue;
    o.t[h] ??= num(c[I.t], -45, 50); o.d[h] ??= num(c[I.d], -50, 35);
    const w = num(c[I.w], 0, 70), g = num(c[I.g], 0, 90);
    if (w != null) o.w[h] ??= w * 3.6;
    if (g != null) o.g[h] = Math.max(o.g[h] ?? 0, g * 3.6);
    const wx = I.wx.map((i) => c[i]).filter(Boolean);
    // "Recent" (codes 20-29) and "in the vicinity" (13-17) are not rain at the station now.
    const now = wx.some((x) => { const code = Number(x.split(':')[1]); return RAIN.test(x) && !x.startsWith('VC') && !(code >= 13 && code <= 29); });
    o.wet[h] = Math.max(o.wet[h] ?? 0, now ? 1 : 0);
    if (wx.some((x) => /TS/.test(x) && !x.startsWith('VC'))) o.storm[h] = true;
    if (now && wx.some((x) => /SN/.test(x))) o.snow[h] = true;
    if (new Date(ms).getUTCHours() % 6 === 0) { const r = c[I.r6] || c[I.r]; if (r) o.r6[h] = num(r, 0, 300); }
  }
  return o;
}
