import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { FIRST_SEVEN, PLACES, STATIONS, nearest, withNew, type Place, type StationId } from '../engine/places';
import { fuse, type Forecast, type Report, type Told, type Voice } from '../engine/fuse';
import { SkillBook, type SkillDump } from '../engine/skill';
import { METRIC, tr, usePrefs, type Prefs } from '../engine/words';
import { daysAhead, plan, type Trip } from '../engine/outlook';
import { mountain, season, seasonNear, type Band, type Mountain, type Pack, type Season } from '../engine/snow';
import type { Climate, LongRange } from '../engine/outlook';
import { voicesFromOpenMeteo, type OmResponse } from '../data/sources';
import { forecast as askOpenMeteo, longRange, normalsFor, steering } from '../data/openmeteo';
import { lightning, type Flashes } from '../data/lightning';
import { hear } from '../data/metar';
import type { Lightning } from '../engine/storms';

export type Tab = 'now' | 'days' | 'rain' | 'ahead' | 'snow';
export type Sheet = null | 'places' | 'settings' | 'about' | 'dates';
/** What the collector leaves behind for each place: raw model runs, the sources that need keys, and the airport's last report. */
export interface NowFile { at: number; om: OmResponse; voices: Voice[]; report: Report | null }
export interface Score { from: string; to: string; stations: number; t: Rows; hi: Rows; wind: Rows; rain: Rows; hit: Rows; mm: Rows; rel: number[][] }
type Rows = Record<string, (number | null)[]>;

const BASE = import.meta.env.BASE_URL, get = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem('quorum.' + k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem('quorum.' + k, JSON.stringify(v)); } catch { /* private mode or full: carry on without */ } };

export const places = signal<Place[]>(withNew(get<Place[]>('places', []), get<string[]>('known', FIRST_SEVEN))); keep('known', PLACES.map((p) => p.id));
/** Everything on the settings page. The language starts out as the device's own. */
export interface Settings extends Prefs { still: boolean; openTab: Exclude<Tab, 'snow'>; openPlace: 'first' | 'last'; /** open where the person is, when that place is saved */ here: boolean }
export const settings = signal<Settings>({ lang: navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en', clock: 24, ...METRIC, still: false, openTab: 'now', openPlace: 'first', here: true, ...get<Partial<Settings>>('settings', {}), ...forced() });
export const choose = (x: Partial<Settings>) => (settings.value = { ...settings.value, ...x });
/** For looking at a version of the app without changing anything: ?lang=es&units=us&clock=12 */
function forced(): Partial<Settings> { const q = new URLSearchParams(location.search), l = q.get('lang'); return { ...(l === 'es' || l === 'en' ? { lang: l } : {}), ...(q.get('units') === 'us' ? { temp: 'F' as const, wind: 'mph' as const, rain: 'in' as const } : {}), ...(q.get('clock') === '12' ? { clock: 12 as const } : {}) }; }
usePrefs(() => settings.value);
const asLink = new URLSearchParams(location.search).get('place'), before = get('last', ''), home = settings.value.openPlace === 'last' && places.value.some((p) => p.id === before) ? before : places.value[0].id;
/** The saved place the phone was in when it last knew. For a few hours that is the best guess, so the app can open there without waiting. */
const stood = get<{ id: string; at: number } | null>('here', null), hunch = settings.value.here && stood && Date.now() / 1000 - stood.at < 6 * 3600 && places.value.some((p) => p.id === stood.id) ? stood.id : null;
export const placeId = signal(asLink ?? hunch ?? home);
export const place = computed(() => places.value.find((p) => p.id === placeId.value) ?? places.value[0]);
export const tab = signal<Tab>((['now', 'days', 'rain', 'ahead', 'snow'].find((t) => location.hash === '#' + t) as Tab) ?? settings.value.openTab);
export const sheet = signal<Sheet>(null);
const reduced = matchMedia('(prefers-reduced-motion: reduce)'); const reducedNow = signal(reduced.matches); reduced.addEventListener('change', () => (reducedNow.value = reduced.matches));
export const still = computed(() => settings.value.still || reducedNow.value);
effect(() => keep('places', places.value)); effect(() => { const s = settings.value; if (!Object.keys(forced()).length) keep('settings', s); }); effect(() => keep('last', placeId.value));
effect(() => { document.documentElement.lang = settings.value.lang; });

/** Dev and screenshots can pin the clock: ?at=2026-12-21T19:10Z */
const pin = new URLSearchParams(location.search).get('at'), off = pin ? Date.parse(pin) - Date.now() : 0;
export const clockNow = () => Math.floor((Date.now() + off) / 1000);
export const now = signal(clockNow()); setInterval(() => (now.value = clockNow()), 60e3);

export const raw = signal<Record<string, NowFile>>({});
export const problem = signal<string | null>(null);
export const busy = signal(false);
export const book = signal<SkillBook | null>(null);
export const climate = signal<Climate | null>(null);
export const score = signal<Score | null>(null);
export const pack = signal<{ at: number; packs: Record<Band, Pack>; fell: Record<Band, number>; june?: Record<Band, number> } | null>(null);
export const far = signal<Record<string, LongRange>>({});

/* ---------- Where you are ---------- */
/** The saved place this phone is in right now. Null when it is somewhere else, or nobody said. */
export const here = signal<string | null>(null), refused = signal(false);
let busyHands = false; for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => (busyHands = true), { capture: true, passive: true });
/** Asks the phone where it is and opens that place if it is saved. The position is compared here and forgotten: it is not stored or sent anywhere. Someone who is already using the app is left where they are. */
export function locate(byHand = false) {
  if (!settings.value.here || (!byHand && (asLink || pin)) || !('geolocation' in navigator)) return; busyHands = false; const opened = placeId.value;
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    const p = c.accuracy < 15000 ? nearest(places.value, c.latitude, c.longitude) : null; here.value = p?.id ?? null; refused.value = false; keep('here', p && { id: p.id, at: Math.floor(Date.now() / 1000) });
    if (!byHand && !busyHands && !sheet.value && placeId.value === opened) placeId.value = p?.id ?? (opened === hunch ? home : opened);
  }, (e) => { if (e.code === 1) { refused.value = true; choose({ here: false }); } }, { maximumAge: 5 * 60e3, timeout: 12e3 }); // a no is a no: it is not asked again until the switch is turned on
}

