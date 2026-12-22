/**
 * What each model said one to seven days ahead, for every hour since early 2024, at the airports that mark the forecasts.
 * Open-Meteo keeps this in its Previous Runs API (free, non-commercial, CC BY 4.0).
 *   tsx fetch-previous.ts outDir from to
 */
import { existsSync, writeFileSync } from 'node:fs';
import { STATIONS } from '../src/engine/places';
import { SOURCES } from '../src/data/sources';

const [out, from, to] = process.argv.slice(2), HOST = 'https://previous-runs-api.open-meteo.com/v1/forecast', DAY = 864e5, SPAN = 182;
export const AHEAD = [1, 2, 3, 5, 7], FIELDS = { t: 'temperature_2m', p: 'precipitation', w: 'wind_speed_10m' } as const;
/** Younger models join later. AICON is not in this archive. */
const SINCE: Record<string, string> = { hres: '2025-10-01', aifs: '2025-02-20', aigfs: '2026-01-01', hgefs: '2026-01-01', ukmo: '2024-03-01', aicon: 'never' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function ask(q: URLSearchParams): Promise<Record<string, (number | null)[]>> {
  for (let i = 0; ; i++) {
    const r = await fetch(`${HOST}?${q}`, { signal: AbortSignal.timeout(90000) }).catch((e: Error) => e);
    if (!(r instanceof Error) && r.ok) return ((await r.json()) as { hourly: Record<string, (number | null)[]> }).hourly;
    const why = r instanceof Error ? r.message : ((await r.json().catch(() => null)) as { reason?: string } | null)?.reason ?? `HTTP ${r.status}`;
    if (/daily/i.test(why) || i > 12) throw new Error(why);
    await wait(/hourly/i.test(why) ? 600e3 : /minutely/i.test(why) ? 62e3 : 4000 * (i + 1));
  }
}
const jobs = SOURCES.filter((s) => s.api && s.kind !== 'ensemble' && SINCE[s.id] !== 'never').flatMap((s) => Object.entries(STATIONS).map(([id, p]) => ({ s, id, p }))).filter((j) => !existsSync(`${out}/${j.s.id}.${j.id}.json`));
const t0 = Date.parse(from), hours = Math.round((Date.parse(to) - t0) / 36e5) + 24; let done = 0;
await Promise.all([0, 1, 2].map(async () => {
  for (let j; (j = jobs.shift()); ) {
    const rows: Record<string, (number | null)[]> = {}; let any = 0;
    for (let a = Math.max(t0, Date.parse(SINCE[j.s.id] ?? from)); a <= Date.parse(to); a += SPAN * DAY) {
      const h = await ask(new URLSearchParams({ latitude: `${j.p.lat}`, longitude: `${j.p.lon}`, elevation: `${j.p.elev}`, models: j.s.api!, hourly: Object.values(FIELDS).flatMap((f) => AHEAD.map((n) => `${f}_previous_day${n}`)).join(','), start_date: iso(a), end_date: iso(Math.min(a + (SPAN - 1) * DAY, Date.parse(to))), timeformat: 'unixtime', timezone: 'GMT' }));
      const at = Math.round((h.time[0]! * 1000 - t0) / 36e5);
      for (const [k, f] of Object.entries(FIELDS)) for (const n of AHEAD) { const row = (rows[k + n] ??= new Array(hours).fill(null)); h[`${f}_previous_day${n}`]?.forEach((x, i) => { if (x != null) { row[at + i] = x; any++; } }); }
    }
    writeFileSync(`${out}/${j.s.id}.${j.id}.json`, JSON.stringify({ from, rows })); console.log(++done, j.s.id, j.id, any);
  }
}));
