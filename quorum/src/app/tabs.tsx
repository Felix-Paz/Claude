import { useEffect, useState } from 'preact/hooks';
import { deg, dayBrief, dayWords, dateWord, headline, hourWords, clock, compass, nextLine, nice, pct, rainAnswer, restOfDay, voteLine, weekday, windWord } from '../engine/brief';
import type { Day, Forecast } from '../engine/fuse';
import { trip, weeksAhead, weekBrief, leanWord, type Trip, type Week } from '../engine/outlook';
import { sun } from '../engine/sun';
import { climate, dayPick, far, forecast, forecastFor, now, peek, place, places, placeId, problem, tab, today } from './store';
import { cls, dayName, shownDay, wind, windNum } from './shared';
import { DayCurve, DepthKey, HourRibbon, RainHours, Tally, VoteScale, WetDays, amt } from './charts';
import { SkyIcon, Vane } from './icons';
import { source } from '../data/sources';
import { windUnit } from './store';

export const Waiting = () => <div class="lead"><h1>{problem.value ? 'No forecast yet' : 'Asking around'}</h1><p>{problem.value ?? 'Collecting the latest from every source.'}</p></div>;

export function Now() {
  const f = forecast.value; if (!f) return <Waiting />;
  const i = peek.value ?? f.nowIndex, h = f.hours[i], u = f.where.utc, live = peek.value == null, d = f.days.find((x) => h.at >= x.at && h.at < x.at + 86400) ?? f.days[0], a = rainAnswer(f, f.days[0], f.now), g = windWord(h.w, h.g);
  return (
    <>
      <div class="lead">
        <h1>{live ? headline(f) : `${dayName(f, d)}, ${clock(h.at, u)}`}</h1>
        {live ? <p>{restOfDay(f)}</p> : <p>{hourWords(h)}, {deg(h.t)}{Math.abs(h.feels - h.t) >= 2 ? `, feels like ${deg(h.feels)}` : ''}. {h.p < 0.07 ? 'No rain expected.' : `${pct(h.p)}% chance of rain.`} {g ? `${g} ${compass(h.wd)} wind, gusts to ${wind(h.g)}.` : `Wind ${wind(h.w)} from the ${compass(h.wd)}.`}</p>}
      </div>
      <HourRibbon f={f} />
      <div class="ribbon-foot">{live ? <span>Pull the hours to move the day along.</span> : <button type="button" class="pill" onClick={() => (peek.value = null)}>Back to now</button>}</div>
      <section class="q">
        <h2>Will it rain today?</h2>
        <p class="answer">{a.verdict}</p>
        <p>{a.verdict === 'No' ? nextLine(f) : a.line}</p>
        <Tally d={f.days[0]} /><p class="fine">{voteLine(f.days[0])}</p>
        <button type="button" class="pill" onClick={() => (tab.value = 'rain')}>See when and how much</button>
      </section>
      <Facts f={f} i={i} d={d} />
      <SunPath f={f} d={d} at={h.at} />
      <p class="made">{problem.value ?? `Built from ${f.voices.length} sources${f.report ? ` and the ${f.report.name} weather station` : ''}, ${ago(f)}.`}</p>
    </>
  );
}
const ago = (f: Forecast) => { const m = Math.max(0, Math.round((now.value - Math.min(now.value, f.made || f.now)) / 60)); return m < 100 ? 'refreshed within the hour' : `newest model run ${Math.round(m / 60)} hours old`; };

