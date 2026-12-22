import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { APP, IMPERIAL, METRIC, deg, degrees, pct, tr, type Prefs } from '../engine/words';
import type { Place } from '../engine/places';
import { search, type Found } from '../data/openmeteo';
import { add, choose, forecastFor, here, load, locate, makeFirst, move, placeId, places, raw, refused, remove, score, settings, sheet, still, type Settings as Chosen } from './store';
import { Cross, Down, Mark, SkyIcon } from './icons';
import { cls } from './shared';
import { CALM, airAt, themeAt, theStage } from './Poster';
import { themeOf } from '../scene/theme';

/** A blind that rolls down over everything. The edge moves and the words stay put, so nothing is laid out again on the way. Closes with the button or Escape. */
const ROLL = 460, LIFT = 300;
let shown = false; // one sheet can turn into another without the blind moving
const lift = { close: (_then?: () => void) => {} }; export const putAway = () => lift.close();
export function Sheet({ title, back, children }: { title: string; back?: () => void; children: preact.ComponentChildren }) {
  const d = useRef<HTMLDialogElement>(null), out = useRef(false), turn = useRef(shown).current, close = (then?: () => void) => { if (out.current) return; out.current = true; const x = d.current!; x.classList.add('out'); shown = false; setTimeout(() => { x.close(); sheet.value = null; then?.(); }, still.value ? 0 : LIFT); };
  lift.close = close;
  useLayoutEffect(() => { shown = true; d.current!.showModal(); document.documentElement.classList.add('held'); return () => document.documentElement.classList.remove('held'); }, []);
  return <dialog ref={d} class={cls('sheet', turn && 'turn')} style={{ '--side': back ? 1 : -1 }} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === d.current && close()}><div class="blind"><div class="slat"><div class="sheet-in"><header>{back && <button type="button" class="ico back" aria-label={tr('Back to settings', 'Volver a ajustes')} onClick={back}><Down /></button>}<h1 tabIndex={-1} autofocus>{title}</h1><button type="button" class="ico" aria-label={tr('Close', 'Cerrar')} onClick={() => close()}><Cross /></button></header>{children}</div></div></div></dialog>;
}

/** Tiny printed stills of each place in its own weather, drawn once by the same stage and kept. */
const stills = new Map<string, HTMLCanvasElement>(), lookOf = (p: Place) => { const f = forecastFor(p), h = f?.hours[f.nowIndex], th = h ? themeAt(p, h) : themeOf(p.scene, 'day'); return { h, th, key: p.id + th.id }; };
function develop(p: Place): HTMLCanvasElement | null {
  const s = theStage(), { h, th, key } = lookOf(p); if (!s || s.moving) return null; let c = stills.get(key);
  if (!c) { c = s.portrait(p.scene, th, h ? airAt(p, h) : CALM, 112, 84); stills.set(key, c); } return c;
}
/** Gets the menu ready while nobody is waiting: every place's forecast and still, one at a time, so that opening it is only a movement. */
export function warmUp() {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 220)), queue = [...places.value];
  const step = () => { if (sheet.value || document.hidden) return void setTimeout(step, 1500); const p = queue.shift(); if (!p) return; void load(p, false, true).then(() => idle(() => { if (!develop(p) && theStage()) queue.push(p); setTimeout(step, 120); })); }; setTimeout(step, 2600);
}
function Portrait({ p, calm }: { p: Place; calm: boolean }) {
  const el = useRef<HTMLDivElement>(null), { th, key } = lookOf(p);
  useLayoutEffect(() => { const c = stills.get(key); if (c) { el.current!.replaceChildren(c); return; } if (!calm) return; let id = 0; const go = () => { const c = develop(p); if (c) el.current?.replaceChildren(c); else id = window.setTimeout(go, 300); }; id = window.setTimeout(go, 40 + 60 * places.value.indexOf(p)); return () => clearTimeout(id); }, [key, calm]);
  return <div class="still" style={{ background: `linear-gradient(${th.sky[0]}, ${th.sky[1]} 45%, ${th.sky[2]})` }} ref={el} aria-hidden />;
}

