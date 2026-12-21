import { useEffect, useState } from 'preact/hooks';
import { dayBrief, dayWords, headline, hourWords, nextLine, rainAnswer, restOfDay, verdictTitle, verdictWord, voteLine, windLine, windWord } from '../engine/brief';
import type { Day, Forecast } from '../engine/fuse';
import { sun } from '../engine/sun';
import { amount, cap, clock, compass, dateWord, deg, degrees, far as sight, gusts, pct, tr, weekday, when, wind, windNum, windUnit } from '../engine/words';
import { climate, dayPick, forecast, now, peek, placeId, problem, tab } from './store';
import { cls, dayName, heat, shownDay } from './shared';
import { DayCurve, DepthKey, HourRibbon, Odds, RainHours, Tally, VoteScale, amt } from './charts';
import { SkyIcon, Vane } from './icons';
import { source } from '../data/sources';

export const Waiting = () => <div class="lead"><h1>{problem.value ? tr('No forecast yet', 'Todavía sin pronóstico') : tr('Asking around', 'Preguntando')}</h1><p>{problem.value ?? tr('Collecting the latest from every source.', 'Juntando lo último de cada fuente.')}</p></div>;

export function Now() {
  const f = forecast.value; if (!f) return <Waiting />;
  const i = peek.value ?? f.nowIndex, h = f.hours[i], u = f.where.utc, live = peek.value == null, d = f.days.find((x) => h.at >= x.at && h.at < x.at + 86400) ?? f.days[0], a = rainAnswer(f, f.days[0], f.now), g = windWord(h.w, h.g);
  return (
    <>
      <div class="lead">
        <h1>{live ? headline(f) : `${dayName(f, d)}, ${clock(h.at, u)}`}</h1>
        {live ? <p>{restOfDay(f)}</p> : <p>{hourWords(h)}, {deg(h.t)}{Math.abs(h.feels - h.t) >= 2 ? tr(`, feels like ${deg(h.feels)}`, `, sensación de ${deg(h.feels)}`) : ''}. {h.p < 0.07 ? tr('No rain expected.', 'No se espera lluvia.') : tr(`${pct(h.p)}% chance of rain.`, `${pct(h.p)}% de probabilidad de lluvia.`)} {g ? windLine(g, h.wd, h.g) : tr(`Wind ${wind(h.w)} from the ${compass(h.wd)}.`, `Viento del ${compass(h.wd)} a ${wind(h.w)}.`)}</p>}
      </div>
      <HourRibbon f={f} />
      <div class="ribbon-foot">{live ? <span>{tr('Pull the hours to move the day along.', 'Deslizá las horas para adelantar el día.')}</span> : <button type="button" class="pill" onClick={() => (peek.value = null)}>{tr('Back to now', 'Volver a ahora')}</button>}</div>
      <section class="q">
        <h2>{f.hours[f.nowIndex].lh >= 18 ? tr('Will it rain before midnight?', '¿Va a llover antes de medianoche?') : tr('Will it rain today?', '¿Va a llover hoy?')}</h2>
        <p class="answer">{verdictWord(a.verdict)}</p>
        <p>{a.verdict === 'No' ? nextLine(f) : a.line}</p>
        <Tally d={f.days[0]} /><p class="fine">{voteLine(f.days[0], a.p)}</p>
        <button type="button" class="pill" onClick={() => (tab.value = 'rain')}>{tr('See when and how much', 'Ver cuándo y cuánto')}</button>
      </section>
      <Facts f={f} i={i} d={d} />
      <SunPath f={f} d={d} at={h.at} />
      <p class="made">{problem.value ?? tr(`Built from ${f.voices.length} sources${f.report ? ` and the ${f.report.name} weather station` : ''}, ${ago(f)}.`, `Armado con ${f.voices.length} fuentes${f.report ? ` y la estación de ${f.report.name.replace(' airport', '')}` : ''}, ${ago(f)}.`)}</p>
    </>
  );
}
const ago = (f: Forecast) => { const m = Math.max(0, Math.round((now.value - Math.min(now.value, f.made || f.now)) / 60)); return m < 100 ? tr('refreshed within the hour', 'actualizado hace menos de una hora') : tr(`newest model run ${Math.round(m / 60)} hours old`, `la corrida más nueva tiene ${Math.round(m / 60)} horas`); };