/* ---------- This minute ---------- */
/** Read by the phone itself, so none of it depends on how lately the collector ran. */
export const heard = signal<Partial<Record<StationId, Report>>>({}), flashes = signal<Flashes | null>(null), winds = signal<Record<string, { at: number; v: [number, number] }>>({});
/** What someone standing there says. It stays on this phone. */
export const told = signal<Record<string, Told>>(get('told', {})); effect(() => keep('told', told.value));
export const tell = (id: string, wet: boolean | null) => { const { [id]: _, ...rest } = told.value; told.value = wet == null ? rest : { ...rest, [id]: { at: clockNow(), wet } }; };
/** The satellite sees the Americas between these latitudes. Elsewhere, no lightning means nobody looked. */
const inView = (p: Place) => Math.abs(p.lat) <= 52 && p.lon > -130 && p.lon < -25;
/** Lightning around a place, in km. Null until the satellite has been asked. */
function around(p: Place): Lightning | null {
  const l = flashes.value; if (!l || !inView(p)) return null; const cos = Math.cos((p.lat * Math.PI) / 180);
  return { at: l.at, each: 15 / l.files, move: winds.value[p.id]?.v ?? [0, 0], flashes: l.spots.map(([a, o]) => [(o - p.lon) * 111 * cos, (a - p.lat) * 111] as [number, number]).filter(([e, n]) => Math.hypot(e, n) < 500) };
}

