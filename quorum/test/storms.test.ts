import { afterEach, describe, expect, it } from 'vitest';
import { anyThunder, nearby, thunderShare, withLightning, type Lightning } from '../src/engine/storms';
import { flashesIn, lightning, BUCKET, type Get } from '../src/data/lightning';
import { hear, isStorm, isWet, parse } from '../src/data/metar';
import { steering } from '../src/data/openmeteo';
import { fuse, type Live, type Report, type Voice } from '../src/engine/fuse';
import { boltWords, headline } from '../src/engine/brief';
import { SkillBook } from '../src/engine/skill';
import { usePrefs, METRIC } from '../src/engine/words';
import file from './flashes.json';

const start = Date.UTC(2026, 11, 21, 3) / 1000, now = start + 14 * 3600, IDS = ['ecmwf', 'gfs', 'icon', 'gem', 'ukmo'], row = (f: (h: number) => number) => Array.from({ length: 240 }, (_, h) => f(h));
const where = { id: 'benavidez', station: 'SADF', lat: -34.41, lon: -58.69, elev: 4, utc: -10800 };
const cast = (rain: (h: number) => number, cape: number, live: Live = {}, report: Report | null = null) => fuse(where, start, now, IDS.map((id): Voice => ({ id, name: id, kind: 'physics', made: start, v: { t: row(() => 24), p: row(rain), w: row(() => 14), g: row(() => 26), wd: row(() => 90), c: row((h) => (rain(h) ? 95 : 60)), rh: row(() => 70), cape: row(() => cape) } })), new SkillBook(), report, live);
/** A knot of flashes `km` away to the west, moving at `v` km/h eastwards. */
const storm = (km: number, v = 0, n = 60): Lightning => ({ at: now - 600, each: 1, move: [v, 0], flashes: Array.from({ length: n }, (_, i) => [-km + (i % 7) - 3, (i % 5) - 2]) });

describe('thunder in the forecast', () => {
  it('takes little energy, and never turns every shower into a storm', () => { expect(thunderShare(0)).toBeLessThan(0.05); expect(thunderShare(150)).toBeGreaterThan(0.25); expect(thunderShare(3000)).toBeLessThan(0.5); });
  it('adds hours up without counting each as news', () => { expect(anyThunder([])).toBe(0); expect(anyThunder([0.4])).toBeLessThan(0.4); expect(anyThunder([0.3, 0.3, 0.3, 0.3])).toBeGreaterThan(anyThunder([0.3, 0.3])); });
  it('calls a wet, unstable afternoon storms and a wet, stable one rain', () => {
    const wet = (h: number) => (h > 14 && h < 20 ? 6 : 0), a = cast(wet, 900), b = cast(wet, 0); expect(a.days[0].sky).toBe('storm'); expect(a.days[0].windows[0].thunder).toBe(true); expect(b.days[0].sky).not.toBe('storm'); expect(b.hours.some((h) => h.sky === 'storm')).toBe(false); expect(headline(a)).toMatch(/storm/i); expect(headline(b)).not.toMatch(/storm/i);
  });
});

