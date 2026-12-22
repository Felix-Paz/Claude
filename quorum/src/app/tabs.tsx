import { useEffect, useState } from 'preact/hooks';
import { WEEK, airLeft, dayBrief, dayWords, boltWords, headline, hoursLeft, nextLine, rainAnswer, verdictTitle, verdictWord } from '../engine/brief';
import type { Day, Forecast, Hour } from '../engine/fuse';
import { sun } from '../engine/sun';
import { amount, cap, clock, compass, dateWord, deg, far as sight, gusts, pct, rain, tr, weekday, when, wind, windNum, windUnit } from '../engine/words';
import { dayPick, forecast, now, peek, place, placeId, problem, tab, tell, told } from './store';
import { SCOPE } from '../engine/storms';
import { cls, dayName, heat, shownDay } from './shared';
import { DayCurve, DepthKey, Gauge, HoursLeft, RainHours } from './charts';
import { Fold, Panel } from './panel';
import { Down, SkyIcon, Vane } from './icons';

export const Waiting = () => <div class="lead"><h1>{problem.value ? tr('No forecast yet', 'Todavía sin pronóstico') : tr('One moment', 'Un momento')}</h1><p>{problem.value ?? tr('Getting the latest forecast.', 'Buscando el último pronóstico.')}</p></div>;