const hourNow = computed(() => Math.floor(now.value / 900) * 900);
const cache = new Map<string, { key: string; f: Forecast }>();
export function forecastFor(p: Place): Forecast | null {
  const n = raw.value[p.id], b = book.value; if (!n || !b) return null;
  const key = `${n.at}|${n.om.hourly.time.length}|${n.voices.length}|${hourNow.value}|${b === book.value}|${flashes.value?.at}|${winds.value[p.id]?.at}|${told.value[p.id]?.at}|${heard.value[p.station]?.at}`, hit = cache.get(p.id); if (hit?.key === key) return hit.f;
  const t = n.om.hourly.time as number[], u = n.om.utc_offset_seconds, midnight = Math.floor((hourNow.value + u) / 86400) * 86400 - u, cut = Math.max(0, Math.round((midnight - t[0]) / 3600));
  if (cut > t.length - 48) return null;
  const voices = [...voicesFromOpenMeteo(n.om), ...n.voices].map((v) => ({ ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => [k, r!.slice(cut)])) }));
  const f = fuse({ id: p.id, station: p.station, lat: p.lat, lon: p.lon, elev: p.elev, utc: u }, t[cut], hourNow.value, voices, b, latest(n.report, heard.value[p.station]), { flashes: around(p), told: told.value[p.id] }); cache.set(p.id, { key, f }); return f;
}
const latest = (a: Report | null, b?: Report) => (b && b.at > (a?.at ?? 0) ? b : a);
export const forecast = computed(() => forecastFor(place.value));
export const skiPlace = computed(() => (place.value.ski ? place.value : places.value.find((p) => p.ski) ?? PLACES.find((p) => p.ski)!));
export const slopes = computed<Mountain | null>(() => { const f = forecastFor(skiPlace.value), k = pack.value; return f && skiPlace.value.ski ? mountain(f, skiPlace.value.ski, k?.packs ?? ({ base: blank(), mid: blank(), top: blank() } as Record<Band, Pack>)) : null; });
const blank = (): Pack => ({ swe: 0, fresh: 0, since: 999, thaw: 0, cycles: 0, blown: 0, frozen: true, rain: 0 });
export const today = computed(() => new Date((now.value + (forecast.value?.where.utc ?? -10800)) * 1000).toISOString().slice(0, 10));
/** The ski season worth talking about: this one until mid-October, then the next. */
export const winter = computed<Season | null>(() => {
  const c = climate.value; if (!c) return null; const d = today.value, y = +d.slice(0, 4) + (d.slice(5) >= '10-15' ? 1 : 0), ms = far.value[skiPlace.value.id]?.monthly.filter((m) => ['06', '07', '08', '09'].includes(m.from.slice(5, 7)) && m.from.slice(0, 4) === String(y)) ?? [];
  const k = pack.value, day = k ? (k.at * 1000 - Date.UTC(y, 5, 1, 3)) / 864e5 : 0, fell = k?.june && day >= 7 ? { cm: k.fell.mid - k.june.mid, day } : undefined;
  return season(c.winters.filter((w) => w.y < y), y, ms.length ? { snow: ms.reduce((s, m) => s + (m.s ?? m.r - m.t * 0.16), 0) / ms.length, skill: 0.3 * Math.min(1, ms.length / 3) } : undefined, fell);
});
export const inSeason = computed(() => { const m = today.value.slice(5); return m >= '06-01' && m < '10-15'; });
/** Snow belongs to the mountain, and to the months when there is something to say about it. */
export const snowOpen = computed(() => !!place.value.ski && seasonNear(today.value));
effect(() => { if (tab.value === 'snow' && !snowOpen.value) tab.value = 'now'; });

/** The long view for this place, day by day for half a year, and as much of it as the page is showing. */
export const horizon = signal<13 | 26>(13);
const halfYear = computed(() => { const c = climate.value, p = place.value; return c?.places[p.id] ? daysAhead(c, p.id, today.value, 182, far.value[p.id], forecast.value) : null; });
export const ahead = computed(() => halfYear.value?.slice(0, horizon.value * 7) ?? null);
/** The trip being planned. It belongs to the person and not to the place, so it stays the same from one place to the next. */
export const trip = signal<Trip>({ n: 7, from: null, to: null, ...get<Partial<Trip>>('trip', {}) }); effect(() => keep('trip', trip.value));
export const planned = computed(() => { const d = halfYear.value; return d && { days: d, ...plan(d, trip.value) }; });
/** Other dates someone is comparing with the best ones: the first day, counted from tomorrow. */
export const tripPick = signal<number | null>(null); effect(() => { trip.value; placeId.value; tripPick.value = null; });

/** Which hour the page is showing. Null is live. */
export const peek = signal<number | null>(null);
export const dayPick = signal<string | null>(null);
effect(() => { placeId.value; batch(() => { peek.value = null; dayPick.value = null; }); });
effect(() => { const t = tab.value; if (t !== 'now') peek.value = null; history.replaceState(null, '', location.pathname + location.search + (t === settings.peek().openTab ? '' : '#' + t)); });

