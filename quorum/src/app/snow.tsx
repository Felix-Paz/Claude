import { useEffect, useRef, useState } from 'preact/hooks';
import { BANDS, surfaceSay, surfaceWord, winterWeek, type Band, type Mountain, type Season, type SkiDay } from '../engine/snow';
import { cap, dateWord, degrees, deg, gusts, height, month, snow, snowNum, snowRange, snowTotal, snowUnit, tr, weekday, wind } from '../engine/words';
import { climate, far, forecastFor, inSeason, now, pack, skiPlace, slopes, today, winter } from './store';
import { curve, useWidth } from './charts';
import { cls, dayName } from './shared';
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
      {line && <div class="zero" style={{ top: `${y(line)}px` }}><span>{tr('Snow above', 'Nieva desde')} {height(line)}</span></div>}
      {BANDS.map((b) => <i key={b} class="mk" style={{ top: `${y(heightAt(at[b]))}px`, left: `${at[b] * 100}%` }} />)}</div>
      <dl>{[...BANDS].reverse().map((b) => <div key={b}><dt>{bandName(b)} <small>{height(z[b])}</small></dt><dd>{surfaceWord(h.surf[b])}</dd><dd class="n">{deg(h.t[b])}</dd><dd class="n">{b === 'top' ? `${tr('Wind', 'Viento')} ${wind(h.wind)}` : b === 'mid' ? (h.see < 1 ? tr('In cloud', 'En la nube') : tr('Clear of cloud', 'Sin nubes')) : `${tr('Wind', 'Viento')} ${wind(live.w)}`}</dd></div>)}</dl>
    </div>
  );
}

