/** Turns numbers into the two or three sentences you'd want from a friend who had read all the forecasts. */
import type { Day, Forecast, Hour, Window } from './fuse';
import { amount, cap, compass, deg, degrees, far, gusts, hourOf, join, pct, rain, tr, weekday, when } from './words';

/** As far as the app speaks in days. Past a week nobody beats the calendar, so it says nothing about single days there. */
export const WEEK = 7;
/** When a cloudburst is possible but not likely: "There is a small chance of far more, around 70 mm." */
const tailLine = (t: { mm: number } | null): string[] => (t ? [tr(`There is a small chance of far more, around ${rain(t.mm)}.`, `Con poca probabilidad, podría llegar a ${rain(t.mm)}.`)] : []);
const an = (n: number) => (String(n)[0] === '8' || n === 11 || n === 18 ? 'an' : 'a');
const chanceOf = (p: number, what: string, article = true) => tr(`${article ? an(pct(p)) + ' ' : ''}${pct(p)}% chance of ${what}`, `${pct(p)}% de probabilidad de ${what}`);
const about = (t: string) => join(tr(`about ${t}`, `cerca de ${t}`));

export function span(w: Window, utc: number, now = 0, on = false, off = false): string {
  const len = (w.to - w.from) / 3600, h0 = hourOf(w.from, utc), h1 = hourOf(w.to, utc) || 24, a = when(w.from, utc), b = when(w.to, utc);
  if (w.from <= now + 1800) return len >= 20 ? tr('through the day', 'durante todo el día') : `${tr('until', 'hasta')} ${about(b)}`;
  if (len >= 20) return tr('most of the day', 'casi todo el día');
  if (on) return `${tr('carrying on until', 'que sigue hasta')} ${about(b)}`;
  if (off) return tr(`from ${about(a)} into the next morning`, `desde ${about(a)} hasta la mañana siguiente`);
  if (h0 === 0 && h1 <= 9) return `${tr('overnight, until', 'de madrugada, hasta')} ${about(b)}`;
  if (len <= 2) return join(tr(`around ${when(w.peak, utc)}`, `cerca de ${when(w.peak, utc)}`));
  return tr(`from ${about(a)} until ${b}`, `desde ${about(a)} hasta ${b}`);
}

type Kind = 'storms' | 'heavy rain' | 'rain' | 'drizzle' | 'snow';
const kindOf = (w: { thunder: boolean; mm0: number; mm1: number; snow: boolean | number }): Kind => (w.snow && (w.snow === true || w.snow >= 1) ? 'snow' : w.thunder ? 'storms' : w.mm1 >= 25 ? 'heavy rain' : w.mm1 < 1.6 ? 'drizzle' : 'rain');
const KIND: Record<Kind, string> = { storms: 'tormentas', 'heavy rain': 'lluvia fuerte', rain: 'lluvia', drizzle: 'llovizna', snow: 'nieve' }, name = (k: Kind) => tr(k as string, KIND[k]), many = (k: Kind) => k === 'storms';
const possible = (k: Kind, t: string) => tr(`${cap(k)} possible ${t}`, `${many(k) ? 'Posibles' : 'Posible'} ${KIND[k]} ${t}`);

export type Verdict = 'Yes' | 'Very likely' | 'Probably' | 'Maybe' | 'Unlikely' | 'Barely' | 'No';
/** `real` is the chance of a millimetre or more. Likely drops with little behind them get their own word. */
export const verdict = (p: number, real = p): Verdict => (p >= 0.4 && real < 0.28 ? 'Barely' : p >= 0.93 ? 'Yes' : p >= 0.78 ? 'Very likely' : p >= 0.58 ? 'Probably' : p >= 0.32 ? 'Maybe' : p >= 0.12 ? 'Unlikely' : 'No');
/** The answer as a headline of its own: "Very likely tomorrow", "Not on Thursday". `ahead` counts days from today. */
export function verdictTitle(v: Verdict, date: string, ahead: number): string {
  const wd = weekday(date), en = ahead === 0 ? 'today' : ahead === 1 ? 'tomorrow' : `on ${wd}`, es = ahead === 0 ? 'hoy' : ahead === 1 ? 'mañana' : `el ${wd}`;
  return v === 'No' ? tr(`Not ${en}`, `${cap(es)} no`) : v === 'Yes' ? tr(`Rain ${en}`, `${cap(es)} llueve`) : v === 'Barely' ? tr(`Barely any ${en}`, `${cap(es)}, apenas unas gotas`) : `${verdictWord(v)} ${tr(en, es)}`;
}
export const verdictWord = (v: Verdict): string => tr(v as string, ({ Yes: 'Sí', 'Very likely': 'Muy probable', Probably: 'Probable', Maybe: 'Puede ser', Unlikely: 'Poco probable', Barely: 'Apenas', No: 'No' } as Record<Verdict, string>)[v]);