/* ---------- Loading ---------- */
const json = async <T,>(path: string): Promise<T | null> => { try { const r = await fetch(BASE + 'data/' + path, { cache: 'no-cache' }); return r.ok && r.headers.get('content-type')?.includes('json') ? ((await r.json()) as T) : null; } catch { return null; } };
const HOUR = 3600, inflight = new Map<string, Promise<void>>();
const db = (() => { // forecasts are too big for localStorage
  const open = new Promise<IDBDatabase | null>((ok) => { try { const r = indexedDB.open('quorum', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  return { get: async <T,>(k: string) => { const d = await open; return d ? new Promise<T | null>((ok) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok((r.result as T) ?? null); r.onerror = () => ok(null); }) : null; }, set: async (k: string, v: unknown) => { const d = await open; d?.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } };
})();
const put = (id: string, n: NowFile) => { raw.value = { ...raw.value, [id]: n }; void db.set('now:' + id, n); };

/** Shows whatever is at hand first, then asks for something fresher. `lazy` stops at what the collector left: it is for places nobody is looking at yet. */
export function load(p: Place, force = false, lazy = false): Promise<void> {
  const key = p.id + (lazy ? '~' : ''), running = inflight.get(key); if (running) return running;
  const job = (async () => {
    if (!raw.value[p.id]) { const saved = await db.get<NowFile>('now:' + p.id); if (saved && clockNow() - saved.at < 5 * 86400) raw.value = { ...raw.value, [p.id]: saved }; }
    const have = raw.value[p.id], age = have ? clockNow() - have.at : Infinity; if (age < HOUR && !force) return;
    const left = p.station ? await json<NowFile>(`now/${p.id}.json`) : null; if (left && (!have || left.at > have.at)) put(p.id, left);
    if (lazy || (left && Math.abs(clockNow() - left.at) < 1.5 * HOUR && !force)) return;
    if (pin && !force) return; // a pinned clock is for looking at saved weather
    try { const om = await askOpenMeteo(p); if (left && clockNow() - left.at < 12 * HOUR) fill(om, left.om); put(p.id, { at: clockNow(), om, voices: left && clockNow() - left.at < 12 * HOUR ? align(left, om) : [], report: left?.report ?? null }); problem.value = null; }
    catch { if (p.id === placeId.value) problem.value = raw.value[p.id] ? tr('No connection. Showing the last forecast.', 'Sin conexión. Se muestra el último pronóstico.') : tr('No connection, and nothing saved for this place yet.', 'Sin conexión, y todavía no hay nada guardado para este lugar.'); }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job); if (p.id === placeId.value && !lazy) { busy.value = true; void job.finally(() => (busy.value = false)); } return job;
}
/** The airport's latest word and the lightning around, asked for only while someone is looking at the place. Without them the forecast simply stands. */
const asked = new Map<string, number>(), due = (k: string, every: number) => { const t = clockNow(); if (t - (asked.get(k) ?? 0) < every) return false; asked.set(k, t); return true; };
export async function look(p: Place) {
  if (pin || navigator.onLine === false) return; const s = p.station, r = latest(raw.value[p.id]?.report ?? null, heard.value[s]), jobs: Promise<unknown>[] = [];
  if (s && clockNow() - (r?.at ?? 0) > 2100 && due(s, 540)) jobs.push(hear(s, clockNow()).then((x) => { if (x) heard.value = { ...heard.value, [s]: x }; }));
  if (inView(p) && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) jobs.push((async () => {
    const l = due('lightning', 540) ? await lightning(clockNow()) : flashes.value, near = l && l.spots.some(([a, o]) => Math.hypot(a - p.lat, (o - p.lon) * Math.cos((p.lat * Math.PI) / 180)) * 111 < 300);
    if (near && clockNow() - (winds.value[p.id]?.at ?? 0) > 2 * HOUR) { const v = await steering(p).catch(() => null); if (v) batch(() => { winds.value = { ...winds.value, [p.id]: { at: clockNow(), v } }; if (l) flashes.value = l; }); } if (l) flashes.value = l;
  })());
  await Promise.allSettled(jobs);
}
const gap = (from: OmResponse, to: OmResponse) => Math.round((((to.hourly.time as number[])[0] ?? 0) - ((from.hourly.time as number[])[0] ?? 0)) / 3600);
const slide = (r: (number | null)[], d: number) => (d > 0 ? r.slice(d) : d < 0 ? [...Array<null>(-d).fill(null), ...r] : r);
/** A model the live answer left out may still be in what the collector saved. */
function fill(om: OmResponse, saved: OmResponse) { const d = gap(saved, om); for (const [k, r] of Object.entries(saved.hourly)) if (k !== 'time' && !om.hourly[k]?.some((x) => x != null)) om.hourly[k] = slide(r, d); }
/** The collector's sources may start on a different hour than the fresh model data. */
function align(n: NowFile, om: OmResponse): Voice[] {
  const d = gap(n.om, om); return d ? n.voices.map((v) => ({ ...v, v: Object.fromEntries(Object.entries(v.v).map(([k, r]) => [k, slide(r!, d)])) })) : n.voices;
}
export async function loadFar(p: Place) {
  if (far.value[p.id] && clockNow() - far.value[p.id].made < 86400) return; const saved = await db.get<LongRange>('far:' + p.id); if (saved) far.value = { ...far.value, [p.id]: saved }; if (saved && clockNow() - saved.made < 86400) return;
  const shipped = (await json<Record<string, LongRange>>('far.json'))?.[p.id]; let lr = shipped && (!saved || shipped.made > saved.made) ? shipped : null; if ((!lr || clockNow() - lr.made > 2 * 86400) && !pin) lr = await longRange(p).catch(() => lr); if (lr) { far.value = { ...far.value, [p.id]: lr }; void db.set('far:' + p.id, lr); }
}
/** Places the user added have no shipped climate; build one from ten years of history, once. */
export async function loadNormals(p: Place) {
  const c = climate.value; if (!c || c.places[p.id]) return; const saved = await db.get<number[][]>('norm:' + p.id), weeks = saved ?? (await normalsFor(p).catch(() => null)); if (!weeks) return; if (!saved) void db.set('norm:' + p.id, weeks);
  climate.value = { ...climate.value!, places: { ...climate.value!.places, [p.id]: { weeks, enso: Array(4).fill({ hi: 0, rain: 0, rHi: 0, rRain: 0, mm: 0 }) } } };
}
export async function boot() {
  locate();
  const [s, c, k, sc] = await Promise.all([json<SkillDump>('skill.json'), json<Climate>('climate.json'), json<NonNullable<typeof pack.value>>('pack.json'), json<Score>('score.json')]);
  batch(() => { book.value = s ? SkillBook.load(s) : new SkillBook(); climate.value = c; pack.value = k; score.value = sc; });
  effect(() => { const p = place.value; void load(p); untracked(() => void look(p)); });
  effect(() => { if (tab.value === 'ahead') { void loadFar(place.value); void loadNormals(place.value); } if (tab.value === 'snow') void loadFar(place.value); });
  effect(() => { if (sheet.value !== 'places') return; const l = places.value, t = setTimeout(() => l.forEach((p) => void load(p)), 560); return () => clearTimeout(t); }); // once the menu has stopped moving
  let left = 0; // coming back after a while is opening it again
  document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (Date.now() - left > 15 * 60e3) locate(); if (!document.hidden) { now.value = clockNow(); void load(place.value); void look(place.value); } });
  setInterval(() => { if (!document.hidden) { void load(place.value); void look(place.value); } }, 10 * 60e3);
}

export function makeFirst(id: string) { const p = places.value.find((x) => x.id === id); if (p) places.value = [p, ...places.value.filter((x) => x !== p)]; }
export function move(id: string, by: number) { const a = [...places.value], i = a.findIndex((x) => x.id === id), j = Math.max(0, Math.min(a.length - 1, i + by)); if (i < 0 || i === j) return; const [p] = a.splice(i, 1); a.splice(j, 0, p); places.value = a; }
export function remove(id: string) { if (places.value.length < 2) return; places.value = places.value.filter((x) => x.id !== id); if (placeId.value === id) placeId.value = places.value[0].id; }
export function add(x: { name: string; region: string; lat: number; lon: number; elev: number; tz: string }): string {
  const known = PLACES.find((p) => Math.hypot(p.lat - x.lat, p.lon - x.lon) < 0.06), id = known?.id ?? `at-${x.lat}-${x.lon}`; if (!places.value.some((p) => p.id === id)) {
    // Borrow the skill book of the nearest airport within 150 km; beyond that the general record applies.
    const near = Object.entries(STATIONS).map(([k, s]) => ({ k, d: Math.hypot(s.lat - x.lat, (s.lon - x.lon) * Math.cos((x.lat * Math.PI) / 180)) * 111 })).sort((a, b) => a.d - b.d)[0];
    places.value = [...places.value, known ?? ({ id, ...x, station: near.d < 150 ? near.k : undefined, scene: x.elev > 900 ? 'mountain' : 'plain' } as unknown as Place)];
  } return id;
}
