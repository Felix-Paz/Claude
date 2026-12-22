import { useEffect, useRef, useState } from 'preact/hooks';
import { BANDS, surfaceSay, surfaceWord, winterWeek, type Band, type Mountain, type Season, type SkiDay } from '../engine/snow';
import { cap, dates, dateWord, deg, gusts, height, month, snow, snowNum, snowRange, snowTotal, snowUnit, tr, weekday, wind } from '../engine/words';
import { climate, far, forecastFor, inSeason, now, skiPlace, slopes, winter } from './store';
import { curve, useWidth } from './charts';
import { Fold, Panel } from './panel';
import { cls, dayName } from './shared';
import { WEEK } from '../engine/brief';
import { Waiting } from './tabs';
import { themeAt } from './Poster';
import { heightAt, paintSlope } from '../scene/slope';

const bandName = (b: Band) => ({ top: tr('Top', 'Cumbre'), mid: tr('Middle', 'Media'), base: tr('Base', 'Base') })[b];
const seeWord = (km: number) => (km < 0.2 ? tr('White-out', 'Nula') : km < 1 ? tr('Poor', 'Mala') : km < 4 ? tr('Fair', 'Regular') : tr('Good', 'Buena'));
const holdWord = (h: number) => (h < 0.12 ? tr('Lifts should run', 'Los medios deberían andar') : h < 0.4 ? tr('Upper lifts may pause', 'Arriba pueden parar') : h < 0.7 ? tr('Upper lifts likely shut', 'Arriba, probable cierre') : tr('Expect closed lifts', 'Probable cierre de medios'));

/** The mountain in profile, with what is lying at each height. */
function Profile({ m, z }: { m: Mountain; z: Record<Band, number> }) {
  const [ref, W] = useWidth<HTMLDivElement>(), cv = useRef<HTMLCanvasElement>(null), H = 268, y = (e: number) => H - 62 - ((e - z.base) / (2330 - z.base)) * 190, h = m.now, p = skiPlace.value, f = forecastFor(p)!, d = m.days[0], live = f.hours[f.nowIndex], theme = themeAt(p, live), k = m.pack;
  const cover = k.base.swe >= 70 ? 0 : k.mid.swe >= 70 ? z.mid - 170 : k.top.swe >= 70 ? z.top - 170 : 9999, patch = k.top.swe >= 18 && k.top.swe < 70 ? z.top - 230 : cover - 260;
  useEffect(() => { if (W) paintSlope(cv.current!, W, H, y, theme, cover, patch); }, [W, theme.id, cover, patch]);
  const at: Record<Band, number> = { base: 0.09, mid: 0.435, top: 0.69 }, line = d.line > z.base && d.line < 2330 ? d.line : null;
  return (
    <div class="profile"><div class="face" ref={ref} style={{ height: `${H}px` }}><canvas ref={cv} style={{ width: '100%', height: `${H}px` }} />
      {line && <div class="zero" style={{ top: `${y(line)}px` }}><span>{tr('Would snow above', 'Nevaría desde')} {height(line)}</span></div>}
      {BANDS.map((b) => <i key={b} class="mk" style={{ top: `${y(heightAt(at[b]))}px`, left: `${at[b] * 100}%` }} />)}</div>
      <dl>{[...BANDS].reverse().map((b) => <div key={b}><dt>{bandName(b)} <small>{height(z[b])}</small></dt><dd>{surfaceWord(h.surf[b])}</dd><dd class="n">{deg(h.t[b])}</dd><dd class="n">{b === 'top' ? `${tr('Wind', 'Viento')} ${wind(h.wind)}` : b === 'mid' ? (h.see < 1 ? tr('In cloud', 'En la nube') : tr('Clear of cloud', 'Sin nubes')) : `${tr('Wind', 'Viento')} ${wind(live.w)}`}</dd></div>)}</dl>
    </div>
  );
}