export function Now() {
  const f = forecast.value; if (!f) return <Waiting />; const i = peek.value ?? f.nowIndex, h = f.hours[i], d = f.days.find((x) => h.at >= x.at && h.at < x.at + 86400) ?? f.days[0], today = f.days[0], { night } = hoursLeft(f);
  return (
    <>
      <div class="lead"><h1>{headline(f)}</h1><p>{airLeft(f)}</p></div>
      <Bolts f={f} />
      <Glass f={f} />
      <Panel class="day" title={night ? tr('Tonight', 'Esta noche') : tr('The rest of today', 'Lo que queda de hoy')} side={peek.value == null ? <span class="side">{deg(today.lo)} {tr('to', 'a')} {deg(today.hi)}</span> : <button type="button" class="pill mini-pill" onClick={() => (peek.value = null)}>{tr('Now', 'Ahora')}</button>}><HoursLeft f={f} /></Panel>
      <Stamps f={f} h={h} d={d} />
      <SunPath f={f} d={today} at={h.at} />
      <Ask f={f} />
    </>
  );
}
/** Lightning nearby, on a round map with the place in the middle: the marks are where the satellite saw flashes in the last twenty minutes, larger where there were more. */
function Bolts({ f }: { f: Forecast }) {
  const w = boltWords(f), b = f.bolts; if (!w || !b) return null; const R = 46, k = (d: number) => (Math.sqrt(Math.min(1, d / SCOPE)) * (R - 5)), marks = new Map<string, [x: number, y: number, n: number]>(); // near things get more room
  for (const [e, n] of b.spots) { const d = Math.hypot(e, n) || 1, x = (e / d) * k(d), y = (-n / d) * k(d), c = `${Math.round(x / 7)} ${Math.round(y / 7)}`, m = marks.get(c); if (m) { m[0] += (x - m[0]) / ++m[2]; m[1] += (y - m[1]) / m[2]; } else marks.set(c, [x, y, 1]); }
  return (
    <Panel class="bolts"><div><h2>{w.title}</h2><p>{w.line}</p></div>
      <svg viewBox="-48 -48 96 96" width={96} height={96} aria-hidden><circle r={R} fill="var(--ground)" />{[25, 80].map((d) => <circle key={d} r={k(d)} class="ring" />)}
        {[...marks.values()].map(([x, y, n], i) => <path key={i} class="fl" style={{ '--i': (i * 7) % 11 }} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${Math.min(1.5, 0.85 + 0.18 * Math.log2(n)).toFixed(2)})`} d="M.9-4.4-2.6.7H-.2L-.9 4.4 2.6-.7H.2Z" />)}
        <circle r={4.2} class="here" /></svg>
    </Panel>
  );
}
/** Someone at the window beats every model for the next few hours. A yes means it is raining at this moment: when it began is not asked, and nothing is assumed about it. */
function Ask({ f }: { f: Forecast }) {
  const id = place.value.id, h = f.hours[f.nowIndex], t = told.value[id], fresh = t && now.value - t.at < 2 * 3600, about = h.c >= 60 || Math.max(...f.hours.slice(f.nowIndex, f.nowIndex + 3).map((x) => x.p)) >= 0.08; if (!fresh && !about) return null; // under a clear sky there is nothing to ask
  const snow = /snow|sleet/.test(h.sky), at = t ? clock(t.at, f.where.utc) : '', since = `${/^0?1:/.test(at) || at.startsWith('1 ') ? 'a la' : 'a las'} ${at}`, q = snow ? tr('Look outside: is it snowing?', 'Mirá afuera: ¿está nevando?') : tr('Look outside: is it raining?', 'Mirá afuera: ¿está lloviendo?');
  return (
    <Panel class="ask"><h2>{q}</h2>
      <div class="seg yes-no" role="group" aria-label={q}>{[true, false].map((v) => <button key={String(v)} type="button" aria-pressed={!!fresh && t.wet === v} onClick={() => tell(id, v)}>{v ? tr('Yes', 'Sí') : 'No'}</button>)}</div>
      <p class="fine" aria-live="polite">{fresh ? <>{tr(`You said so at ${at}, and the next hours count on it.`, `Lo dijiste ${since}, y las próximas horas lo tienen en cuenta.`)} <button type="button" class="undo" onClick={() => tell(id, null)}>{tr('Undo', 'Deshacer')}</button></> : tr(`If you are in ${place.value.name}, your answer corrects the next few hours.`, `Si estás en ${place.value.name}, tu respuesta corrige las próximas horas.`)}</p>
    </Panel>
  );
}
/** The answer to the first question of the day. The box is a glass, filled up to the chance of rain. */
function Glass({ f }: { f: Forecast }) {
  const a = rainAnswer(f, f.days[0], f.now), dry = a.verdict === 'No', p = a.p < 0.04 ? 0 : a.p;
  return (
    <Panel class={cls('glass', p === 0 && 'empty')} title={f.hours[f.nowIndex].lh >= 18 ? tr('Rain before midnight?', '¿Llueve antes de medianoche?') : tr('Will it rain today?', '¿Va a llover hoy?')} side={<span class="go-on"><Down /></span>}>
      <div class="water" style={{ '--p': p }} aria-hidden>{[0, 1].map((k) => <svg key={k} viewBox="0 0 800 20" preserveAspectRatio="none"><path d={`M0 20V10${Array.from({ length: 8 }, () => 'q25 -9 50 0t50 0').join('')}V20Z`} /></svg>)}<b /></div>
      <p class="answer"><span>{verdictWord(a.verdict)}</span><em>{p ? pct(p) : 0}<small>%</small></em></p>
      <p>{dry ? nextLine(f) : a.line}</p>
      <a class="cover" href="#rain" aria-label={tr('See when and how much', 'Ver cuándo y cuánto')} onClick={(e) => { e.preventDefault(); tab.value = 'rain'; }} />
    </Panel>
  );
}

const damp = (t: number, rh: number) => { const td = (243.04 * (Math.log(rh / 100) + (17.625 * t) / (243.04 + t))) / (17.625 - Math.log(rh / 100) - (17.625 * t) / (243.04 + t)); return td >= 24 ? tr('Oppressive', 'Agobiante') : td >= 21 ? tr('Sticky', 'Pegajoso') : td >= 17 ? tr('A little humid', 'Algo húmedo') : rh < 30 ? tr('Very dry', 'Muy seco') : tr('Comfortable', 'Agradable'); };
const uvWord = (x: number) => (x < 3 ? tr('Low', 'Bajo') : x < 6 ? tr('Moderate', 'Moderado') : x < 8 ? tr('High', 'Alto') : x < 11 ? tr('Very high', 'Muy alto') : tr('Extreme', 'Extremo'));
/** Four readings on one sheet, torn along the dots. Each has a small drawing of what its number means. */
function Stamps({ f, h, d }: { f: Forecast; h: Hour; d: Day }) {
  const u = f.where.utc, hs = f.hours.slice(...d.hours), sunny = hs.filter((x) => x.alt > 0), rest = hs.filter((x) => x.at >= h.at), peak = rest.reduce((m, x) => (x.uv > m.uv ? x : m), rest[0] ?? h), df = h.feels - h.t, murky = h.vis != null && h.vis < 5000;
  const lo = Math.min(h.t, h.feels) - 4, span = Math.abs(df) + 8, X = (t: number) => ((t - lo) / span) * 100, top = Math.max(6, ...sunny.map((x) => x.uv)), W = (v: number) => Math.min(100, (v / Math.max(60, h.g * 1.1)) * 100);
  return (
    <Panel class="stamps"><dl>
      <div><dt>{tr('Feels like', 'Sensación')}</dt><dd>{deg(h.feels)}</dd><dd class="viz feel" aria-hidden><i style={{ left: `${X(Math.min(h.t, h.feels))}%`, width: `${(Math.abs(df) / span) * 100}%` }} /><b style={{ left: `${X(h.t)}%` }} /><u style={{ left: `${X(h.feels)}%` }} /></dd><dd class="n">{df >= 1.5 ? tr(`Humidity adds to the ${deg(h.t)}`, `La humedad suma a los ${deg(h.t)}`) : df <= -1.5 ? tr(`Wind takes it down from ${deg(h.t)}`, `El viento la baja desde ${deg(h.t)}`) : tr('Same as the air', 'Igual que el aire')}</dd></div>
      <div><dt>{tr('Wind', 'Viento')}</dt><dd>{windNum(h.w)} <small>{windUnit()}</small><Vane from={h.wd} size={34} /></dd><dd class="viz blow" aria-hidden><i style={{ width: `${W(h.g)}%` }} /><b style={{ width: `${W(h.w)}%` }} /></dd><dd class="n">{tr(`From the ${compass(h.wd)}, gusts to ${windNum(h.g)}`, `Del ${compass(h.wd)}, ráfagas de ${windNum(h.g)}`)}</dd></div>
      <div><dt>UV</dt><dd>{Math.round(h.uv)}</dd><dd class="viz rays" aria-hidden>{sunny.map((x, k) => <i key={x.at} class={cls(x.at === h.at && 'on')} style={{ height: `${Math.max(7, (x.uv / top) * 100)}%`, '--i': k }} />)}</dd><dd class="n">{peak.uv >= h.uv + 1 ? tr(`Peaks at ${Math.round(peak.uv)} around ${when(peak.at, u)}`, `Máximo ${Math.round(peak.uv)} hacia ${when(peak.at, u)}`) : h.alt < 0 ? tr('Sun is down', 'Ya no hay sol') : tr(`${uvWord(h.uv)}, easing off`, `${uvWord(h.uv)}, bajando`)}</dd></div>
      {murky ? <div><dt>{tr('Visibility', 'Visibilidad')}</dt><dd class="long">{sight(h.vis!)}</dd><dd class="viz dots" aria-hidden>{Array.from({ length: 10 }, (_, k) => <i key={k} style={{ opacity: Math.max(0.12, 1 - (k * 700) / Math.max(400, h.vis!)), '--i': k }} />)}</dd><dd class="n">{h.p >= 0.5 ? tr('Rain cuts the view', 'La lluvia tapa la vista') : tr('Fog or mist around', 'Hay niebla o neblina')}</dd></div>
        : <div><dt>{tr('Humidity', 'Humedad')}</dt><dd>{Math.round(h.rh)}<small>%</small></dd><dd class="viz dots" aria-hidden>{Array.from({ length: 10 }, (_, k) => <i key={k} class={cls(k < Math.round(h.rh / 10) && 'on')} style={{ '--i': k }} />)}</dd><dd class="n">{damp(h.t, h.rh)}</dd></div>}
    </dl></Panel>
  );
}

const lasts = (s: number) => { const m = Math.max(1, Math.round(s / 60)), H = Math.floor(m / 60), M = m % 60, hh = H ? tr(`${H} hour${H === 1 ? '' : 's'}`, `${H} hora${H === 1 ? '' : 's'}`) : '', mm = M ? tr(`${M} minute${M === 1 ? '' : 's'}`, `${M} minuto${M === 1 ? '' : 's'}`) : ''; return [hh, mm].filter(Boolean).join(tr(' ', ' y ')); };
function SunPath({ f, d, at }: { f: Forecast; d: Day; at: number }) {
  if (!d.rise || !d.set) return null; const u = f.where.utc, W = 340, X = (t: number) => ((t - d.at) / 86400) * W, alt = (t: number) => sun(t * 1000, f.where.lat, f.where.lon).alt, Y = (a: number) => 66 - a * 0.66, pts = Array.from({ length: 49 }, (_, i) => d.at + i * 1800), t = Math.min(d.at + 86399, Math.max(d.at, at)), next = t < d.rise ? d.rise : f.days[1]?.rise, path = 'M' + pts.map((t) => `${X(t).toFixed(1)} ${Y(alt(t)).toFixed(1)}`).join('L'), up = t >= d.rise && t < d.set;
  return (
    <Panel class="sunpath" title={tr('Daylight', 'Luz del día')} side={<span class="side">{up ? tr(`${lasts(d.set - t)} left`, `${/^1 (hora|minuto)$/.test(lasts(d.set - t)) ? 'queda' : 'quedan'} ${lasts(d.set - t)}`) : next ? tr(`back in ${lasts(next - t)}`, `vuelve en ${lasts(next - t)}`) : ''}</span>}>
      <svg viewBox={`0 0 ${W} 108`} role="img" aria-label={tr(`Sun up at ${clock(d.rise, u)}, down at ${clock(d.set, u)}.`, `El sol sale a las ${clock(d.rise, u)} y se pone a las ${clock(d.set, u)}.`)}><defs><clipPath id="up"><rect x={0} y={0} width={W} height={66} /></clipPath><clipPath id="dn"><rect x={0} y={66} width={W} height={42} /></clipPath><clipPath id="gone"><rect x={0} y={0} width={X(t)} height={66} /></clipPath></defs>
        <path clip-path="url(#gone)" d={`${path}V66H0Z`} fill="var(--accent)" opacity={0.2} />{['up', 'dn'].map((c) => <path key={c} clip-path={`url(#${c})`} d={path} fill="none" stroke={c === 'up' ? 'var(--accent)' : 'var(--dim)'} stroke-width={3.4} stroke-dasharray="0.1 7" stroke-linecap="round" />)}<line x1={0} x2={W} y1={66} y2={66} stroke="var(--dim)" stroke-width={1.5} />
        {[d.rise, d.set].map((x, k) => <g key={k}><circle cx={X(x)} cy={66} r={3.6} fill="var(--paper)" /><text x={X(x)} y={98} text-anchor="middle">{clock(x, u)}</text></g>)}
        <circle class="sol" cx={0} cy={0} r={9.5} style={{ transform: `translate(${X(t)}px, ${Y(alt(t))}px)` }} fill={alt(t) > 0 ? 'var(--accent)' : 'var(--raise)'} stroke="var(--accent)" stroke-width={3} /></svg>
    </Panel>
  );
}

export function Rain() {
  const f = forecast.value; if (!f) return <Waiting />;
  const d = shownDay(f), first = d === f.days[0], a = rainAnswer(f, d, first ? f.now : undefined), lots = pct(Math.min(d.p10, d.p1) * (first ? d.pLeft / Math.max(0.01, d.p) : 1));
  return (
    <>
      <div class="lead"><h1>{verdictTitle(a.verdict, d.date, f.days.indexOf(d))}</h1><p>{a.verdict === 'No' && first ? nextLine(f) : a.line}</p></div>
      <Panel class="week" title={tr('This week', 'Esta semana')}><DayStrip f={f} d={d} /></Panel>
      <Panel title={first ? tr('The next 24 hours', 'Las próximas 24 horas') : tr('When', 'Cuándo')}><RainHours f={f} d={d} /><DepthKey /></Panel>
      {a.range && <Panel title={tr('How much', 'Cuánto')}><p class="answer">{cap(a.range)}</p><Gauge mm={a.mm} />{lots >= 20 && a.mm[1] < 15 && <p>{tr(`${lots}% chance of more than ${rain(10)}.`, `${lots}% de probabilidad de más de ${rain(10)}.`)}</p>}</Panel>}
    </>
  );
}
function DayStrip({ f, d }: { f: Forecast; d: Day }) {
  const ds = f.days.slice(0, WEEK);
  return <div class="strip" role="tablist" aria-label={tr('Day', 'Día')} style={{ '--n': ds.length, '--at': Math.max(0, ds.indexOf(d)) }}><i class="glide" aria-hidden />{ds.map((x, i) => { const p = i ? x.p : x.pLeft; return <button key={x.date} type="button" role="tab" aria-selected={x === d} onClick={() => (dayPick.value = i ? x.date : null)}><b>{i ? cap(weekday(x.date, true)) : tr('Today', 'Hoy')}</b><span class="num">{+x.date.slice(8)}</span><span class="tube"><i class={`d${depthDay(x)}`} style={{ height: `${p < 0.04 ? 0 : Math.max(6, p * 100)}%`, '--i': i }} /></span><span>{pct(p) < 5 ? 0 : pct(p)}%</span></button>; })}</div>;
}
const depthDay = (d: Day) => (d.p1 < 0.3 ? 1 : d.mm1 < 15 ? 2 : 3);

export function Days() {
  const f = forecast.value, [open, set] = useState<string | null>(null); useEffect(() => set(null), [placeId.value]); if (!f) return <Waiting />;
  const ds = f.days.slice(0, WEEK), a = Math.min(...ds.map((d) => d.lo)), b = Math.max(...ds.map((d) => d.hi)), X = (t: number) => ((t - a) / (b - a)) * 100;
  return (
    <>
      <div class="lead"><h1>{shape(f)}</h1><p>{week(f)}</p></div>
      <Panel class="list"><ol class="days" style={heat(X)}>{ds.map((d, i) => { const on = open === d.date; return (
        <li key={d.date} class={cls(on && 'open')} style={{ '--i': i }}>
          <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
            <span class="nm"><b>{dayName(f, d, true)}</b><small>{dateWord(d.date, true)}</small></span><SkyIcon sky={d.sky} maybe={d.p >= 0.275} size={38} title={dayWords(d)} />
            <span class={cls('pp', d.p < 0.12 && 'no')}>{(i ? d.p : d.pLeft) < 0.04 ? '0' : pct(i ? d.p : d.pLeft)}<small>%</small></span>
            <span class="lo">{deg(d.lo)}</span><span class="rng"><i style={{ '--l': `${X(d.lo)}%`, '--r': `${100 - X(d.hi)}%` }} /></span><span class="hi">{deg(d.hi)}</span>
          </button>
          <Fold open={on}>{() => <div class="more"><p>{dayBrief(f, d)}</p><DayCurve f={f} d={d} /><dl class="mini"><div><dt>{tr('Feels like', 'Sensación')}</dt><dd>{tr('Up to', 'Hasta')} {deg(Math.max(...f.hours.slice(...d.hours).map((h) => h.feels)))}</dd></div><div><dt>{tr('Gusts', 'Ráfagas')}</dt><dd>{wind(d.g)}</dd></div><div><dt>UV</dt><dd>{Math.round(d.uv)}, {uvWord(d.uv).toLowerCase()}</dd></div><div><dt>{tr('Sun', 'Sol')}</dt><dd>{d.rise && d.set ? `${clock(d.rise, f.where.utc)} ${tr('to', 'a')} ${clock(d.set, f.where.utc)}` : ''}</dd></div></dl><button type="button" class="pill" onClick={() => { dayPick.value = i ? d.date : null; tab.value = 'rain'; }}>{i ? tr(`${weekday(d.date)}’s rain, hour by hour`, `La lluvia del ${weekday(d.date)}, hora por hora`) : tr('Today’s rain, hour by hour', 'La lluvia de hoy, hora por hora')}</button></div>}</Fold>
        </li>); })}</ol></Panel>
    </>
  );
}
/** The shape of the week in one line. */
function shape(f: Forecast): string {
  const ds = f.days.slice(0, WEEK), wet = ds.map((d, i) => (i ? d.p1 : (d.p1 * d.pLeft) / Math.max(0.01, d.p)) >= 0.45), n = wet.filter(Boolean).length, wd = (i: number) => tr(weekday(ds[i].date), `el ${weekday(ds[i].date)}`);
  if (!n) return ds.some((d) => d.p >= 0.45) ? tr('Mostly dry, a few drops at most', 'Casi seco, a lo sumo unas gotas') : tr('Dry all the way', 'Seco de punta a punta'); if (n >= 5) return tr('Wet most days', 'Lluvia casi todos los días');
  if (wet[0]) { const e = wet.indexOf(false), nx = wet.indexOf(true, e), head = e > 1 ? tr(`Rain until ${wd(e - 1)}`, `Lluvia hasta ${wd(e - 1)}`) : tr('Rain today', 'Lluvia hoy'); return nx < 0 ? `${head}, ${tr('then dry', 'después seco')}` : nx - e < 2 ? `${head} ${tr(`and again ${wd(nx)}`, `y de nuevo ${wd(nx)}`)}` : `${head}, ${tr(`then dry until ${wd(nx)}`, `después seco hasta ${wd(nx)}`)}`; }
  const s = wet.indexOf(true); return s === 1 ? tr('Rain from tomorrow', 'Lluvia desde mañana') : tr(`Dry until ${wd(s)}`, `Seco hasta ${wd(s)}`);
}
function week(f: Forecast): string {
  const ds = f.days.slice(0, WEEK), by = (g: (d: Day) => number) => ds.reduce((a, b) => (g(b) > g(a) ? b : a)), hot = by((d) => d.hi), cold = by((d) => -d.hi), soak = (d: Day) => (d === ds[0] ? d.pLeft : d.p1) * (d.mm0 + d.mm1), wet = by(soak), windy = by((d) => d.g), out: string[] = [];
  const nm = (d: Day) => { const i = ds.indexOf(d); return i === 0 ? tr('today', 'hoy') : i === 1 ? tr('tomorrow', 'mañana') : `${tr('', 'el ')}${weekday(d.date)}`; };
  if ((wet === ds[0] ? wet.pLeft : wet.p1) >= 0.3) out.push(tr(`${cap(nm(wet))} looks wettest, ${amount(wet.mm0, wet.mm1)}.`, `Lo más lluvioso, ${nm(wet)}: ${amount(wet.mm0, wet.mm1)}.`)); out.push(tr(`Warmest ${nm(hot)} at ${deg(hot.hi)}, coolest ${nm(cold)} at ${deg(cold.hi)}.`, `Lo más cálido, ${nm(hot)} con ${deg(hot.hi)}; lo más fresco, ${nm(cold)} con ${deg(cold.hi)}.`)); if (windy.g >= 55) out.push(tr(`Strongest wind ${nm(windy)}, gusts to ${gusts(windy.g)}.`, `El viento más fuerte, ${nm(windy)}, con ráfagas de ${gusts(windy.g)}.`)); return out.join(' ');
}
