import { useEffect, useRef, useState } from 'preact/hooks';
import { deg, pct } from '../engine/brief';
import type { Place } from '../engine/places';
import { SOURCES } from '../data/sources';
import { search, type Found } from '../data/openmeteo';
import { leadBucket } from '../engine/skill';
import { add, book, forecast, forecastFor, load, makeFirst, move, place, placeId, places, raw, remove, score, sheet, still, stillPref, windUnit, type Score } from './store';
import { Cross, Mark, SkyIcon } from './icons';
import { cls } from './shared';
import { airAt, themeAt, theStage } from './Poster';
import { themeOf } from '../scene/theme';

/** A panel over everything. Closes with the button, Escape, or a tap outside. */
export function Sheet({ title, children }: { title: string; children: preact.ComponentChildren }) {
  const d = useRef<HTMLDialogElement>(null), close = () => { const x = d.current!; x.classList.add('out'); setTimeout(() => { x.close(); sheet.value = null; }, still.value ? 0 : 200); };
  useEffect(() => { d.current!.showModal(); document.documentElement.classList.add('held'); return () => document.documentElement.classList.remove('held'); }, []);
  return <dialog ref={d} class="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === d.current && close()}><div class="sheet-in"><header><h1>{title}</h1><button type="button" class="ico" aria-label="Close" onClick={close}><Cross /></button></header>{children}</div></dialog>;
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
  useEffect(() => { if (q.trim().length < 2) { setHits(null); setErr(''); return; } const c = new AbortController(), t = setTimeout(() => search(q.trim(), c.signal).then((r) => { setHits(r); setErr(r.length ? '' : `Nothing called ${q.trim()}. Try the nearest town.`); }).catch((e) => { if (!c.signal.aborted) { setHits([]); setErr('Search needs a connection.'); } void e; }), 280); return () => { clearTimeout(t); c.abort(); }; }, [q]);
  const go = (id: string) => { placeId.value = id; const d = document.querySelector('dialog.sheet') as HTMLDialogElement | null; d?.dispatchEvent(new Event('cancel', { cancelable: true })); };
  return (
    <Sheet title="Places">
      <div class="tools"><input type="search" placeholder="Add a town or beach" aria-label="Add a town or beach" value={q} onInput={(e) => setQ(e.currentTarget.value)} />{!q && <button type="button" class="pill" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>}</div>
      {q ? <>{err && <p class="fine">{err}</p>}<ul class="found">{hits?.map((x) => <li key={x.lat + '' + x.lon}><button type="button" onClick={() => { add(x); void load(place.value); setQ(''); go(place.value.id); }}><b>{x.name}</b><span>{x.region}</span></button></li>)}</ul></> : (
        <ol class={cls('places', edit && 'edit')}>{places.value.map((p, i) => { const f = forecastFor(p), h = f?.hours[f.nowIndex], d = f?.days[0]; return (
          <li key={p.id} class={cls(p.id === placeId.value && 'on')}>
            <button type="button" class="go" aria-current={p.id === placeId.value} onClick={() => !edit && go(p.id)} tabIndex={edit ? -1 : 0}><Portrait p={p} /><span class="who"><b>{p.name}</b><small>{i === 0 && edit ? 'Opens first' : p.region}</small></span>{!edit && (h && d ? <span class="wx"><SkyIcon sky={h.sky} night={h.alt < -1} size={30} /><b>{deg(h.t)}</b><small>{d.pLeft < 0.07 ? 'Dry' : `${pct(d.pLeft)}% rain`}</small></span> : <span class="wx"><small>{raw.value[p.id] ? '' : 'Loading'}</small></span>)}</button>
            {edit && <span class="ed"><button type="button" disabled={i === 0} onClick={() => makeFirst(p.id)}>First</button><button type="button" class="ico" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => move(p.id, -1)}><Tri /></button><button type="button" class="ico" aria-label={`Move ${p.name} down`} disabled={i === places.value.length - 1} onClick={() => move(p.id, 1)}><Tri down /></button><button type="button" class="ico" aria-label={`Remove ${p.name}`} disabled={places.value.length < 2} onClick={() => remove(p.id)}><Cross /></button></span>}
          </li>); })}</ol>)}
      {!q && <p class="fine">{edit ? 'The first place is the one that opens with the app.' : 'You can also swipe across the landscape to change place.'}</p>}
    </Sheet>
  );
}
const Tri = ({ down }: { down?: boolean }) => <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden style={{ transform: down ? 'rotate(180deg)' : '' }}><path d="M10 4.2 17 14H3Z" fill="currentColor" stroke="currentColor" stroke-width={2} stroke-linejoin="round" /></svg>;