function SlopeDays({ m, open: season }: { m: Mountain; open: boolean }) {
  const f = forecastFor(skiPlace.value)!, [open, set] = useState<string | null>(null), ds = m.days.slice(0, WEEK), most = Math.max(10, ...ds.map((d) => d.range.top[1]));
  return (
    <ol class="days slope">{ds.map((d, i) => { const day = f.days[i], on = open === d.date, any = d.range.top[1] >= 0.5; return (
      <li key={d.date} class={cls(on && 'open')} style={{ '--i': i }}>
        <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
          <span class="nm"><b>{dayName(f, day, true)}</b><small>{dateWord(d.date, true)}</small></span>
          <span class="flakes"><i style={{ width: `${(Math.min(most, d.range.top[1]) / most) * 100}%` }} /><b style={{ width: `${(Math.min(most, d.cm.top) / most) * 100}%` }} /></span>
          <span class="cm">{any ? snowNum(d.cm.top) || '<1' : 0}<small> {snowUnit()}</small></span><span class="lift">{season ? holdWord(d.hold) : `${tr('Gusts', 'Ráfagas')} ${gusts(d.gust)}`}</span>
        </button>
        <Fold open={on}>{() => <div class="more"><p>{slopeBrief(d, season)}</p><dl class="mini">{([[tr('New snow, top', 'Nieve nueva, cumbre'), cap(snowRange(...d.range.top))], [tr('Middle', 'Media'), cap(snowRange(...d.range.mid))], [tr('Base', 'Base'), cap(snowRange(...d.range.base))], [tr('Snow falls above', 'Nieva desde'), d.line < 700 ? tr('All heights', 'Toda altura') : height(d.line)], [tr('Ridge gusts', 'Ráfagas en el filo'), gusts(d.gust)], [tr('Visibility', 'Visibilidad'), seeWord(d.see)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>}</Fold>
      </li>); })}</ol>
  );
}
function slopeBrief(d: SkiDay, season = true): string {
  const out: string[] = [], s = d.surf, base = d.range.base[1] >= 1 ? tr(` and ${snowRange(...d.range.base)} at the base`, ` y ${snowRange(...d.range.base)} en la base`) : d.line > 1030 ? tr(`, rain below ${height(d.line)}`, `, lluvia debajo de ${height(d.line)}`) : '';
  out.push(d.range.top[1] >= 1 ? tr(`${cap(snowRange(...d.range.top))} at the top${base}.`, `${cap(snowRange(...d.range.top))} en la cumbre${base}.`) : tr('No new snow.', 'Sin nieve nueva.'));
  if (s.mid !== 'none' || s.top !== 'none') out.push(s.mid === s.top ? tr(`${surfaceWord(s.top)} from the middle up. ${surfaceSay(s.top)}`, `${surfaceWord(s.top)} de la media para arriba. ${surfaceSay(s.top)}`) : tr(`${surfaceWord(s.top)} up top, ${surfaceWord(s.mid).toLowerCase()} in the middle.`, `${surfaceWord(s.top)} arriba, ${surfaceWord(s.mid).toLowerCase()} en la media.`));
  out.push(d.gust >= 60 ? `${tr(`Gusts near ${gusts(d.gust)} on the ridge.`, `Ráfagas de unos ${gusts(d.gust)} en el filo.`)}${season ? ` ${holdWord(d.hold)}.` : ''}` : tr('Light wind on the ridge.', 'Poco viento en el filo.')); if (d.see < 1) out.push(tr('Cloud on the upper slopes for much of the day.', 'Nube en la parte alta buena parte del día.')); return out.join(' ');
}

/** How deep the snow usually gets, week by week, with the weeks to go in full colour. */
function SeasonCurve({ s }: { s: Season }) {
  const [ref, W] = useWidth<HTMLDivElement>(), [at, set] = useState<number | null>(null), H = 176, base = H - 40, n = s.curve.normal.length, depth = (swe: number) => swe / 3.6, top = depth(Math.max(...s.curve.normal)) * 1.12, X = (i: number) => 4 + (i / (n - 1)) * (W - 8), Y = (v: number) => base - (depth(v) / top) * (base - 8), line = W ? curve(s.curve.normal.map((v, i) => [X(i), Y(v)] as [number, number])) : '', area = `${line}L${X(n - 1)} ${base}L${X(0)} ${base}Z`;
  const months = [4.3, 8.7, 13, 17.4, 21.9, 26.1].map((w, k) => [cap(month(`2027-${String(k + 5).padStart(2, '0')}-01`, true)), w] as [string, number]), i = at ?? Math.round((s.best[0] + s.best[1]) / 2), a = X(s.best[0]), b = X(s.best[1]);
  const mv = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - 4) / (W - 8)) * (n - 1))))); };
  return (
    <figure class="sc"><figcaption><b>{dateWord(winterWeek(s.year, i))}</b> {tr(`usually ${snow(Math.round(depth(s.curve.normal[i]) / 5) * 5)} of snow`, `suele haber ${snow(Math.round(depth(s.curve.normal[i]) / 5) * 5)} de nieve`)}</figcaption>
      <div ref={ref} class="plot" onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && mv(e)} onPointerDown={mv} onPointerLeave={() => set(null)}><svg width={W} height={H} role="img" aria-label={tr('Usual snow depth through the season at mid-mountain', 'Espesor habitual de nieve en la cota media a lo largo de la temporada')}>
        {W > 0 && <><clipPath id="go"><rect x={a} width={b - a} y={0} height={base} /></clipPath><path d={area} fill="var(--wet-soft)" /><path d={area} fill="var(--wet)" clip-path="url(#go)" /></>}
        <line x1={X(i)} x2={X(i)} y1={Y(s.curve.normal[i])} y2={base} stroke="var(--ground)" stroke-width={2} /><circle cx={X(i)} cy={Y(s.curve.normal[i])} r={5.5} fill="var(--paper)" stroke="var(--ground)" stroke-width={2.5} />
        <rect x={a} width={Math.max(0, b - a)} y={base + 4} height={4} rx={2} fill="var(--accent)" />{months.map(([m, w]) => <text key={m} x={X(w)} y={H - 10}>{m}</text>)}
      </svg></div>
    </figure>
  );
}