const skyWord = (c: number) => tr(['clear', 'mostly clear', 'partly cloudy', 'mostly cloudy', 'overcast'], ['despejado', 'casi despejado', 'algo nublado', 'bastante nublado', 'nublado'])[c < 18 ? 0 : c < 40 ? 1 : c < 65 ? 2 : c < 85 ? 3 : 4];
export function windWord(w: number, g: number): string | null { const i = g >= 90 ? 0 : g >= 70 ? 1 : g >= 50 ? 2 : g >= 38 || w >= 24 ? 3 : -1; return i < 0 ? null : tr(['Violent', 'Very strong', 'Strong', 'Fresh'], ['violento', 'muy fuerte', 'fuerte', 'moderado'])[i]; }
/** "Strong west wind, gusts to 65 km/h around 19:00." */
export const windLine = (word: string, from: number, g: number, tail = '') => tr(`${word} ${compass(from)} wind, gusts to ${gusts(g)}${tail}.`, `Viento ${word} del ${compass(from)}, con ráfagas de ${gusts(g)}${tail}.`);

/** Did this window start the day before, or run into the day after? */
function carry(f: Forecast, d: Day, w: Window): [boolean, boolean] {
  const i = f.days.indexOf(d), before = f.days[i - 1]?.windows.at(-1), after = f.days[i + 1]?.windows[0];
  return [w.from === d.at && !!before && before.to >= d.at && d.at > f.now, w.to >= d.at + 86400 && !!after && after.from <= d.at + 90000];
}
const onAndOff = (range: string) => tr(`Rain on and off, no clear hour for it yet, ${range}.`, `Lluvia por momentos, todavía sin una hora clara, ${range}.`), open = () => tr('Timing is still open.', 'El horario todavía no está claro.'), drops = () => tr('a few drops', 'unas gotas');
export interface Answer { verdict: Verdict; p: number; line: string; range: string | null; mm: [number, number]; window: Window | null }
/** Will it rain, for one day. `now` set means only what is left of it. */
export function rainAnswer(f: Forecast, d: Day, now?: number): Answer {
  const u = f.where.utc, p = now ? d.pLeft : d.p, ws = d.windows.filter((w) => !now || w.to > now), w = ws.length ? ws.reduce((a, b) => (b.p > a.p ? b : a)) : null, v = verdict(p, now ? d.p1 * (d.pLeft / Math.max(0.01, d.p)) : d.p1);
  const whole = (now && w && spells(f).find((x) => x.from <= w.from && x.to >= w.to)) || w, past = !!now && !!whole && whole.to > d.at + 90000; // the same end and amount as the front page, even past midnight
  const mm: [number, number] = past ? [whole.mm0, whole.mm1] : [d.mm0, d.mm1], range = p < 0.12 ? null : amount(...mm), tail = tailLine(past ? whole.tail : d.tail);
  if (p < 0.12) return { verdict: v, p, line: tr('Dry.', 'Seco.'), range, mm, window: null };
  if (!w) return { verdict: v, p, range, mm, window: null, line: p < 0.32 ? tr(`If any falls, ${range}.`, `Si llueve, ${range}.`) : p >= 0.78 ? tr(`On and off, ${range}. No clear hour for it yet.`, `Por momentos, ${range}. Todavía sin una hora clara.`) : `${tr(`${cap(range!)} if it does.`, `Si llueve, ${range}.`)} ${open()}` };
  const k = kindOf(w), other = ws.filter((x) => x !== w && x.p >= 0.35)[0]
  const loose = w.p < p - 0.2, main = `${loose ? tr('Most likely', 'Lo más probable,') : cap(name(k))} ${now ? span({ ...w, to: whole!.to }, u, now) : span(w, u, now, ...carry(f, d, w))}`;
  return { verdict: v, p, range, mm, window: w, line: other ? [`${main}.`, tr(`Another chance ${span(other, u, now)}.`, `Otra posibilidad ${span(other, u, now)}.`), tr(`${cap(range!)} in all.`, `En total, ${range}.`), ...tail].join(' ') : [`${main}, ${range}.`, ...tail].join(' ') };
}

