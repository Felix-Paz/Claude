import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { leanWord, stretch, why, type Far, type Stretch } from '../engine/outlook';
import { cap, dates, deg, degrees, month, prefs, rain, tempNum, tr, windNum, windUnit } from '../engine/words';
import { ahead, climate, far, farPick, horizon, place, placeId, shownStretch, tab, today } from './store';
import { cls, heat } from './shared';
import { WetDays, curve, useWidth } from './charts';
import { Down } from './icons';
import { Waiting } from './tabs';

const RUN = 15, day = (d: string) => +d.slice(8);
type View = NonNullable<typeof ahead.value>;
const wetWord = (s: Stretch) => tr(`${Math.round(s.wetDays)} of ${s.n} days with rain`, `${Math.round(s.wetDays)} de ${s.n} días con lluvia`);

/** Months on one timeline: temperature, rain and wind, with a 15-day window to pull along it. */
function Timeline({ a, s }: { a: View; s: Stretch }) {
  const [ref, W] = useWidth<HTMLDivElement>(), grab = useRef<{ x: number; off: number; inside: boolean; moved: boolean } | null>(null), days = a.days, n = days.length, P = W - 32, X = (i: number) => (i / n) * P, last = a.all.length - 1;
  const T0 = 46, T1 = 156, R0 = 192, dot = Math.min(10, P / (n / 7) - 2.5), step = dot + 2.5, R1 = R0 + 7 * step, G0 = R1 + 40, G1 = G0 + 42, H = G1 + 8;
  // Temperature: whole steps of the unit in use.
  const lo = Math.min(...days.map((d) => d.lo)), hi = Math.max(...days.map((d) => d.hi)), F = prefs().temp === 'F', t0 = lo - 1, t1 = hi + 1, Y = (t: number) => T1 - ((t - t0) / (t1 - t0)) * (T1 - T0), stepT = F ? 20 : 10, ticks = Array.from({ length: 16 }, (_, i) => (i - 4) * stepT).map((v) => ({ v, c: F ? (v - 32) / 1.8 : v })).filter((k) => k.c > t0 + 0.6 && k.c < t1 - 0.6);
  const gTop = Math.max(70, ...days.map((d) => d.g)) * 1.05, G = (g: number) => G1 - (g / gTop) * (G1 - G0);
  const band = (f: (d: Far) => number) => days.map((d, i) => [X(i + 0.5), f(d)] as [number, number]), hiLine = band((d) => Y(d.hi)), loLine = band((d) => Y(d.lo)), firsts = days.map((d, i) => ({ d, i })).filter(({ d, i }) => i === 0 || day(d.date) === 1), weeks = Array.from({ length: n / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7).reduce((q, d) => q + d.wet, 0));
  const to = (i: number) => { const k = Math.max(0, Math.min(last, Math.round(i))); farPick.value = k === a.best.i ? null : k; }, at = (e: PointerEvent) => ((e.clientX - ref.current!.getBoundingClientRect().left) / P) * n;
  // A finger that only wants to scroll past must not move anything, so nothing happens until it goes sideways or lifts.
  const down = (e: PointerEvent) => { const p = at(e), inside = p >= s.i && p <= s.i + RUN; grab.current = { x: e.clientX, off: inside ? p - s.i : RUN / 2, inside, moved: false }; if (e.pointerType === 'mouse') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { const g = grab.current; if (!g) return; if (!g.moved && Math.abs(e.clientX - g.x) < 4) return; g.moved = true; to(at(e) - g.off); }, up = (e: PointerEvent) => { const g = grab.current; grab.current = null; if (g && !g.moved && !g.inside) to(at(e) - g.off); };
  const key = (e: KeyboardEvent) => { const k = { ArrowRight: s.i + 1, ArrowUp: s.i + 1, ArrowLeft: s.i - 1, ArrowDown: s.i - 1, PageUp: s.i + 7, PageDown: s.i - 7, Home: 0, End: last }[e.key]; if (k != null) { e.preventDefault(); to(k); } };
  const label = tr('best 15 days', 'mejores 15 días'), x0 = X(s.i), x1 = X(s.i + RUN), gLine = curve(band((d) => G(d.g))), lanes: [number, number][] = [[T0 - 2, T1 + 4], [R0 - 4, R1 + 4], [G0 - 4, G1 + 4]];
  const marks = <><path d={`${curve(hiLine)}L${loLine.slice().reverse().map((p) => p.map((x) => x.toFixed(1)).join(' ')).join('L')}Z`} fill="url(#heat)" />
    {weeks.map((w, k) => Array.from({ length: 7 }, (_, j) => <circle key={k * 7 + j} cx={X(k * 7 + 3.5)} cy={R1 - j * step - step / 2} r={dot / 2} fill={w - j > 0.85 ? 'var(--wet)' : w - j < 0.15 ? 'var(--dry)' : `url(#w${k})`} />))}
    <path d={`${gLine}L${X(n - 0.5).toFixed(1)} ${G1}L${X(0.5).toFixed(1)} ${G1}Z`} class="ga" /><path d={gLine} class="gw" /></>;
  return (
    <div class="tl" ref={ref} style={{ height: `${H + 24}px` }} role="slider" tabIndex={0} aria-label={tr('First of the 15 days', 'Primero de los 15 días')} aria-valuemin={0} aria-valuemax={last} aria-valuenow={s.i} aria-valuetext={`${dates(s.from, s.to)}, ${deg(s.lo)} ${tr('to', 'a')} ${deg(s.hi)}, ${wetWord(s)}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (grab.current = null)} onKeyDown={key}>
      {lanes.map(([y0, y1]) => <i key={y0} class="win" style={{ left: `${x0}px`, width: `${x1 - x0}px`, top: `${y0}px`, height: `${y1 - y0}px` }} />)}
      {W > 0 && <svg width={W} height={H + 24} aria-hidden>
        <defs><linearGradient id="heat" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={Y(1)} y2={Y(33)}><stop offset="0" stop-color="var(--wet)" /><stop offset=".28" stop-color="var(--mild)" /><stop offset=".56" stop-color="var(--accent)" /><stop offset="1" stop-color="var(--hot)" /></linearGradient>
          {weeks.map((w, k) => <linearGradient key={k} id={`w${k}`} x1={0} x2={0} y1={1} y2={0}><stop offset={w % 1} stop-color="var(--wet)" /><stop offset={w % 1} stop-color="var(--dry)" /></linearGradient>)}<clipPath id="lit"><rect x={x0} width={x1 - x0} y={0} height={H} /></clipPath></defs>
        {firsts.map(({ d, i }, k) => { const room = X((firsts[k + 1]?.i ?? n) - i); return <g key={d.date}>{i > 0 && [[4, 18], ...lanes].map(([y0, y1]) => <line key={y0} x1={X(i)} x2={X(i)} y1={y0} y2={y1} class="mo" />)}{room > 30 && <text x={X(i) + (i ? 5 : 0)} y={14} class="mn">{cap(month(d.date, room < 82))}</text>}</g>; })}
        <text x={0} y={T0 - 10}>{tr('Temperature, night to afternoon', 'Temperatura, de noche a la tarde')}</text><text x={0} y={R0 - 12}>{tr('Days with rain, week by week', 'Días con lluvia, por semana')}</text><text x={0} y={G0 - 12}>{tr(`Wind gusts, ${windUnit()}`, `Ráfagas de viento, ${windUnit()}`)}</text>
        <g opacity={0.55}>{marks}</g><g clip-path="url(#lit)">{marks}</g>
        {ticks.map(({ v, c }) => <g key={v}><line x1={0} x2={P} y1={Y(c)} y2={Y(c)} class="gr" /><text x={P + 6} y={Y(c) + 4.5}>{v}°</text></g>)}
        <text x={P + 6} y={R0 + 11}>7</text><text x={P + 6} y={R1}>0</text><text x={P + 6} y={G(days[n - 1].g) + 4.5}>{windNum(days[n - 1].g)}</text>
        <rect x={X(a.best.i)} width={X(RUN)} y={H + 2} height={4} rx={2} fill="var(--accent)" /><text x={Math.max(label.length * 4, Math.min(W - label.length * 4, X(a.best.i + RUN / 2)))} y={H + 21} text-anchor="middle" class="be">{label}</text>
      </svg>}
    </div>
  );
}

function Months({ a }: { a: View }) {
  const [open, set] = useState<string | null>(null), D = a.days, starts = D.map((_, i) => i).filter((i) => i === 0 || day(D[i].date) === 1), ms = starts.map((i, k) => stretch(D, i, (starts[k + 1] ?? D.length) - i)).filter((m) => m.n >= 4), weeks = Array.from({ length: D.length / 7 }, (_, w) => stretch(D, w * 7, 7));
  const lo = Math.min(...weeks.map((m) => m.lo)) - 1, hi = Math.max(...weeks.map((m) => m.hi)) + 1, X = (t: number) => ((t - lo) / (hi - lo)) * 100, bar = (m: Stretch) => <><span class="lo">{deg(m.lo)}</span><span class="rng"><i style={{ '--l': `${X(m.lo)}%`, '--r': `${100 - X(m.hi)}%` }} /></span><span class="hi">{deg(m.hi)}</span></>;
  useEffect(() => set(null), [placeId.value]);
  return (
    <ol class="months" style={heat(X)}>{ms.map((m) => { const on = open === m.from, part = m.n < 28, l = leanWord(m.dt, m.dr); return (
      <li key={m.from} class={cls(on && 'open')}>
        <button type="button" aria-expanded={on} onClick={() => set(on ? null : m.from)}><b>{cap(month(m.from))}{part && <small> {day(m.from)}{tr(' to ', ' al ')}{day(m.to)}</small>}</b>{bar(m)}<Down /><span class="sum">{tr(`${Math.round(m.wetDays)} days with rain, ${rain(m.mm)}, gusts ${windNum(m.g)} ${windUnit()}`, `${Math.round(m.wetDays)} días con lluvia, ${rain(m.mm)}, ráfagas de ${windNum(m.g)} ${windUnit()}`)}</span></button>
        {on && <div class="more">{l && <p>{cap(l)}.</p>}<ul class="wks">{weeks.filter((w) => w.from >= m.from && w.from <= m.to).map((w) => <li key={w.from}><span>{day(w.from)}{tr(' to ', ' al ')}{day(w.to)}</span><WetDays n={7} wet={w.wetDays} />{bar(w)}</li>)}</ul></div>}
      </li>); })}</ol>
  );
}

const SEASONS = () => tr(['summer', 'autumn', 'winter', 'spring'], ['verano', 'otoño', 'invierno', 'primavera']);
/** What the Pacific has meant for this place, this season and the next. */
function pacific(): string | null {
  const c = climate.value!, p = place.value, e = c.places[p.id].enso, n = c.nino.at(-1)![1], m = +today.value.slice(5, 7) - 1, s = m === 11 || m < 2 ? 0 : m < 5 ? 1 : m < 8 ? 2 : 3; if (Math.abs(n) < 0.5 || !e.some((x) => x.rHi || x.rRain)) return null;
  const strong = Math.abs(n) >= 1.5, name = n > 0 ? 'El Niño' : 'La Niña', word = tr(`${strong ? `A strong ${name}` : name} is under way.`, `${name} está activo${strong ? ' y es fuerte' : ''}.`);
  const say = (i: number) => { const x = e[i], r = Math.round((Math.abs(x.rain * n) * 100) / 5) * 5, wet = Math.abs(x.rRain) >= 0.15 && r >= 5, warm = Math.abs(x.rHi) >= 0.15 && Math.abs(x.hi * n) >= 0.25, q = SEASONS()[i]; return !wet && !warm ? tr(`no clear change in ${q}`, `ningún cambio claro en ${q}`) : [wet && tr(`about ${r}% ${x.rain * n > 0 ? 'more' : 'less'} rain`, `cerca de ${r}% ${x.rain * n > 0 ? 'más' : 'menos'} de lluvia`), warm && tr(`days ${degrees(x.hi * n, 1)} ${x.hi * n > 0 ? 'warmer' : 'cooler'}`, `días ${degrees(x.hi * n, 1)} más ${x.hi * n > 0 ? 'cálidos' : 'frescos'}`)].filter(Boolean).join(tr(' and ', ' y ')) + tr(` in ${q}`, ` en ${q}`); };
  const quiet = (i: number) => say(i) === tr(`no clear change in ${SEASONS()[i]}`, `ningún cambio claro en ${SEASONS()[i]}`), nx = (s + 1) % 4;
  if (quiet(s) && quiet(nx)) return `${word} ${tr(`In ${p.name} that has made no clear difference in ${SEASONS()[s]} or ${SEASONS()[nx]}.`, `En ${p.name} eso no hizo una diferencia clara en ${SEASONS()[s]} ni en ${SEASONS()[nx]}.`)}`;
  return `${word} ${tr(`In ${p.name} that has usually meant ${say(s)}, and ${say(nx)}.`, `En ${p.name} eso suele traer ${say(s)}, y ${say(nx)}.`)}`;
}

export function Ahead() {
  const p = place.value, a = ahead.value, s = shownStretch.value, lead = useRef<HTMLDivElement>(null), tall = useRef(0);
  // The words above must not change height while the window is being pulled, or it would slide from under the finger.
  useLayoutEffect(() => { if (farPick.value == null) tall.current = lead.current?.offsetHeight ?? 0; });
  if (!climate.value) return <Waiting />;
  if (!a || !s) return <div class="lead"><h1>{tr('Reading ten years of history', 'Leyendo diez años de historia')}</h1><p>{tr(`${p.name} is new here. Working out what is normal for each week of the year takes a few seconds, once.`, `${p.name} es nuevo acá. Calcular qué es normal en cada semana del año lleva unos segundos, una sola vez.`)}</p></div>;
  const best = s.i === a.best.i, span = horizon.value === 13 ? tr('three months', 'tres meses') : tr('six months', 'seis meses'), when = dates(s.from, s.to), said = pacific(), added = !p.station;
  return (
    <>
      <div class="lead" ref={lead} style={{ minHeight: best ? undefined : `${tall.current}px` }}><h1>{best ? tr(`${when} looks best`, `Lo mejor, ${when}`) : cap(dates(s.from, s.to, true))}</h1><p>{best ? `${tr(`The best 15 days in a row to be in ${p.name} over the next ${span}.`, `Los mejores 15 días seguidos para estar en ${p.name} en los próximos ${span}.`)} ` : ''}{why(s, a.all, a.best)}{best ? '' : tr(` Those are ${dates(a.best.from, a.best.to)}.`, ` Son ${dates(a.best.from, a.best.to)}.`)}</p></div>
      <dl class="trio">
        <div><dt>{tr('Rain', 'Lluvia')}</dt><dd>{Math.round(s.wetDays)}<small> {tr(`of ${s.n} days`, `de ${s.n} días`)}</small></dd><dd class="n">{tr(`about ${rain(s.mm)}`, `unos ${rain(s.mm)}`)}</dd></div>
        <div><dt>{tr('Afternoons', 'Tardes')}</dt><dd>{tempNum(s.hi)}°</dd><dd class="n">{tr(`nights near ${deg(s.lo)}`, `noches de ${deg(s.lo)}`)}</dd></div>
        <div><dt>{tr('Gusts', 'Ráfagas')}</dt><dd>{windNum(s.g)}<small> {windUnit()}</small></dd><dd class="n">{tr('typical', 'lo habitual')}</dd></div>
      </dl>
      <section class="far">
        <Timeline a={a} s={s} />
        <div class="under">{best ? <span class="fine">{tr('Pull the window to try other dates.', 'Deslizá la ventana para probar otras fechas.')}</span> : <button type="button" class="pill" onClick={() => (farPick.value = null)}>{tr('Back to the best', 'Volver a los mejores')}</button>}
          <div class="seg" role="group" aria-label={tr('How far ahead', 'Hasta cuándo')}>{([13, 26] as const).map((k) => <button key={k} type="button" aria-pressed={horizon.value === k} onClick={() => (horizon.value = k)}>{k === 13 ? tr('3 months', '3 meses') : tr('6 months', '6 meses')}</button>)}</div></div>
      </section>
      <section><h2>{tr('Month by month', 'Mes a mes')}</h2><Months a={a} /></section>
      <section class="alt"><h2>{tr('How far to trust this', 'Cuánto confiar en esto')}</h2>
        <p>{tr(`The first ten days are a real forecast. After that nobody can name the weather on a given day, so this shows what the last ${added ? 'ten' : 'thirty'} years brought here in each week${far.value[p.id]?.weekly.length ? ', leaned a little by the European Centre’s long-range models' : ''}.`, `Los primeros diez días son un pronóstico de verdad. Después nadie puede decir cómo va a estar un día puntual, así que esto muestra lo que trajo acá cada semana en los últimos ${added ? 'diez' : 'treinta'} años${far.value[p.id]?.weekly.length ? ', apenas corregido por los modelos de largo plazo del Centro Europeo' : ''}.`)}</p>
        {said && <p>{said}</p>}
        <p>{tr('“Best” means dry first, then warm, then calm and clear.', '“Mejor” es primero seco, después templado, y después calmo y despejado.')}{p.ski ? tr(' For skiing, look at Snow.', ' Para esquiar, mirá Nieve.') : ''}</p>{p.ski && <button type="button" class="pill" onClick={() => (tab.value = 'snow')}>{tr('Open Snow', 'Abrir Nieve')}</button>}</section>
    </>
  );
}