const seasonWord = (s: Season) => { const r = s.expect / s.normal; return r < 0.85 ? tr('below normal', 'bajo lo normal') : r < 0.965 ? tr('a little below normal', 'algo bajo lo normal') : r <= 1.035 ? tr('close to normal', 'cerca de lo normal') : r <= 1.15 ? tr('a little above normal', 'algo sobre lo normal') : tr('above normal', 'sobre lo normal'); };
function why(s: Season): string {
  const v = climate.value!.nino.at(-1)![1], june = far.value[skiPlace.value.id]?.monthly.filter((m) => m.from >= `${s.year}-06` && m.from <= `${s.year}-09-30` && m.s != null) ?? [], lean = june.reduce((q, m) => q + m.s!, 0) / (june.length || 1), out: string[] = [], U = snowUnit();
  if (s.sofar) out.push(tr(`${snowTotal(s.sofar.cm)} ${U} have fallen since 1 June. By this date it is usually ${snowTotal(s.sofar.usual)}.`, `Cayeron ${snowTotal(s.sofar.cm)} ${U} desde el 1 de junio. A esta fecha suelen ser ${snowTotal(s.sofar.usual)}.`));
  if (Math.abs(lean) >= 0.06) out.push(lean < 0 ? tr('The long-range outlook points to a bit less than usual.', 'El pronóstico de largo plazo apunta a algo menos que lo habitual.') : tr('The long-range outlook points to a bit more than usual.', 'El pronóstico de largo plazo apunta a algo más que lo habitual.'));
  else if (june.length) out.push(tr('The long-range outlook shows nothing out of the ordinary.', 'El pronóstico de largo plazo no muestra nada fuera de lo común.'));
  if (Math.abs(v) >= 0.5) { const name = v > 0 ? 'El Niño' : 'La Niña'; out.push(tr(`It is ${v > 0 ? 'an' : 'a'} ${name} year, but in ${climate.value!.winters.length} winters that has made no real difference to the snow here.`, `Es un año de ${name}, pero en ${climate.value!.winters.length} inviernos eso no cambió la nieve de acá.`)); }
  return out.join(' ') || tr(`A typical year, going by the last ${climate.value!.winters.length} winters.`, `Un año típico, según los últimos ${climate.value!.winters.length} inviernos.`);
}

