/** Turns numbers into the two or three sentences you'd want from a friend who had read all the forecasts. */
import type { Day, Forecast, Hour, Window } from './fuse';

export const pct = (p: number) => Math.round(Math.min(0.97, Math.max(0.02, p)) * 20) * 5;
export const deg = (t: number) => `${Math.round(t) === 0 ? 0 : Math.round(t)}°`;
export const clock = (at: number, utc: number) => { const m = Math.round((((at + utc) % 86400) + 86400) % 86400 / 60), h = Math.floor(m / 60) % 24; return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const weekday = (date: string, short = false) => { const w = WD[new Date(date + 'T12:00Z').getUTCDay()]; return short ? w.slice(0, 3) : w; };
export const dateWord = (date: string, short = false) => { const d = new Date(date + 'T12:00Z'), m = MO[d.getUTCMonth()]; return `${d.getUTCDate()} ${short ? m.slice(0, 3) : m}`; };
export const compass = (d: number) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(d / 45) % 8];

/** 4.2–51 mm reads better as 5–50. */
export const nice = (x: number) => (x < 1 ? Math.round(x * 2) / 2 : x < 10 ? Math.round(x) : x < 30 ? Math.round(x / 2) * 2 : Math.round(x / 5) * 5);
export function amount(a: number, b: number): string {
  if (b < 1.3) return 'under 1 mm';
  const x = nice(a), y = nice(b);
  return x < 1 ? `up to ${y} mm` : x === y ? `about ${y} mm` : `${x} to ${y} mm`;
}
/** "Two sources see far more, around 70 mm." */
const NUM = ['No', 'One', 'Two', 'Three', 'Four'], tailLine = (t: { n: number; mm: number } | null) => (t ? [`${NUM[t.n] ?? t.n} source${t.n === 1 ? ' sees' : 's see'} far more, around ${nice(t.mm)} mm.`] : []);
const an = (n: number) => (String(n)[0] === '8' || n === 11 || n === 18 ? 'an' : 'a');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "around 20:00", "midnight", "noon". */
function when(at: number, utc: number) { const c = clock(at, utc); return c === '00:00' ? 'midnight' : c === '12:00' ? 'noon' : c; }
export function span(w: Window, utc: number, now = 0, on = false, off = false): string {
  const len = (w.to - w.from) / 3600, h0 = Number(clock(w.from, utc).slice(0, 2)), h1 = Number(clock(w.to, utc).slice(0, 2)) || 24;
  if (w.from <= now + 1800) return len >= 20 ? 'through the day' : `until about ${when(w.to, utc)}`;
  if (len >= 20) return 'most of the day';
  if (on) return `carrying on until about ${when(w.to, utc)}`;
  if (off) return `from about ${when(w.from, utc)} into the next morning`;
  if (h0 === 0 && h1 <= 9) return `overnight, until about ${when(w.to, utc)}`;
  if (len <= 2) return `around ${when(w.peak, utc)}`;
  return `from about ${when(w.from, utc)} until ${when(w.to, utc)}`;
}

type Kind = 'storms' | 'heavy rain' | 'rain' | 'drizzle' | 'snow';
const kindOf = (w: { storm: number; mm0: number; mm1: number; snow: boolean | number }): Kind => (w.snow && (w.snow === true || w.snow >= 1) ? 'snow' : w.storm >= 0.3 ? 'storms' : w.mm1 >= 25 ? 'heavy rain' : w.mm1 < 1.6 ? 'drizzle' : 'rain');
const isAre = (k: Kind) => (k === 'storms' ? 'are' : 'is');

export type Verdict = 'Yes' | 'Very likely' | 'Probably' | 'Maybe' | 'Unlikely' | 'Barely' | 'No';
/** `real` is the chance of a millimetre or more. Likely drops with little behind them get their own word. */
export const verdict = (p: number, real = p): Verdict => (p >= 0.4 && real < 0.28 ? 'Barely' : p >= 0.93 ? 'Yes' : p >= 0.78 ? 'Very likely' : p >= 0.58 ? 'Probably' : p >= 0.32 ? 'Maybe' : p >= 0.12 ? 'Unlikely' : 'No');

const count = (d: Day) => ({ yes: d.ballots.filter((b) => b.says >= 0.5).length, n: d.ballots.length });
export function voteLine(d: Day): string {
  const { yes, n } = count(d); if (n < 2) return '';
  return yes === 0 ? `None of the ${n} sources has rain.` : yes === n ? `All ${n} sources have rain.` : `${yes} of ${n} sources have rain.`;
}

const skyWord = (c: number) => (c < 18 ? 'clear' : c < 40 ? 'mostly clear' : c < 65 ? 'partly cloudy' : c < 85 ? 'mostly cloudy' : 'overcast');
export function windWord(w: number, g: number): string | null { return g >= 90 ? 'Violent' : g >= 70 ? 'Very strong' : g >= 50 ? 'Strong' : g >= 38 || w >= 24 ? 'Fresh' : null; }

