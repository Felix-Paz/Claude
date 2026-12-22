/**
 * Puts every source on one clock and settles on one forecast.
 *
 * Each value is a weighted vote. The weights come from the skill book (who has been right about
 * this variable, at this place, this far ahead, at this time of day, in this kind of weather).
 * Known habits are removed first, wild outliers are softened, and a source that is about to run
 * out of forecast fades instead of dropping off a cliff.
 */
import { SkillBook, daypart, type Context, type Var } from './skill';
import { STATIONS, type StationId } from './places';
import { amounts, atLeast, ballot, poolRain, smear, type RainVote , type Tail } from './rain';
import { sane } from './sane';
import { sun, sunTimes } from './sun';
import { snowRatio, snowShare } from './snow';
import { anyThunder, nearby, thunderShare, withLightning, type Lightning, type Nearby } from './storms';

export type Field = 't' | 'rh' | 'p' | 'pop' | 'w' | 'g' | 'wd' | 'c' | 'uv' | 'vis' | 'fz' | 'cape' | 'ridge';
export type Kind = 'physics' | 'ai' | 'ensemble' | 'blend' | 'local';
type Row = (number | null)[];
/** One source. Hourly rows share the forecast's clock; `days` is for sources that only speak in days or in member counts. */
export interface Voice { id: string; name: string; kind: Kind; made?: number; v: Partial<Record<Field, Row>>; days?: Record<string, { hi?: number; lo?: number; mm?: number; pop?: number }> }
export interface Report { at: number; t: number | null; w: number | null; g?: number | null; wet: boolean | null; storm?: boolean; elev: number; name: string }
/** What is happening this minute: lightning seen from space, and whether someone standing there says it is raining. */
export interface Live { flashes?: Lightning | null; told?: Told | null }
export interface Told { at: number; wet: boolean }
export interface Where { id: string; station?: string; lat: number; lon: number; elev: number; utc: number }

export type Sky = 'clear' | 'few' | 'cloudy' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'heavy' | 'storm' | 'snow' | 'sleet';
export interface Hour {
  at: number; lh: number; t: number; t0: number; t1: number; feels: number; rh: number; w: number; g: number; wd: number; c: number; uv: number;
  vis: number | null; fz: number | null; ridge: number | null; cape: number; p: number; mm: number; storm: number; snow: number; sky: Sky; alt: number;
}
export interface Ballot { id: string; name: string; kind: Kind; w: number; mm: number; says: number }
export interface Window { from: number; to: number; p: number; mm0: number; mm1: number; tail: Tail | null; /** When it rains, it probably thunders. */ thunder: boolean; peak: number; snow: boolean }
export interface Day {
  at: number; date: string; hi: number; lo: number; hi0: number; hi1: number; lo0: number; lo1: number; p: number; pLeft: number; /** Chance of a millimetre or more: rain that wets the ground. */ p1: number; /** Chance of ten or more: a soaking. */ p10: number; mm: number; mm0: number; mm1: number; tail: Tail | null;
  w: number; g: number; wd: number; uv: number; c: number; snow: number; /** Chance of thunder. */ storm: number; /** When it rains, it probably thunders. */ thunder: boolean; sky: Sky; rise: number | null; set: number | null; windows: Window[]; ballots: Ballot[];
  /** 0 split down the middle, 1 everyone says the same. */
  agree: number; hours: [number, number];
}
export interface Forecast { where: Where; now: number; made: number; start: number; hours: Hour[]; days: Day[]; voices: { id: string; name: string; kind: Kind; made?: number }[]; report: Report | null; /** The nearest lightning right now. */ bolts: Nearby | null; nowIndex: number }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ok = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);

export function feelsLike(t: number, rh: number, w: number): number {
  let f = t;
  if (t <= 12 && w > 5) { const k = w ** 0.16, wc = 13.12 + 0.6215 * t - 11.37 * k + 0.3965 * t * k; f = t + (Math.min(wc, t) - t) * clamp((12 - t) / 3, 0, 1); }
  if (t >= 25) {
    const F = t * 1.8 + 32, R = rh;
    const hi = (-42.379 + 2.04901523 * F + 10.14333127 * R - 0.22475541 * F * R - 6.83783e-3 * F * F - 5.481717e-2 * R * R + 1.22874e-3 * F * F * R + 8.5282e-4 * F * R * R - 1.99e-6 * F * F * R * R - 32) / 1.8;
    f = t + (Math.max(hi, t - 1) - t) * clamp((t - 25) / 3, 0, 1);
  }
  return f;
}
/** Clear-sky UV from sun height, thinned by cloud. Used where no source offers UV. */
const uvFrom = (alt: number, c: number, elev: number) => (alt <= 0 ? 0 : 12.4 * Math.sin((alt * Math.PI) / 180) ** 2.3 * (1 + elev / 1e4) * (1 - 0.7 * (c / 100) ** 3));