const damp = (t: number, rh: number) => { const td = (243.04 * (Math.log(rh / 100) + (17.625 * t) / (243.04 + t))) / (17.625 - Math.log(rh / 100) - (17.625 * t) / (243.04 + t)); return td >= 24 ? tr('Oppressive', 'Agobiante') : td >= 21 ? tr('Sticky', 'Pegajoso') : td >= 17 ? tr('A little humid', 'Algo húmedo') : rh < 30 ? tr('Very dry', 'Muy seco') : tr('Comfortable', 'Agradable'); };
const uvWord = (x: number) => (x < 3 ? tr('Low', 'Bajo') : x < 6 ? tr('Moderate', 'Moderado') : x < 8 ? tr('High', 'Alto') : x < 11 ? tr('Very high', 'Muy alto') : tr('Extreme', 'Extremo'));
function Facts({ f, i, d }: { f: Forecast; i: number; d: Day }) {
  const h = f.hours[i], u = f.where.utc, rest = f.hours.slice(Math.max(i, d.hours[0]), d.hours[1]), peakUv = rest.reduce((m, x) => (x.uv > m.uv ? x : m), rest[0] ?? h), df = h.feels - h.t;
  return (
    <dl class="facts">
      <div><dt>{tr('Feels like', 'Sensación')}</dt><dd>{deg(h.feels)}</dd><dd class="n">{df >= 1.5 ? tr('Humidity adds to it', 'La humedad suma') : df <= -1.5 ? tr('Wind takes it down', 'El viento la baja') : tr('Same as the air', 'Igual que el aire')}</dd></div>
      <div><dt>{tr('Wind', 'Viento')}</dt><dd><Vane from={h.wd} /> {windNum(h.w)} <small>{windUnit()}</small></dd><dd class="n">{tr(`From the ${compass(h.wd)}, gusts to ${windNum(h.g)}`, `Del ${compass(h.wd)}, ráfagas de ${windNum(h.g)}`)}</dd></div>
      <div><dt>UV</dt><dd>{Math.round(h.uv)}</dd><dd class="n">{peakUv.uv >= h.uv + 1 ? tr(`Peaks at ${Math.round(peakUv.uv)} around ${when(peakUv.at, u)}`, `Máximo ${Math.round(peakUv.uv)} hacia ${when(peakUv.at, u)}`) : h.uv < 1 && h.alt < 0 ? tr('Sun is down', 'Ya no hay sol') : tr(`${uvWord(h.uv)}, easing off`, `${uvWord(h.uv)}, bajando`)}</dd></div>
      <div><dt>{tr('Humidity', 'Humedad')}</dt><dd>{Math.round(h.rh)}<small>%</small></dd><dd class="n">{damp(h.t, h.rh)}</dd></div>
      <div><dt>{dayName(f, d)}</dt><dd>{deg(d.lo)} <small>{tr('to', 'a')}</small> {deg(d.hi)}</dd><dd class="n">{climate.value?.places[f.where.id] ? usual(f, d) : dayWords(d)}</dd></div>
      <div><dt>{tr('Cloud', 'Nubes')}</dt><dd>{Math.round(h.c / 5) * 5}<small>%</small></dd><dd class="n">{h.vis != null && h.vis < 8000 ? tr(`You can see ${sight(h.vis)}`, `Se ve a ${sight(h.vis)}`) : h.p >= 0.5 ? tr('Showers cut the view', 'La lluvia tapa la vista') : h.c >= 85 ? tr('Good view underneath', 'Buena vista por debajo') : tr('Clear to the horizon', 'Se ve hasta el horizonte')}</dd></div>
    </dl>
  );
}
const usual = (f: Forecast, d: Day) => { const w = climate.value!.places[f.where.id].weeks, doy = (Date.parse(d.date) - Date.parse(d.date.slice(0, 4) + '-01-01')) / 864e5, x = d.hi - w[Math.min(52, Math.round(doy / 7))][0]; return Math.abs(x) < 1.5 ? tr('Normal for the date', 'Normal para la fecha') : tr(`High ${degrees(x)} ${x > 0 ? 'above' : 'below'} normal`, `Máxima ${degrees(x)} ${x > 0 ? 'sobre' : 'bajo'} lo normal`); };

