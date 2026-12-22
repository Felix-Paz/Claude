import { useEffect, useRef, useState } from 'preact/hooks';
import { LONGEST, leanWord, months, overview, stretch, why, type Far, type Stretch } from '../engine/outlook';
import { perDay, pitch } from '../engine/pitch';
import { cap, dateWord, dates, deg, month, prefs, rain, tempNum, tr, wind, windNum, windUnit } from '../engine/words';
import { ahead, climate, forecast, horizon, place, placeId, planned, snowOpen, still, tab, today, trip, tripPick } from './store';
import { Fold, Panel } from './panel';
import { cls, heat } from './shared';
import { WetDays, curve, useWidth } from './charts';
import { Down } from './icons';
import { Waiting } from './tabs';

const day = (d: string) => +d.slice(8), daysWord = (n: number) => tr(n === 1 ? 'day' : 'days', n === 1 ? 'día' : 'días');
const clampTo = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Months on one timeline: temperature, rain and wind. A finger on it reads one week. */
function Timeline({ days }: { days: Far[] }) {
  const [ref, W] = useWidth<HTMLDivElement>(), grab = useRef<{ x: number; moved: boolean } | null>(null), [wk, setWk] = useState<number | null>(null), n = days.length, P = W - 32, X = (i: number) => (i / n) * P, last = n / 7 - 1, s = wk == null ? null : stretch(days, Math.min(last, wk) * 7, 7);
  useEffect(() => setWk(null), [placeId.value, n]);
  const T0 = 46, T1 = 156, R0 = 192, dot = Math.min(10, P / (n / 7) - 2.5), step = dot + 2.5, R1 = R0 + 7 * step, G0 = R1 + 40, G1 = G0 + 42, H = G1 + 8;
  // Temperature: whole steps of the unit in use.
  const lo = Math.min(...days.map((d) => d.lo)), hi = Math.max(...days.map((d) => d.hi)), F = prefs().temp === 'F', t0 = lo - 1, t1 = hi + 1, Y = (t: number) => T1 - ((t - t0) / (t1 - t0)) * (T1 - T0), stepT = F ? 20 : 10, ticks = Array.from({ length: 16 }, (_, i) => (i - 4) * stepT).map((v) => ({ v, c: F ? (v - 32) / 1.8 : v })).filter((k) => k.c > t0 + 0.6 && k.c < t1 - 0.6);
  const gTop = Math.max(70, ...days.map((d) => d.g)) * 1.05, G = (g: number) => G1 - (g / gTop) * (G1 - G0);
  const band = (f: (d: Far) => number) => days.map((d, i) => [X(i + 0.5), f(d)] as [number, number]), hiLine = band((d) => Y(d.hi)), loLine = band((d) => Y(d.lo)), firsts = days.map((d, i) => ({ d, i })).filter(({ d, i }) => i === 0 || day(d.date) === 1), weeks = Array.from({ length: n / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7).reduce((q, d) => q + d.wet, 0));
  const to = (e: PointerEvent) => setWk(clampTo(Math.floor(((e.clientX - ref.current!.getBoundingClientRect().left) / P) * (last + 1)), 0, last));
  // A finger that only wants to scroll past must not move anything, so nothing happens until it goes sideways or lifts.
  const down = (e: PointerEvent) => { grab.current = { x: e.clientX, moved: false }; if (e.pointerType === 'mouse') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }, move = (e: PointerEvent) => { const g = grab.current; if (!g || (!g.moved && Math.abs(e.clientX - g.x) < 5)) return; g.moved = true; to(e); }, up = (e: PointerEvent) => { if (grab.current && !grab.current.moved) to(e); grab.current = null; };
  const key = (e: KeyboardEvent) => { const at = wk ?? -1, k = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, PageUp: at + 4, PageDown: at - 4, Home: 0, End: last }[e.key]; if (k != null) { e.preventDefault(); setWk(clampTo(k, 0, last)); } };
  const said = s && tr(`${deg(s.lo)} to ${deg(s.hi)}, rain on ${Math.round(s.wetDays)} ${daysWord(Math.round(s.wetDays))}, gusts ${wind(s.g)}`, `${deg(s.lo)} a ${deg(s.hi)}, lluvia ${Math.round(s.wetDays)} ${daysWord(Math.round(s.wetDays))}, ráfagas ${wind(s.g)}`), when = s && cap(dates(s.from, s.to, true));
  const x0 = s ? X(s.i) : 0, x1 = s ? X(s.i + 7) : 0, gLine = curve(band((d) => G(d.g))), lanes: [number, number][] = [[T0 - 2, T1 + 4], [R0 - 4, R1 + 4], [G0 - 4, G1 + 4]];
  const marks = <><path d={`${curve(hiLine)}L${loLine.slice().reverse().map((p) => p.map((x) => x.toFixed(1)).join(' ')).join('L')}Z`} fill="url(#heat)" />
    {weeks.map((w, k) => Array.from({ length: 7 }, (_, j) => <circle key={k * 7 + j} cx={X(k * 7 + 3.5)} cy={R1 - j * step - step / 2} r={dot / 2} fill={w - j > 0.85 ? 'var(--wet)' : w - j < 0.15 ? 'var(--dry)' : `url(#w${k})`} />))}
    <path d={`${gLine}L${X(n - 0.5).toFixed(1)} ${G1}L${X(0.5).toFixed(1)} ${G1}Z`} class="ga" /><path d={gLine} class="gw" /></>;
  return (
    <><p class="wk"><b>{when || cap(dates(days[0].date, days[n - 1].date, true))}</b><span>{said || tr('Touch a week to read it', 'Tocá una semana para leerla')}</span></p>
    <div class="tl" ref={ref} style={{ height: `${H}px` }} role="slider" tabIndex={0} aria-label={tr('Week', 'Semana')} aria-valuemin={0} aria-valuemax={last} aria-valuenow={wk ?? 0} aria-valuetext={s ? `${when}. ${said}` : tr('None chosen', 'Ninguna elegida')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (grab.current = null)} onKeyDown={key}>
      {s && lanes.map(([y0, y1]) => <i key={y0} class="win" style={{ left: `${x0}px`, width: `${x1 - x0}px`, top: `${y0}px`, height: `${y1 - y0}px` }} />)}
      {W > 0 && <svg width={W} height={H} aria-hidden>
        <defs><linearGradient id="heat" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={Y(1)} y2={Y(33)}><stop offset="0" stop-color="var(--wet)" /><stop offset=".28" stop-color="var(--mild)" /><stop offset=".56" stop-color="var(--accent)" /><stop offset="1" stop-color="var(--hot)" /></linearGradient>
          {weeks.map((w, k) => <linearGradient key={k} id={`w${k}`} x1={0} x2={0} y1={1} y2={0}><stop offset={w % 1} stop-color="var(--wet)" /><stop offset={w % 1} stop-color="var(--dry)" /></linearGradient>)}<clipPath id="lit"><rect x={x0} width={x1 - x0} y={0} height={H} /></clipPath></defs>
        {firsts.map(({ d, i }, k) => { const room = X((firsts[k + 1]?.i ?? n) - i); return <g key={d.date}>{i > 0 && [[4, 18], ...lanes].map(([y0, y1]) => <line key={y0} x1={X(i)} x2={X(i)} y1={y0} y2={y1} class="mo" />)}{room > 30 && <text x={X(i) + (i ? 5 : 0)} y={14} class="mn">{cap(month(d.date, room < 82))}</text>}</g>; })}
        <text x={0} y={T0 - 10}>{tr('Temperature, night to afternoon', 'Temperatura, de noche a la tarde')}</text><text x={0} y={R0 - 12}>{tr('Days with rain, week by week', 'Días con lluvia, por semana')}</text><text x={0} y={G0 - 12}>{tr(`Wind gusts, ${windUnit()}`, `Ráfagas de viento, ${windUnit()}`)}</text>
        <g opacity={s ? 0.5 : 1}>{marks}</g>{s && <g clip-path="url(#lit)">{marks}</g>}
        {ticks.map(({ v, c }) => <g key={v}><line x1={0} x2={P} y1={Y(c)} y2={Y(c)} class="gr" /><text x={P + 6} y={Y(c) + 4.5}>{v}°</text></g>)}
        <text x={P + 6} y={R0 + 11}>7</text><text x={P + 6} y={R1}>0</text><text x={P + 6} y={G(days[n - 1].g) + 4.5}>{windNum(days[n - 1].g)}</text>
      </svg>}
    </div></>
  );
}

