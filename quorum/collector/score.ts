/** Boils a backtest report down to the scoreboard the app shows. tsx score.ts report.json out.json */
import { readFileSync, writeFileSync } from 'node:fs';
const [src, out] = process.argv.slice(2), r = JSON.parse(readFileSync(src, 'utf8')) as { from: string; to: string; stations: number; sheet: Record<string, Record<string, [number, number][]>>; rel: number[][] };
const pick = (k: string, d = 2) => Object.fromEntries(Object.entries(r.sheet[k]).map(([n, a]) => [n, a.slice(0, 7).map(([c, s]) => (c > 60 ? Math.round((s / c) * 10 ** d) / 10 ** d : null))]));
writeFileSync(out, JSON.stringify({ from: r.from, to: r.to, stations: r.stations, t: pick('t'), hi: pick('hi'), wind: pick('w', 1), rain: pick('rainDay', 3), hit: pick('rainDayHit', 3), mm: pick('mm'), rel: r.rel }));