/** Did this window start the day before, or run into the day after? */
function carry(f: Forecast, d: Day, w: Window): [boolean, boolean] {
  const i = f.days.indexOf(d), before = f.days[i - 1]?.windows.at(-1), after = f.days[i + 1]?.windows[0];
  return [w.from === d.at && !!before && before.to >= d.at && d.at > f.now, w.to >= d.at + 86400 && !!after && after.from <= d.at + 90000];
}
export interface Answer { verdict: Verdict; p: number; line: string; range: string | null; window: Window | null }
/** Will it rain, for one day. `now` set means only what is left of it. */
export function rainAnswer(f: Forecast, d: Day, now?: number): Answer {
  const u = f.where.utc, p = now ? d.pLeft : d.p, ws = d.windows.filter((w) => !now || w.to > now), w = ws.length ? ws.reduce((a, b) => (b.p > a.p ? b : a)) : null, v = verdict(p, now ? d.p1 * (d.pLeft / Math.max(0.01, d.p)) : d.p1);
  const range = p < 0.12 ? null : amount(d.mm0, d.mm1); // the whole day's range, so every screen quotes the same one
  if (p < 0.12) return { verdict: v, p, line: 'Dry.', range, window: null };
  if (!w) return { verdict: v, p, range, window: null, line: p < 0.32 ? `If any falls, ${range}.` : p >= 0.78 ? `On and off, ${range}. No clear hour for it yet.` : `${cap(range!)} if it does. Timing is still open.` };
  const k = kindOf(w), other = ws.filter((x) => x !== w && x.p >= 0.35)[0];
  const main = `${cap(k)} ${span(w, u, now, ...carry(f, d, w))}`;
  return { verdict: v, p, range, window: w, line: other ? `${main}. Another chance ${span(other, u, now)}. ${[`${cap(range!)} in all.`, ...tailLine(d.tail)].join(' ')}` : `${[`${main}, ${range}.`, ...tailLine(d.tail)].join(' ')}` };
}

/** Rain does not stop at midnight just because the calendar does: join windows that touch. */
export function spells(f: Forecast): Window[] {
  const out: Window[] = [];
  for (const w of f.days.flatMap((d) => d.windows)) {
    const l = out.at(-1);
    if (l && w.from - l.to <= 3600) Object.assign(l, { to: w.to, p: Math.max(l.p, w.p), mm0: l.mm0 + w.mm0 * 0.5, mm1: l.mm1 + w.mm1 * 0.5, storm: Math.max(l.storm, w.storm), snow: l.snow || w.snow, tail: l.tail ?? w.tail, peak: w.p > l.p ? w.peak : l.peak });
    else out.push({ ...w });
  }
  return out;
}
/** Next hour with a real chance of rain, for "dry until…". */
export function nextRain(f: Forecast): { day: Day; w: Window } | null {
  const w = spells(f).find((x) => x.to > f.now && x.p >= 0.45); if (!w) return null;
  return { w, day: f.days.find((d) => w.from >= d.at && w.from < d.at + 86400) ?? f.days[0] };
}
const rel = (f: Forecast, at: number): string => {
  const u = f.where.utc, d = Math.floor((at + u) / 86400) - Math.floor((f.now + u) / 86400), h = Math.floor((((at + u) % 86400) + 86400) % 86400 / 3600), part = h < 6 ? 'night' : h < 12 ? 'morning' : h < 19 ? 'afternoon' : 'night';
  const nowH = Math.floor((((f.now + u) % 86400) + 86400) % 86400 / 3600);
  if (d === 0) return h < 6 ? 'before dawn' : h < 12 ? 'this morning' : h < 19 ? 'this afternoon' : 'tonight';
  if (d === 1) return h < 6 ? (nowH >= 18 ? 'overnight' : 'early tomorrow') : `tomorrow ${part}`;
  const date = new Date((at + u) * 1000).toISOString().slice(0, 10);
  return h < 6 ? `early ${weekday(date)}` : `${weekday(date)} ${part}`;
};

/** For a dry day: when the next rain is due, so "No" still tells you something. */
export function nextLine(f: Forecast): string {
  const n = nextRain(f); if (!n) return `Nothing likely in the next ${Math.min(10, f.days.length)} days.`; const u = f.where.utc, days = Math.floor((n.w.from + u) / 86400) - Math.floor((f.now + u) / 86400);
  return `Next: ${kindOf(n.w)} ${days <= 6 ? rel(f, n.w.from) : `around ${dateWord(n.day.date)}`}, ${pct(n.day.p)}% chance.`;
}