export function Snow() {
  const m = slopes.value, s = winter.value, p = skiPlace.value, f = forecastFor(p); if (!m || !s || !f || !p.ski) return <Waiting />;
  const on = inSeason.value, big = m.days.slice(0, WEEK).reduce((a, d) => (d.cm.top > a.cm.top ? d : a)), bare = m.pack.mid.swe < 18, gone = m.pack.top.swe < 18, w0 = winterWeek(s.year, s.best[0]), w1 = winterWeek(s.year, s.best[1]);
  const [tn, te] = [s.normal, s.expect].map(snowTotal), U = snowUnit(), left = Math.max(1, Math.round((Date.parse(`${s.year}-06-20`) - now.value * 1000) / 6048e5 / 4.35));
  const outlook = <Panel key="o" title={`${tr('Winter', 'Invierno')} ${s.year}`}><p class="answer">{cap(seasonWord(s))}</p>
    <p>{tr(`About ${te} ${U} of snow at mid-mountain from June to September. A normal winter brings ${tn}.`, `Unos ${te} ${U} de nieve en la cota media de junio a septiembre. Un invierno normal trae ${tn}.`)}</p>
    {Math.max(s.below, s.above) > 0.38 && <div class="odds" role="img" aria-label={([['Below normal', 'Bajo lo normal', s.below], ['normal', 'normal', s.near], ['above', 'sobre lo normal', s.above]] as const).map(([e, x, v]) => `${pc(v)}% ${tr(e as string, x as string)}`).join(', ')}>{([[tr('Below normal', 'Menos'), s.below, 'b'], [tr('Normal', 'Normal'), s.near, 'n'], [tr('Above', 'Más'), s.above, 'a']] as const).map(([k, v, c]) => <div key={c} class={c} style={{ flexGrow: v }}><b>{pc(v)}%</b><span>{k}</span></div>)}</div>}
    <h3>{tr('Why', 'Por qué')}</h3><p>{why(s)}</p></Panel>;
  const when = <Panel key="w" title={tr('When to go', 'Cuándo ir')}><p class="answer dates">{cap(dates(w0, w1))}</p><p>{tr('Three winters in four have had enough snow to ski from mid-mountain then.', 'Tres de cada cuatro inviernos tuvieron nieve suficiente para esquiar desde la cota media en esas fechas.')}</p><SeasonCurve s={s} /><p>{tr(`A normal winter has about ${Math.round(s.powder)} powder days, and ${Math.round(s.hold)} when wind shuts the upper lifts.`, `Un invierno normal tiene unos ${Math.round(s.powder)} días de nieve polvo y ${Math.round(s.hold)} en que el viento cierra los medios de arriba.`)}</p></Panel>;
  const days = <Panel key="d" class="list" title={tr('This week up there', 'Esta semana arriba')}><p>{big.range.top[1] >= 1 ? tr(`Most snow on ${weekday(big.date)}: ${snowRange(...big.range.top)} at the top.`, `Lo que más nieva, el ${weekday(big.date)}: ${snowRange(...big.range.top)} en la cumbre.`) : tr('No snow in sight, at any height.', 'Nada de nieve a la vista, a ninguna altura.')}</p><SlopeDays m={m} open={on} /><p class="fine">{tr('New snow at the top. The blue part is how much more could fall.', 'Nieve nueva en la cumbre. La parte azul es cuánta más podría caer.')}</p></Panel>;
  const ratio = s.expect / s.normal;
  return (
    <>
      <div class="lead"><h1>{on ? onHead(m) : ratio < 0.965 ? tr(`${s.year} leans a little short on snow`, `${s.year} apunta a algo menos de nieve`) : ratio > 1.035 ? tr(`${s.year} leans snowier than normal`, `${s.year} apunta a más nieve que lo normal`) : tr(`${s.year} looks like a normal winter`, `${s.year} pinta como un invierno normal`)}</h1>
        <p>{on ? slopeBrief(m.days[0]) : [tr(`Expect about ${Math.round(ratio * 100)}% of a normal winter’s snow.`, `Se espera cerca del ${Math.round(ratio * 100)}% de la nieve de un invierno normal.`), gone ? tr('For now the mountain is bare.', 'Por ahora el cerro está pelado.') : bare ? tr('For now only patches are left near the top.', 'Por ahora quedan solo manchones cerca de la cumbre.') : tr('There is still snow up there.', 'Todavía queda nieve arriba.'), tr(`Skiing is ${left} month${left === 1 ? '' : 's'} away.`, `${left === 1 ? 'Falta 1 mes' : `Faltan ${left} meses`} para esquiar.`)].join(' ')}</p></div>
      <Panel class="peaks" title={tr('Right now', 'Ahora')}><Profile m={m} z={p.ski} /><p class="fine">{tr('Worked out from the weather, not measured on site.', 'Calculado a partir del tiempo, no medido en el cerro.')}</p></Panel>
      {on ? [days, when, outlook] : [outlook, when, days]}
    </>
  );
}
const pc = (x: number) => Math.round(x * 100);
function onHead(m: Mountain): string { if (m.pack.mid.swe < 18) return m.pack.top.swe < 18 ? tr('Bare slopes today', 'Cerro pelado hoy') : tr('Snow only near the top', 'Nieve solo cerca de la cumbre'); const d = m.days[0], n = m.days.slice(0, 3).reduce((s, x) => s + x.cm.top, 0); return d.hold >= 0.7 ? tr('Too windy up top today', 'Demasiado viento arriba hoy') : n >= 25 ? tr('A proper dump on the way', 'Se viene una buena nevada') : d.cm.top >= 5 ? tr('Fresh snow today', 'Nieve fresca hoy') : `${surfaceWord(d.surf.mid)} ${tr('today', 'hoy')}`; }
