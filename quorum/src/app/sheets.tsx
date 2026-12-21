import { useEffect, useRef, useState } from 'preact/hooks';
import { APP, IMPERIAL, METRIC, dateWord, deg, degrees, pct, tr, windNum, windUnit, type Prefs } from '../engine/words';
import { verdictWord } from '../engine/brief';
import type { Place } from '../engine/places';
import { SOURCES } from '../data/sources';
import { search, type Found } from '../data/openmeteo';
import { leadBucket } from '../engine/skill';
import { add, book, choose, forecast, forecastFor, load, makeFirst, move, place, placeId, places, raw, remove, score, settings, sheet, still, type Score, type Settings as Chosen } from './store';
import { Cross, Down, Mark, SkyIcon } from './icons';
import { cls } from './shared';
import { airAt, themeAt, theStage } from './Poster';
import { themeOf } from '../scene/theme';

/** A panel over everything. Closes with the button, Escape, or a tap outside. */
export function Sheet({ title, back, children }: { title: string; back?: () => void; children: preact.ComponentChildren }) {
  const d = useRef<HTMLDialogElement>(null), close = () => { const x = d.current!; x.classList.add('out'); setTimeout(() => { x.close(); sheet.value = null; }, still.value ? 0 : 200); };
  useEffect(() => { d.current!.showModal(); document.documentElement.classList.add('held'); return () => document.documentElement.classList.remove('held'); }, []);
  return <dialog ref={d} class="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === d.current && close()}><div class="sheet-in"><header>{back && <button type="button" class="ico back" aria-label={tr('Back to settings', 'Volver a ajustes')} onClick={back}><Down /></button>}<h1>{title}</h1><button type="button" class="ico" aria-label={tr('Close', 'Cerrar')} onClick={close}><Cross /></button></header>{children}</div></dialog>;
}

/** Tiny printed stills of each place in its own weather, drawn once by the same stage and kept. */
const stills = new Map<string, HTMLCanvasElement>();
function Portrait({ p }: { p: Place }) {
  const el = useRef<HTMLDivElement>(null), f = forecastFor(p), h = f?.hours[f.nowIndex], th = h ? themeAt(p, h) : themeOf(p.scene, 'day'), key = p.id + th.id;
  useEffect(() => { let id = 0; const go = () => { const s = theStage(); if (!s) { id = window.setTimeout(go, 300); return; } let c = stills.get(key); if (!c) { c = s.portrait(p.scene, th, h ? airAt(p, h) : { cloud: 20, mm: 0, snow: false, storm: 0, gust: 10, wd: 0, fog: 0, alt: 45, az: 0, snowLine: null }, 112, 84); stills.set(key, c); } el.current?.replaceChildren(c); }; id = window.setTimeout(go, 40 + 60 * places.value.indexOf(p)); return () => clearTimeout(id); }, [key]);
  return <div class="still" style={{ background: `linear-gradient(${th.sky[0]}, ${th.sky[1]} 45%, ${th.sky[2]})` }} ref={el} aria-hidden />;
}