const damp = (t: number, rh: number) => { const td = (243.04 * (Math.log(rh / 100) + (17.625 * t) / (243.04 + t))) / (17.625 - Math.log(rh / 100) - (17.625 * t) / (243.04 + t)); return td >= 24 ? 'Oppressive' : td >= 21 ? 'Sticky' : td >= 17 ? 'A little humid' : rh < 30 ? 'Very dry' : 'Comfortable'; };
const uvWord = (x: number) => (x < 3 ? 'Low' : x < 6 ? 'Moderate' : x < 8 ? 'High' : x < 11 ? 'Very high' : 'Extreme');
function Facts({ f, i, d }: { f: Forecast; i: number; d: Day }) {
  const h = f.hours[i], u = f.where.utc, rest = f.hours.slice(Math.max(i, d.hours[0]), d.hours[1]), peakUv = rest.reduce((m, x) => (x.uv > m.uv ? x : m), rest[0] ?? h), df = h.feels - h.t;
  return (
    <dl class="facts">
      <div><dt>Feels like</dt><dd>{deg(h.feels)}</dd><dd class="n">{df >= 1.5 ? 'The humidity adds to it' : df <= -1.5 ? 'The wind takes it down' : 'Same as the thermometer'}</dd></div>
      <div><dt>Wind</dt><dd><Vane from={h.wd} /> {windNum(h.w)} <small>{windUnit.value}</small></dd><dd class="n">From the {compass(h.wd)}, gusts to {windNum(h.g)}</dd></div>
      <div><dt>UV</dt><dd>{Math.round(h.uv)}</dd><dd class="n">{peakUv.uv >= h.uv + 1 ? `Peaks at ${Math.round(peakUv.uv)} around ${clock(peakUv.at, u)}` : h.uv < 1 && h.alt < 0 ? 'Sun is down' : `${uvWord(h.uv)}, easing off`}</dd></div>
      <div><dt>Humidity</dt><dd>{Math.round(h.rh)}<small>%</small></dd><dd class="n">{damp(h.t, h.rh)}</dd></div>
      <div><dt>Today</dt><dd>{deg(d.lo)} <small>to</small> {deg(d.hi)}</dd><dd class="n">{climate.value?.places[f.where.id] ? usual(f, d) : dayWords(d)}</dd></div>
      <div><dt>Cloud</dt><dd>{Math.round(h.c / 5) * 5}<small>%</small></dd><dd class="n">{h.vis != null && h.vis < 8000 ? `You can see ${h.vis < 1000 ? 'under 1' : Math.round(h.vis / 1000)} km` : h.p >= 0.5 ? 'Showers will cut the view' : h.c >= 85 ? 'Good view underneath' : 'Clear view to the horizon'}</dd></div>
    </dl>
  );
}
const usual = (f: Forecast, d: Day) => { const w = climate.value!.places[f.where.id].weeks, doy = (Date.parse(d.date) - Date.parse(d.date.slice(0, 4) + '-01-01')) / 864e5, x = d.hi - w[Math.min(52, Math.round(doy / 7))][0]; return Math.abs(x) < 1.5 ? 'About normal for the date' : `High ${Math.round(Math.abs(x))}° ${x > 0 ? 'above' : 'below'} normal`; };

function SunPath({ f, d, at }: { f: Forecast; d: Day; at: number }) {
  if (!d.rise || !d.set) return null; const u = f.where.utc, W = 340, X = (t: number) => ((t - d.at) / 86400) * W, alt = (t: number) => sun(t * 1000, f.where.lat, f.where.lon).alt, Y = (a: number) => 62 - a * 0.62, pts = Array.from({ length: 49 }, (_, i) => d.at + i * 1800), len = (d.set - d.rise) / 3600, H = Math.floor(len), M = Math.round((len - H) * 60), t = Math.min(d.at + 86399, Math.max(d.at, at));
  return (
    <section class="sunpath"><h2>Daylight</h2><p>{H} hours {M} minutes. Up at {clock(d.rise, u)}, down at {clock(d.set, u)}.</p>
      <svg viewBox={`0 0 ${W} 86`} aria-hidden><defs><clipPath id="up"><rect x={0} y={0} width={W} height={62} /></clipPath><clipPath id="dn"><rect x={0} y={62} width={W} height={30} /></clipPath></defs>{['up', 'dn'].map((c) => <path key={c} clip-path={`url(#${c})`} d={'M' + pts.map((t) => `${X(t).toFixed(1)} ${Y(alt(t)).toFixed(1)}`).join('L')} fill="none" stroke={c === 'up' ? 'var(--accent)' : 'var(--wet-soft)'} stroke-width={3.4} stroke-dasharray="0.1 7" stroke-linecap="round" />)}<line x1={0} x2={W} y1={62} y2={62} stroke="var(--quiet)" stroke-width={1.5} /><circle cx={X(t)} cy={Y(alt(t))} r={9} fill={alt(t) > 0 ? 'var(--accent)' : 'var(--ground)'} stroke="var(--accent)" stroke-width={3} /></svg>
    </section>
  );
}