/** Rain does not stop at midnight just because the calendar does: join windows that touch. */
export function spells(f: Forecast): Window[] {
  const out: Window[] = [];
  for (const w of f.days.flatMap((d) => d.windows)) {
    const l = out.at(-1);
    if (l && w.from - l.to <= 3600) Object.assign(l, { to: w.to, p: Math.max(l.p, w.p), mm0: l.mm0 + w.mm0 * 0.5, mm1: l.mm1 + w.mm1 * 0.5, thunder: l.thunder || w.thunder, snow: l.snow || w.snow, tail: l.tail ?? w.tail, peak: w.p > l.p ? w.peak : l.peak });
    else out.push({ ...w });
  }
  return out;
}
/** Next hour with a real chance of rain, for "dry until…". */
export function nextRain(f: Forecast): { day: Day; w: Window } | null {
  const end = f.days[WEEK]?.at ?? Infinity, w = spells(f).find((x) => x.to > f.now && x.from < end && x.p >= 0.45); if (!w) return null;
  return { w, day: f.days.find((d) => w.from >= d.at && w.from < d.at + 86400) ?? f.days[0] };
}
const rel = (f: Forecast, at: number): string => {
  const u = f.where.utc, d = Math.floor((at + u) / 86400) - Math.floor((f.now + u) / 86400), h = hourOf(at, u), i = h < 6 ? 0 : h < 12 ? 1 : h < tr(18, 20) ? 2 : 3, part = tr(['', 'morning', 'afternoon', 'night'], ['', 'a la mañana', 'a la tarde', 'a la noche'])[i];
  if (d === 0) return tr(['before dawn', 'this morning', 'this afternoon', 'tonight'], ['antes del amanecer', 'esta mañana', 'esta tarde', 'esta noche'])[i];
  if (d === 1) return i ? tr(`tomorrow ${part}`, `mañana ${part}`) : hourOf(f.now, u) >= 18 ? tr('overnight', 'de madrugada') : tr('early tomorrow', 'mañana de madrugada');
  const day = weekday(new Date((at + u) * 1000).toISOString()); return i ? tr(`${day} ${part}`, `el ${day} ${part}`) : tr(`early ${day}`, `el ${day} de madrugada`);
};

/** For a dry day: when the next rain is due, so "No" still tells you something. */
export function nextLine(f: Forecast): string {
  const n = nextRain(f); if (!n) return tr('Nothing likely in the next seven days.', 'Nada probable en los próximos siete días.'); const t = rel(f, n.w.from);
  return tr(`Next: ${kindOf(n.w)} ${t}, ${pct(n.day.p)}% chance.`, `Lo próximo: ${name(kindOf(n.w))} ${t}, ${pct(n.day.p)}% de probabilidad.`);
}