export function Places() {
  const [edit, setEdit] = useState(false), [q, setQ] = useState(''), [hits, setHits] = useState<Found[] | null>(null), [err, setErr] = useState('');
  useEffect(() => { if (q.trim().length < 2) { setHits(null); setErr(''); return; } const c = new AbortController(), t = setTimeout(() => search(q.trim(), c.signal, settings.value.lang).then((r) => { setHits(r); setErr(r.length ? '' : tr(`Nothing called ${q.trim()}. Try the nearest town.`, `No hay nada llamado ${q.trim()}. Probá con el pueblo más cercano.`)); }).catch((e) => { if (!c.signal.aborted) { setHits([]); setErr(tr('Search needs a connection.', 'Para buscar hace falta conexión.')); } void e; }), 280); return () => { clearTimeout(t); c.abort(); }; }, [q]);
  const go = (id: string) => { placeId.value = id; const d = document.querySelector('dialog.sheet') as HTMLDialogElement | null; d?.dispatchEvent(new Event('cancel', { cancelable: true })); };
  return (
    <Sheet title={tr('Places', 'Lugares')}>
      <div class="tools"><input type="search" placeholder={tr('Add a town or beach', 'Agregar un pueblo o playa')} aria-label={tr('Add a town or beach', 'Agregar un pueblo o playa')} value={q} onInput={(e) => setQ(e.currentTarget.value)} />{!q && <button type="button" class="pill" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? tr('Done', 'Listo') : tr('Edit', 'Editar')}</button>}</div>
      {q ? <>{err && <p class="fine">{err}</p>}<ul class="found">{hits?.map((x) => <li key={x.lat + '' + x.lon}><button type="button" onClick={() => { add(x); void load(place.value); setQ(''); go(place.value.id); }}><b>{x.name}</b><span>{x.region}</span></button></li>)}</ul></> : (
        <ol class={cls('places', edit && 'edit')}>{places.value.map((p, i) => { const f = forecastFor(p), h = f?.hours[f.nowIndex], d = f?.days[0]; return (
          <li key={p.id} class={cls(p.id === placeId.value && 'on')}>
            <button type="button" class="go" aria-current={p.id === placeId.value} onClick={() => !edit && go(p.id)} tabIndex={edit ? -1 : 0}><Portrait p={p} /><span class="who"><b>{p.name}</b><small>{i === 0 && edit && settings.value.openPlace === 'first' ? tr('Opens first', 'Abre primero') : p.region}</small></span>{!edit && (h && d ? <span class="wx"><SkyIcon sky={h.sky} night={h.alt < -1} size={30} /><b>{deg(h.t)}</b><small>{d.pLeft < 0.07 ? tr('Dry', 'Seco') : `${pct(d.pLeft)}% ${tr('rain', 'lluvia')}`}</small></span> : <span class="wx"><small>{raw.value[p.id] ? '' : tr('Loading', 'Cargando')}</small></span>)}</button>
            {edit && <span class="ed"><button type="button" disabled={i === 0} aria-label={tr(`Put ${p.name} first`, `Poner ${p.name} primero`)} onClick={() => makeFirst(p.id)}>{tr('First', 'Primero')}</button><button type="button" class="ico" aria-label={tr(`Move ${p.name} up`, `Subir ${p.name}`)} disabled={i === 0} onClick={() => move(p.id, -1)}><Tri /></button><button type="button" class="ico" aria-label={tr(`Move ${p.name} down`, `Bajar ${p.name}`)} disabled={i === places.value.length - 1} onClick={() => move(p.id, 1)}><Tri down /></button><button type="button" class="ico" aria-label={tr(`Remove ${p.name}`, `Quitar ${p.name}`)} disabled={places.value.length < 2} onClick={() => remove(p.id)}><Cross /></button></span>}
          </li>); })}</ol>)}
      {!q && <p class="fine">{edit ? (settings.value.openPlace === 'first' ? tr('The first place is the one that opens with the app.', 'El primer lugar es el que se abre con la app.') : '') : tr('You can also swipe across the landscape to change place.', 'También podés deslizar el paisaje para cambiar de lugar.')}</p>}
    </Sheet>
  );
}
const Tri = ({ down }: { down?: boolean }) => <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden style={{ transform: down ? 'rotate(180deg)' : '' }}><path d="M10 4.2 17 14H3Z" fill="currentColor" stroke="currentColor" stroke-width={2} stroke-linejoin="round" /></svg>;