export function Rain() {
  const f = forecast.value; if (!f) return <Waiting />;
  const d = shownDay(f), first = d === f.days[0], a = rainAnswer(f, d, first ? f.now : undefined);
  return (
    <>
      <div class="lead"><h1>{a.verdict}{a.verdict === 'Yes' || a.verdict === 'No' ? '' : first ? ' today' : ''}</h1><p>{a.verdict === 'No' && first ? nextLine(f) : first ? a.line : `${dayName(f, d)}: ${a.line.charAt(0).toLowerCase() + a.line.slice(1)}`} {voteLine(d)}</p></div>
      <DayStrip f={f} d={d} />
      <section><h2>When</h2><RainHours f={f} d={d} /><DepthKey /></section>
      <section class="alt"><h2>How much</h2><VoteScale d={d} />
        <details><summary>The vote as a list</summary><table><thead><tr><th>Source</th><th>Says</th><th>Vote</th></tr></thead><tbody>{d.ballots.map((b) => <tr key={b.id}><td>{b.name}<small>{source(b.id)?.who}</small></td><td>{amt(b.mm)}</td><td>{Math.max(1, Math.round(b.w * 100))}%</td></tr>)}</tbody></table></details>
      </section>
      <section><h2>Two different questions</h2><p>{twoQuestions(d, first)}</p></section>
    </>
  );
}
const twoQuestions = (d: Day, first: boolean) => { const p = first ? d.pLeft : d.p, any = pct(p), real = pct((d.p1 * p) / Math.max(0.01, d.p)); return p < 0.12 ? 'The chance of any drop at all is close to nothing, so the chance of real rain is too.' : `The chance of any drop falling is ${any}%. The chance of at least 1 mm, enough to wet the ground properly, is ${real}%.${any - real >= 20 ? ' That gap means it could easily rain without mattering much.' : any >= 60 ? ' They are close, so if it rains you will notice.' : ''}`; };
function DayStrip({ f, d }: { f: Forecast; d: Day }) {
  return <div class="strip" role="tablist" aria-label="Day">{f.days.slice(0, 10).map((x, i) => { const p = i ? x.p : x.pLeft; return <button key={x.date} type="button" role="tab" aria-selected={x === d} onClick={(e) => { dayPick.value = i ? x.date : null; (e.currentTarget as HTMLElement).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}><b>{i ? weekday(x.date, true) : 'Today'}</b><span class="tube"><i class={`d${depthDay(x)}`} style={{ height: `${p < 0.04 ? 0 : Math.max(6, p * 100)}%` }} /></span><span>{pct(p) < 5 ? 0 : pct(p)}%</span></button>; })}</div>;
}
const depthDay = (d: Day) => (d.p1 < 0.3 ? 1 : d.mm1 < 15 ? 2 : 3);

export function Days() {
  const f = forecast.value, [open, set] = useState<string | null>(null); useEffect(() => set(null), [placeId.value]); if (!f) return <Waiting />;
  const ds = f.days.slice(0, 10), a = Math.min(...ds.map((d) => d.lo)), b = Math.max(...ds.map((d) => d.hi)), X = (t: number) => ((t - a) / (b - a)) * 100;
  return (
    <>
      <div class="lead"><h1>{stretch(f)}</h1><p>{tenDays(f)}</p></div>
      <ol class="days">{ds.map((d, i) => { const on = open === d.date; return (
        <li key={d.date} class={cls(on && 'open')}>
          <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
            <span class="nm"><b>{dayName(f, d, true)}</b><small>{dateWord(d.date, true)}</small></span><SkyIcon sky={d.sky} size={38} title={dayWords(d)} />
            <span class={cls('pp', d.p < 0.12 && 'no')}>{(i ? d.p : d.pLeft) < 0.04 ? '0' : pct(i ? d.p : d.pLeft)}<small>%</small></span>
            <span class="lo">{deg(d.lo)}</span><span class="rng"><i style={{ '--l': `${X(d.lo)}%`, '--r': `${100 - X(d.hi)}%` }} /></span><span class="hi">{deg(d.hi)}</span>
          </button>
          {on && <div class="more"><p>{dayBrief(f, d)}</p><DayCurve f={f} d={d} /><dl class="mini"><div><dt>Rain</dt><dd>{d.p < 0.12 ? 'Dry' : rangeWord(d)}</dd></div><div><dt>Gusts</dt><dd>{wind(d.g)}</dd></div><div><dt>UV</dt><dd>{Math.round(d.uv)}</dd></div><div><dt>Sun</dt><dd>{d.rise ? clock(d.rise, f.where.utc) : ''} to {d.set ? clock(d.set, f.where.utc) : ''}</dd></div></dl><button type="button" class="pill" onClick={() => { dayPick.value = i ? d.date : null; tab.value = 'rain'; scrollTo(0, 0); }}>Rain on {i ? weekday(d.date) : 'the rest of today'}</button></div>}
        </li>); })}</ol>
      <p class="made">The bar runs from the coolest to the warmest hour. Days 8 to 10 are a rough guide.</p>
    </>
  );
}
const rangeWord = (d: Day) => { const x = nice(d.mm0), y = nice(d.mm1); return d.mm1 < 1.3 ? 'Under 1 mm' : x < 1 ? `Up to ${y} mm` : x === y ? `${y} mm` : `${x} to ${y} mm`; };
/** The shape of the ten days in one line. */
function stretch(f: Forecast): string {
  const ds = f.days.slice(0, 10), wet = ds.map((d, i) => (i ? d.p1 : (d.p1 * d.pLeft) / Math.max(0.01, d.p)) >= 0.45), n = wet.filter(Boolean).length; if (!n) return ds.some((d) => d.p >= 0.45) ? 'Mostly dry, a few drops at most' : 'Dry all the way'; if (n >= 7) return 'Wet most days';
  if (wet[0]) { const e = wet.indexOf(false), nx = wet.indexOf(true, e); const head = `Rain ${e > 1 ? `until ${weekday(ds[e - 1].date)}` : 'today'}`; return e < 0 ? 'Wet throughout' : nx < 0 ? `${head}, then dry` : nx - e < 2 ? `${head} and again ${weekday(ds[nx].date)}` : `${head}, then dry until ${weekday(ds[nx].date)}`; }
  const s = wet.indexOf(true); return s === 1 ? 'Rain from tomorrow' : `Dry until ${weekday(ds[s].date)}`;
}
function tenDays(f: Forecast): string {
  const ds = f.days.slice(0, 10), hot = ds.reduce((a, b) => (b.hi > a.hi ? b : a)), cold = ds.reduce((a, b) => (b.hi < a.hi ? b : a)), wet = ds.reduce((a, b) => (b.mm > a.mm ? b : a)), windy = ds.reduce((a, b) => (b.g > a.g ? b : a)), nm = (d: Day) => { const i = ds.indexOf(d); return i === 0 ? 'today' : i === 1 ? 'tomorrow' : i >= 7 ? `${weekday(d.date)} ${dateWord(d.date).split(' ')[0]}` : weekday(d.date); }, cap = (s: string) => s[0].toUpperCase() + s.slice(1), out: string[] = [];
  if (wet.p1 >= 0.3) out.push(`${cap(nm(wet))} looks wettest, ${rangeWord(wet).toLowerCase()}.`); out.push(`Warmest ${nm(hot)} at ${deg(hot.hi)}, coolest ${nm(cold)} at ${deg(cold.hi)}.`); if (windy.g >= 55) out.push(`Strongest wind ${nm(windy)}, gusts to ${wind(nice(windy.g))}.`); return out.join(' ');
}

export function Ahead() {
  const c = climate.value, p = place.value, f = forecast.value, [open, set] = useState<string | null>(null); if (!c) return <Waiting />;
  if (!c.places[p.id]) return <div class="lead"><h1>Reading ten years of history</h1><p>{p.name} is new here. Working out what is normal for each week of the year takes a few seconds, once.</p></div>;
  const ws = weeksAhead(c, p.id, today.value, 15, far.value[p.id], f), a = Math.min(...ws.map((w) => w.lo)) - 1, b = Math.max(...ws.map((w) => w.hi)) + 1, X = (t: number) => ((t - a) / (b - a)) * 100, months: [string, Week[]][] = [];
  for (const w of ws) { const m = new Date(w.from + 'T12:00Z').toLocaleDateString('en', { month: 'long', timeZone: 'UTC' }); if (months.at(-1)?.[0] !== m) months.push([m, []]); months.at(-1)![1].push(w); }
  return (
    <>
      <div class="lead"><h1>{season3(ws)}</h1><p>Nobody can name the weather on a day three months off. This is what each week usually brings, leaned by the long-range models as far as they can be trusted.</p></div>
      <Planner />
      <section class="weeks"><h2>Week by week</h2><p class="key"><WetDays n={3} wet={3} /> wet days out of seven <span class="ghost" /> usual</p>
        {months.map(([m, l]) => <div key={m + l[0].from}><h3>{m}</h3>{l.map((w) => { const on = open === w.from, n = w.hi - w.dt, nl = w.lo - w.dt * 0.8; return (
          <div class={cls('wk', on && 'open')} key={w.from}><button type="button" aria-expanded={on} onClick={() => set(on ? null : w.from)}><span class="nm">{+w.from.slice(8)}<small> to {+w.to.slice(8)}</small></span><WetDays n={7} wet={w.wetDays} /><span class="lo">{deg(w.lo)}</span><span class="rng"><u style={{ left: `${X(nl)}%`, right: `${100 - X(n)}%` }} /><i style={{ '--l': `${X(w.lo)}%`, '--r': `${100 - X(w.hi)}%`, opacity: 0.6 + w.know * 0.4 }} /></span><span class="hi">{deg(w.hi)}</span></button>{on && <div class="more"><p>{weekBrief(w, ws[ws.indexOf(w) - 1])}</p></div>}</div>); })}</div>)}
      </section>
      <Drivers />
    </>
  );
}
const season3 = (ws: Week[]) => { const m = ws.slice(1), dt = m.reduce((s, w) => s + w.dt * w.know, 0) / m.reduce((s, w) => s + w.know, 0), dr = m.reduce((s, w) => s + w.dr * w.know, 0) / m.reduce((s, w) => s + w.know, 0), l = leanWord(dt, dr); return l === 'about as usual' ? 'Close to a normal season' : `Leaning ${l}`; };
function Drivers() {
  const c = climate.value!, e = c.places[place.value.id].enso, n = c.nino.at(-1)![1], m = +today.value.slice(5, 7) - 1, s = m === 11 || m < 2 ? 0 : m < 5 ? 1 : m < 8 ? 2 : 3, name = ['summer', 'autumn', 'winter', 'spring'], word = n >= 1.5 ? 'A strong El Niño is under way' : n >= 0.5 ? 'El Niño is under way' : n <= -1.5 ? 'A strong La Niña is under way' : n <= -0.5 ? 'La Niña is under way' : 'The Pacific is close to neutral', say = (i: number) => { const x = e[i], r = Math.round(x.rain * n * 100); return Math.abs(x.rRain) < 0.15 && Math.abs(x.rHi) < 0.15 ? `has made no clear difference in ${name[i]}` : `has gone with ${Math.abs(x.rRain) >= 0.15 ? `about ${Math.abs(r)}% ${r > 0 ? 'more' : 'less'} rain` : ''}${Math.abs(x.rRain) >= 0.15 && Math.abs(x.rHi) >= 0.15 ? ' and ' : ''}${Math.abs(x.rHi) >= 0.15 ? `days ${Math.abs(x.hi * n).toFixed(1)}° ${x.hi * n > 0 ? 'warmer' : 'cooler'}` : ''} in ${name[i]}`; }, lr = far.value[place.value.id];
  return <section class="alt"><h2>What is steering it</h2><p>{word}, with the equatorial Pacific {Math.abs(n).toFixed(1)}° {n >= 0 ? 'warmer' : 'cooler'} than normal. At {place.value.name}, a Pacific like this {say(s)}, and {say((s + 1) % 4)}.</p><p>{lr?.weekly.length ? `The European Centre’s ${lr.weekly.length}-week and 7-month forecasts are mixed in too, at about half strength for next month and a fifth after that. That is as much as they have earned.` : 'The European Centre’s long-range forecasts join in when there is a connection.'}</p></section>;
}

/** "1 or 2 wet days, windy". */
function tripWord(t: Trip): string {
  const x = t.wet * t.days, a = Math.floor(x), r = x - a, k = r < 0.25 ? `${a}` : r > 0.75 ? `${a + 1}` : `${a} or ${a + 1}`, wet = x < 0.35 ? 'Rain unlikely' : x < 0.75 ? 'One wet day at most' : `${k} wet day${k === '1' ? '' : 's'}`, l = leanWord(t.dt, t.dr).replace(' than usual', '');
  return `${wet}${t.gust >= 50 ? ', windy' : t.hi >= 31 ? ', hot' : t.lo <= 1 ? ', cold nights' : ''}${t.know > 0.2 && l !== 'about as usual' ? `. ${l.charAt(0).toUpperCase() + l.slice(1)} than usual` : ''}`;
}
function Planner() {
  const t0 = today.value, plus = (n: number) => new Date(Date.parse(t0) + n * 864e5).toISOString().slice(0, 10), [from, setFrom] = useState(plus(40)), [to, setTo] = useState(plus(47)), [by, setBy] = useState<'dry' | 'warm'>('dry'), c = climate.value!, ok = to >= from && from >= t0;
  const rows = ok ? places.value.filter((p) => c.places[p.id]).map((p) => ({ p, t: trip(c, p.id, from, to, t0, far.value[p.id], forecastFor(p)) })).sort((a, b) => (by === 'dry' ? a.t.wet - b.t.wet : b.t.hi - a.t.hi)) : [], n = rows[0]?.t.days ?? 0;
  return (
    <section class="alt plan"><h2>Planning a trip?</h2>
      <div class="dates"><label>From<input type="date" value={from} min={t0} max={plus(365)} onChange={(e) => { const v = e.currentTarget.value; if (!v) return; setFrom(v); if (to < v) setTo(new Date(Date.parse(v) + 7 * 864e5).toISOString().slice(0, 10)); }} /></label><label>To<input type="date" value={to} min={from} max={plus(395)} onChange={(e) => e.currentTarget.value && setTo(e.currentTarget.value)} /></label></div>
      <div class="seg" role="group" aria-label="Sort by"><button type="button" aria-pressed={by === 'dry'} onClick={() => setBy('dry')}>Driest first</button><button type="button" aria-pressed={by === 'warm'} onClick={() => setBy('warm')}>Warmest first</button></div>
      {rows.length > 1 && n * (Math.max(...rows.map((r) => r.t.wet)) - Math.min(...rows.map((r) => r.t.wet))) < 1 && <p>Rain hardly separates them on these dates. Choose by temperature.</p>}
      <ol class="trips">{rows.map(({ p, t }) => <li key={p.id}><div class="top2"><b>{p.name}</b><span>{deg(t.lo)} to {deg(t.hi)}</span></div><div class="row">{n <= 14 && <WetDays n={n} wet={t.wet * n} />}<span>{tripWord(t)}</span></div></li>)}</ol>
    </section>
  );
}