/** The big line on the front page. Few words. */
export function headline(f: Forecast): string {
  const h = f.hours[f.nowIndex], n = nextRain(f), u = f.where.utc, till = (t: string) => `${tr('until', 'hasta')} ${t}`;
  if (h.p >= 0.5) { const w = spells(f).find((x) => x.from <= f.now + 3600 && x.to > f.now), k = w ? kindOf(w) : h.sky === 'storm' ? 'storms' : 'rain'; return `${cap(name(k))} ${w ? till(about(when(w.to, u))) : tr('now', 'ahora')}`; }
  const on = h.p >= 0.25 ? spells(f).find((x) => x.from <= f.now && x.to > f.now + 1800 && x.p >= 0.5) : null;
  if (on) return `${cap(name(kindOf(on)))} ${tr('on and off', 'por momentos')} ${till(when(on.to, u))}`;
  // Rain that may still come today goes first, whatever tomorrow looks like.
  const today = f.days[0], late = h.lh >= 18, soon = n && n.w.from - f.now < 30 * 3600 ? n : null, dawn = f.now + 11 * 3600, near = spells(f).filter((x) => x.to > f.now + 1800 && x.p >= 0.3 && (late ? x.from < dawn : x.from < today.at + 86400)).reduce<Window | null>((a, b) => (a && a.p >= b.p ? a : b), null);
  const left = late ? Math.max(near?.p ?? 0, today.pLeft) : today.pLeft;
  if (left >= (soon ? 0.45 : 0.32) && !(near && near.p >= 0.45)) {
    const day = late ? tr('tonight', 'esta noche') : tr('today', 'hoy');
    if (near && near.p >= left - 0.2) return possible(kindOf(near), near.from <= f.now + 1800 ? till(when(near.to, u)) : rel(f, near.from));
    if (today.mm1 < 1.6 || verdict(left, today.p1 * (today.pLeft / Math.max(0.01, today.p))) === 'Barely') return tr(`A few drops at most ${day}`, `A lo sumo unas gotas ${day}`);
    return left >= 0.78 ? tr(`Rain at some point ${day}`, `Lluvia en algún momento ${late ? 'de la noche' : 'del día'}`) : possible('rain', day);
  }
  if (soon && soon.w.from <= f.now) return possible(kindOf(soon.w), till(when(soon.w.to, u)));
  if (soon) { const k = kindOf(soon.w), t = rel(f, soon.w.from); return Math.max(soon.w.p, soon.day === f.days[0] ? soon.day.pLeft : soon.day.p) < 0.7 ? possible(k, t) : `${cap(name(k))} ${t}`; }
  if (h.g >= 65) return tr('Dry, with a lot of wind', 'Seco y con mucho viento');
  if (h.feels >= 35) return tr('Dry and very hot', 'Seco y muy caluroso');
  if (!n) return tr('Dry all week', 'Seco toda la semana');
  const away = Math.floor((n.w.from + u) / 86400) - Math.floor((f.now + u) / 86400);
  return away <= 1 ? tr('Dry until tomorrow night', 'Seco hasta mañana a la noche') : tr(`Dry until ${weekday(n.day.date)}`, `Seco hasta el ${weekday(n.day.date)}`);
}

