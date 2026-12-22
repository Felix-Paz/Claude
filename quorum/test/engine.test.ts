import { describe, expect, it } from 'vitest';
import { SkillBook } from '../src/engine/skill';
import { amountRange, atLeast, learnRain, poolRain, reaches } from '../src/engine/rain';
import { fuse, type Voice } from '../src/engine/fuse';
import { dayBrief, headline, rainAnswer, restOfDay } from '../src/engine/brief';
import { atHeight, newPack, snowRatio, snowShare, stepPack, surface } from '../src/engine/snow';
import { sunTimes } from '../src/engine/sun';
import { rng } from '../src/scene/noise';

const start = Date.UTC(2026, 11, 21, 3) / 1000, N = 240, IDS = ['ecmwf', 'gfs', 'icon', 'gem', 'ukmo'];
const row = (f: (h: number) => number) => Array.from({ length: N }, (_, h) => f(h));
const voice = (id: string, rain: (h: number) => number, t = (h: number) => 24 + 6 * Math.sin(((h - 9) / 24) * 2 * Math.PI)): Voice => ({ id, name: id, kind: 'physics', made: start, v: { t: row(t), p: row(rain), w: row(() => 14), g: row(() => 26), wd: row(() => 90), c: row((h) => (rain(h) ? 95 : 30)), rh: row(() => 60) } });
const where = { id: 'benavidez', station: 'SADF', lat: -34.41, lon: -58.69, elev: 4, utc: -10800 };
const cast = (vs: Voice[], hour = 10, book = new SkillBook()) => fuse(where, start, start + hour * 3600, vs, book, null);

describe('who gets listened to', () => {
  it('moves votes to the source that is right and away from the one that is not', () => {
    const b = new SkillBook(), r = rng(3); for (let d = 0; d < 60; d++) b.learn('t', 12, 'SADF', 1, IDS.map((id, i) => [id, (r() - 0.5) * (i === 0 ? 1 : i === 4 ? 12 : 4)]));
    const w = b.votes('t', 12, 'SADF', 1, IDS); expect(w.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 5); expect(w[0]).toBe(Math.max(...w)); expect(w[4]).toBe(Math.min(...w)); expect(w[0] / w[4]).toBeGreaterThan(5);
  });
  it('treats two copies of one model as about one opinion', () => {
    const b = new SkillBook(), r = rng(5); for (let d = 0; d < 150; d++) { const twin = (r() - 0.5) * 4; b.learn('t', 12, 'SADF', 1, [['gfs', twin], ['copy', twin + (r() - 0.5) * 0.2], ['icon', (r() - 0.5) * 4]]); }
    const w = b.votes('t', 12, 'SADF', 1, ['gfs', 'copy', 'icon']); expect(w[0] + w[1]).toBeLessThan(0.62); expect(w[2]).toBeGreaterThan(0.36);
  });
  it('learns a steady habit and takes it off', () => { const b = new SkillBook(); for (let d = 0; d < 80; d++) b.learn('t', 12, 'SADF', 1, [['gfs', 2], ['icon', 0]]); expect(b.bias('t', 12, 'SADF', 1, 'gfs')).toBeGreaterThan(1.5); });
  it('forgives with time', () => { const b = new SkillBook(); for (let d = 0; d < 80; d++) b.learn('t', 12, 'SADF', 1, [['gfs', 3], ['icon', 0]]); const before = b.bias('t', 12, 'SADF', 1, 'gfs'); b.age(365); expect(b.bias('t', 12, 'SADF', 1, 'gfs')).toBeLessThan(before * 0.5); });
  it('survives being saved and loaded', () => { const b = new SkillBook(), r = rng(9); for (let d = 0; d < 30; d++) b.learn('hi', 30, 'SAZS', 2, IDS.map((id, i) => [id, r() * i])); const c = SkillBook.load(JSON.parse(JSON.stringify(b.dump()))); b.votes('hi', 30, 'SAZS', 2, IDS).forEach((x, i) => expect(c.votes('hi', 30, 'SAZS', 2, IDS)[i]).toBeCloseTo(x, 2)); });
});

describe('nonsense from a source', () => {
  it('reads rain below zero as dry', () => { const ds = cast([...IDS.slice(1).map((id) => voice(id, () => 0.4)), voice('cma', () => -1.33)]).days; for (const d of ds) { expect(Number.isFinite(d.p) && Number.isFinite(d.mm1) && Number.isFinite(d.p10)).toBe(true); expect(d.mm).toBeGreaterThanOrEqual(0); } });
  it('drops a temperature no other source comes near', () => { const good = cast(IDS.map((id) => voice(id, () => 0))), bad = cast([...IDS.map((id) => voice(id, () => 0)), voice('cma', () => 0, () => -62)]); expect(bad.days[2].hi).toBeCloseTo(good.days[2].hi, 1); expect(bad.hours[40].t0).toBeCloseTo(good.hours[40].t0, 1); });
});

