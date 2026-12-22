/**
 * The memory of the app: who has been wrong, by how much, where, when, and together with whom.
 *
 * For each source it keeps decayed error sums at three depths:
 *   everywhere  ->  this place  ->  this place at this time of day
 * A thin sample at one depth borrows from the depth above it, so a source with four days of
 * history at one place is judged mostly on its wider record until it earns its own.
 *
 * It also keeps how errors move together. Many weather services repackage the same American or
 * European model. If two sources always miss in the same direction, their votes are one opinion.
 */

export const VARS = ['t', 'd', 'w', 'g', 'hi', 'lo', 'rh', 'rd', 'amt'] as const;
/** t temp, d dew point, w wind, g gust, hi/lo daily extremes, rh hourly rain, rd daily rain, amt rain amount (log). */
export type Var = (typeof VARS)[number];

export const LEADS = 5; // 0-24 h, 24-48, 48-96, 96-168, beyond
export const leadBucket = (h: number) => (h < 24 ? 0 : h < 48 ? 1 : h < 96 ? 2 : h < 168 ? 3 : 4);
export const daypart = (localHour: number) => Math.floor((((localHour % 24) + 24) % 24) / 6); // night, morning, afternoon, evening

export const CONTEXTS = ['wet', 'storm', 'windy', 'hot', 'cold'] as const;
export type Context = (typeof CONTEXTS)[number];

const S = 64, P = 24, D = 4, V = VARS.length, L = LEADS, C = CONTEXTS.length;
/**
 * Settings chosen by replaying 2.6 years of past weather, see collector/replay.ts. Temperature and wind: short memory, each place judged mostly on
 * its own record. Rain: long memory and careful votes, because a wet day is rare and one lucky source proves little.
 */
export const TUNE = { halfLife: 25, mix: 0.8, kPlace: 12, kPart: 15, kCorr: 50, kCtx: 60, kGlobal: 30, rainLife: 90, rainMix: 0.45, rainPlace: 80, rainPart: 150, drift: 2e-6, nudge: 0.012, calm: 0.2 };

const isRain = (v: Var) => v === 'rh' || v === 'rd' || v === 'amt';

/** What a source is assumed to be worth before it has any record: typical error per lead bucket. */
const PRIOR_RMSE: Record<Var, number[]> = {
  t: [1.9, 2.1, 2.5, 3.2, 4], d: [2, 2.2, 2.6, 3.4, 4.2], w: [7, 7.5, 8.5, 10, 11], g: [11, 12, 13, 15, 17],
  hi: [2, 2.2, 2.7, 3.6, 4.5], lo: [2, 2.2, 2.6, 3.3, 4], rh: [0.26, 0.27, 0.29, 0.31, 0.32],
  rd: [0.36, 0.38, 0.41, 0.45, 0.47], amt: [0.8, 0.85, 0.95, 1.1, 1.2],
};
const N_PRIOR = 25;

export interface SkillDump { v: 1; sources: string[]; places: string[]; days: number; e: Record<string, string>; platt: Record<string, number[]> }

export class SkillBook {
  sources: string[] = [];
  places: string[] = [];
  /** How many days of verified weather went into this. */
  days = 0;
  private g = new Float32Array(V * L * S * 3);           // everywhere
  private p = new Float32Array(V * L * S * P * 3);       // by place
  private h = new Float32Array(V * L * S * P * D * 3);   // by place and part of day
  private c = new Float32Array(V * S * C * 2);           // by weather context: n, sum of squared error
  private co = new Float32Array(V * L * S * S * 2);      // pairs: n, sum of products
  /** Coefficients of the rain model, see rain.ts. */
  platt: Record<string, number[]> = {};

  src(id: string) { let i = this.sources.indexOf(id); if (i < 0) { if (this.sources.length >= S) return -1; i = this.sources.push(id) - 1; } return i; }
  place(id: string) { let i = this.places.indexOf(id); if (i < 0) { if (this.places.length >= P) return -1; i = this.places.push(id) - 1; } return i; }

  /** Old mistakes fade: half the weight every 25 days for temperature and wind, so a model upgrade shows up within weeks, and every 90 for rain. */
  age(days: number) {
    for (const a of [this.g, this.p, this.h, this.c, this.co]) { const each = a.length / V; for (let v = 0; v < V; v++) { const f = 0.5 ** (days / (isRain(VARS[v]) ? TUNE.rainLife : TUNE.halfLife)); for (let i = v * each; i < (v + 1) * each; i++) a[i] *= f; } }
    this.days += days;
  }