describe('lightning seen from space', () => {
  it('raises rain and thunder when it is close, and less the longer ago', () => { const l = storm(5), a = withLightning(0.3, 0.05, l, 0.3, 1), b = withLightning(0.3, 0.05, l, 2, 1); expect(a.storm).toBeGreaterThan(0.6); expect(a.p).toBeGreaterThan(0.6); expect(b.storm).toBeLessThan(a.storm); expect(b.p).toBeLessThan(a.p); });
  it('lowers thunder a little when the sky is quiet', () => { const q = withLightning(0.8, 0.4, { ...storm(5), flashes: [] }, 0.3, 1); expect(q.storm).toBeLessThan(0.1); expect(q.p).toBeGreaterThanOrEqual(0.8); });
  it('says nothing about rain beyond the thunder where an airport reports from the spot itself', () => { const l = storm(22), a = withLightning(0.6, 0.05, l, 0.3, 0), b = withLightning(0.6, 0.05, l, 0.3, 1); expect(a.p).toBeCloseTo(Math.max(0.6, 0.7 * a.storm), 6); expect(b.p).toBeGreaterThan(a.p); });
  it('is over in a few hours', () => { const a = cast(() => 0, 0), b = cast(() => 0, 0, { flashes: storm(4) }), i = a.nowIndex; expect(b.hours[i].p).toBeGreaterThan(a.hours[i].p + 0.3); expect(b.hours[i + 6]).toEqual(a.hours[i + 6]); });
  it('forgets lightning older than an hour', () => expect(cast(() => 0, 0, { flashes: { ...storm(4), at: now - 4000 } }).bolts).toBeNull());
  it('knows a storm that is coming from one that is passing', () => { expect(nearby(storm(75, 40), now)!.soon).toBe(1.5); expect(nearby(storm(50, 0), now)!.soon).toBeNull(); expect(nearby(storm(120, 0), now)).toBeNull(); expect(nearby(storm(20, 0, 2), now)).toBeNull(); expect(Math.round(nearby(storm(60, 40), now)!.from)).toBe(270); });
  it('says so plainly, in both languages', () => {
    const f = cast(() => 0, 0, { flashes: storm(75, 40) }); expect(boltWords(f)).toEqual({ title: 'Lightning 65\u00a0km to the west', line: 'Heading this way. It could be here in one to two hours.' });
    usePrefs(() => ({ lang: 'es', clock: 24, ...METRIC })); expect(boltWords(f)!.title).toBe('Rayos a 65\u00a0km al oeste');
  });
  afterEach(() => usePrefs(() => ({ lang: 'en', clock: 24, ...METRIC })));
});

describe('reading the satellite', () => {
  const part = (u: string, i?: RequestInit) => { const [a, b] = /bytes=(\d+)-(\d+)/.exec((i!.headers as Record<string, string>).range)!.slice(1).map(Number), s = (file.parts as Record<string, string>)[a]; if (!s) throw new Error(`asked for ${a}`); return new Response(new Uint8Array(Buffer.from(s, 'base64')).slice(0, b - a + 1), { status: 206 }); };
  const get: Get = async (u, i) => part(u, i);
  it('finds the same flashes as the reference library', async () => { const f = await flashesIn(file.key, get); expect(f.length).toBe(118); expect(f[0]).toEqual(file.first); expect(f.reduce((s, x) => s + x[0], 0)).toBeCloseTo(-1494.2263651490211, 6); expect(f.reduce((s, x) => s + x[1], 0)).toBeCloseTo(-7017.501920700073, 6); });
  it('refuses a file it does not understand', async () => { await expect(flashesIn('x', async () => new Response(new Uint8Array(600), { status: 206 }))).rejects.toThrow('new layout'); await expect(flashesIn('x', async () => new Response('', { status: 503 }))).rejects.toThrow('503'); });
  it('spreads its files over twenty minutes and bears losing some', async () => {
    const t0 = Date.UTC(2026, 11, 22, 16, 0) / 1000, asked = new Set<string>(), key = (k: number) => { const d = new Date((t0 + k * 20) * 1000), z = (n: number) => String(n).padStart(2, '0'); return `GLM-L2-LCFA/2026/356/${z(d.getUTCHours())}/OR_GLM-L2-LCFA_G19_s2026356${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}0_e_c.nc`; };
    const feed = (drop: number): Get => async (u, i) => { if (u.includes('list-type')) { expect(decodeURIComponent(u)).toContain('s20263561600'); return new Response(Array.from({ length: 58 }, (_, k) => `<Key>${key(k)}</Key>`).join('')); } asked.add(u.slice(BUCKET.length)); if ([...asked].indexOf(u.slice(BUCKET.length)) < drop) return new Response('', { status: 500 }); return part(u, i); };
    const l = await lightning(t0 + 1200, 8, feed(0)); expect(asked.size).toBe(8); expect(l!.files).toBe(8); expect(l!.spots.length).toBe(8 * 118); expect(l!.at).toBeGreaterThan(t0 + 500); expect(l!.at).toBeLessThan(t0 + 640);
    asked.clear(); expect((await lightning(t0 + 1200, 8, feed(3)))!.files).toBe(5); asked.clear(); await expect(lightning(t0 + 1200, 8, feed(5))).rejects.toThrow('did not arrive');
  });
  it('turns the wind aloft into the way storms travel', async () => { const [e, n] = await steering(where, (async () => new Response(JSON.stringify({ hourly: { time: [0], wind_speed_700hPa: [40], wind_direction_700hPa: [270], wind_speed_500hPa: [80], wind_direction_500hPa: [270] } }))) as typeof fetch); expect(e).toBeCloseTo(45, 5); expect(n).toBeCloseTo(0, 5); });
});