describe('rain', () => {
  it('is likelier the more of them say so', () => { const p = [0, 1, 2, 3, 4, 5].map((n) => poolRain(new SkillBook(), 'd', 12, 'SADF', 2, IDS.map((id, i) => ({ id, mm: i < n ? 6 : 0 })))!.p); for (let i = 1; i < 6; i++) expect(p[i]).toBeGreaterThan(p[i - 1]); expect(p[0]).toBeLessThan(0.2); expect(p[5]).toBeGreaterThan(0.8); });
  it('stops believing a source that cries wolf', () => {
    const b = new SkillBook(), r = rng(11); for (let d = 0; d < 120; d++) { const wet = r() < 0.3; learnRain(b, 'd', 12, 'SADF', 2, [{ id: 'gfs', mm: 5 }, { id: 'icon', mm: wet ? 5 : 0 }, { id: 'gem', mm: wet !== r() < 0.1 ? 5 : 0 }], wet); }
    const says = (g: number, i: number, e: number) => poolRain(b, 'd', 12, 'SADF', 2, [{ id: 'gfs', mm: g }, { id: 'icon', mm: i }, { id: 'gem', mm: e }])!; expect(says(5, 0, 0).p).toBeLessThan(0.2); expect(says(5, 5, 5).p).toBeGreaterThan(0.75); expect(says(5, 5, 5).w[0]).toBeLessThan(says(5, 5, 5).w[1]);
  });
  it('gives a range that widens when they disagree', () => { const a = amountRange([5, 6, 5, 6].map((mm) => ({ mm, w: 0.25 })), 0.2, 0.8), b = amountRange([1, 3, 12, 30].map((mm) => ({ mm, w: 0.25 })), 0.2, 0.8); expect(b[1] - b[0]).toBeGreaterThan((a[1] - a[0]) * 2); });
  it('never gives a soaking better odds than rain itself, and is bolder near than far', () => {
    for (const mm of [0, 0.2, 1, 6, 14, 40]) for (const p of [0.01, 0.3, 0.7, 0.99]) for (const lead of [6, 60, 150, 230]) { const xs = [mm, mm * 0.7, mm * 1.4].map((x) => ({ mm: x, w: 1 / 3 })), one = atLeast(1, p, xs, lead), ten = atLeast(10, p, xs, lead); expect(one).toBeLessThanOrEqual(p); expect(ten).toBeLessThanOrEqual(p); expect(ten).toBeGreaterThanOrEqual(0); if (mm <= 14) expect(ten).toBeLessThanOrEqual(one + 1e-9); }
    const sure = [18, 22, 30].map((mm) => ({ mm, w: 1 / 3 })); expect(atLeast(10, 0.98, sure, 12)).toBeGreaterThan(atLeast(10, 0.98, sure, 200)); expect(atLeast(10, 0.98, sure, 12)).toBeGreaterThan(0.85);
  });
  it('knows a sprinkle from a real one', () => { expect(reaches([{ mm: 0.2, w: 1 }], 1)).toBeLessThan(0.2); expect(reaches([{ mm: 9, w: 1 }], 1)).toBeGreaterThan(0.85); });
});

describe('one forecast out of many', () => {
  const dry = cast(IDS.map((id) => voice(id, () => 0))), storm = cast(IDS.map((id) => voice(id, (h) => (h >= 40 && h < 46 ? 4 : 0))));
  it('keeps hours and days telling the same story', () => { for (const f of [dry, storm]) for (const d of f.days) { const hs = f.hours.slice(...d.hours); expect(Math.max(...hs.map((h) => h.p))).toBeLessThanOrEqual(d.p + 1e-6); expect(d.hi).toBeGreaterThanOrEqual(d.lo); for (const h of hs) expect(Number.isFinite(h.t + h.feels + h.w + h.g + h.p + h.mm)).toBe(true); expect(d.mm0).toBeLessThanOrEqual(d.mm1); } });
  it('finds when it rains', () => { const d = storm.days[1]; expect(d.p).toBeGreaterThan(0.7); expect(d.windows.length).toBeGreaterThan(0); const w = d.windows[0]; expect((w.from - start) / 3600).toBeGreaterThanOrEqual(37); expect((w.from - start) / 3600).toBeLessThanOrEqual(41); expect(rainAnswer(storm, d).verdict).toMatch(/Yes|Very likely|Probably/); });
  it('says no when nobody sees rain', () => { expect(rainAnswer(dry, dry.days[1]).verdict).toMatch(/No|Unlikely/); expect(headline(dry)).toMatch(/dry|no rain/i); });
  it('does not let one broken source spoil the temperature', () => { const vs = IDS.map((id) => voice(id, () => 0)), ok = cast(vs), bad = cast([...vs, voice('jma', () => 0, () => 60)]); bad.hours.slice(12, 60).forEach((h, i) => expect(Math.abs(h.t - ok.hours[i + 12].t)).toBeLessThan(2.5)); });
  it('works with a single source, and with holes', () => { const v = voice('gfs', () => 0); v.v.t = v.v.t!.map((x, h) => (h % 7 === 3 || h > 150 ? null : x)); const f = cast([v]); expect(f.days.length).toBeGreaterThan(5); });
  it('speaks plainly', () => { const all = [dry, storm].flatMap((f) => [headline(f), restOfDay(f), ...f.days.map((d) => dayBrief(f, d))]); for (const s of all) { expect(s).not.toMatch(/undefined|NaN|null|Infinity|—|·|!| {2}/); expect(s.length).toBeGreaterThan(3); expect(s.length).toBeLessThan(330); expect(s[0]).toBe(s[0].toUpperCase()); } });
});