function Months({ days: D }: { days: Far[] }) {
  const [open, set] = useState<string | null>(null), ms = months(D), weeks = Array.from({ length: D.length / 7 }, (_, w) => stretch(D, w * 7, 7));
  const lo = Math.min(...weeks.map((m) => m.lo)) - 1, hi = Math.max(...weeks.map((m) => m.hi)) + 1, X = (t: number) => ((t - lo) / (hi - lo)) * 100, bar = (m: Stretch) => <><span class="lo">{deg(m.lo)}</span><span class="rng"><i style={{ '--l': `${X(m.lo)}%`, '--r': `${100 - X(m.hi)}%` }} /></span><span class="hi">{deg(m.hi)}</span></>;
  useEffect(() => set(null), [placeId.value]);
  return (
    <ol class="months" style={heat(X)}>{ms.map((m) => { const on = open === m.from, part = m.n < 28, l = leanWord(m.dt, m.dr); return (
      <li key={m.from} class={cls(on && 'open')}>
        <button type="button" aria-expanded={on} onClick={() => set(on ? null : m.from)}><b>{cap(month(m.from))}{part && <> <small>{day(m.from)}{tr(' to ', ' al ')}{day(m.to)}</small></>}</b>{bar(m)}<Down /><span class="sum">{tr(`${Math.round(m.wetDays)} days with rain, ${rain(m.mm)}, gusts ${windNum(m.g)} ${windUnit()}`, `${Math.round(m.wetDays)} días con lluvia, ${rain(m.mm)}, ráfagas de ${windNum(m.g)} ${windUnit()}`)}</span></button>
        <Fold open={on}>{() => <div class="more">{l && <p>{cap(l)}.</p>}<ul class="wks">{weeks.filter((w) => w.from >= m.from && w.from <= m.to).map((w) => <li key={w.from}><span>{day(w.from)}{tr(' to ', ' al ')}{day(w.to)}</span><WetDays n={7} wet={w.wetDays} />{bar(w)}</li>)}</ul></div>}</Fold>
      </li>); })}</ol>
  );
}

