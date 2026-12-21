/** Boils the running score sheet down to what the app shows. tsx score.ts sheet.json out.json */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Sheet } from './judge';
export function board(r: Sheet) {
  const pick = (k: string, d = 2) => Object.fromEntries(Object.entries(r.sheet[k] ?? {}).map(([n, a]) => [n, a.slice(0, 7).map(([c, s]) => (c > 60 ? Math.round((s / c) * 10 ** d) / 10 ** d : null))]).filter(([, a]) => (a as (number | null)[]).some((x) => x != null)));
  return { from: r.from, to: r.to, stations: r.stations, t: pick('t'), hi: pick('hi'), wind: pick('w', 1), rain: pick('rainDay', 3), hit: pick('rainDayHit', 3), mm: pick('mm'), rel: r.rel };
}
if (process.argv[1]?.endsWith('score.ts')) writeFileSync(process.argv[3], JSON.stringify(board(JSON.parse(readFileSync(process.argv[2], 'utf8')))));