const METRICS = [{ k: 'rain', tab: 'Rain', say: 'How wrong the chance of rain was, on average, one day ahead. 0 is perfect.', f: (x: number) => (x * 100).toFixed(0) }, { k: 't', tab: 'Temperature', say: 'Average miss one day ahead, in degrees.', f: (x: number) => x.toFixed(1) + '°' }, { k: 'wind', tab: 'Wind', say: 'Average miss one day ahead, in km/h.', f: (x: number) => x.toFixed(1) }] as const;
function Board({ s }: { s: Score }) {
  const [i, set] = useState(0), M = METRICS[i], rows = Object.entries(s[M.k]).filter(([k, a]) => a[1] != null && k !== 'median of all').map(([k, a]) => ({ k, v: a[1]! })).sort((a, b) => a.v - b.v), top = Math.max(...rows.map((r) => r.v)), nm = (k: string) => (k === 'QUORUM' ? 'Quorum' : k === 'mean of all' ? 'Plain average' : SOURCES.find((x) => x.id === k)?.name ?? k);
  return (
    <><div class="seg" role="group" aria-label="What to compare">{METRICS.map((m, j) => <button key={m.k} type="button" aria-pressed={i === j} onClick={() => set(j)}>{m.tab}</button>)}</div>
      <p>{M.say} Shorter is better.</p>
      <ol class="board">{rows.map((r) => <li key={r.k} class={cls(r.k === 'QUORUM' && 'me')}><span>{nm(r.k)}</span><span class="bar"><i style={{ width: `${(r.v / top) * 100}%` }} /></span><b>{M.f(r.v)}</b></li>)}</ol></>
  );
}
/** Who carries the vote at this place, for tomorrow afternoon. */
function Votes() {
  const b = book.value, f = forecast.value, p = place.value, [i, set] = useState(0); if (!b || !f) return null; const V = [['t', 'Temperature'], ['rd', 'Rain'], ['w', 'Wind']] as const, ids = f.voices.map((v) => v.id), w = b.votes(V[i][0], leadBucket(30), p.station ?? '', 2, ids), rows = ids.map((id, k) => ({ id, w: w[k] })).sort((a, z) => z.w - a.w), top = rows[0]?.w || 1;
  return <><div class="seg" role="group" aria-label="Vote for">{V.map(([k, n], j) => <button key={k} type="button" aria-pressed={i === j} onClick={() => set(j)}>{n}</button>)}</div><ol class="board votes2">{rows.map((r) => <li key={r.id}><span>{SOURCES.find((s) => s.id === r.id)?.name ?? r.id}</span><span class="bar"><i style={{ width: `${(r.w / top) * 100}%` }} /></span><b>{r.w < 0.005 ? '0' : Math.max(1, Math.round(r.w * 100))}%</b></li>)}</ol></>;
}

export function About() {
  const s = score.value, f = forecast.value, on = new Set(f?.voices.map((v) => v.id)), d = (x: string) => new Date(x + 'T12:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <Sheet title="How it works">
      <div class="col">
        <div class="brandline"><Mark size={64} /><p>Every weather service gets it wrong somewhere. Quorum asks all of them, remembers who was right, and lets the good ones count for more.</p></div>
        <section><h2>From many forecasts to one</h2>
          <ol class="steps"><li><b>Ask</b><p>Models from ten weather centres, plus the services behind popular apps. Each is asked only when it has something new to say.</p></li><li><b>Correct</b><p>If a source always runs two degrees warm in San Isidro on summer mornings, those two degrees come off first.</p></li><li><b>Vote</b><p>Each source gets a vote sized by its record at that place, that hour and that kind of weather. Sources that copy each other share one vote. A bad one drops to almost nothing.</p></li><li><b>Check</b><p>Every hour, airport reports say what really happened. Each source’s record is updated and old results fade, so the vote keeps up with the season.</p></li></ol></section>
        {s && <section><h2>Does it work?</h2><p>Tested on forecasts issued between {d(s.from)} and {d(s.to)} at {s.stations} airports, always scoring days it had not yet learned from.</p><Board s={s} /><p class="fine">Past a week the sources know little and Quorum does no better than their average.</p></section>}
        <section><h2>Who counts at {place.value.name}</h2><p>Share of the vote for tomorrow afternoon, once each source’s habits have been corrected.</p><Votes /></section>
        <section><h2>How rain is worded</h2><dl class="words">{[['Yes', '93% or more'], ['Very likely', '78 to 93%'], ['Probably', '58 to 78%'], ['Maybe', '32 to 58%'], ['Unlikely', '12 to 32%'], ['No', 'under 12%'], ['Barely', 'drops are likely, but probably less than 1 mm']].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>
        <section><h2>Settings</h2><div class="set-row"><span>Wind in</span><div class="seg" role="group" aria-label="Wind unit">{(['km/h', 'knots', 'm/s'] as const).map((u) => <button key={u} type="button" aria-pressed={windUnit.value === u} onClick={() => (windUnit.value = u)}>{u}</button>)}</div></div><div class="set-row"><span>Moving landscape</span><button type="button" class="switch" role="switch" aria-checked={!stillPref.value} aria-label="Moving landscape" onClick={() => (stillPref.value = !stillPref.value)}><i /></button></div></section>
        <section><h2>Sources</h2><ul class="srcs">{SOURCES.map((x) => <li key={x.id} class={cls(!on.has(x.id) && 'off')}><b>{x.name}</b><span>{x.note}{on.has(x.id) ? '' : ' Not connected right now.'}</span></li>)}</ul></section>
        <section><h2>Credits</h2><p class="fine">Model data by <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0). SMN WRF by Servicio Meteorológico Nacional (CC BY 2.5 AR). Yr by MET Norway (CC BY 4.0). Airport reports from NOAA. Climate from ERA5, Copernicus Climate Change Service. Type: Truculenta and Archivo by Omnibus-Type, Buenos Aires. For personal use. For warnings that matter, check your national weather service.</p></section>
      </div>
    </Sheet>
  );
}