/** The big line on the front page. Few words. */
export function headline(f: Forecast): string {
  const h = f.hours[f.nowIndex], n = nextRain(f), wet = h.p >= 0.5;
  if (wet) { const w = spells(f).find((x) => x.from <= f.now + 3600 && x.to > f.now), k = w ? kindOf(w) : h.storm > 0.35 ? 'storms' : 'rain'; return w ? `${cap(k)} until about ${when(w.to, f.where.utc)}` : `${cap(k)} now`; }
  const on = h.p >= 0.25 ? spells(f).find((x) => x.from <= f.now && x.to > f.now + 1800 && x.p >= 0.5) : null;
  if (on) return `${cap(kindOf(on))} on and off until ${when(on.to, f.where.utc)}`;
  const soon = n && n.w.from - f.now < 30 * 3600 ? n : null;
  if (soon && soon.w.from <= f.now) return `${cap(kindOf(soon.w))} possible until ${when(soon.w.to, f.where.utc)}`;
  if (soon) { const k = kindOf(soon.w); return Math.max(soon.w.p, soon.day === f.days[0] ? soon.day.pLeft : soon.day.p) < 0.7 ? `${cap(k === 'storms' ? 'storms' : k)} possible ${rel(f, soon.w.from)}` : `${cap(k)} ${rel(f, soon.w.from)}`; }
  if (h.g >= 65) return 'Dry, with a lot of wind';
  if (h.feels >= 35) return 'Dry and very hot';
  if (!n) return 'Dry as far as we can see';
  const u = f.where.utc, away = Math.floor((n.w.from + u) / 86400) - Math.floor((f.now + u) / 86400);
  return away <= 1 ? 'Dry until tomorrow night' : `Dry until ${weekday(n.day.date)}`;
}

/** What is left of today, in a few sentences. */
export function restOfDay(f: Forecast): string {
  const u = f.where.utc, i = f.nowIndex, lh = f.hours[i].lh, today = f.days.find((d) => d.at <= f.now && d.at + 86400 > f.now) ?? f.days[0];
  const late = lh >= 20, end = late ? i + 11 : today.hours[1], hs = f.hours.slice(i, Math.max(end, i + 4)), out: string[] = [];
  const ws = spells(f).filter((w) => w.to > f.now + 1800 && w.from <= f.hours[Math.min(end, f.hours.length) - 1].at).sort((a, b) => a.from - b.from);
  const best = ws.length ? ws.reduce((a, b) => (b.p > a.p ? b : a)) : null, p = late ? (best?.p ?? 0) : today.pLeft;
  if (best && best.p >= 0.3) {
    const k = kindOf(best), started = best.from <= f.now + 1800, dryH = (best.from - f.now) / 3600, mine = !late && best.from < today.at + 86400, q = mine ? today.pLeft : best.p, past = mine && best.to > today.at + 86400 + 3600;
    const before = !started && dryH >= 2 ? `Dry until about ${when(best.from, u)}, then ` : '';
    const chance = q >= 0.93 ? '' : `${an(pct(q))} ${pct(q)}% chance of `;
    const body = started ? `${q < 0.7 ? chance : ''}${k} ${span(best, u, f.now)}` : `${before}${before ? '' : ''}${chance}${k}${before ? (best.to - best.from > 72e2 ? ` until ${when(best.to, u)}` : '') : ` ${span(best, u, f.now)}`}`;
    out.push(`${cap(body)}, ${mine ? amount(today.mm0, today.mm1) : amount(best.mm0, best.mm1)}${past ? ' by midnight' : ''}.`, ...tailLine(mine ? today.tail : best.tail));
    if (k === 'storms') { const g = Math.max(...f.hours.filter((x) => x.at >= best.from - 3600 && x.at <= best.to).map((x) => x.g)); out.push(g >= 45 ? `Gusts near ${nice(g)} km/h when they arrive.` : 'Expect it to come in bursts, with gaps between.'); }
  } else if (p >= 0.78 && today.mm1 >= 1.6) out.push(`Rain on and off, no clear hour for it yet, ${amount(today.mm0, today.mm1)}.`, ...tailLine(today.tail));
  else if (p >= 0.3) out.push(`${cap(an(pct(p)))} ${pct(p)}% chance of ${today.mm1 < 1.6 ? 'a few drops' : `rain, ${amount(today.mm0, today.mm1)}`}. Timing is still open.`, ...tailLine(today.tail));
  else out.push(p < 0.1 ? `Dry for the rest of the ${late ? 'night' : 'day'}.` : `Most likely dry. ${pct(p)}% chance of ${today.mm1 < 1.6 ? 'a few drops' : 'a shower'}.`);
  const T = hs.map((x) => x.t), max = Math.max(...T), min = Math.min(...T), F = Math.max(...hs.map((x) => x.feels)), Fmin = Math.min(...hs.map((x) => x.feels));
  if (!late && max - hs[0].t >= 1.5) out.push(`Up to ${deg(max)} by ${when(hs[T.indexOf(max)].at, u)}${F - max >= 2.5 ? `, feeling like ${deg(F)}` : ''}, then ${deg(min)} by midnight.`);
  else if (late) out.push(`Down to ${deg(min)} by dawn${min - Fmin >= 3 ? `, ${deg(Fmin)} in the wind` : ''}.`);
  else out.push(`${hs[0].feels - hs[0].t >= 2.5 ? `Feels like ${deg(hs[0].feels)} now. ` : ''}Cooling to ${deg(T.at(-1)!)} by midnight.`);
  const g = Math.max(...hs.map((x) => x.g)), gx = hs.find((x) => x.g === g)!, ww = windWord(gx.w, g);
  if (ww && !(best && kindOf(best) === 'storms')) out.push(`${ww} ${compass(gx.wd)} wind, gusts to ${nice(g)} km/h${gx.at - f.now > 7200 ? ` around ${when(gx.at, u)}` : ''}.`);
  const top = `${headline(f)}, `; if (out[0].startsWith(top)) out[0] = cap(out[0].slice(top.length).replace(/( by midnight)?\.$/, ' by then.')); // the headline has just said it
  return out.join(' ');
}