describe('the airport, read by the phone', () => {
  const at = Date.UTC(2026, 11, 22, 17, 10) / 1000;
  it('reads a report', () => {
    expect(parse('SADF 221700Z 35015G27KT 310V040 6000 TSRA FEW024 FEW050CB 25/21 Q1007=', at)).toEqual({ id: 'SADF', at: Date.UTC(2026, 11, 22, 17) / 1000, t: 25, w: 27.8, g: 50, wx: 'TSRA' });
    expect(parse('METAR COR SAWE 221700Z 27010MPS 9999 -SN M03/M07 Q0990 TEMPO +TSRA', at)).toMatchObject({ t: -3, w: 36, g: null, wx: '-SN' }); expect(parse('nonsense', at)).toBeNull();
  });
  it('settles the month', () => expect(parse('SADF 312300Z 00000KT CAVOK 20/10 Q1010=', Date.UTC(2027, 0, 1, 0, 30) / 1000)!.at).toBe(Date.UTC(2026, 11, 31, 23) / 1000));
  it('keeps the newest, and nothing stale', async () => {
    const get = (s: string): Get => async () => new Response(s), a = 'SADF 221600Z 09010KT 9999 NSC 31/23 Q1004=\nSADF 221700Z 09010KT 9999 -RA NSC 28/23 Q1004=\n\n'; expect(await hear('SADF', at, get(a))).toMatchObject({ t: 28, wet: true, storm: false, name: 'San Fernando' }); expect(await hear('SADF', at + 6000, get(a))).toBeNull(); expect(await hear('SADF', at, get(''))).toBeNull();
  });
  it('tells here from nearby', () => { expect(['VCTS', 'RETS', '-RA'].map(isStorm)).toEqual([false, false, false]); expect(isStorm('-TSRA')).toBe(true); expect(isWet('VCSH RERA')).toBe(false); });
});

describe('someone who can see the sky', () => {
  const said = (wet: boolean, ago = 0) => cast((h) => (h > 13 && h < 18 ? 1 : 0), 0, { told: { at: now - ago, wet } }), plain = cast((h) => (h > 13 && h < 18 ? 1 : 0), 0), i = plain.nowIndex;
  it('is believed now, and less each hour after', () => { const dry = cast(() => 0, 0), wet = cast(() => 0, 0, { told: { at: now, wet: true } }); expect(wet.hours[i].p).toBeGreaterThan(0.8); expect(wet.hours[i].mm).toBeGreaterThan(0); expect(wet.hours[i + 1].p).toBeLessThan(wet.hours[i].p); expect(wet.hours[i + 5]).toEqual(dry.hours[i + 5]); expect(headline(wet)).toMatch(/until/); });
  it('calls off rain that is not falling', () => { expect(said(false).hours[i].p).toBeLessThan(plain.hours[i].p * 0.6); expect(said(false, 5 * 3600).hours[i].p).toBe(plain.hours[i].p); });
  it('beats the airport until the airport is an hour ahead', () => {
    const r = (at: number): Report => ({ at, t: null, w: null, g: null, wet: false, elev: 3, name: 'San Fernando' }), told = { at: now - 1800, wet: true }; expect(cast(() => 0, 0, { told }, r(now - 2400)).hours[i].p).toBeGreaterThan(0.5); expect(cast(() => 0, 0, { told: { ...told, at: now - 5400 } }, r(now - 600)).hours[i].p).toBeLessThan(0.3);
  });
});