function Board({ s }: { s: Score }) {
  const [i, set] = useState(0), W = windUnit(), MS = [{ k: 'rain', tab: tr('Rain', 'Lluvia'), say: tr('How wrong the chance of rain was, on average, one day ahead. 0 is perfect.', 'Cuánto se equivocó la probabilidad de lluvia, en promedio, con un día de anticipación. 0 es perfecto.'), f: (x: number) => (x * 100).toFixed(0) }, { k: 't', tab: tr('Temperature', 'Temperatura'), say: tr('Average miss one day ahead, in degrees.', 'Error promedio con un día de anticipación, en grados.'), f: (x: number) => degrees(x, 1) }, { k: 'wind', tab: tr('Wind', 'Viento'), say: tr(`Average miss one day ahead, in ${W}.`, `Error promedio con un día de anticipación, en ${W}.`), f: (x: number) => (windNum(x * 10) / 10).toFixed(1).replace('.', tr('.', ',')) }] as const;
  const M = MS[i], rows = Object.entries(s[M.k]).filter(([k, a]) => a[1] != null && k !== 'median of all').map(([k, a]) => ({ k, v: a[1]! })).sort((a, b) => a.v - b.v), top = Math.max(...rows.map((r) => r.v)), nm = (k: string) => (k === 'QUORUM' ? APP : k === 'mean of all' ? tr('Plain average', 'Promedio simple') : SOURCES.find((x) => x.id === k)?.name ?? k);
  return (
    <><div class="seg" role="group" aria-label={tr('What to compare', 'Qué comparar')}>{MS.map((m, j) => <button key={m.k} type="button" aria-pressed={i === j} onClick={() => set(j)}>{m.tab}</button>)}</div>
      <p>{M.say} {tr('Shorter is better.', 'Más corto es mejor.')}</p>
      <ol class="board">{rows.map((r) => <li key={r.k} class={cls(r.k === 'QUORUM' && 'me')}><span>{nm(r.k)}</span><span class="bar"><i style={{ width: `${(r.v / top) * 100}%` }} /></span><b>{M.f(r.v)}</b></li>)}</ol></>
  );
}
/** Who carries the vote at this place, for tomorrow afternoon. */
function Votes() {
  const b = book.value, f = forecast.value, p = place.value, [i, set] = useState(0); if (!b || !f) return null; const V = [['t', tr('Temperature', 'Temperatura')], ['rd', tr('Rain', 'Lluvia')], ['w', tr('Wind', 'Viento')]] as const, ids = f.voices.map((v) => v.id), w = b.votes(V[i][0], leadBucket(30), p.station ?? '', 2, ids), rows = ids.map((id, k) => ({ id, w: w[k] })).sort((a, z) => z.w - a.w), top = rows[0]?.w || 1;
  return <><div class="seg" role="group" aria-label={tr('Vote for', 'Voto para')}>{V.map(([k, n], j) => <button key={k} type="button" aria-pressed={i === j} onClick={() => set(j)}>{n}</button>)}</div><ol class="board votes2">{rows.map((r) => <li key={r.id}><span>{SOURCES.find((s) => s.id === r.id)?.name ?? r.id}</span><span class="bar"><i style={{ width: `${(r.w / top) * 100}%` }} /></span><b>{r.w < 0.005 ? '0' : Math.max(1, Math.round(r.w * 100))}%</b></li>)}</ol></>;
}