/** One day out of the ten. */
export function dayBrief(f: Forecast, d: Day): string {
  const u = f.where.utc, a = rainAnswer(f, d), out: string[] = [], i = f.days.indexOf(d), prev = f.days[i - 1], far = (d.at - f.now) / 86400 > 6;
  const w = a.window;
  if (d.p < 0.12) out.push(`Dry, ${skyWord(d.c)} skies.`);
  else if (d.p < 0.32) out.push(`${cap(skyWord(d.c))} and most likely dry. ${pct(d.p)}% chance of ${d.mm1 < 1.6 ? 'a few drops' : `rain, ${amount(d.mm0, d.mm1)} if it comes`}.`);
  else if (w && w.p >= 0.4) { const k = kindOf(w); out.push(`${cap(k)} ${d.p >= 0.78 ? '' : isAre(k) === 'are' ? 'are likely ' : 'likely '}${span(w, u, 0, ...carry(f, d, w))}, ${amount(d.mm0, d.mm1)}.`.replace('  ', ' '), ...tailLine(d.tail)); const o = d.windows.filter((x) => x !== w && x.p >= 0.35)[0]; if (o) out.push(`Another chance ${span(o, u)}.`); else if (w.to - w.from < 10 * 3600) out.push(`The rest of the day is ${skyWord(d.c)}.`); }
  else if (d.p >= 0.78 && d.mm1 >= 1.6) out.push(`Rain on and off, no clear hour for it yet, ${amount(d.mm0, d.mm1)}.`, ...tailLine(d.tail));
  else out.push(`${pct(d.p)}% chance of ${d.mm1 < 1.6 ? 'a few drops' : `rain, ${amount(d.mm0, d.mm1)}`}. Timing is still open.`, ...tailLine(d.tail));
  const dh = prev ? d.hi - prev.hi : 0;
  out.push(`${deg(d.lo)} at dawn, ${deg(d.hi)} in the afternoon${Math.abs(dh) >= 4 ? `, ${Math.round(Math.abs(dh))}° ${dh > 0 ? 'warmer' : 'cooler'} than the day before` : ''}.`);
  const hs = f.hours.slice(...d.hours), ww = windWord(d.w, d.g), gx = hs.find((x) => x.g === d.g);
  if (ww && gx) out.push(`${ww} ${compass(d.wd)} wind, gusts to ${nice(d.g)} km/h.`);
  if (d.uv >= 11) out.push(`UV reaches ${Math.round(d.uv)}. Skin burns in under twenty minutes.`);
  if (far) out.push(`This far out the high could land anywhere from ${deg(d.hi0)} to ${deg(d.hi1)}.`);
  return out.join(' ');
}
/** A few words for the row in the list. */
export function dayWords(d: Day): string {
  const s: Record<string, string> = { clear: 'Clear', few: 'Mostly clear', cloudy: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', drizzle: 'Light drizzle', rain: 'Rain', heavy: 'Heavy rain', storm: 'Storms', snow: 'Snow', sleet: 'Sleet' };
  return s[d.sky];
}
export const hourWords = (h: Hour) => ({ clear: h.alt > 0 ? 'Sunny' : 'Clear', few: h.alt > 0 ? 'Mostly sunny' : 'Mostly clear', cloudy: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', drizzle: 'Drizzle', rain: 'Rain', heavy: 'Heavy rain', storm: 'Storm', snow: 'Snow', sleet: 'Sleet' })[h.sky];