/** What is left of today, in a few sentences: the rain, then the air. */
export function restOfDay(f: Forecast): string { const { rain, air } = left(f); return [...rain, ...air].join(' '); }
/** Only the temperature and the wind of what is left. */
export const airLeft = (f: Forecast): string => left(f).air.join(' ');
function left(f: Forecast): { rain: string[]; air: string[] } {
  const u = f.where.utc, i = f.nowIndex, lh = f.hours[i].lh, today = f.days.find((d) => d.at <= f.now && d.at + 86400 > f.now) ?? f.days[0];
  const late = lh >= 18, // from the evening on, what matters is the night
    end = late ? i + 11 : today.hours[1], hs = f.hours.slice(i, Math.max(end, i + 4)), out: string[] = [], air: string[] = [];
  const ws = spells(f).filter((w) => w.to > f.now + 1800 && w.from <= f.hours[Math.min(end, f.hours.length) - 1].at).sort((a, b) => a.from - b.from);
  const best = ws.length ? ws.reduce((a, b) => (b.p > a.p ? b : a)) : null, p = late ? Math.max(best?.p ?? 0, today.pLeft) : today.pLeft, few = today.mm1 < 1.6;
  if (best && best.p >= 0.3) {
    const k = kindOf(best), started = best.from <= f.now + 1800, wait = !started && (best.from - f.now) / 3600 >= 2, mine = !late && best.from < today.at + 86400, day = mine && best.to <= today.at + 90000; // rain that runs past midnight is given whole, not cut at twelve
    // The day's own number is quoted only when this spell accounts for nearly all of it.
    const spread = mine && today.pLeft > best.p + 0.2, first = ws.find((x) => x !== best && x.p >= 0.3 && best.from - x.to > 3600), q = first || spread ? best.p : mine ? today.pLeft : best.p;
    const calm = Math.max(0, ...f.hours.filter((x) => x.at > f.now + 1800 && x.at < best.from - 3600).map((x) => x.p)) < 0.2;
    const what = q >= 0.93 || (started && q >= 0.7) ? name(k) : chanceOf(q, name(k));
    const body = first ? `${chanceOf(first.p, name(kindOf(first)))} ${span(first, u, f.now)}, ${tr('then', 'después')} ${what} ${span(best, u, f.now)}`
      : spread ? `${chanceOf(today.pLeft, name(k))} ${tr('today, most likely', 'hoy, sobre todo')} ${span(best, u, f.now)}`
      : wait ? `${calm ? tr('Dry until', 'Seco hasta') : tr('Probably dry until', 'Probablemente seco hasta')} ${about(when(best.from, u))}, ${tr('then', 'después')} ${what}${best.to - best.from > 72e2 ? ` ${tr('until', 'hasta')} ${when(best.to, u)}` : ''}` : `${what} ${span(best, u, f.now)}`;
    out.push(`${cap(body)}, ${day ? amount(today.mm0, today.mm1) : amount(best.mm0, best.mm1)}.`, ...tailLine(day ? today.tail : best.tail));
    if (k === 'storms' && !(day ? today.tail : best.tail)) { const g = Math.max(...f.hours.filter((x) => x.at >= best.from - 3600 && x.at <= best.to).map((x) => x.g)); out.push(g >= 45 ? tr(`Gusts near ${gusts(g)} when they arrive.`, `Ráfagas de unos ${gusts(g)} cuando lleguen.`) : tr('Expect it to come in bursts, with gaps between.', 'Va a venir de a ratos, con pausas.')); }
  } else if (p >= 0.78 && !few) out.push(onAndOff(amount(today.mm0, today.mm1)), ...tailLine(today.tail));
  else if (p >= 0.3) out.push(`${cap(chanceOf(p, few ? drops() : `${tr('rain', 'lluvia')}, ${amount(today.mm0, today.mm1)}`))}. ${open()}`, ...tailLine(today.tail));
  else out.push(p < 0.1 ? (late ? tr('Dry for the rest of the night.', 'Seco el resto de la noche.') : tr('Dry for the rest of the day.', 'Seco el resto del día.')) : `${tr('Most likely dry.', 'Lo más probable es que no llueva.')} ${chanceOf(p, few ? drops() : tr('a shower', 'un chaparrón'), false)}.`);
  const T = hs.map((x) => x.t), max = Math.max(...T), min = Math.min(...T), F = Math.max(...hs.map((x) => x.feels)), Fmin = Math.min(...hs.map((x) => x.feels));
  if (!late && max - hs[0].t >= 1.5) { const t = when(hs[T.indexOf(max)].at, u); air.push(join(tr(`Up to ${deg(max)} by ${t}${F - max >= 2.5 ? `, feeling like ${deg(F)}` : ''}, then ${deg(min)} by midnight.`, `Sube a ${deg(max)} hacia ${t}${F - max >= 2.5 ? `, con sensación de ${deg(F)}` : ''}, y baja a ${deg(min)} a medianoche.`))); }
  else if (late) air.push(tr(`Down to ${deg(min)} by dawn${min - Fmin >= 3 ? `, ${deg(Fmin)} in the wind` : ''}.`, `Baja a ${deg(min)} al amanecer${min - Fmin >= 3 ? `, ${deg(Fmin)} con el viento` : ''}.`));
  else air.push(`${hs[0].feels - hs[0].t >= 2.5 ? tr(`Feels like ${deg(hs[0].feels)} now. `, `Sensación de ${deg(hs[0].feels)} ahora. `) : ''}${tr(`Cooling to ${deg(T.at(-1)!)} by midnight.`, `Refresca a ${deg(T.at(-1)!)} hacia la medianoche.`)}`);
  const g = Math.max(...hs.map((x) => x.g)), gx = hs.find((x) => x.g === g)!, ww = windWord(gx.w, g);
  if (ww && !(best && kindOf(best) === 'storms')) air.push(windLine(ww, gx.wd, g, gx.at - f.now > 7200 ? join(tr(` around ${when(gx.at, u)}`, ` cerca de ${when(gx.at, u)}`)) : ''));
  const top = `${headline(f)}, `; if (out[0].startsWith(top)) out[0] = `${cap(out[0].slice(top.length).replace(/\.$/, ''))} ${tr('by then', 'hasta entonces')}.`; // the headline has just said it
  return { rain: out, air };
}

