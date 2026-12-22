import { afterEach, describe, expect, it } from 'vitest';
import { SkillBook } from '../src/engine/skill';
import { fuse, type Forecast, type Voice } from '../src/engine/fuse';
import { WEEK, dayBrief, headline, hoursLeft, nextLine, rainAnswer, restOfDay, verdictTitle, verdictWord } from '../src/engine/brief';
import { daysAhead, stretches, why, type Climate } from '../src/engine/outlook';
import { pitch } from '../src/engine/pitch';
import { PLACES } from '../src/engine/places';
import { amount, clock, dates, deg, gusts, height, IMPERIAL, join, METRIC, rain, snow, tick, usePrefs, when, wind, type Prefs } from '../src/engine/words';

const HOME: Prefs = { lang: 'en', clock: 24, ...METRIC }, set = (p: Partial<Prefs>) => usePrefs(() => ({ ...HOME, ...p })), plain = (s: string) => s.replace(/\u00a0/g, ' ');
afterEach(() => usePrefs(() => HOME));
const at = (h: number, m = 0) => Date.UTC(2026, 11, 21, h, m) / 1000;

describe('units', () => {
  it('turns every number over, and rounds it the way people say it', () => {
    expect([deg(-0.4), deg(-3), rain(4.2), wind(40), height(2100)].map(plain)).toEqual(['0°', '−3°', '4 mm', '40 km/h', '2100 m']);
    set(IMPERIAL); expect([deg(0), deg(30), rain(25.4), wind(40), height(2100), snow(25.4)].map(plain)).toEqual(['32°', '86°', '1 in', '25 mph', '6900 ft', '10 in']);
  });
  it('never calls real rain nothing', () => { set(IMPERIAL); expect(plain(rain(0.4))).toBe('0.05 in'); expect(plain(amount(0, 1))).toBe('under 0.05 in'); });
  it('mixes systems when asked', () => { set({ wind: 'knots' }); expect(plain(gusts(74))).toBe('40 knots'); expect(deg(20)).toBe('20°'); set({ wind: 'm/s' }); expect(plain(wind(36))).toBe('10 m/s'); });
  it('writes decimals with a comma in Spanish', () => { set({ lang: 'es', ...IMPERIAL }); expect(plain(rain(6.4))).toBe('0,25 in'); });
  it('keeps a number and its unit on one line', () => { for (const s of [rain(4), wind(10), gusts(70), height(900), amount(3, 16), snow(9)]) expect(s).not.toMatch(/\d (mm|km|m\b|cm|in)/); });
});

describe('clock', () => {
  it('reads in 24 hours', () => { expect([clock(at(0), 0), clock(at(9, 5), 0), tick(24), when(at(0), 0), when(at(12), 0)]).toEqual(['00:00', '09:05', '00', 'midnight', 'noon']); });
  it('reads in 12 hours', () => { set({ clock: 12 }); expect([clock(at(0), 0), clock(at(12), 0), clock(at(13, 30), 0), tick(0), tick(12), tick(18)]).toEqual(['12 am', '12 pm', '1:30 pm', '12 am', '12 pm', '6 pm']); });
  it('gives Spanish hours their article', () => { set({ lang: 'es' }); expect([when(at(1), 0), when(at(13), 0), when(at(0), 0)]).toEqual(['la 01:00', 'las 13:00', 'la medianoche']); set({ lang: 'es', clock: 12 }); expect(when(at(13), 0)).toBe('la 1 pm'); expect(join('de el viernes a el sábado')).toBe('del viernes al sábado'); });
  it('names a run of dates', () => { expect(dates('2027-01-04', '2027-01-18')).toBe('4 to 18 January'); set({ lang: 'es' }); expect(dates('2027-01-22', '2027-02-05')).toBe('del 22 de enero al 5 de febrero'); });
});