/** One choice out of a few. */
function Pick<T extends string | number>({ name, value, of, set }: { name: string; value: T | null; of: [T, string][]; set: (v: T) => void }) {
  return <div class="set-row"><span>{name}</span><div class="seg" role="group" aria-label={name}>{of.map(([v, n]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => set(v)}>{n}</button>)}</div></div>;
}
export function Settings() {
  const s = settings.value, same = (u: Partial<Prefs>) => (Object.keys(u) as (keyof Prefs)[]).every((k) => s[k] === u[k]), set = <K extends keyof Chosen>(k: K) => (v: Chosen[K]) => choose({ [k]: v } as Partial<Chosen>);
  return (
    <Sheet title={tr('Settings', 'Ajustes')}>
      <div class="col">
        <section class="rows"><Pick name={tr('Language', 'Idioma')} value={s.lang} of={[['en', 'English'], ['es', 'Español']]} set={set('lang')} /><Pick name={tr('Clock', 'Reloj')} value={s.clock} of={[[24, '24 h'], [12, '12 h']]} set={set('clock')} /></section>
        <section class="rows"><h2>{tr('Units', 'Unidades')}</h2>
          <Pick name={tr('System', 'Sistema')} value={same(METRIC) ? 'm' : same(IMPERIAL) ? 'i' : null} of={[['m', tr('Metric', 'Métrico')], ['i', tr('Imperial', 'Imperial')]]} set={(v) => choose(v === 'm' ? METRIC : IMPERIAL)} />
          <Pick name={tr('Temperature', 'Temperatura')} value={s.temp} of={[['C', '°C'], ['F', '°F']]} set={set('temp')} />
          <Pick name={tr('Rain and snow', 'Lluvia y nieve')} value={s.rain} of={[['mm', tr('mm, cm', 'mm, cm')], ['in', tr('inches', 'pulgadas')]]} set={set('rain')} />
          <Pick name={tr('Wind', 'Viento')} value={s.wind} of={[['km/h', 'km/h'], ['mph', 'mph'], ['knots', tr('knots', 'nudos')], ['m/s', 'm/s']]} set={set('wind')} /></section>
        <section class="rows"><h2>{tr('When it opens', 'Al abrir')}</h2>
          <Pick name={tr('Place', 'Lugar')} value={s.openPlace} of={[['first', places.value[0].name], ['last', tr('Last seen', 'El último')]]} set={set('openPlace')} />
          <Pick name={tr('Screen', 'Pantalla')} value={s.openTab} of={[['now', tr('Now', 'Ahora')], ['rain', tr('Rain', 'Lluvia')], ['days', tr('Days', 'Días')], ['ahead', tr('Ahead', 'Meses')]]} set={set('openTab')} />
          <div class="set-row"><span>{tr('Moving landscape', 'Paisaje en movimiento')}</span><button type="button" class="switch" role="switch" aria-checked={!s.still} aria-label={tr('Moving landscape', 'Paisaje en movimiento')} onClick={() => choose({ still: !s.still })}><i /></button></div></section>
        <button type="button" class="next" onClick={() => (sheet.value = 'about')}><Mark size={46} /><span><b>{tr('How it works', 'Cómo funciona')}</b><small>{tr('The vote, the track record, every source', 'El voto, los aciertos, cada fuente')}</small></span><Down /></button>
      </div>
    </Sheet>
  );
}