/**
 * How much of an airport's correction still holds some kilometres away: for temperature and wind, and for rain.
 * Fitted on 88 days of reports, 19 September to 16 December 2026, from four airports 6 to 23 km apart (docs/PLAN.md).
 */
export const reach = (km: number): [air: number, rain: number] => [1 / (1 + km / 9), Math.exp(-km / 60)];

/** How much "it is raining now" still says about the hours after it. Measured at the airports themselves, over the same 88 days. */
const LASTS = [0.92, 0.6, 0.35, 0.2, 0];
const nudge = (p: number, wet: boolean, q: number) => (wet ? Math.max(p, p + (1 - p) * q * 0.9) : p * (1 - 0.55 * q));

/** Bridges holes of up to six hours, so one missing hour never ends the forecast. */
function mend(r: (number | null)[]) {
  let last = -1, out = r; for (let i = 0; i < r.length; i++) { if (!ok(r[i])) continue; const n = i - last; if (last >= 0 && n > 1 && n <= 7) { if (out === r) out = [...r]; for (let j = 1; j < n; j++) out[last + j] = r[last]! + ((r[i]! - r[last]!) * j) / n; } last = i; } return out;
}

export function fuse(where: Where, start: number, now: number, voices: Voice[], book: SkillBook, report: Report | null = null, { flashes, told }: Live = {}): Forecast {
  const clean = sane(voices.map((v) => v.v)); voices = voices.map((v, i) => ({ ...v, v: clean[i] }));
  voices = voices.map((v) => ({ ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => [k, k === 'wd' ? r : mend(r!)])) }));
  // A fresh run starts at its own hour, not at midnight. Hold the first value back over the gap.
  const lead0 = Math.min(...voices.map((v) => v.v.t?.findIndex(ok) ?? -1).filter((i) => i >= 0));
  if (lead0 > 0 && Number.isFinite(lead0)) voices = voices.map((v) => ({ ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => { const i = r!.findIndex(ok); return [k, i > 0 && i <= 24 ? r!.map((x, j) => (j < i ? (k === 'p' ? 0 : r![i]) : x)) : r]; })) }));
  const n = Math.max(...voices.flatMap((v) => Object.values(v.v).map((r) => r!.length)), 0), key = where.station ?? where.id;
  const base = Math.max(0, Math.floor((now - start) / 3600)), memo = new Map<string, number[]>();
  const lh = (h: number) => (((start + h * 3600 + where.utc) / 3600) % 24 + 24) % 24;
  // The last hour each source covers, so its vote can fade over the final half day.
  const end = new Map(voices.map((v) => [v.id, Math.max(0, ...(['t', 'p', 'w'] as Field[]).map((f) => (v.v[f] ? v.v[f]!.findLastIndex(ok) : 0)))]));
  const fade = (id: string, h: number) => clamp((end.get(id)! - h + 1) / 12, 0.08, 1);
  const votes = (v: Var, h: number, ids: string[], ctx: Context[]) => {
    const lead = Math.max(0, h - base), part = daypart(lh(h)), k = `${v}|${lead < 24 ? 0 : lead < 48 ? 1 : lead < 96 ? 2 : lead < 168 ? 3 : 4}|${part}|${ids}|${ctx}`;
    let w = memo.get(k); if (!w) memo.set(k, (w = book.votes(v, lead, key, part, ids, ctx)));
    const f = ids.map((id, i) => w![i] * fade(id, h)), s = f.reduce((a, b) => a + b, 0) || 1; return f.map((x) => x / s);
  };
  /** One number from many: habits removed, outliers softened. Returns the value and an honest spread. */
  const settle = (v: Var, h: number, have: { id: string; y: number }[], ctx: Context[]) => {
    const lead = Math.max(0, h - base), part = daypart(lh(h)), ids = have.map((x) => x.id), w = votes(v, h, ids, ctx);
    const y = have.map((x) => x.y - book.bias(v, lead, key, part, x.id)), sd = ids.map((id) => book.rmse(v, lead, key, part, id, ctx));
    let m = y.reduce((a, b, i) => a + b * w[i], 0), u = w;
    if (y.length > 3) for (let pass = 0; pass < 2; pass++) { const r = y.map((b, i) => w[i] * Math.min(1, (2.2 * sd[i]) / Math.max(1e-6, Math.abs(b - m)))), s = r.reduce((a, b) => a + b, 0); u = r.map((x) => x / s); m = y.reduce((a, b, i) => a + b * u[i], 0); }
    const spread = y.reduce((a, b, i) => a + u[i] * (b - m) ** 2, 0), hist = (u.reduce((a, x, i) => a + x * sd[i], 0) * (ids.length > 2 ? 0.78 : 1)) ** 2;
    return { m, sd: Math.sqrt(0.55 * hist + 0.45 * 1.6 * spread) };
  };
  const rows = (f: Field, h: number) => voices.flatMap((v) => { const y = v.v[f]?.[h]; return ok(y) ? [{ id: v.id, y }] : []; });
  const avg = (f: Field, h: number) => { const r = rows(f, h); return r.length ? r.reduce((a, x) => a + x.y, 0) / r.length : null; };
  const med = (f: Field, h: number) => { const r = rows(f, h).map((x) => x.y).sort((a, b) => a - b); return r.length ? r[r.length >> 1] : null; };

  const hours: Hour[] = [];
  for (let h = 0; h < n; h++) {
    const at = start + h * 3600, T = rows('t', h); if (!T.length) break;
    const mean = avg('p', h) ?? 0, ctx: Context[] = mean > 0.3 ? ['wet'] : [];
    const t = settle('t', h, T, ctx), W = rows('w', h), w = W.length ? settle('w', h, W, ctx).m : 0, G = rows('g', h), g = G.length ? settle('g', h, G, ctx).m : w * 1.5;
    const wd = (() => { let x = 0, y = 0; for (const v of voices) { const d = v.v.wd?.[h], s = v.v.w?.[h] ?? 1; if (ok(d)) { x += Math.sin((d * Math.PI) / 180) * s; y += Math.cos((d * Math.PI) / 180) * s; } } return x || y ? ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360 : 0; })();
    const rv: RainVote[] = voices.flatMap((v) => { const mm = v.v.p ? smear(v.v.p, h) : null, pop = v.v.pop?.[h] ?? null; return mm == null && pop == null ? [] : [{ id: v.id, mm, pop }]; });
    const pr = rv.length ? poolRain(book, 'h', Math.max(0, h - base), key, daypart(lh(h)), rv, ctx) : null;
    const c = clamp(avg('c', h) ?? 40, 0, 100), alt = sun((at + 1800) * 1000, where.lat, where.lon).alt, rh = clamp(avg('rh', h) ?? 65, 5, 100);
    const wt = pr ? votes('amt', h, rv.map((x) => x.id), []) : [], mm = rv.reduce((a, x, i) => a + (x.mm ?? 0) * wt[i], 0), cape = avg('cape', h) ?? 0;
    hours.push({ at, lh: Math.floor(lh(h)), t: t.m, t0: t.m - 1.28 * t.sd, t1: t.m + 1.28 * t.sd, feels: 0, rh, w: Math.max(0, w), g: Math.max(w * 1.15, g), wd, c, uv: med('uv', h) ?? uvFrom(alt, c, where.elev), vis: med('vis', h), fz: med('fz', h), ridge: med('ridge', h), cape, p: pr?.p ?? 0, mm, storm: 0, snow: 0, sky: 'clear', alt });
  }
  // What the airport reads right now corrects the next hours: fully on its own ground, less and less with time and with distance.
  const st = STATIONS[where.station as StationId], km = st ? Math.hypot(st.lat - where.lat, (st.lon - where.lon) * Math.cos((where.lat * Math.PI) / 180)) * 111 : 0, heard = !!report && now - report.at < 5400, said = told && now - told.at < 4 * 3600 && now >= told.at - 60 && !(heard && report!.at - told.at > 3600) ? told : null; // someone on the spot beats an airport, until the airport knows an hour more
  if (report && hours[base] && heard) {
    const e = (report.elev - where.elev) * 0.0065, dt = ok(report.t) ? clamp(report.t + e - hours[base].t, -6, 6) : 0, dw = ok(report.w) ? clamp(report.w - hours[base].w, -20, 20) : 0;
    const [near, rain] = reach(km);
    for (let k = 0; k < 14 && hours[base + k]; k++) {
      const ft = near * Math.exp(-k / 5.1), fw = 0.9 * near * Math.exp(-k / 5), x = hours[base + k]; x.t += dt * ft; x.t0 += dt * ft; x.t1 += dt * ft; x.w = Math.max(0, x.w + dw * fw); x.g = Math.max(x.g + dw * fw, x.w * 1.15);
      if (report.wet != null && k < 4 && !said) { x.p = nudge(x.p, report.wet, LASTS[k] * rain); if (report.wet && k === 0 && km < 15) x.mm = Math.max(x.mm, 0.3); }
      if (report.storm && k < 4) x.storm = [0.95, 0.56, 0.32, 0.21][k] * Math.exp(-km / 32); // how often thunder at an airport is still there k hours later
    }
  }
  if (said) for (let k = 0; k < 5 && hours[base + k]; k++) {
    const x = hours[base + k], tau = Math.max(0, (x.at - said.at) / 3600), i = Math.floor(tau); if (i >= 4) break; x.p = nudge(x.p, said.wet, LASTS[i] + (LASTS[i + 1] - LASTS[i]) * (tau - i)); if (said.wet && k === 0) x.mm = Math.max(x.mm, 0.3);
  }
  for (const x of hours) {
    x.feels = feelsLike(x.t, x.rh, x.w); x.storm = Math.max(x.storm, x.p * thunderShare(x.cape));
    const ahead = flashes ? (Math.max(now, x.at) - flashes.at) / 3600 : 9; if (flashes && x.at + 3600 > now && ahead < 4.5 && now - flashes.at < 3600) Object.assign(x, withLightning(x.p, x.storm, flashes, ahead, said ? 0 : heard && report!.wet != null ? 1 - reach(km)[1] : 1));
    const share = snowShare(x.t, x.rh); x.snow = share * x.mm * snowRatio(x.t) / 10; x.sky = skyOf(x, share);
  }

  // Days
  const days: Day[] = [];
  const first = Math.round(((24 - lh(0)) % 24)); // first local midnight on the clock
  for (let a = first; a + 24 <= hours.length; a += 24) {
    const hs = hours.slice(a, a + 24), at = hs[0].at, date = new Date((at + where.utc) * 1000).toISOString().slice(0, 10), mid = a + 12;
    const sums = voices.flatMap((v) => {
      const q = v.days?.[date], r = v.v.p?.slice(a + 1, a + 25), today = a <= base && base < a + 24;
      // A run that began this morning has no early hours. For today it counts all the same, with the others' word for what it missed.
      const full = r && r.length === 24 && (r.filter(ok).length >= 22 || (today && r.slice(base - a).filter(ok).length >= 22 - (base - a))), mm = full ? r.reduce<number>((s, x, i) => s + (x ?? (today ? avg('p', a + 1 + i) : 0) ?? 0), 0) : q?.mm ?? null;
      return mm == null && q?.pop == null ? [] : [{ v, mm, pop: q?.pop ?? null }];
    });
    const ctx: Context[] = sums.reduce((s, x) => s + (x.mm ?? 0), 0) / (sums.length || 1) > 3 ? ['wet'] : [], lead = Math.max(0, mid - base);
    const pr = sums.length ? poolRain(book, 'd', lead, key, 2, sums.map((x) => ({ id: x.v.id, mm: x.mm, pop: x.pop })), ctx) : null;
    const wa = votes('amt', mid, sums.map((x) => x.v.id), []), said = sums.map((x, i) => ({ mm: x.mm ?? 0, w: wa[i] }));
    const p = Math.max(pr?.p ?? 0, ...hs.map((x) => x.p)), A = amounts(said); let { mm0, mm1, tail } = A;
    // How much neighbouring hours repeat each other, chosen so the hours add up to the day.
    const sum = hs.reduce((s, x) => s + Math.log(1 - x.p), 0), k = Math.min(1, Math.log(1 - Math.min(p, 0.985)) / Math.min(-1e-6, sum));
    const chance = (i: number, j: number) => { let s = 0, m = 0; for (let q = i; q < j; q++) { s += Math.log(1 - hours[q].p); m = Math.max(m, hours[q].p); } return Math.max(m, 1 - Math.exp(k * s)); };
    const ext = (v: 'hi' | 'lo') => {
      const have = voices.flatMap((o) => { const r = o.v.t?.slice(a, a + 24), q = o.days?.[date]?.[v]; return r && r.length === 24 && r.every(ok) ? [{ id: o.id, y: v === 'hi' ? Math.max(...(r as number[])) : Math.min(...(r as number[])) }] : ok(q) ? [{ id: o.id, y: q }] : []; });
      const s = have.length ? settle(v, mid, have, ctx) : { m: v === 'hi' ? Math.max(...hs.map((x) => x.t)) : Math.min(...hs.map((x) => x.t)), sd: 2 };
      return s;
    };
    const hi = ext('hi'), lo = ext('lo');
    // Pull the hourly curve onto the day's agreed high and low, so the two never disagree on screen.
    const H = Math.max(...hs.map((x) => x.t)), L = Math.min(...hs.map((x) => x.t));
    if (H - L > 0.5 && a > base) for (const x of hs) { const f = (x.t - L) / (H - L), d = (lo.m + f * (hi.m - lo.m) - x.t) * 0.85; x.t += d; x.t0 += d; x.t1 += d; x.feels += d; }
    const from = Math.max(a, base), left = from < a + 24 ? chance(from, a + 24) : 0, st = sunTimes(at * 1000, where.lat, where.lon);
    const g = Math.max(...hs.map((x) => x.g)), gi = hs.findIndex((x) => x.g === g), storm = anyThunder(hs.map((x) => x.storm)), snow = hs.reduce((s, x) => s + x.snow, 0);
    // For today, count only what is still to come. Rain that already fell is no longer a forecast.
    const rest = a <= base && base < a + 24 ? sums.map((x) => { const r = x.v.v.p?.slice(base + 1, a + 25); return r?.length ? r.reduce<number>((q, y) => q + (y ?? 0), 0) : x.mm ?? 0; }) : null;
    if (rest) ({ mm0, mm1, tail } = amounts(rest.map((mm, i) => ({ mm, w: wa[i] }))));
    const wsum = (pr?.w ?? []).reduce((s, x) => s + x, 0) || 1;
    const ballots: Ballot[] = sums.map((x, i) => ({ id: x.v.id, name: x.v.name, kind: x.v.kind, w: (pr!.w[i] ?? 0) / wsum, mm: rest ? rest[i] : x.mm ?? 0, says: rest ? ballot('d', { id: x.v.id, mm: rest[i] }).any : pr!.ballots[i].any })).sort((x, y) => y.w - x.w);
    const yes = ballots.reduce((s, x) => s + x.w * x.says, 0);
    const day: Day = {
      at, date, hi: a > base ? hi.m : Math.max(...hs.map((x) => x.t)), lo: a > base ? lo.m : Math.min(...hs.map((x) => x.t)), hi0: hi.m - 1.28 * hi.sd, hi1: hi.m + 1.28 * hi.sd, lo0: lo.m - 1.28 * lo.sd, lo1: lo.m + 1.28 * lo.sd,
      p, pLeft: left, p1: atLeast(1, p, said, lead), p10: atLeast(10, p, rest ? rest.map((mm, i) => ({ mm, w: wa[i] })) : said, lead), mm: said.reduce((s, x) => s + x.mm * x.w, 0), mm0, mm1, tail, w: hs.reduce((s, x) => s + x.w, 0) / 24, g, wd: hs[gi].wd, uv: Math.max(...hs.map((x) => x.uv)), c: (() => { const d = hs.filter((x) => x.alt > 0); return d.length ? d.reduce((s, x) => s + x.c, 0) / d.length : 50; })(),
      snow, storm, thunder: stormy(storm, p), sky: 'clear', rise: st.rise && st.rise / 1000, set: st.set && st.set / 1000, windows: [], ballots, agree: Math.abs(yes - 0.5) * 2, hours: [a, a + 24],
    };
    // A spell that is under way is described by what is left of it.
    const ahead = (i: number, j: number) => (i < base && j > base ? base : i);
    day.windows = windows(hours, a, a + 24, (i, j) => chance(ahead(i, j), j), (i, j) => amounts(voices.flatMap((v) => { const q = ahead(i, j), r = v.v.p?.slice(q > i ? q + 1 : Math.max(0, i - 1), j + 2); return r?.some(ok) ? [{ mm: r.reduce<number>((s, x) => s + (x ?? 0), 0), w: wa[sums.findIndex((y) => y.v.id === v.id)] ?? 0.02 }] : []; })), p, day.thunder);
    day.sky = daySky(day, hs);
    if (rest && base > a) { const l = hs.slice(base - a), left1 = anyThunder(l.map((x) => x.storm)); for (const w of day.windows) if (w.to > now) w.thunder = stormy(left1, left) && share(hs.filter((x) => x.at >= Math.max(w.from, hours[base].at) && x.at < w.to)) >= 0.25; day.sky = daySky({ ...day, p: left, mm: rest.reduce((s, x, i) => s + x * wa[i], 0), storm: left1, thunder: stormy(left1, left), snow: l.reduce((s, x) => s + x.snow, 0), c: l.reduce((s, x) => s + x.c, 0) / l.length }, l); }
    days.push(day);
  }
  return { where, now, made: Math.max(0, ...voices.map((v) => v.made ?? 0)), start, hours, days, voices: voices.map(({ id, name, kind, made }) => ({ id, name, kind, made })), report, bolts: flashes && now - flashes.at < 3600 ? nearby(flashes, now) : null, nowIndex: Math.min(base, hours.length - 1) };
}