const start = Date.UTC(2026, 11, 21, 3) / 1000, row = (f: (h: number) => number) => Array.from({ length: 240 }, (_, h) => f(h)), where = { id: 'benavidez', station: 'SADF', lat: -34.41, lon: -58.69, elev: 4, utc: -10800 };
const voice = (id: string, p: (h: number) => number): Voice => ({ id, name: id, kind: 'physics', made: start, v: { t: row((h) => 24 + 6 * Math.sin(((h - 9) / 24) * 2 * Math.PI)), p: row(p), w: row(() => 12), g: row(() => 30), wd: row(() => 90), rh: row(() => 60), c: row(() => 40) } });
const cast = (f: (i: number) => (h: number) => number, hour = 10): Forecast => fuse(where, start, start + hour * 3600, ['ecmwf', 'gfs', 'icon', 'gem', 'ukmo'].map((id, i) => voice(id, f(i))), new SkillBook(), null);
const skies = [cast(() => () => 0), cast(() => (h) => (h > 14 && h < 22 ? 3 : 0)), cast((i) => (h) => (i < 2 && h > 40 && h < 46 ? 1 : 0)), cast(() => (h) => (h % 24 > 18 ? 6 : 0), 22), cast((i) => (h) => (h > 60 && h < 90 ? i * 2 : 0), 0)];
const said = (f: Forecast) => [headline(f), restOfDay(f), ...f.days.flatMap((d, i) => { const a = rainAnswer(f, d, i ? undefined : f.now); return [dayBrief(f, d), verdictWord(a.verdict), ...Object.entries(a).filter(([k, x]) => k !== 'verdict' && typeof x === 'string').map(([, x]) => x as string)]; })].filter(Boolean);

describe('both languages', () => {
  it('says something whole in every setting', () => {
    for (const lang of ['en', 'es'] as const) for (const clock of [24, 12] as const) for (const u of [METRIC, IMPERIAL]) { set({ lang, clock, ...u }); for (const s of skies.flatMap(said)) { expect(s).not.toMatch(/undefined|NaN|null|Infinity|—|!|  |\bde el\b|\ba el\b|\.\./); expect(s).not.toMatch(/ [,.]/); } }
  });
  it('leaves no English behind in Spanish', () => { set({ lang: 'es' }); for (const s of skies.flatMap(said)) expect(s).not.toMatch(/\b(the|rain|dry|until|from|today|tomorrow|sources|chance|wind|and|about|likely|maybe)\b/i); });
});

describe('the rain headline', () => {
  it('names the day it is about', () => {
    expect([verdictTitle('No', '2026-12-21', 0), verdictTitle('Very likely', '2026-12-22', 1), verdictTitle('Yes', '2026-12-24', 3)]).toEqual(['Not today', 'Very likely tomorrow', 'Rain on Thursday']);
    set({ lang: 'es' }); expect([verdictTitle('No', '2026-12-21', 0), verdictTitle('Very likely', '2026-12-22', 1), verdictTitle('Yes', '2026-12-24', 3), verdictTitle('Barely', '2026-12-24', 3)]).toEqual(['Hoy no', 'Muy probable mañana', 'El jueves llueve', 'El jueves, apenas unas gotas']);
  });
});