export function Places() {
  const [edit, setEdit] = useState(false), [q, setQ] = useState(''), [hits, setHits] = useState<Found[] | null>(null), [err, setErr] = useState('');
  useEffect(() => { if (q.trim().length < 2) { setHits(null); setErr(''); return; } const c = new AbortController(), t = setTimeout(() => search(q.trim(), c.signal, settings.value.lang).then((r) => { setHits(r); setErr(r.length ? '' : tr(`Nothing called ${q.trim()}. Try the nearest town.`, `No hay nada llamado ${q.trim()}. Probá con el pueblo más cercano.`)); }).catch((e) => { if (!c.signal.aborted) { setHits([]); setErr(tr('Search needs a connection.', 'Para buscar hace falta conexión.')); } void e; }), 280); return () => { clearTimeout(t); c.abort(); }; }, [q]);
  // Drawing stills waits until the blind is down, and the new place until it is up again, so that change can be seen.
  const [calm, setCalm] = useState(still.value); useEffect(() => { const t = setTimeout(() => setCalm(true), ROLL + 40); return () => clearTimeout(t); }, []);
  const go = (id: string) => lift.close(() => (placeId.value = id));
  return (
    <Sheet title={tr('Places', 'Lugares')}>
      <div class="tools"><input type="search" placeholder={tr('Add a town or beach', 'Agregar un pueblo o playa')} aria-label={tr('Add a town or beach', 'Agregar un pueblo o playa')} value={q} onInput={(e) => setQ(e.currentTarget.value)} />{!q && <button type="button" class="pill" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? tr('Done', 'Listo') : tr('Edit', 'Editar')}</button>}</div>
      {q ? <>{err && <p class="fine">{err}</p>}<ul class="found">{hits?.map((x) => <li key={x.lat + '' + x.lon}><button type="button" onClick={() => { const id = add(x); go(id); }}><b>{x.name}</b><span>{x.region}</span></button></li>)}</ul></> : (
        <ol class={cls('places', edit && 'edit')}>{places.value.map((p, i) => { const f = forecastFor(p), h = f?.hours[f.nowIndex], d = f?.days[0]; return (
          <li key={p.id} class={cls(p.id === placeId.value && 'on')}>
            <button type="button" class="go" aria-current={p.id === placeId.value} onClick={() => !edit && go(p.id)} tabIndex={edit ? -1 : 0}><Portrait p={p} calm={calm} /><span class="who"><b>{p.name}</b><small>{i === 0 && edit && settings.value.openPlace === 'first' ? tr('Opens first', 'Abre primero') : p.id === here.value ? tr('You are here', 'Estás acá') : p.region}</small></span>{!edit && (h && d ? <span class="wx"><SkyIcon sky={h.sky} night={h.alt < -1} size={30} /><b>{deg(h.t)}</b><small>{d.pLeft < 0.07 ? tr('Dry', 'Seco') : `${pct(d.pLeft)}% ${tr('rain', 'lluvia')}`}</small></span> : <span class="wx"><small>{raw.value[p.id] ? '' : tr('Loading', 'Cargando')}</small></span>)}</button>
            {edit && <span class="ed"><button type="button" disabled={i === 0} aria-label={tr(`Put ${p.name} first`, `Poner ${p.name} primero`)} onClick={() => makeFirst(p.id)}>{tr('First', 'Primero')}</button><button type="button" class="ico" aria-label={tr(`Move ${p.name} up`, `Subir ${p.name}`)} disabled={i === 0} onClick={() => move(p.id, -1)}><Tri /></button><button type="button" class="ico" aria-label={tr(`Move ${p.name} down`, `Bajar ${p.name}`)} disabled={i === places.value.length - 1} onClick={() => move(p.id, 1)}><Tri down /></button><button type="button" class="ico" aria-label={tr(`Remove ${p.name}`, `Quitar ${p.name}`)} disabled={places.value.length < 2} onClick={() => remove(p.id)}><Cross /></button></span>}
          </li>); })}</ol>)}
      {!q && <p class="fine">{edit ? (settings.value.openPlace === 'first' ? settings.value.here ? tr('The first place opens with the app, unless you are at another one of these.', 'El primer lugar se abre con la app, salvo que estés en otro de estos.') : tr('The first place is the one that opens with the app.', 'El primer lugar es el que se abre con la app.') : '') : tr('You can also swipe across the landscape to change place.', 'También podés deslizar el paisaje para cambiar de lugar.')}</p>}
    </Sheet>
  );
}
const Tri = ({ down }: { down?: boolean }) => <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden style={{ transform: down ? 'rotate(180deg)' : '' }}><path d="M10 4.2 17 14H3Z" fill="currentColor" stroke="currentColor" stroke-width={2} stroke-linejoin="round" /></svg>;