const SEASONS = () => tr(['summer', 'autumn', 'winter', 'spring'], ['verano', 'otoño', 'invierno', 'primavera']);
/** What the Pacific usually does to this place, in this season or the next. */
function pacific(): string | null {
  const c = climate.value!, e = c.places[place.value.id].enso, n = c.nino.at(-1)![1], m = +today.value.slice(5, 7) - 1, s = m === 11 || m < 2 ? 0 : m < 5 ? 1 : m < 8 ? 2 : 3; if (Math.abs(n) < 0.5) return null;
  for (const i of [s, (s + 1) % 4]) {
    const x = e[i], wet = Math.abs(x.rRain) >= 0.15 && Math.abs(x.rain * n) >= 0.05 && (x.rain * n > 0 ? tr('more rain', 'más lluvia') : tr('less rain', 'menos lluvia')), warm = Math.abs(x.rHi) >= 0.15 && Math.abs(x.hi * n) >= 0.25 && (x.hi * n > 0 ? tr('warmer days', 'días más cálidos') : tr('cooler days', 'días más frescos')), all = [wet, warm].filter(Boolean).join(tr(' and ', ' y ')), name = n > 0 ? 'El Niño' : 'La Niña';
    if (all) return tr(`This is ${n > 0 ? 'an' : 'a'} ${name} year, which usually brings ${all} here in ${SEASONS()[i]}.`, `Es un año de ${name}, que acá suele traer ${all} en ${SEASONS()[i]}.`);
  }
  return null;
}