describe('the best fifteen days', () => {
  const week = (w: number) => { const good = w >= 6 && w <= 9; return [good ? 26 : 34, good ? 15 : 22, 24, 38, 12, 24, good ? 0.08 : 0.5, 9, 25, good ? 25 : 45, good ? 20 : 70]; };
  const c = { made: '', fields: [], places: { x: { weeks: Array.from({ length: 53 }, (_, w) => week(w)), enso: Array.from({ length: 4 }, () => ({ hi: 0, rain: 0, rHi: 0, rRain: 0, mm: 5 })) } }, winters: [], nino: [['2026-11', 0]], sam: [] } as unknown as Climate;
  const days = daysAhead(c, 'x', '2026-12-21', 91), { all, best } = stretches(days);
  it('starts tomorrow and is fifteen in a row', () => { expect(days[0].date).toBe('2026-12-22'); expect(best.n).toBe(15); expect(all).toHaveLength(77); expect((Date.parse(best.to) - Date.parse(best.from)) / 864e5).toBe(14); });
  it('finds the dry mild spell', () => { expect(best.from >= '2027-02-10' && best.to <= '2027-03-12').toBe(true); expect(best.wetDays).toBeLessThan(3); expect(all.every((s) => s.score <= best.score + 1e-6)).toBe(true); });
  it('compares other dates with them', () => { expect(why(all[0], all, best)).toMatch(/^Expect .*more rain/); set({ lang: 'es' }); expect(why(all[0], all, best)).toMatch(/^Esperá .*más lluvia/); });
  it('argues for them, place by place, in both languages', () => {
    for (const p of PLACES) { const said = (['en', 'es'] as const).map((lang) => { set({ lang }); return pitch(p, -10800, days, all, best); });
      for (const s of said) { expect(s).toContain(p.name); expect(s).not.toMatch(/undefined|NaN|null|Infinity|—|!|  |\.\.|\bde el\b|\ba el\b| [,.]/); expect(s.length).toBeGreaterThan(120); expect(s.length).toBeLessThan(430); expect(s).toMatch(/\.$/); }
      expect(said[1]).not.toMatch(/\b(the|rain|dry|days|with|and|afternoons|nights)\b/i); expect(said[0]).not.toBe(said[1]); }
  });
});

describe('the front page', () => {
  it('stops at midnight, and shows the night when little of the day is left', () => {
    const noon = hoursLeft(cast(() => () => 0, 12)), late = hoursLeft(cast(() => () => 0, 22)); expect([noon.night, noon.hs[0].lh, noon.hs.at(-1)!.lh, noon.hs.length]).toEqual([false, 12, 23, 12]); expect([late.night, late.hs[0].lh, late.hs.at(-1)!.lh, late.hs.length]).toEqual([true, 22, 6, 9]);
  });
  it('only promises a week', () => { const f = cast(() => (h) => (h > 8 * 24 ? 5 : 0)); expect(f.days.length).toBeGreaterThan(WEEK); expect(nextLine(f)).toBe('Nothing likely in the next seven days.'); expect(headline(f)).toMatch(/^Dry all week|^Dry/); });
});

describe('the front page agrees with itself', () => {
  // Rain that is spread out, short, or running past midnight, seen from every third hour of the first three days.
  const shapes = [(i: number) => (h: number) => (h < 9 ? (i < 2 ? 1.5 : 0) : h > 30 && h < 40 ? 3 : 0), (i: number) => (h: number) => ((h + i * 5) % 17 < 3 ? 0.8 : 0), () => (h: number) => (h > 18 && h < 32 ? 2 : 0), (i: number) => (h: number) => (i % 2 && h > 12 && h < 16 ? 4 : 0)];
  const all = shapes.flatMap((s) => Array.from({ length: 24 }, (_, k) => cast(s, k)));
  it('never calls a day dry when rain today is a real possibility', () => { for (const f of all) if (f.days[0].pLeft >= 0.45) expect(`${headline(f)} (${f.days[0].pLeft.toFixed(2)})`).not.toMatch(/^Dry|tomorrow/); });
  it('gives the same end and amount on Now and Rain', () => { for (const f of all) { const a = rainAnswer(f, f.days[0], f.now), end = /until (?:about )?(\d\d:\d\d)/, x = end.exec(a.line)?.[1], y = end.exec(headline(f))?.[1]; if (x && y && a.window!.from <= f.now) expect(x).toBe(y); } });
  it('speaks for itself, never for its sources', () => { for (const f of [...skies, ...all]) for (const s of said(f)) expect(s).not.toMatch(/source|vote/i); });
});