/**
 * When rain and thunder go by the name of "storms". Of the days that earned the name six in ten had thunder, and nine in
 * ten of the wet days with thunder earned it (88 days, six airports). The same line holds for what is left of a day.
 */
const stormy = (storm: number, p: number) => storm >= 0.45 * p;
const share = (hs: Hour[]) => hs.reduce((s, x) => s + x.storm, 0) / Math.max(0.01, hs.reduce((s, x) => s + x.p, 0));

/** Stretches of the day when rain is most likely, for "from about 4 pm until midnight". */
function windows(hs: Hour[], a: number, b: number, chance: (i: number, j: number) => number, range: (i: number, j: number) => ReturnType<typeof amounts>, p: number, thunder: boolean): Window[] {
  if (p < 0.2) return [];
  const top = Math.max(...hs.slice(a, b).map((x) => x.p)), cut = Math.max(0.12, top * 0.55), out: [number, number][] = [];
  for (let i = a; i < b; i++) if (hs[i].p >= cut) { const l = out.at(-1); if (l && i - l[1] <= 2) l[1] = i + 1; else out.push([i, i + 1]); }
  return out.map(([i, j]) => { const seg = hs.slice(i, j), { mm0, mm1, tail } = range(i, j), m = seg.reduce((q, x, k) => (x.p > seg[q].p ? k : q), 0); return { from: hs[i].at, to: hs[j - 1].at + 3600, p: chance(i, j), mm0, mm1, tail, thunder: thunder && share(seg) >= 0.25, peak: seg[m].at, snow: seg.reduce((s, x) => s + x.snow, 0) > 0.5 }; })
    .filter((w) => w.p >= 0.2).sort((x, y) => y.p - x.p).slice(0, 3).sort((x, y) => x.from - y.from);
}

function skyOf(x: Hour, share: number): Sky {
  if (x.p >= 0.5 || (x.p >= 0.38 && x.mm >= 0.5)) {
    if (share > 0.7) return 'snow'; if (share > 0.3) return 'sleet';
    if (x.storm >= 0.3 * x.p) return 'storm';
    return x.mm >= 4 ? 'heavy' : x.mm >= 0.4 ? 'rain' : 'drizzle';
  }
  if (x.vis != null && x.vis < 900 && x.rh > 93) return 'fog';
  return x.c < 18 ? 'clear' : x.c < 48 ? 'few' : x.c < 82 ? 'cloudy' : 'overcast';
}
function daySky(d: Day, hs: Hour[]): Sky {
  if (d.p >= 0.5) {
    if (d.snow >= 1 && d.hi < 5) return 'snow';
    if (d.thunder) return 'storm';
    return d.mm >= 15 ? 'heavy' : d.mm >= 1.2 ? 'rain' : 'drizzle';
  }
  const f = hs.filter((x) => x.sky === 'fog' && x.alt > 0).length; if (f >= 4) return 'fog';
  return d.c < 20 ? 'clear' : d.c < 48 ? 'few' : d.c < 82 ? 'cloudy' : 'overcast';
}
