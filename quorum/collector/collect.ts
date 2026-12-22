/**
 * Runs once an hour. Asks whoever is worth asking, checks yesterday's answers against what happened, and leaves
 * a handful of files for the app.  tsx collect.ts stateDir outDir
 * Every step stands alone: if a service is down the rest carry on, and the app never sees the difference.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { PLACES, PRACTICE, STATIONS, type StationId } from '../src/engine/places';
import { SkillBook, type SkillDump } from '../src/engine/skill';
import { fuse, type Forecast, type Voice } from '../src/engine/fuse';
import { sane } from '../src/engine/sane';
import { newPack, stepPack, atHeight, BANDS, type Band, type Pack } from '../src/engine/snow';
import type { Climate, LongRange } from '../src/engine/outlook';
import { voicesFromOpenMeteo, type OmResponse } from '../src/data/sources';
import { snapshot } from './snapshot';
import { argentine, latestRun } from './smn';
import { ensembles } from './ensembles';
import { ready, Refused, type Clock, type Point } from './feeds';
import { answer, newLedger, plan, refuse, spend, type Feed, type Ledger, type Target } from './quota';
import { farAhead, pacific } from './far';
import { extremes, fallen, forget, lastReport, note, reanalysis, recent, reports, wetHours, type Log } from './observe';
import { judge, type Issue, type Sheet } from './judge';
import { board } from './score';

const [stateDir, outDir] = process.argv.slice(2), H = 3600e3, UTC = -10800, HOURS = 384;
if (!stateDir || !outDir) throw new Error('Usage: tsx collect.ts stateDir outDir');
mkdirSync(`${stateDir}/issued`, { recursive: true }); mkdirSync(`${outDir}/now`, { recursive: true });
const here = new URL('..', import.meta.url).pathname, load = <T>(path: string, or: T): T => { try { return JSON.parse(readFileSync(path, 'utf8')) as T; } catch { return or; } };
const state = <T>(name: string, or: T) => load<T>(`${stateDir}/${name}.json`, or), save = (name: string, v: unknown) => writeFileSync(`${stateDir}/${name}.json`, JSON.stringify(v)), publish = (name: string, v: unknown) => writeFileSync(`${outDir}/${name}.json`, JSON.stringify(v));
const log: string[] = [], say = (s: string) => { log.push(s); console.log(s); };
async function step<T>(name: string, f: () => Promise<T>): Promise<T | null> { const t = Date.now(); try { const r = await f(); say(`${name}: done in ${((Date.now() - t) / 1000).toFixed(1)} s`); return r; } catch (e) { say(`${name}: ${(e as Error).message}`); return null; } }

const now = Date.now(), sec = Math.floor(now / 1000), hourNow = Math.floor(now / H), start = Math.floor((sec + UTC) / 86400) * 86400 - UTC, clock: Clock = { start, hours: HOURS };
const ST = Object.entries(STATIONS).map(([id, s]) => ({ id, ...s, tz: 'America/Argentina/Buenos_Aires' })), PR = Object.entries(PRACTICE).map(([id, s]) => ({ id, ...s, tz: 'America/Argentina/Buenos_Aires' }));
const main: (Point & { tz: string; ski?: unknown })[] = [...PLACES, ...ST], stationOf = (id: string) => PLACES.find((p) => p.id === id)?.station ?? id;

const times = state<Record<string, number>>('times', {}), due = (k: string, hours: number) => now - (times[k] ?? 0) >= hours * H - 10 * 60e3, did = (k: string) => (times[k] = now);
const book = SkillBook.load(state<SkillDump | null>('skill', null) ?? load<SkillDump>(`${here}public/data/skill.json`, null!));
const ledger = state<Ledger>('ledger', newLedger()), seen = state<Log>('seen', {});
/** Answers from services that are not asked every hour, with the clock they were laid on. */
const kept = state<Record<string, Record<string, { start: number; at: number; voice: Voice }>>>('kept', {});
const keep = (point: string, voice: Voice) => { (kept[point] ??= {})[voice.id] = { start, at: now, voice }; };
const slide = (v: Voice, d: number): Voice => (d ? { ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => [k, d > 0 ? r!.slice(d) : [...Array<null>(-d).fill(null), ...r!]])) } : v);
const others = (point: string, maxAge = 26) => Object.values(kept[point] ?? {}).filter((k) => now - k.at < maxAge * H).map((k) => slide(k.voice, Math.round((start - k.start) / 3600)));