/** One choice out of a few. */
function Pick<T extends string | number>({ name, value, of, set }: { name: string; value: T | null; of: [T, string][]; set: (v: T) => void }) {
  return <div class="set-row"><span>{name}</span><div class="seg" role="group" aria-label={name}>{of.map(([v, n]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => set(v)}>{n}</button>)}</div></div>;
}
function Switch({ name, on, set, note }: { name: string; on: boolean; set: (v: boolean) => void; note?: string }) {
  return <><div class={cls('set-row', note && 'noted')}><span>{name}</span><button type="button" class="switch" role="switch" aria-checked={on} aria-label={name} onClick={() => set(!on)}><i /></button></div>{note && <p class="fine note" aria-live="polite">{note}</p>}</>;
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
          <Switch name={tr('Where I am', 'Donde estoy')} on={s.here} set={(v) => { choose({ here: v }); if (v) locate(true); }} note={refused.value ? tr('Your phone is not sharing your location with this app. Allow it in the phone’s settings and turn this on again.', 'Tu teléfono no comparte tu ubicación con esta app. Permitilo en los ajustes del teléfono y volvé a activarlo.') : tr('If you are at one of your places, it opens there. Your location never leaves your phone.', 'Si estás en uno de tus lugares, abre ahí. Tu ubicación no sale del teléfono.')} />
          <Pick name={s.here ? tr('Otherwise', 'Si no') : tr('Place', 'Lugar')} value={s.openPlace} of={[['first', places.value[0].name], ['last', tr('Last seen', 'El último')]]} set={set('openPlace')} />
          <Pick name={tr('Screen', 'Pantalla')} value={s.openTab} of={[['now', tr('Now', 'Ahora')], ['days', tr('Days', 'Días')], ['rain', tr('Rain', 'Lluvia')], ['ahead', tr('Ahead', 'Meses')]]} set={set('openTab')} />
          <Switch name={tr('Moving landscape', 'Paisaje en movimiento')} on={!s.still} set={(v) => choose({ still: !v })} /></section>
        <button type="button" class="next" onClick={() => (sheet.value = 'about')}><Mark size={46} /><span><b>{tr('How it works', 'Cómo funciona')}</b><small>{tr('In half a minute', 'En medio minuto')}</small></span><Down /></button>
      </div>
    </Sheet>
  );
}

export function About() {
  const miss = score.value?.t.QUORUM?.[1];
  return (
    <Sheet title={tr('How it works', 'Cómo funciona')} back={() => (sheet.value = 'settings')}>
      <div class="col">
        <div class="brandline"><Mark size={64} /><p>{tr(`Every forecast is wrong somewhere. ${APP} learns which ones to believe, and gives you one answer.`, `Todos los pronósticos fallan en algún lado. ${APP} aprende a cuáles creerles y te da una sola respuesta.`)}</p></div>
        <ol class="steps">{([[tr('It gathers', 'Junta'), tr('Forecasts from weather centres around the world, several times a day.', 'Pronósticos de centros meteorológicos de todo el mundo, varias veces por día.')],
          [tr('It checks', 'Revisa'), tr('Every hour it looks at what really happened at the nearest airport. Storms close by it follows from space.', 'Cada hora mira qué pasó de verdad en el aeropuerto más cercano. A las tormentas cercanas las sigue desde el espacio.')],
          [tr('It looks ahead', 'Mira más lejos'), tr('For the months to come it adds thirty years of weather at your place.', 'Para los próximos meses suma treinta años de clima de tu lugar.')],
          [tr('It learns', 'Aprende'), tr('Whoever gets your place right counts for more. Whoever keeps missing stops counting.', 'El que acierta en tu lugar pesa más. El que falla seguido deja de contar.')]] as const).map(([a, b]) => <li key={a}><b>{a}</b><p>{b}</p></li>)}</ol>
        {miss != null && <section><h2>{tr('How close it gets', 'Cuánto se acerca')}</h2><p>{tr(`In tests, its temperature a day ahead was off by ${degrees(miss, 1)} on average.`, `En las pruebas, su temperatura con un día de anticipación erró ${degrees(miss, 1)} en promedio.`)}</p></section>}
        <section><h2>{tr('Credits', 'Créditos')}</h2><p class="fine">{tr('Forecast data by', 'Datos de pronóstico de')} <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0), SMN Argentina (CC BY 2.5 AR), MET Norway (CC BY 4.0), Pirate Weather, Visual Crossing, <a href="https://www.weatherapi.com/">WeatherAPI.com</a>, Tomorrow.io, Weatherbit, OpenWeather. {tr('Airport reports from NOAA and MET Norway. Lightning from NOAA’s GOES-19 satellite. Climate from ERA5, Copernicus Climate Change Service. Type: Truculenta and Archivo by Omnibus-Type, Buenos Aires. For warnings that matter, check your national weather service.', 'Informes de aeropuertos de la NOAA y MET Norway. Rayos del satélite GOES-19 de la NOAA. Clima de ERA5, Copernicus Climate Change Service. Tipografías: Truculenta y Archivo, de Omnibus-Type, Buenos Aires. Por alertas que importan, consultá al servicio meteorológico nacional.')}</p></section>
      </div>
    </Sheet>
  );
}