describe('snow', () => {
  it('turns to rain as it warms', () => { expect(snowShare(-4)).toBeGreaterThan(0.95); expect(snowShare(5)).toBeLessThan(0.05); expect(snowShare(2, 40)).toBeGreaterThan(snowShare(2, 98)); });
  it('is fluffier in the cold', () => expect(snowRatio(-9)).toBeGreaterThan(snowRatio(-1)));
  it('piles up, thaws, and freezes to ice', () => { let p = newPack(), cm = 0; for (let h = 0; h < 96; h++) { const s = stepPack(p, -6, 85, 2, 10); p = s.pack; cm += s.cm; } expect(cm).toBeGreaterThan(80); expect(surface(p, -6)).toBe('powder'); for (let h = 0; h < 48; h++) p = stepPack(p, 6, 70, 0, 10).pack; for (let h = 0; h < 10; h++) p = stepPack(p, -7, 60, 0, 10).pack; expect(['ice', 'packed', 'corn']).toContain(surface(p, -7)); });
  it('is colder higher up', () => expect(atHeight(10, 800, 2100, 2400)).toBeLessThan(atHeight(10, 800, 1030, 2400)));
});

it('knows when the sun sets in Río Grande at midsummer', () => { const s = sunTimes(Date.UTC(2026, 11, 21, 3), -53.79, -67.7), h = ((s.set! / 3600e3) % 24) - 3; expect(h + 24).toBeGreaterThan(21.8); });

it('sets a cloudburst that only two sources see apart from the likely range', () => {
  const f = cast([...IDS.map((id) => voice(id, (h) => (h >= 40 && h < 44 ? 2 : 0))), ...['aifs', 'smn', 'jma', 'aicon'].map((id) => voice(id, (h) => (h >= 40 && h < 44 ? 1.5 : 0))), ...['arpege', 'cma'].map((id) => voice(id, (h) => (h >= 40 && h < 44 ? 17 : 0)))]), d = f.days[1];
  expect(d.tail?.n).toBe(2); expect(d.mm1).toBeLessThan(20); expect(dayBrief(f, d)).toContain('small chance of far more');
});
it('counts a run that began this morning in today’s vote', () => { const late = voice('aicon', () => 1); late.v.p = late.v.p!.map((x, h) => (h < 9 ? null : x)); const f = cast([...IDS.map((id) => voice(id, () => 0)), late], 14); expect(f.days[0].ballots.map((b) => b.id)).toContain('aicon'); });

describe('the airport report', () => {
  const start = Date.UTC(2026, 11, 21, 3) / 1000, row = (x: number) => new Array(240).fill(x), voice = (id: string): Voice => ({ id, name: id, kind: 'physics', made: start, v: { t: row(20), p: row(0), w: row(10), g: row(20), wd: row(90), rh: row(60), c: row(40) } });
  const at = (lat: number, report: boolean) => fuse({ id: 'x', station: 'SADF', lat, lon: -58.59, elev: 3, utc: -10800 }, start, start + 36000, ['ecmwf', 'gfs', 'icon'].map(voice), new SkillBook(), report ? { at: start + 36000, t: 24, w: 30, wet: true, elev: 3, name: 'San Fernando' } : null);
  it('counts for less with every kilometre and every hour', () => {
    const pull = (lat: number) => { const a = at(lat, true), b = at(lat, false); return [0, 1, 4, 13].map((k) => a.hours[a.nowIndex + k].t - b.hours[b.nowIndex + k].t); }, here = pull(-34.45), near = pull(-34.54), far = pull(-35.06);
    expect(here[0]).toBeCloseTo(4, 5); expect(near[0]).toBeGreaterThan(1.7); expect(near[0]).toBeLessThan(2.3); expect(far[0]).toBeLessThan(0.6); for (const p of [here, near, far]) for (let i = 1; i < p.length; i++) expect(p[i]).toBeLessThan(p[i - 1]);
  });
  it('does not claim rain far from where it was seen', () => { const p = (lat: number) => { const f = at(lat, true); return f.hours[f.nowIndex].p; }; expect(p(-34.45)).toBeGreaterThan(0.8); expect(p(-35.06)).toBeLessThan(0.45); });
});