/* ---------- 1. What happened ---------- */
const ids = [...ST, ...PR].map((s) => s.id), gap = times.seen ? Math.min(120, Math.ceil((now - times.seen) / H) + 2) : 48;
if (await step('Airport reports', async () => { const list = await reports(ids, gap); if (!list.length) throw new Error('no reports came back'); note(seen, list); return list.length; })) did('seen');
forget(seen, hourNow - 24 * 18);

/* ---------- 2. What everyone says now ---------- */
const om = await step('Weather models', async () => { const r = await snapshot(main, now); if (Object.keys(r[0].runs).length < 3) throw new Error('fewer than three models answered'); return Object.fromEntries(main.map((p, i) => [p.id, r[i] as unknown as OmResponse])); }) ?? state<Record<string, OmResponse> | null>('om', null);
if (!om) throw new Error('No model data now and none saved. Nothing to publish.');

await step('Argentine model', async () => { const run = await latestRun(now); if (!run || run <= (times.smn ?? 0)) return; const v = await argentine(run, main, clock, 72, 6); for (const p of main) keep(p.id, v[p.id]); times.smn = run; });
if (due('ens', 6)) await step('Ensembles', async () => { const { out, failed } = await ensembles(main, clock, UTC); for (const [id, vs] of Object.entries(out)) for (const v of vs) keep(id, v); failed.forEach((x) => say(`  ${x}`)); if (!Object.keys(out).length) throw new Error('none answered'); did('ens'); });

const last = state<Record<string, number>>('doubt', {}), services = ready(process.env), everyone = [...new Set(main.flatMap((p) => others(p.id)).map((v) => v.id))];
const targets: Target[] = [...main.map((p, i) => ({ id: p.id, rank: i, doubt: last[p.id] ?? last[PLACES.find((q) => q.station === p.id)?.id ?? ''] ?? 0.5 })), ...PR.map((p, i) => ({ id: p.id, rank: i, doubt: 0.6, practice: true }))];
/** How much this service would count at this place, where 1 is an average vote. */
const vote = (feed: string, target: string) => { const all = [...new Set([...voicesFromOpenMeteo(om[main[0].id]).map((v) => v.id), ...everyone, ...services.map((s) => s.id)])]; const w = book.votes('rd', 24, stationOf(target), 2, all), t = book.votes('t', 24, stationOf(target), 2, all), i = all.indexOf(feed); return Math.min(2.5, Math.max(0.15, ((w[i] * 2 + t[i]) / 3) * all.length)); };
const asks = plan(services as Feed[], targets, ledger, now, vote), where = Object.fromEntries([...main, ...PR].map((p) => [p.id, p]));
await step(`Services: ${asks.length} questions for ${services.map((s) => s.id).join(', ') || 'nobody'}`, async () => {
  await Promise.all(services.map(async (s) => {
    const list = asks.filter((a) => a.feed === s.id); let good = 0;
    for (const a of list) {
      spend(ledger, s.id, s.cost, now);
      try { keep(a.target, await s.ask(where[a.target], clock, s.key ? process.env[s.key]!.trim() : '', (u, i) => fetch(u, i))); ledger.asked[`${s.id}@${a.target}`] = now; good++; answer(ledger, s.id); }
      catch (e) { const st = e instanceof Refused ? e.status : 0, why = (e as Error).message.replaceAll(s.key ? process.env[s.key]!.trim() : '\0', '***'); say(`  ${s.id} at ${a.target}: ${why}`); refuse(ledger, s.id, why, now); if (st !== 404) break; }
      await new Promise((ok) => setTimeout(ok, 350)); // no one here is in a hurry
    }
    if (list.length) say(`  ${s.id}: ${good} of ${list.length} answered`);
  }));
});