/** One day out of the week. */
export function dayBrief(f: Forecast, d: Day): string {
  const u = f.where.utc, w = rainAnswer(f, d).window, out: string[] = [], prev = f.days[f.days.indexOf(d) - 1], few = d.mm1 < 1.6, r = amount(d.mm0, d.mm1), sky = skyWord(d.c);
  if (d.p < 0.12) out.push(tr(`Dry, ${sky} skies.`, `Seco, cielo ${sky}.`));
  else if (d.p < 0.32) out.push(`${tr(`${cap(sky)} and most likely dry.`, `${cap(sky)} y lo más probable es que no llueva.`)} ${chanceOf(d.p, few ? drops() : tr(`rain, ${r} if it comes`, `lluvia, ${r} si llega`), false)}.`);
  else if (w && w.p >= 0.4) {
    const k = kindOf(w), t = span(w, u, 0, ...carry(f, d, w)), o = d.windows.filter((x) => x !== w && x.p >= 0.35)[0];
    out.push(d.p >= 0.78 ? `${cap(name(k))} ${t}, ${r}.` : tr(`${cap(k)} ${many(k) ? 'are likely' : 'likely'} ${t}, ${r}.`, `${many(k) ? 'Probables' : 'Probable'} ${name(k)} ${t}, ${r}.`), ...tailLine(d.tail));
    if (o) out.push(tr(`Another chance ${span(o, u)}.`, `Otra posibilidad ${span(o, u)}.`)); else if (w.to - w.from < 10 * 3600) out.push(tr(`The rest of the day is ${sky}.`, `El resto del día, ${sky}.`));
  } else if (d.p >= 0.78 && !few) out.push(onAndOff(r), ...tailLine(d.tail));
  else out.push(`${chanceOf(d.p, few ? drops() : `${tr('rain', 'lluvia')}, ${r}`, false)}. ${open()}`, ...tailLine(d.tail));
  const dh = prev ? d.hi - prev.hi : 0;
  if (Math.abs(dh) >= 4) out.push(tr(`${degrees(dh)} ${dh > 0 ? 'warmer' : 'cooler'} than the day before.`, `${degrees(dh)} ${dh > 0 ? 'más' : 'menos'} que el día anterior.`));
  const ww = windWord(d.w, d.g); if (ww) out.push(windLine(ww, d.wd, d.g));
  return out.join(' ');
}
/** A few words for the row in the list. */
export const dayWords = (d: Day): string => ({ clear: tr('Clear', 'Despejado'), few: tr('Mostly clear', 'Casi despejado'), cloudy: tr('Partly cloudy', 'Algo nublado'), overcast: tr('Overcast', 'Nublado'), fog: tr('Fog', 'Niebla'), drizzle: tr('Light drizzle', 'Llovizna'), rain: tr('Rain', 'Lluvia'), heavy: tr('Heavy rain', 'Lluvia fuerte'), storm: tr('Storms', 'Tormentas'), snow: tr('Snow', 'Nieve'), sleet: tr('Sleet', 'Aguanieve') })[d.sky];
export const hourWords = (h: Hour): string => (h.sky === 'clear' && h.alt > 0 ? tr('Sunny', 'Soleado') : h.sky === 'few' && h.alt > 0 ? tr('Mostly sunny', 'Casi todo sol') : h.sky === 'storm' ? tr('Storm', 'Tormenta') : h.sky === 'drizzle' ? tr('Drizzle', 'Llovizna') : dayWords(h as unknown as Day));
/** Which hours the front page shows: what is left of today, or the night once the day is nearly over. */
export function hoursLeft(f: Forecast): { hs: Hour[]; night: boolean } {
  const end = f.days[0].hours[1], night = end - f.nowIndex < 4; return { hs: f.hours.slice(f.nowIndex, end + (night ? 7 : 0)), night };
}

/**
 * The nearest lightning, in words. Of the storms that were heading for an airport from 30 to 60 km out, 78 in 100 brought thunder
 * within three hours; of those passing to the side, 62. So a near storm is never waved off, only a far one.
 */
export function boltWords(f: Forecast): { title: string; line: string } | null {
  const b = f.bolts; if (!b) return null; const dist = far(Math.max(5, Math.round(b.km / 5) * 5) * 1000), way = compass(b.from);
  if (b.km < 12) return { title: tr('Lightning right here', 'Rayos acá mismo'), line: tr('Close enough to strike. Stay inside until it has passed.', 'Tan cerca que pueden caer acá. Mejor adentro hasta que pase.') };
  const title = tr(`Lightning ${dist} to the ${way}`, `Rayos a ${dist} al ${way}`); if (b.soon == null) return { title, line: b.km < 30 ? tr('Close enough to bring rain and thunder here.', 'Tan cerca que puede traer lluvia y truenos.') : tr('It may pass to the side, or may still reach here.', 'Puede pasar de costado, o todavía llegar.') };
  const t = b.soon <= 0.5 ? tr('within half an hour', 'en menos de media hora') : b.soon <= 1 ? tr('in about an hour', 'en más o menos una hora') : b.soon <= 2 ? tr('in one to two hours', 'en una o dos horas') : tr('in two to three hours', 'en dos o tres horas');
  return { title, line: tr(`Heading this way. It could be here ${t}.`, `Viene para acá. Podría llegar ${t}.`) };
}