function SunPath({ f, d, at }: { f: Forecast; d: Day; at: number }) {
  if (!d.rise || !d.set) return null; const u = f.where.utc, W = 340, X = (t: number) => ((t - d.at) / 86400) * W, alt = (t: number) => sun(t * 1000, f.where.lat, f.where.lon).alt, Y = (a: number) => 62 - a * 0.62, pts = Array.from({ length: 49 }, (_, i) => d.at + i * 1800), len = (d.set - d.rise) / 3600, H = Math.floor(len), M = Math.round((len - H) * 60), t = Math.min(d.at + 86399, Math.max(d.at, at));
  return (
    <section class="sunpath"><h2>{tr('Daylight', 'Luz del día')}</h2><p>{tr(`${H} hours ${M} minutes. Up at ${clock(d.rise, u)}, down at ${clock(d.set, u)}.`, `${H} horas ${M} minutos. Sale a las ${clock(d.rise, u)} y se pone a las ${clock(d.set, u)}.`)}</p>
      <svg viewBox={`0 0 ${W} 86`} aria-hidden><defs><clipPath id="up"><rect x={0} y={0} width={W} height={62} /></clipPath><clipPath id="dn"><rect x={0} y={62} width={W} height={30} /></clipPath></defs>{['up', 'dn'].map((c) => <path key={c} clip-path={`url(#${c})`} d={'M' + pts.map((t) => `${X(t).toFixed(1)} ${Y(alt(t)).toFixed(1)}`).join('L')} fill="none" stroke={c === 'up' ? 'var(--accent)' : 'var(--wet-soft)'} stroke-width={3.4} stroke-dasharray="0.1 7" stroke-linecap="round" />)}<line x1={0} x2={W} y1={62} y2={62} stroke="var(--quiet)" stroke-width={1.5} /><circle cx={X(t)} cy={Y(alt(t))} r={9} fill={alt(t) > 0 ? 'var(--accent)' : 'var(--ground)'} stroke="var(--accent)" stroke-width={3} /></svg>
    </section>
  );
}