/* ---------- 3. One forecast per place ---------- */
const voicesAt = (id: string, m: OmResponse = om[id]) => { const shift = Math.round((start - (m.hourly.time as number[])[0]) / 3600); return [...voicesFromOpenMeteo(m).map((v) => slide(v, shift)), ...others(id)]; };
const cast = (p: Point, station: string, voices: Voice[]) => fuse({ id: p.id, station, lat: p.lat, lon: p.lon, elev: p.elev, utc: UTC }, start, sec, voices, book, station in STATIONS ? lastReport(seen, station, STATIONS[station as StationId], sec) : null);
const casts: Record<string, Forecast> = {}, doubt: Record<string, number> = {};
for (const p of PLACES) {
  const f = (casts[p.id] = cast(p, p.station, voicesAt(p.id))), d = f.days.slice(0, 4).map((x) => 4 * x.p * (1 - x.p)); doubt[p.id] = Math.max(...d);
  publish(`now/${p.id}`, { at: sec, om: om[p.id], voices: others(p.id).map((v) => ({ ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => [k, r!.slice(0, HOURS)])) })), report: lastReport(seen, p.station, STATIONS[p.station], sec) });
}
save('om', om); save('doubt', doubt);

/* ---------- 4. Keep a copy of today's answers, to be marked later ---------- */
const today = new Date((sec + UTC) * 1000).toISOString().slice(0, 10), utcHour = new Date(now).getUTCHours();
if (utcHour >= 9 && !existsSync(`${stateDir}/issued/${today}.json`)) await step('Filing today’s forecasts', async () => {
  const drill = PR.filter((p) => others(p.id, 14).length), extra = drill.length ? await snapshot(drill, now).catch(() => null) : null, base = Math.floor((sec - start) / 3600), at: Issue['at'] = {};
  const int = (r: (number | null)[] | undefined, k: number, n: number) => r?.slice(0, n).map((x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * k)));
  for (const p of [...ST, ...drill]) {
    const isDrill = p.id in PRACTICE, m = isDrill ? extra?.[drill.indexOf(p)] : om[p.id]; if (!m) continue; const n = isDrill ? 97 : 241, vs = voicesAt(p.id, m as unknown as OmResponse), f = cast(p, p.id, vs);
    at[p.id] = {
      src: sane(vs.map((v) => v.v)).map((r, i) => ({ v: vs[i], r })).map(({ v, r }) => ({ id: v.id, t: int(r.t, 10, n), p: int(r.p, 100, n), w: int(r.w, 1, n), pop: int(r.pop, 100, n), days: v.days && Object.fromEntries(Object.entries(v.days).slice(0, 10)) })),
      own: { t: int(f.hours.map((h) => h.t), 10, n)!, w: int(f.hours.map((h) => h.w), 1, n)!, days: f.days.slice(0, isDrill ? 4 : 10).map((d) => ({ p: d.p, p1: d.p1, mm: d.mm, hi: d.hi, lo: d.lo })) },
    };
  }
  writeFileSync(`${stateDir}/issued/${today}.json`, JSON.stringify({ day: today, start, base, at, hour: base, days: 0 } satisfies Issue));
});

/* ---------- 5. Mark the old ones ---------- */
await step('Checking past forecasts', async () => {
  const days = times.age ? (now - times.age) / 864e5 : 0; if (days) book.age(days); did('age');
  const sheet = state<Sheet | null>('score', null) ?? load<Sheet>(`${here}collector/seed/score.json`, null!), fade = 0.5 ** (days / 90); // the scoreboard is about the last few months
  for (const m of Object.values(sheet.sheet)) for (const a of Object.values(m)) for (const x of a) { x[0] *= fade; x[1] *= fade; } for (const b of sheet.rel) for (let k = 0; k < 3; k++) b[k] *= fade;
  const files = readdirSync(`${stateDir}/issued`).sort(), upto = Math.min(hourNow - 1, Math.max(0, ...Object.values(seen).flatMap((s) => Object.keys(s).map(Number)))); let n = 0;
  const issues = files.map((f) => load<Issue>(`${stateDir}/issued/${f}`, null!)).filter(Boolean), owe = issues.flatMap((i) => i.owed ?? []); let era: Awaited<ReturnType<typeof reanalysis>> | null = null;
  if (owe.length && due('era', 20)) { era = await reanalysis('precipitation', [...ST, ...PR], Math.min(...owe.map((o) => o.h0)), hourNow).catch(() => null); if (era) did('era'); }
  for (const i of issues) { n += judge(book, i, seen, upto, sheet, era, { wetHours, extremes, fallen }); if (now / 1000 - i.start > 18 * 86400) rmSync(`${stateDir}/issued/${i.day}.json`); else writeFileSync(`${stateDir}/issued/${i.day}.json`, JSON.stringify(i)); }
  if (n) sheet.to = new Date((sec + UTC) * 1000 - 864e5).toISOString().slice(0, 10); save('score', sheet); publish('score', board(sheet)); say(`  ${n} answers marked`);
});
save('skill', book.dump()); publish('skill', book.dump());