  private add(a: Float32Array, i: number, e: number, w: number) { a[i] += w; a[i + 1] += w * e; a[i + 2] += w * e * e; }

  /** errs: forecast minus observed, per source. Pass weight < 1 when samples are strongly autocorrelated. */
  learn(v: Var, lead: number, place: string, part: number, errs: [string, number][], ctx: Context[] = [], weight = 1) {
    const vi = VARS.indexOf(v), li = leadBucket(lead), pi = this.place(place);
    const res: [number, number][] = [];
    for (const [id, e] of errs) {
      const s = this.src(id);
      if (s < 0 || !Number.isFinite(e)) continue;
      const r = e - this.bias(v, lead, place, part, id); // judge a source on what is left after its known habits
      res.push([s, r]);
      this.add(this.g, ((vi * L + li) * S + s) * 3, e, weight);
      if (pi >= 0) {
        this.add(this.p, (((vi * L + li) * S + s) * P + pi) * 3, e, weight);
        this.add(this.h, ((((vi * L + li) * S + s) * P + pi) * D + part) * 3, e, weight);
      }
      for (const x of ctx) { const k = ((vi * S + s) * C + CONTEXTS.indexOf(x)) * 2; this.c[k] += weight; this.c[k + 1] += weight * r * r; }
    }
    for (let a = 0; a < res.length; a++) for (let b = a; b < res.length; b++) {
      const [i, x] = res[a], [j, y] = res[b];
      const k = ((vi * L + li) * S + Math.min(i, j)) * S + Math.max(i, j);
      this.co[k * 2] += weight; this.co[k * 2 + 1] += weight * x * y;
    }
  }

  private at(v: Var, lead: number, place: string, part: number, id: string) {
    const vi = VARS.indexOf(v), li = leadBucket(lead), s = this.sources.indexOf(id), pi = this.places.indexOf(place);
    if (s < 0) return null;
    const G = ((vi * L + li) * S + s) * 3, PP = (((vi * L + li) * S + s) * P + pi) * 3, H = ((((vi * L + li) * S + s) * P + pi) * D + part) * 3;
    return { vi, li, s, pi, G, PP, H };
  }

  /** Known habit of a source here: runs warm at night, overdoes gusts, and so on. */
  bias(v: Var, lead: number, place: string, part: number, id: string): number {
    if (v === 'rh' || v === 'rd') return 0; // rain chances are corrected through reliability instead
    const k = this.at(v, lead, place, part, id);
    if (!k) return 0;
    const b0 = this.g[k.G + 1] / (this.g[k.G] + TUNE.kGlobal);
    if (k.pi < 0) return b0;
    const kPlace = v === 'amt' ? TUNE.rainPlace : TUNE.kPlace, kPart = v === 'amt' ? TUNE.rainPart : TUNE.kPart, b1 = (this.p[k.PP + 1] + kPlace * b0) / (this.p[k.PP] + kPlace);
    return (this.h[k.H + 1] + kPart * b1) / (this.h[k.H] + kPart);
  }

  /** Typical size of the error that remains once the habit is removed. */
  rmse(v: Var, lead: number, place: string, part: number, id: string, ctx: Context[] = []): number {
    const prior = PRIOR_RMSE[v][leadBucket(lead)] ** 2 * 1.35; // newcomers start slightly below par
    const k = this.at(v, lead, place, part, id);
    if (!k) return Math.sqrt(prior);
    // Rain votes are used as they come, so there a steady habit is simply an error and stays in the count.
    const raw = v === 'rh' || v === 'rd', pure = (a: Float32Array, i: number) => Math.max(0, a[i + 2] - (!raw && a[i] > 0 ? a[i + 1] ** 2 / a[i] : 0));
    const m0 = (pure(this.g, k.G) + N_PRIOR * prior) / (this.g[k.G] + N_PRIOR);
    let m = m0;
    if (k.pi >= 0) {
      const rain = isRain(v), kPlace = rain ? TUNE.rainPlace : TUNE.kPlace, kPart = rain ? TUNE.rainPart : TUNE.kPart, m1 = (pure(this.p, k.PP) + kPlace * m0) / (this.p[k.PP] + kPlace);
      m = (pure(this.h, k.H) + kPart * m1) / (this.h[k.H] + kPart);
    }
    for (const x of ctx) { // relative skill in this kind of weather, compared with the source's own average
      const i = ((k.vi * S + k.s) * C + CONTEXTS.indexOf(x)) * 2, n = this.c[i];
      if (n > 1) m *= ((this.c[i + 1] / n / m0) * n + TUNE.kCtx) / (n + TUNE.kCtx);
    }
    return Math.sqrt(m);
  }