/** Days on a sheet, one row to a month. The brighter a day, the better its weather for being outside; the ring is the trip. */
function DaySheet({ p, s }: { p: NonNullable<typeof planned.value>; s: Stretch }) {
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null), box = useRef<HTMLDivElement>(null), { days, a, b, n } = p, last = b - n + 1;
  const mean = (i: number) => { const r = days.slice(Math.max(a, i - 2), Math.min(b, i + 2) + 1); return r.reduce((q, _, k) => q + stretch(r, k, 1).score, 0) / r.length; }, score = days.map((_, i) => (i >= a && i <= b ? mean(i) : 0)), inside = score.slice(a, b + 1), hi = Math.max(...inside), lo = Math.min(hi - 0.1, ...inside);
  const rows = [...new Set(days.slice(a, b + 1).map((d) => d.date.slice(0, 7)))].map((m) => { const i0 = days.findIndex((d) => d.date.startsWith(m)), d0 = day(days[i0].date), long = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(); return { m, long, at: (d: number) => i0 + d - d0 }; });
  const to = (e: PointerEvent) => { const row = [...box.current!.querySelectorAll<HTMLElement>('.cells')].map((el, k) => ({ k, r: el.getBoundingClientRect() })).reduce((x, y) => (Math.abs(e.clientY - (y.r.top + y.r.bottom) / 2) < Math.abs(e.clientY - (x.r.top + x.r.bottom) / 2) ? y : x)), i = rows[row.k].at(Math.floor(((e.clientX - row.r.left) / row.r.width) * 31) + 1); set(i - (n >> 1)); }, set = (i: number) => { const k = clampTo(i, a, last); tripPick.value = k === p.best.i ? null : k; };
  const down = (e: PointerEvent) => { grab.current = { x: e.clientX, y: e.clientY, moved: false }; if (e.pointerType === 'mouse') box.current!.setPointerCapture(e.pointerId); }, move = (e: PointerEvent) => { const g = grab.current; if (!g || (!g.moved && Math.abs(e.clientX - g.x) < 5)) return; g.moved = true; to(e); }, up = (e: PointerEvent) => { if (grab.current && !grab.current.moved) to(e); grab.current = null; };
  const key = (e: KeyboardEvent) => { const k = { ArrowRight: s.i + 1, ArrowUp: s.i + 1, ArrowLeft: s.i - 1, ArrowDown: s.i - 1, PageUp: s.i + 7, PageDown: s.i - 7, Home: a, End: last }[e.key]; if (k != null) { e.preventDefault(); set(k); } };
  return (
    <div class="cal" ref={box} role="slider" tabIndex={0} aria-label={tr('First day of the trip', 'Primer día del viaje')} aria-valuemin={a} aria-valuemax={last} aria-valuenow={s.i} aria-valuetext={dates(s.from, s.to)} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (grab.current = null)} onKeyDown={key}>
      {rows.map(({ m, long, at }) => { const x0 = Math.max(1, s.i - at(0)), x1 = Math.min(long, s.i + n - 1 - at(0)); return (
        <div key={m} class="cal-row"><b>{cap(month(m + '-15', true))}</b><div class="cells">{Array.from({ length: long }, (_, k) => { const i = at(k + 1), v = i >= a && i <= b ? (score[i] - lo) / (hi - lo) : null; return <i key={k} class={cls(v == null && 'off')} style={v == null ? undefined : { '--v': `${Math.round(14 + 86 * v)}%`, '--i': k }} />; })}{x1 >= x0 && <u class={cls(s.i < at(x0) && 'from', s.i + n - 1 > at(x1) && 'on')} style={{ left: `calc(${((x0 - 1) / 31) * 100}% - 3px)`, width: `calc(${((x1 - x0 + 1) / 31) * 100}% + 4px)` }} />}</div></div>
      ); })}
    </div>
  );
}
/** Tap to step, or hold to run. */
function Step({ by, off, name }: { by: 1 | -1; off: boolean; name: string }) {
  const t = useRef(0), go = () => { const p = planned.value; if (p) trip.value = { ...trip.value, n: clampTo(p.n + by, 2, Math.min(LONGEST, p.b - p.a + 1)) }; }, stop = () => clearTimeout(t.current), run = () => { go(); t.current = window.setTimeout(run, 90); };
  useEffect(() => stop, []);
  return <button type="button" class="step" disabled={off} aria-label={name} onClick={go} onPointerDown={() => (t.current = window.setTimeout(run, 420))} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}><svg viewBox="0 0 20 20" width={18} height={18} aria-hidden stroke="currentColor" stroke-width={3} stroke-linecap="round"><path d={by > 0 ? 'M3 10h14M10 3v14' : 'M3 10h14'} /></svg></button>;
}
/** A date that opens the phone's own calendar. */
function When({ value, min, max, name, set }: { value: string; min: string; max: string; name: string; set: (d: string | null) => void }) {
  return <label class="when"><span>{dateWord(value, true)}</span><Down /><input type="date" value={value} min={min} max={max} aria-label={name} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the tap already opened it */ } }} onChange={(e) => { const v = e.currentTarget.value; set(v ? (v < min ? min : v > max ? max : v) : null); e.currentTarget.value = v || value; }} /></label>;
}
/** Say how long and between which dates. It finds the days with the best weather, and says why. */
function Planner() {
  const p = planned.value; if (!p) return null; const { days, a, b, n, all, best } = p, s = all.find((x) => x.i === tripPick.value) ?? best, top = s === best, end = days.length - 1, count = n >= 8;
  return (
    <Panel class="trip" title={tr('Plan a trip', 'Planeá un viaje')}>
      <div class="ask-trip">
        <p>{tr('I want to go for', 'Quiero ir')}</p><div class="long"><Step by={-1} off={n <= 2} name={tr('One day less', 'Un día menos')} /><output aria-live="polite"><b>{n}</b> {daysWord(n)}</output><Step by={1} off={n >= Math.min(LONGEST, b - a + 1)} name={tr('One day more', 'Un día más')} /></div>
        <p>{tr('some time between', 'en algún momento entre el')}</p><div class="span"><When name={tr('First day I could go', 'Primer día que podría ir')} value={days[a].date} min={days[0].date} max={days[end - 1].date} set={(d) => (trip.value = { ...trip.value, from: d, to: d && d >= days[b].date ? null : trip.value.to })} /><span>{tr('and', 'y el')}</span><When name={tr('Last day I could be away', 'Último día que podría estar')} value={days[b].date} min={days[a + 1].date} max={days[end].date} set={(d) => (trip.value = { ...trip.value, to: d })} /></div>
      </div>
      <div class="found-it" aria-live="polite"><p class="answer dates" key={s.i + '-' + n}>{top ? tr(`Go ${dates(s.from, s.to)}`, `Andá ${dates(s.from, s.to)}`) : cap(dates(s.from, s.to))}</p></div>
      <DaySheet p={p} s={s} />
      <p class="fine cal-key">{tr('Brighter days have better weather. Touch any day to compare.', 'Los días más claros tienen mejor tiempo. Tocá cualquiera para comparar.')}</p>
      <p>{top ? pitch(place.value, forecast.value?.where.utc ?? -10800, p) : `${why(s, all, best)} ${tr(`Those are ${dates(best.from, best.to)}.`, `Son ${dates(best.from, best.to)}.`)}`}</p>
      {!top && <button type="button" class="pill" onClick={() => (tripPick.value = null)}>{tr('Back to the best dates', 'Volver a las mejores fechas')}</button>}
      <dl class="trio">
        <div><dt>{tr('Rain', 'Lluvia')}</dt><dd>{count ? Math.round(s.wetDays) : perDay(s.wetDays, n)}<small>{count ? tr(` of ${n} days`, ` de ${n} días`) : '%'}</small></dd><dd class="n">{count ? tr(`about ${rain(s.mm)}`, `unos ${rain(s.mm)}`) : tr('chance each day', 'por día')}</dd></div>
        <div><dt>{tr('Afternoons', 'Tardes')}</dt><dd>{tempNum(s.hi)}°</dd><dd class="n">{tr(`nights ${deg(s.lo)}`, `noches ${deg(s.lo)}`)}</dd></div>
        <div><dt>{tr('Gusts', 'Ráfagas')}</dt><dd>{windNum(s.g)}</dd><dd class="n">{windUnit()}</dd></div>
      </dl>
      {snowOpen.value && <button type="button" class="pill" onClick={() => (tab.value = 'snow')}>{tr('Going to ski? Open Snow', '¿Vas a esquiar? Abrí Nieve')}</button>}
    </Panel>
  );
}