export function Rain() {
  const f = forecast.value; if (!f) return <Waiting />;
  const d = shownDay(f), first = d === f.days[0], a = rainAnswer(f, d, first ? f.now : undefined), share = first ? d.pLeft / Math.max(0.01, d.p) : 1;
  return (
    <>
      <div class="lead"><h1>{verdictTitle(a.verdict, d.date, f.days.indexOf(d))}</h1><p>{a.verdict === 'No' && first ? nextLine(f) : a.line} {voteLine(d, a.p)}</p></div>
      <DayStrip f={f} d={d} />
      <section><h2>{first ? tr('The next 24 hours', 'Las próximas 24 horas') : tr('When', 'Cuándo')}</h2><RainHours f={f} d={d} /><DepthKey /></section>
      <section class="alt"><h2>{tr('How much', 'Cuánto')}</h2><VoteScale d={d} />
        <details><summary>{tr('The vote as a list', 'El voto en una lista')}</summary><table><thead><tr><th>{tr('Source', 'Fuente')}</th><th>{tr('Says', 'Dice')}</th><th>{tr('Vote', 'Voto')}</th></tr></thead><tbody>{d.ballots.map((b) => <tr key={b.id}><td>{b.name}<small>{tr(source(b.id)?.who, source(b.id)?.es[0])}</small></td><td>{amt(b.mm)}</td><td>{Math.max(1, Math.round(b.w * 100))}%</td></tr>)}</tbody></table></details>
      </section>
      <section><h2>{tr('How likely', 'Qué tan probable')}</h2><Odds d={d} share={share} /><p>{gap(d, share)}</p></section>
    </>
  );
}
/** What the odds add up to, when there is something to say. */
function gap(d: Day, share: number): string {
  const any = pct(d.p * share), real = pct(d.p1 * share); return any - real >= 20 ? tr('It could easily rain without mattering much.', 'Puede llover sin que se note mucho.') : any >= 60 ? tr('If it rains, you will notice.', 'Si llueve, se va a notar.') : tr('Most likely none of these.', 'Lo más probable es que nada de esto pase.');
}
function DayStrip({ f, d }: { f: Forecast; d: Day }) {
  return <div class="strip" role="tablist" aria-label={tr('Day', 'Día')}>{f.days.slice(0, 10).map((x, i) => { const p = i ? x.p : x.pLeft; return <button key={x.date} type="button" role="tab" aria-selected={x === d} onClick={(e) => { dayPick.value = i ? x.date : null; (e.currentTarget as HTMLElement).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}><b>{i ? cap(weekday(x.date, true)) : tr('Today', 'Hoy')}</b><span class="tube"><i class={`d${depthDay(x)}`} style={{ height: `${p < 0.04 ? 0 : Math.max(6, p * 100)}%` }} /></span><span>{pct(p) < 5 ? 0 : pct(p)}%</span></button>; })}</div>;
}
const depthDay = (d: Day) => (d.p1 < 0.3 ? 1 : d.mm1 < 15 ? 2 : 3);

export function Days() {
  const f = forecast.value, [open, set] = useState<string | null>(null); useEffect(() => set(null), [placeId.value]); if (!f) return <Waiting />;
  const ds = f.days.slice(0, 10), a = Math.min(...ds.map((d) => d.lo)), b = Math.max(...ds.map((d) => d.hi)), X = (t: number) => ((t - a) / (b - a)) * 100;
  return (
    <>
      <div class="lead"><h1>{shape(f)}</h1><p>{tenDays(f)}</p></div>
      <ol class="days" style={heat(X)}>{ds.map((d, i) => { const on = open === d.date; return (
        <li key={d.date} class={cls(on && 'open')}>
          <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
            <span class="nm"><b>{dayName(f, d, true)}</b><small>{dateWord(d.date, true)}</small></span><SkyIcon sky={d.sky} size={38} title={dayWords(d)} />
            <span class={cls('pp', d.p < 0.12 && 'no')}>{(i ? d.p : d.pLeft) < 0.04 ? '0' : pct(i ? d.p : d.pLeft)}<small>%</small></span>
            <span class="lo">{deg(d.lo)}</span><span class="rng"><i style={{ '--l': `${X(d.lo)}%`, '--r': `${100 - X(d.hi)}%` }} /></span><span class="hi">{deg(d.hi)}</span>
          </button>
          {on && <div class="more"><p>{dayBrief(f, d)}</p><DayCurve f={f} d={d} /><dl class="mini"><div><dt>{tr('Rain', 'Lluvia')}</dt><dd>{d.p < 0.12 ? tr('Dry', 'Seco') : rangeWord(d)}</dd></div><div><dt>{tr('Gusts', 'Ráfagas')}</dt><dd>{wind(d.g)}</dd></div><div><dt>UV</dt><dd>{Math.round(d.uv)}</dd></div><div><dt>{tr('Sun', 'Sol')}</dt><dd>{d.rise && d.set ? `${clock(d.rise, f.where.utc)} ${tr('to', 'a')} ${clock(d.set, f.where.utc)}` : ''}</dd></div></dl><button type="button" class="pill" onClick={() => { dayPick.value = i ? d.date : null; tab.value = 'rain'; scrollTo(0, 0); }}>{i ? tr(`${weekday(d.date)}’s rain, hour by hour`, `La lluvia del ${weekday(d.date)}, hora por hora`) : tr('Today’s rain, hour by hour', 'La lluvia de hoy, hora por hora')}</button></div>}
        </li>); })}</ol>
      <p class="made">{tr('The bar runs from the coolest to the warmest hour. Days 8 to 10 are a rough guide.', 'La barra va de la hora más fresca a la más cálida. Los días 8 a 10 son orientativos.')}</p>
    </>
  );
}
const rangeWord = (d: Day) => cap(amount(d.mm0, d.mm1));
/** The shape of the ten days in one line. */
function shape(f: Forecast): string {
  const ds = f.days.slice(0, 10), wet = ds.map((d, i) => (i ? d.p1 : (d.p1 * d.pLeft) / Math.max(0.01, d.p)) >= 0.45), n = wet.filter(Boolean).length, wd = (i: number) => tr(weekday(ds[i].date), `el ${weekday(ds[i].date)}`);
  if (!n) return ds.some((d) => d.p >= 0.45) ? tr('Mostly dry, a few drops at most', 'Casi seco, a lo sumo unas gotas') : tr('Dry all the way', 'Seco de punta a punta'); if (n >= 7) return tr('Wet most days', 'Lluvia casi todos los días');
  if (wet[0]) { const e = wet.indexOf(false), nx = wet.indexOf(true, e), head = e > 1 ? tr(`Rain until ${wd(e - 1)}`, `Lluvia hasta ${wd(e - 1)}`) : tr('Rain today', 'Lluvia hoy'); return nx < 0 ? `${head}, ${tr('then dry', 'después seco')}` : nx - e < 2 ? `${head} ${tr(`and again ${wd(nx)}`, `y de nuevo ${wd(nx)}`)}` : `${head}, ${tr(`then dry until ${wd(nx)}`, `después seco hasta ${wd(nx)}`)}`; }
  const s = wet.indexOf(true); return s === 1 ? tr('Rain from tomorrow', 'Lluvia desde mañana') : tr(`Dry until ${wd(s)}`, `Seco hasta ${wd(s)}`);
}
function tenDays(f: Forecast): string {
  const ds = f.days.slice(0, 10), by = (g: (d: Day) => number) => ds.reduce((a, b) => (g(b) > g(a) ? b : a)), hot = by((d) => d.hi), cold = by((d) => -d.hi), soak = (d: Day) => (d === ds[0] ? d.pLeft : d.p1) * (d.mm0 + d.mm1), wet = by(soak), windy = by((d) => d.g), out: string[] = [];
  const nm = (d: Day) => { const i = ds.indexOf(d); return i === 0 ? tr('today', 'hoy') : i === 1 ? tr('tomorrow', 'mañana') : `${tr('', 'el ')}${weekday(d.date)}${i >= 7 ? ` ${dateWord(d.date).split(' ')[0]}` : ''}`; };
  if ((wet === ds[0] ? wet.pLeft : wet.p1) >= 0.3) out.push(tr(`${cap(nm(wet))} looks wettest, ${amount(wet.mm0, wet.mm1)}.`, `Lo más lluvioso, ${nm(wet)}: ${amount(wet.mm0, wet.mm1)}.`)); out.push(tr(`Warmest ${nm(hot)} at ${deg(hot.hi)}, coolest ${nm(cold)} at ${deg(cold.hi)}.`, `Lo más cálido, ${nm(hot)} con ${deg(hot.hi)}; lo más fresco, ${nm(cold)} con ${deg(cold.hi)}.`)); if (windy.g >= 55) out.push(tr(`Strongest wind ${nm(windy)}, gusts to ${gusts(windy.g)}.`, `El viento más fuerte, ${nm(windy)}, con ráfagas de ${gusts(windy.g)}.`)); return out.join(' ');
}