function SlopeDays({ m, open: season }: { m: Mountain; open: boolean }) {
  const f = forecastFor(skiPlace.value)!, [open, set] = useState<string | null>(null), ds = m.days.slice(0, 10), most = Math.max(10, ...ds.map((d) => d.range.top[1]));
  return (
    <ol class="days slope">{ds.map((d, i) => { const day = f.days[i], on = open === d.date, any = d.range.top[1] >= 0.5; return (
      <li key={d.date} class={cls(on && 'open')}>
        <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
          <span class="nm"><b>{dayName(f, day, true)}</b><small>{dateWord(d.date, true)}</small></span>
          <span class="flakes"><i style={{ width: `${(Math.min(most, d.range.top[1]) / most) * 100}%` }} /><b style={{ width: `${(Math.min(most, d.cm.top) / most) * 100}%` }} /></span>
          <span class="cm">{any ? snowNum(d.cm.top) || '<1' : 0}<small> {snowUnit()}</small></span><span class="lift">{season ? holdWord(d.hold) : `${tr('Ridge gusts', 'Filo:')} ${gusts(d.gust)}${d.line < 2300 && any ? tr(`, snow above ${height(Math.max(700, d.line))}`, `, nieva desde ${height(Math.max(700, d.line))}`) : ''}`}</span>
        </button>
        {on && <div class="more"><p>{slopeBrief(d, season)}</p><dl class="mini">{([[tr('New snow, top', 'Nieve nueva, cumbre'), cap(snowRange(...d.range.top))], [tr('Middle', 'Media'), cap(snowRange(...d.range.mid))], [tr('Base', 'Base'), cap(snowRange(...d.range.base))], [tr('Snow falls above', 'Nieva desde'), d.line < 700 ? tr('All heights', 'Toda altura') : height(d.line)], [tr('Ridge gusts', 'Ráfagas en el filo'), gusts(d.gust)], [tr('Visibility', 'Visibilidad'), seeWord(d.see)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>}
      </li>); })}</ol>
  );
}
function slopeBrief(d: SkiDay, season = true): string {
  const out: string[] = [], s = d.surf, base = d.range.base[1] >= 1 ? tr(` and ${snowRange(...d.range.base)} at the base`, ` y ${snowRange(...d.range.base)} en la base`) : d.line > 1030 ? tr(`, rain below ${height(d.line)}`, `, lluvia debajo de ${height(d.line)}`) : '';
  out.push(d.range.top[1] >= 1 ? tr(`${cap(snowRange(...d.range.top))} at the top${base}.`, `${cap(snowRange(...d.range.top))} en la cumbre${base}.`) : tr('No new snow.', 'Sin nieve nueva.'));
  if (s.mid !== 'none' || s.top !== 'none') out.push(s.mid === s.top ? tr(`${surfaceWord(s.top)} from the middle up. ${surfaceSay(s.top)}`, `${surfaceWord(s.top)} de la media para arriba. ${surfaceSay(s.top)}`) : tr(`${surfaceWord(s.top)} up top, ${surfaceWord(s.mid).toLowerCase()} in the middle.`, `${surfaceWord(s.top)} arriba, ${surfaceWord(s.mid).toLowerCase()} en la media.`));
  out.push(d.gust >= 60 ? `${tr(`Gusts near ${gusts(d.gust)} on the ridge.`, `Ráfagas de unos ${gusts(d.gust)} en el filo.`)}${season ? ` ${holdWord(d.hold)}.` : ''}` : tr('Light wind on the ridge.', 'Poco viento en el filo.')); if (d.see < 1) out.push(tr('Cloud on the upper slopes for much of the day.', 'Nube en la parte alta buena parte del día.')); return out.join(' ');
}

/** How deep the pack usually gets, week by week, against the winters that began like this one. */
function SeasonCurve({ s }: { s: Season }) {
  const [ref, W] = useWidth<HTMLDivElement>(), [at, set] = useState<number | null>(null), H = 190, L = 0, R = 0, n = s.curve.normal.length, depth = (swe: number) => swe / 3.6, top = depth(Math.max(...s.curve.high)) * 1.06, X = (i: number) => L + 4 + (i / (n - 1)) * (W - L - R - 8), Y = (v: number) => H - 24 - (depth(v) / top) * (H - 44), pts = (a: number[]) => a.map((v, i) => [X(i), Y(v)] as [number, number]);
  const band = W ? `${curve(pts(s.curve.high))}L${pts(s.curve.low).reverse().map((p) => p.map((x) => x.toFixed(1)).join(' ')).join('L')}Z` : '', months = [4.3, 8.7, 13, 17.4, 21.9, 26.1].map((w, k) => [cap(month(`2027-${String(k + 5).padStart(2, '0')}-01`, true)), w] as [string, number]), five = (v: number) => snow(Math.round(depth(v) / 5) * 5), i = at ?? Math.round((s.best[0] + s.best[1]) / 2);
  const mv = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - 4) / (W - 8)) * (n - 1))))); };
  return (
    <figure class="sc"><figcaption><b>{dateWord(winterWeek(s.year, i))}</b> {tr(`usually ${five(s.curve.normal[i])} deep`, `suele haber ${five(s.curve.normal[i])}`)}{s.curve.like.length ? tr(`, ${five(s.curve.like[i])} in winters that began like this`, `, ${five(s.curve.like[i])} en inviernos que empezaron así`) : ''}</figcaption>
      <div ref={ref} class="plot" onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && mv(e)} onPointerDown={mv} onPointerLeave={() => set(null)}><svg width={W} height={H} role="img" aria-label={tr('Usual snow depth through the season at mid-mountain', 'Espesor habitual de nieve en la cota media a lo largo de la temporada')}>
        <path d={band} fill="var(--wet-soft)" opacity={0.55} /><path d={curve(pts(s.curve.normal))} fill="none" stroke="var(--paper)" stroke-width={2.5} />{s.curve.like.length > 0 && <path d={curve(pts(s.curve.like))} fill="none" stroke="var(--accent)" stroke-width={2.5} />}
        <line x1={X(i)} x2={X(i)} y1={10} y2={H - 24} stroke="var(--quiet)" stroke-width={1} />{[s.curve.normal, s.curve.like].map((c, k) => c.length > 0 && <circle key={k} cx={X(i)} cy={Y(c[i])} r={4.5} fill={k ? 'var(--accent)' : 'var(--paper)'} stroke="var(--ground)" stroke-width={2} />)}
        {months.map(([m, w]) => <text key={m} x={X(w)} y={H - 5}>{m}</text>)}
      </svg></div>
      <p class="key"><span><u class="pl" /> {tr('usual', 'habitual')}</span><span><u class="al" /> {tr('after a Pacific like this one', 'tras un Pacífico como este')}</span><span><u class="bl" /> {tr('three winters in five', 'tres de cada cinco inviernos')}</span></p>
    </figure>
  );
}