export function Ahead() {
  const p = place.value, days = ahead.value, end = useRef<HTMLDivElement>(null);
  if (!climate.value) return <Waiting />;
  if (!days) return <div class="lead"><h1>{tr('Reading ten years of history', 'Leyendo diez años de historia')}</h1><p>{tr(`${p.name} is new here. Working out what is normal for each week of the year takes a few seconds, once.`, `${p.name} es nuevo acá. Calcular qué es normal en cada semana del año lleva unos segundos, una sola vez.`)}</p></div>;
  const o = overview(days), said = pacific();
  return (
    <>
      <div class="lead"><h1>{o.title}</h1><p>{o.line}</p><button type="button" class="pill" onClick={() => end.current!.scrollIntoView({ behavior: still.value ? 'auto' : 'smooth', block: 'start' })}>{tr('Plan a trip', 'Planeá un viaje')}</button></div>
      <Panel class="list by-month" title={tr('By month', 'Por mes')} side={<div class="seg" role="group" aria-label={tr('How far ahead', 'Hasta cuándo')}>{([13, 26] as const).map((k) => <button key={k} type="button" aria-pressed={horizon.value === k} onClick={() => (horizon.value = k)}>{k === 13 ? tr('3 months', '3 meses') : tr('6 months', '6 meses')}</button>)}</div>}>{said && <p>{said}</p>}<Months days={days} /></Panel>
      <Panel class="far" title={tr('By week', 'Por semana')}><Timeline days={days} /></Panel>
      <div class="trip-at" ref={end}><Planner /></div>
    </>
  );
}