  /** Samples behind a source for a variable, all places. */
  evidence(v: Var, id: string) {
    const s = this.sources.indexOf(id), vi = VARS.indexOf(v);
    if (s < 0) return 0;
    let n = 0; for (let l = 0; l < L; l++) n += this.g[((vi * L + l) * S + s) * 3];
    return n;
  }

  /** How alike two sources' mistakes are, 0 to 1. */
  likeness(v: Var, lead: number, a: string, b: string): number {
    const vi = VARS.indexOf(v), li = leadBucket(lead), i = this.sources.indexOf(a), j = this.sources.indexOf(b);
    const prior = 0.55;
    if (i < 0 || j < 0) return prior;
    const at = (x: number, y: number) => (((vi * L + li) * S + Math.min(x, y)) * S + Math.max(x, y)) * 2;
    const n = this.co[at(i, j)];
    if (n < 2) return prior;
    const vii = this.co[at(i, i) + 1] / this.co[at(i, i)], vjj = this.co[at(j, j) + 1] / this.co[at(j, j)];
    const r = this.co[at(i, j) + 1] / n / Math.sqrt(Math.max(1e-9, vii * vjj));
    return Math.max(0, Math.min(0.985, (r * n + prior * TUNE.kCorr) / (n + TUNE.kCorr)));
  }

  /**
   * Votes for this variable, here, at this lead. Sums to 1.
   * Minimum-variance combination of the sources (Bates and Granger, 1969) with shrunken
   * correlations and no negative votes, then pulled part way back toward plain skill weights,
   * because fully optimal weights chase noise.
   */
  votes(v: Var, lead: number, place: string, part: number, ids: string[], ctx: Context[] = []): number[] {
    const n = ids.length;
    if (n <= 1) return ids.map(() => 1);
    const sd = ids.map((id) => this.rmse(v, lead, place, part, id, ctx));
    const inv = sd.map((x) => 1 / x ** 2), si = inv.reduce((a, b) => a + b, 0);
    let live = ids.map((_, i) => i), w = new Array(n).fill(0);
    for (let pass = 0; pass < n; pass++) {
      const A = live.map((i) => live.map((j) => (i === j ? 1.04 : this.likeness(v, lead, ids[i], ids[j])) * sd[i] * sd[j]));
      const x = solve(A, live.map(() => 1)), sum = x.reduce((a, b) => a + b, 0);
      const bad = live.filter((_, k) => x[k] / sum <= 0);
      if (!bad.length || live.length <= 2) { w = new Array(n).fill(0); live.forEach((i, k) => (w[i] = Math.max(0, x[k] / sum))); break; }
      live = live.filter((i) => !bad.includes(i));
    }
    const mix = isRain(v) ? TUNE.rainMix : TUNE.mix, tot = w.reduce((a, b) => a + b, 0) || 1;
    return w.map((x, i) => mix * (x / tot) + (1 - mix) * (inv[i] / si));
  }

  dump(): SkillDump {
    const pack = (a: Float32Array) => { // sparse: index gaps and values
      const out: string[] = []; let last = -1;
      for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 1e-3) { out.push(`${(i - last).toString(36)}:${Number(a[i].toPrecision(4))}`); last = i; }
      return out.join(' ');
    };
    const platt: Record<string, number[]> = {}; for (const k in this.platt) platt[k] = this.platt[k].map((x) => Math.round(x * 1e4) / 1e4);
    return { v: 1, sources: this.sources, places: this.places, days: Math.round(this.days), e: { g: pack(this.g), p: pack(this.p), h: pack(this.h), c: pack(this.c), co: pack(this.co) }, platt };
  }

  static load(d: SkillDump): SkillBook {
    const b = new SkillBook();
    b.sources = [...d.sources]; b.places = [...d.places]; b.days = d.days;
    const un = (s: string, a: Float32Array) => { let i = -1; if (s) for (const t of s.split(' ')) { const q = t.indexOf(':'); i += parseInt(t.slice(0, q), 36); a[i] = Number(t.slice(q + 1)); } };
    un(d.e.g, b.g); un(d.e.p, b.p); un(d.e.h, b.h); un(d.e.c, b.c); un(d.e.co, b.co);
    b.platt = structuredClone(d.platt);
    return b;
  }
}

/** Gaussian elimination with partial pivoting. Matrices here are at most ~40 wide. */
export function solve(A: number[][], y: number[]): number[] {
  const n = y.length, M = A.map((r, i) => [...r, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-9;
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / d; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / (M[r][r] || 1e-9); }
  return x;
}