const seasonWord = (s: Season) => { const r = s.expect / s.normal; return r < 0.85 ? tr('below normal', 'bajo lo normal') : r < 0.965 ? tr('a little below normal', 'algo bajo lo normal') : r <= 1.035 ? tr('close to normal', 'cerca de lo normal') : r <= 1.15 ? tr('a little above normal', 'algo sobre lo normal') : tr('above normal', 'sobre lo normal'); };
function why(s: Season): string[] {
  const c = climate.value!, v = c.nino.at(-1)![1], a = Math.abs(v), met = s.like.filter((w) => w.at.mid.cm >= s.normal).length, lr = far.value[skiPlace.value.id]?.monthly.filter((m) => m.from >= `${s.year}-06` && m.from <= `${s.year}-09-30`) ?? [], child = v > 0 ? 'El Niño' : 'La Niña';
  const state = a < 0.5 ? tr('close to neutral', 'casi neutro') : a < 1.5 ? tr(`a mild ${child}`, `${child} moderado`) : tr(`a strong ${child}`, `${child} fuerte`);
  const out = [tr(`The Pacific is ${degrees(v, 1)} ${v >= 0 ? 'above' : 'below'} normal, ${state}.`, `El Pacífico está ${degrees(v, 1)} ${v >= 0 ? 'sobre' : 'bajo'} lo normal, ${state}.`)];
  if (s.like.length > 2) out[0] += tr(` ${s.like.length} winters since 1981 followed a summer like that, and ${met} of them reached normal snowfall.`, ` Desde 1981, ${s.like.length} inviernos vinieron después de un verano así, y ${met} llegaron a la nevada normal.`);
  out.push(tr(`That link is weak here. It explains only a few percent of the snow on Catedral, so most of this is still the 45-year average with a small push ${s.expect < s.normal ? 'down' : 'up'}.`, `Ese vínculo acá es débil. Explica apenas una pequeña parte de la nieve en el Catedral, así que esto es sobre todo el promedio de 45 años, con un empujón chico para ${s.expect < s.normal ? 'abajo' : 'arriba'}.`));
  const sn = lr.filter((m) => m.s != null), mean = sn.reduce((q, m) => q + m.s!, 0) / (sn.length || 1), k = Math.round(Math.abs(mean) * 20) * 5, seen = sn.length > 1 ? tr(`${month(sn[0].from)} to ${month(sn.at(-1)!.from)}`, `de ${month(sn[0].from)} a ${month(sn.at(-1)!.from)}`) : sn.length ? month(sn[0].from) : '';
  out.push(!sn.length ? tr('The European Centre’s seasonal model reaches seven months ahead. It starts counting once June comes into view.', 'El modelo estacional del Centro Europeo llega a siete meses. Empieza a contar cuando alcanza junio.')
    : `${tr(`The European Centre’s seasonal model can already see ${seen}.`, `El modelo estacional del Centro Europeo ya alcanza a ver ${seen}.`)} ${Math.abs(mean) < 0.06 ? tr('It has a normal amount of snow falling then.', 'Ahí muestra una nevada normal.') : tr(`It has ${k}% ${mean < 0 ? 'less' : 'more'} snow than normal then.`, `Ahí muestra ${k}% ${mean < 0 ? 'menos' : 'más'} de nieve que lo normal.`)}${sn.length < 3 ? tr(' One view that far out counts for little.', ' Una sola mirada tan lejana pesa poco.') : ''}`);
  return out;
}