export function About() {
  const s = score.value, f = forecast.value, on = new Set(f?.voices.map((v) => v.id)), p = place.value;
  return (
    <Sheet title={tr('How it works', 'Cómo funciona')} back={() => (sheet.value = 'settings')}>
      <div class="col">
        <div class="brandline"><Mark size={64} /><p>{tr(`Every weather service gets it wrong somewhere. ${APP} asks all of them, remembers who was right, and lets the good ones count for more.`, `Todos los servicios del tiempo se equivocan en algún lado. ${APP} les pregunta a todos, recuerda quién acertó y deja que los buenos pesen más.`)}</p></div>
        <section><h2>{tr('From many forecasts to one', 'De muchos pronósticos a uno')}</h2>
          <ol class="steps">{([[tr('Ask', 'Preguntar'), tr('Models from ten weather centres, plus the services behind popular apps. Each is asked only when it has something new to say.', 'Modelos de diez centros meteorológicos, más los servicios detrás de apps conocidas. A cada uno se le pregunta solo cuando tiene algo nuevo.')],
            [tr('Correct', 'Corregir'), tr('If a source always runs two degrees warm in San Isidro on summer mornings, those two degrees come off first.', 'Si una fuente siempre se pasa dos grados en San Isidro en las mañanas de verano, esos dos grados se descuentan primero.')],
            [tr('Vote', 'Votar'), tr('Each source gets a vote sized by its record at that place, that hour and that kind of weather. Sources that copy each other share one vote. A bad one drops to almost nothing.', 'Cada fuente vota según sus aciertos en ese lugar, a esa hora y con ese tipo de tiempo. Las que se copian entre sí comparten un voto. Una mala queda casi en cero.')],
            [tr('Check', 'Revisar'), tr('Every hour, airport reports say what really happened. Each source’s record is updated and old results fade, so the vote keeps up with the season.', 'Cada hora, los informes de los aeropuertos dicen qué pasó de verdad. Los aciertos se actualizan y los viejos se van borrando, así el voto acompaña la estación.')]] as const).map(([a, b]) => <li key={a}><b>{a}</b><p>{b}</p></li>)}</ol></section>
        {s && <section><h2>{tr('Does it work?', '¿Funciona?')}</h2><p>{tr(`Tested on forecasts issued between ${dateWord(s.from)} and ${dateWord(s.to)} at ${s.stations} airports, always scoring days it had not yet learned from.`, `Probado con pronósticos emitidos entre el ${dateWord(s.from)} y el ${dateWord(s.to)} en ${s.stations} aeropuertos, siempre sobre días de los que todavía no había aprendido.`)}</p><Board s={s} /><p class="fine">{tr(`Past a week the sources know little and ${APP} does no better than their average.`, `Más allá de una semana las fuentes saben poco y ${APP} no mejora su promedio.`)}</p></section>}
        <section><h2>{tr(`Who counts at ${p.name}`, `Quién pesa en ${p.name}`)}</h2><p>{tr('Share of the vote for tomorrow afternoon, once each source’s habits have been corrected.', 'Parte del voto para mañana a la tarde, ya corregidas las mañas de cada fuente.')}</p><Votes /></section>
        <section><h2>{tr('How rain is worded', 'Las palabras para la lluvia')}</h2><dl class="words">{([['Yes', tr('93% or more', '93% o más')], ['Very likely', tr('78 to 93%', '78 a 93%')], ['Probably', tr('58 to 78%', '58 a 78%')], ['Maybe', tr('32 to 58%', '32 a 58%')], ['Unlikely', tr('12 to 32%', '12 a 32%')], ['No', tr('under 12%', 'menos de 12%')], ['Barely', tr('drops are likely, but probably less than 1 mm', 'es probable que caigan gotas, pero menos de 1 mm')]] as const).map(([a, b]) => <div key={a}><dt>{verdictWord(a)}</dt><dd>{b}</dd></div>)}</dl></section>
        <section><h2>{tr('Sources', 'Fuentes')}</h2><ul class="srcs">{SOURCES.map((x) => <li key={x.id} class={cls(!on.has(x.id) && 'off')}><b>{x.name}</b><span>{tr(x.note, x.es[1])}{on.has(x.id) ? '' : tr(' Not connected right now.', ' Sin conexión por ahora.')}</span></li>)}</ul></section>
        <section><h2>{tr('Credits', 'Créditos')}</h2><p class="fine">{tr('Model data by', 'Datos de modelos de')} <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0). SMN WRF, Servicio Meteorológico Nacional (CC BY 2.5 AR). Yr, MET Norway (CC BY 4.0). {tr('Airport reports from NOAA. Climate from ERA5, Copernicus Climate Change Service. Type: Truculenta and Archivo by Omnibus-Type, Buenos Aires. For personal use. For warnings that matter, check your national weather service.', 'Informes de aeropuertos de la NOAA. Clima de ERA5, Copernicus Climate Change Service. Tipografías: Truculenta y Archivo, de Omnibus-Type, Buenos Aires. Para uso personal. Por alertas que importan, consultá al servicio meteorológico nacional.')}</p></section>
      </div>
    </Sheet>
  );
}