/* ---------- 6. Months ahead, and the snow on the ground ---------- */
let far = state<Record<string, LongRange>>('far', {});
if (due('far', 20) || PLACES.some((p) => !far[p.id])) await step('Long range', async () => { far = await farAhead(PLACES); save('far', far); did('far'); });
if (Object.keys(far).length) publish('far', far);
// Normals come with the code, so a new place has them at once. Only the Pacific's latest months are remembered between runs.
const climate = load<Climate>(`${here}public/data/climate.json`, null!), months = state<Climate | null>('climate', null)?.nino; if (months && months.at(-1)![0] > climate.nino.at(-1)![0]) climate.nino = months;
if (due('pacific', 20)) await step('Pacific', async () => { const n = await pacific(); if (n && n[0] > climate.nino.at(-1)![0]) { climate.nino.push(n); climate.nino.splice(0, climate.nino.length - 14); } did('pacific'); });
save('climate', climate); publish('climate', climate);

type Snowfile = { at: number; packs: Record<Band, Pack>; fell: Record<Band, number>; /** what had already fallen on 1 June, when the winter count starts */ june?: Record<Band, number> };
const snow = state<Snowfile | null>('pack', null) ?? load<Snowfile>(`${here}public/data/pack.json`, null!);
await step('Snow on the ground', async () => {
  const p = PLACES.find((x) => x.ski)!, f = casts[p.id], from = Math.floor(snow.at / 3600), first = Math.floor(f.start / 3600), old = from < first ? await recent(p, from, first) : new Map<number, { t: number; mm: number; w: number }>(); let blank = 0;
  for (let h = from; h < hourNow; h++) {
    if (new Date(h * H).toISOString().slice(5, 13) === '04-01T03') { snow.fell = { base: 0, mid: 0, top: 0 }; delete snow.june; snow.packs = { base: newPack(), mid: newPack(), top: newPack() }; } // a new season
    if (new Date(h * H).toISOString().slice(5, 13) === '06-01T03') snow.june = { ...snow.fell };
    const x = h >= first ? f.hours[h - first] : null, y = x ? null : old.get(h); if (!x && !y) { blank++; continue; }
    for (const b of BANDS) { const t = x ? atHeight(x.t, p.elev, p.ski![b], x.fz) : y!.t - (6.2 * (p.ski![b] - p.elev)) / 1000, s = stepPack(snow.packs[b], t, x?.rh ?? 85, x?.mm ?? y!.mm, x ? (b === 'base' ? x.w : Math.max(x.ridge ?? 0, x.w * 1.6 + 8)) : y!.w); snow.packs[b] = s.pack; snow.fell[b] += s.cm; }
  }
  snow.at = hourNow * 3600; if (blank) say(`  ${blank} hours had no data`);
});
const tidy = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v); writeFileSync(`${stateDir}/pack.json`, JSON.stringify(snow, tidy)); writeFileSync(`${outDir}/pack.json`, JSON.stringify(snow, tidy));

save('kept', kept); save('ledger', ledger); save('seen', seen); save('times', times);
publish('health', { at: sec, sources: Object.fromEntries(PLACES.map((p) => [p.id, casts[p.id].voices.map((v) => v.id)])), resting: Object.fromEntries(Object.entries(ledger.rest).map(([k, r]) => [k, r.why])), spent: ledger.spent, log });
say(`Finished in ${((Date.now() - now) / 1000).toFixed(0)} s`);