export function Snow() {
  const m = slopes.value, s = winter.value, p = skiPlace.value, f = forecastFor(p); if (!m || !s || !f || !p.ski) return <Waiting />;
  const on = inSeason.value, big = m.days.slice(0, 10).reduce((a, d) => (d.cm.top > a.cm.top ? d : a)), bare = m.pack.mid.swe < 18, gone = m.pack.top.swe < 18, w0 = winterWeek(s.year, s.best[0]), w1 = winterWeek(s.year, s.best[1]), lead = Math.max(...s.like.map((x) => x.at.mid.cm), s.normal), fell = pack.value?.fell.mid;
  const [tn, te, tl, th] = [s.normal, s.expect, s.lo, s.hi].map(snowTotal), U = snowUnit(), left = Math.max(1, Math.round((Date.parse(`${s.year}-06-20`) - now.value * 1000) / 6048e5 / 4.35));
  const outlook = <section class="alt" key="o"><h2>{tr('Winter', 'Invierno')} {s.year}</h2><p class="answer">{cap(seasonWord(s))}</p>
    <p>{tr(`Around ${te} ${U} of snow should fall at mid-mountain from June to September. It could be anywhere from ${tl} to ${th}. A normal winter brings ${tn}.`, `De junio a septiembre deberían caer unos ${te} ${U} de nieve en la cota media. Puede ser cualquier valor entre ${tl} y ${th}. Un invierno normal trae ${tn}.`)}</p>
    <div class="odds" role="img" aria-label={([['Below normal', 'Bajo lo normal', s.below], ['normal', 'normal', s.near], ['above', 'sobre lo normal', s.above]] as const).map(([e, x, v]) => `${pc(v)}% ${tr(e as string, x as string)}`).join(', ')}>{([[tr('Below normal', 'Menos'), s.below, 'b'], [tr('Normal', 'Normal'), s.near, 'n'], [tr('Above', 'Más'), s.above, 'a']] as const).map(([k, v, c]) => <div key={c} class={c} style={{ flexGrow: v }}><b>{pc(v)}%</b><span>{k}</span></div>)}</div>
    <h3>{tr('Why', 'Por qué')}</h3>{why(s).map((x) => <p key={x}>{x}</p>)}
    <h3>{tr('Winters that began this way', 'Inviernos que empezaron así')}</h3><ul class="like">{s.like.map((x) => <li key={x.y}><b>{x.y}</b><span class="bar"><i style={{ width: `${(x.at.mid.cm / lead) * 100}%` }} class={cls(x.at.mid.cm >= s.normal && 'ok')} /><u style={{ left: `${(s.normal / lead) * 100}%` }} /></span><span>{snowTotal(x.at.mid.cm)} {U}</span></li>)}</ul><p class="fine">{tr('The mark is a normal winter.', 'La marca es un invierno normal.')}</p></section>;
  const when = <section key="w"><h2>{tr('When to go', 'Cuándo ir')}</h2><p>{tr(`From ${dateWord(w0)} to ${dateWord(w1)}, three winters in four have had enough snow to ski from mid-mountain. In a normal year that opens around ${opens(s.opens)}.`, `Del ${dateWord(w0)} al ${dateWord(w1)}, tres de cada cuatro inviernos tuvieron nieve suficiente para esquiar desde la cota media. En un año normal eso abre cerca del ${opens(s.opens)}.`)}</p><SeasonCurve s={s} /><p>{tr(`A normal winter has about ${Math.round(s.powder)} powder days and ${Math.round(s.hold)} days when wind shuts the upper lifts.`, `Un invierno normal tiene unos ${Math.round(s.powder)} días de polvo y ${Math.round(s.hold)} días en que el viento cierra los medios de arriba.`)}</p></section>;
  const days = <section key="d"><h2>{tr('The next ten days up there', 'Los próximos diez días arriba')}</h2><p>{big.range.top[1] >= 1 ? tr(`Most snow on ${weekday(big.date)}: ${snowRange(...big.range.top)} at the top.`, `Lo que más nieva, el ${weekday(big.date)}: ${snowRange(...big.range.top)} en la cumbre.`) : tr('No snow in sight, at any height.', 'Nada de nieve a la vista, a ninguna altura.')}</p><SlopeDays m={m} open={on} /><p class="fine">{tr(`New snow at the top, ${height(p.ski.top)}. The lighter bar is how much it could reach.`, `Nieve nueva en la cumbre, ${height(p.ski.top)}. La barra más tenue es hasta dónde podría llegar.`)}</p></section>;
  const ratio = s.expect / s.normal;
  return (
    <>
      <div class="lead"><h1>{on ? onHead(m) : ratio < 0.965 ? tr(`${s.year} leans a little short on snow`, `${s.year} apunta a algo menos de nieve`) : ratio > 1.035 ? tr(`${s.year} leans snowier than normal`, `${s.year} apunta a más nieve que lo normal`) : tr(`${s.year} looks like a normal winter`, `${s.year} pinta como un invierno normal`)}</h1>
        <p>{on ? slopeBrief(m.days[0]) : [tr(`Expect about ${Math.round(ratio * 100)}% of a normal winter’s snow.`, `Se espera cerca del ${Math.round(ratio * 100)}% de la nieve de un invierno normal.`), gone ? tr('For now the mountain is bare.', 'Por ahora el cerro está pelado.') : bare ? tr('For now only patches are left near the top.', 'Por ahora quedan solo manchones cerca de la cumbre.') : tr('There is still snow up there.', 'Todavía queda nieve arriba.'), tr(`Skiing is ${left} month${left === 1 ? '' : 's'} away.`, `${left === 1 ? 'Falta 1 mes' : `Faltan ${left} meses`} para esquiar.`)].join(' ')}</p></div>
      <section class="slim"><h2>{tr('Right now', 'Ahora')}</h2><Profile m={m} z={p.ski} /><p class="fine">{m.days[0].line >= 2330 ? tr('Too warm today for snow at any height. ', 'Hoy hace demasiado calor para que nieve a cualquier altura. ') : m.days[0].line <= 1030 ? tr('Any snow today would reach the base. ', 'Si nieva hoy, llega a la base. ') : ''}{tr('Snow state is worked out from the weather since autumn, not measured.', 'El estado de la nieve se calcula con el tiempo desde el otoño, no se mide.')}{fell && +today.value.slice(5, 7) > 9 ? tr(` ${snowTotal(fell)} ${U} fell at mid-mountain this year; ${tn} is normal.`, ` Este año cayeron ${snowTotal(fell)} ${U} en la cota media; lo normal son ${tn}.`) : ''}</p></section>
      {on ? [days, when, outlook] : [outlook, when, days]}
    </>
  );
}
const pc = (x: number) => Math.round(x * 100), opens = (d: string) => (d ? dateWord('2027-' + d) : tr('late June', 'fines de junio'));
function onHead(m: Mountain): string { const d = m.days[0], n = m.days.slice(0, 3).reduce((s, x) => s + x.cm.top, 0); return d.hold >= 0.7 ? tr('Too windy up top today', 'Demasiado viento arriba hoy') : n >= 25 ? tr('A proper dump on the way', 'Se viene una buena nevada') : d.cm.top >= 5 ? tr('Fresh snow today', 'Nieve fresca hoy') : `${surfaceWord(d.surf.mid)} ${tr('today', 'hoy')}`; }
