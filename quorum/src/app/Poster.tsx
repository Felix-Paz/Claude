import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import type { Forecast, Hour } from '../engine/fuse';
import type { Place } from '../engine/places';
import { moon, sun } from '../engine/sun';
import type { Pack, Band } from '../engine/snow';
import { lightFor, themeOf, type Theme } from '../scene/theme';
import { contrast, css, hex, until } from '../scene/color';
import { paintSky } from '../scene/sky';
import type { Air, Stage } from '../scene/stage';
import { clockNow, forecast, pack, peek, horizon, place, places, placeId, still, tab, winter, inSeason, slopes } from './store';
import { pct, snow, tempNum, tr } from '../engine/words';
import { cls, shownDay } from './shared';

export const WIDE = '(min-width: 1000px) and (min-height: 560px)';
/** How much of a phone's width a long word may take before the tower, the windmill or the peaks get in its way. */
const ROOM: Partial<Record<Place['scene'], number>> = { city: 0.72, river: 0.66, pampa: 0.68, cape: 0.74, mountain: 0.84, chacra: 0.86 };
export const CALM: Air = { cloud: 20, mm: 0, snow: false, storm: 0, gust: 10, wd: 0, fog: 0, alt: 45, az: 0, snowLine: null };
/** What the weather asks of the stage at a given hour. */
export function airAt(p: Place, h: Hour, packs?: Record<Band, Pack> | null): Air {
  const s = sun((h.at + 1800) * 1000, p.lat, p.lon), wet = h.p >= 0.42, snowing = h.sky === 'snow';
  let line: number | null = null;
  if (p.ski) { const k = packs; line = !k || k.top.swe < 18 ? 2350 : k.base.swe >= 40 ? 900 : k.mid.swe >= 40 ? 1250 : k.top.swe >= 70 ? 1750 : 2030; if (snowing) line = Math.min(line, h.t < 0.6 ? 950 : 1300); } else if (snowing && h.t < 1) line = 0;
  return { cloud: h.c, mm: wet ? Math.max(0.25, h.mm / Math.max(0.35, h.p)) : 0, snow: snowing, storm: h.sky === 'storm' ? Math.max(0.45, h.storm) : 0, gust: h.g, wd: h.wd, fog: h.sky === 'fog' ? 0.85 : h.vis != null && h.vis < 4000 ? 0.3 : 0, alt: s.alt, az: s.az, snowLine: line };
}
export function themeAt(p: Place, h: Hour): Theme { const s = sun((h.at + 1800) * 1000, p.lat, p.lon); return themeOf(p.scene, lightFor(h.sky, s.alt, s.az < 180, h.feels)); }

/** The rest of the interface wears the colours of the hour. */
export function wear(t: Theme) {
  const s = document.documentElement.style; for (const [k, v] of Object.entries({ ground: t.ground, raise: t.raise, deep: t.deep, paper: t.paper, quiet: t.quiet, accent: t.accent, wet: t.wet, 'wet-soft': t.wetSoft, hot: t.hot, num: t.num, sky: t.sky[0], brow: css(until(hex(t.sky[0]), hex('#ffffff'), 3.2)), 'sky-mid': t.sky[1], 'sky-low': t.sky[2], top: contrast(hex(t.paper), hex(t.sky[0])) >= 3.4 ? t.paper : t.deep })) s.setProperty('--' + k, v);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.sky[0]);
}

type Moon = { lit: number; age: number };
/** What is up there at this hour: the sun, the moon with its real phase, or nothing to see. */
function orbOf(p: Place, h: Hour): { moon: Moon | null } | null {
  if (h.c > 88 || h.sky === 'storm' || h.sky === 'rain' || h.sky === 'heavy' || h.sky === 'fog') return null; const ms = (h.at + 1800) * 1000; if (sun(ms, p.lat, p.lon).alt > -3) return { moon: null };
  const m = moon(ms, p.lat, p.lon); return m.alt > 1 && m.lit > 0.03 ? { moon: { lit: m.lit, age: m.age } } : null;
}
/** Lit part of the moon, as seen from the south: a waxing moon is lit on the left. */
const moonPath = (lit: number, age: number) => { const k = 1 - 2 * lit, wax = age < 180, s = wax ? 0 : 1, rx = Math.abs(k) * 50; return `M50 0A50 50 0 0 ${s} 50 100A${rx} 50 0 0 ${(k > 0) === wax ? 1 : 0} 50 0Z`; };

const RING = '°', ringless = (w: string) => <>{w.slice(0, -1)}<span class="ringless">{RING}</span></>;
export function bigWord(f: Forecast | null, h: Hour | null): string {
  const t = tab.value; if (t === 'days') return tr('7 days', '7 días');
  if (t === 'ahead') return horizon.value === 13 ? tr('3 months', '3 meses') : tr('6 months', '6 meses');
  if (t === 'snow') { const m = slopes.value, w = winter.value; if (inSeason.value && m) return snow(m.days.slice(0, 3).reduce((s, d) => s + d.cm.mid, 0)); return w ? `${Math.round((w.expect / w.normal) * 100)}%` : ''; }
  if (!f || !h) return ''; if (t === 'rain') { const d = shownDay(f); return `${pct(d === f.days[0] ? d.pLeft : d.p)}%`; }
  return `${tempNum(h.t)}`.replace('-', '−') + RING;
}

const measure = (() => { let el: HTMLSpanElement | null = null; const memo = new Map<string, number>(); return (s: string) => { const hit = memo.get(s); if (hit) return hit; el ??= Object.assign(document.body.appendChild(document.createElement('span')), { className: 'big ruler' }); el.textContent = s; const w = el.getBoundingClientRect().width / 100; if (document.fonts.check('800 20px Truculenta')) memo.set(s, w); return w; }; })();

let stage: Stage | null = null; export const theStage = () => stage;
/** `safe` is the strip a phone keeps for its clock and camera. The place's name starts below it, so everything else has to as well. */
export function Poster({ height, view, wide, safe }: { height: number; view: number; wide: boolean; safe: number }) {
  const box = useRef<HTMLDivElement>(null), gl = useRef<HTMLCanvasElement>(null), a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), front = useRef(0), painted = useRef(''), set = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0), [fonts, setFonts] = useState(false), [ready, setReady] = useState(false);
  const p = place.value, f = forecast.value, i = peek.value ?? f?.nowIndex ?? 0, h = f?.hours[i] ?? null;
  // On a short screen the landscape on Now gives up height, so the answer about rain is in sight, above the bar, from the start.
  const words = tab.value === 'days' || tab.value === 'ahead', roomy = Math.max(0, 0.055 - safe / height), shift = wide ? 0 : ({ now: Math.min(0.2, Math.max(roomy, 0.68 - (view - 326) / height)), rain: roomy, days: 0.2 - safe / height, ahead: 0.2 - safe / height, snow: roomy } as const)[tab.value] - ((p.scene === 'mountain' || p.scene === 'barrio') && words ? 0.045 : 0);
  const theme = useMemo(() => { if (h) return themeAt(p, h); const s = sun(clockNow() * 1000, p.lat, p.lon); return themeOf(p.scene, lightFor('few', s.alt, s.az < 180, 20)); }, [h, p]); // before the forecast is in, at least the time of day is right
  useEffect(() => { const o = new ResizeObserver(() => setW(box.current!.clientWidth)); o.observe(box.current!); void document.fonts.load('800 100px Truculenta').then(() => setFonts(true)); return () => o.disconnect(); }, []);
  const word = bigWord(f, h), k = fonts && word ? measure(word) : 0, room = height * (0.485 - shift) - (wide ? 70 + Math.max(0, safe - 12) : 74 + safe), squeeze = tab.value === 'now' && !wide ? Math.min(1, Math.max(0, (shift - 0.075) / 0.08)) : 0, from = p.scene === 'city' ? (w > 600 ? 0.225 : 0.14) * w : 18, free = words && !wide ? (p.scene === 'city' && w > 600 ? 0.67 : 0.735) * w - from - 4 : Infinity, // on a phone a word ends where the sun begins; in the city, between the dome and the obelisk
    size = k ? Math.min(((room - (tab.value === 'now' ? Math.min(44, safe) : 0)) / 0.7) * (1 - 0.3 * squeeze), free / k, (0.915 * (wide ? Math.min(w, height * 0.98) : w) * (words ? (wide ? (p.scene === 'mountain' ? 0.84 : p.scene === 'city' ? 0.74 : 1) : ROOM[p.scene] ?? 1) : 1)) / k) : 0;
  // A short word floats up until only its feet are behind the landscape.
  const lift = Math.max(0, Math.min(room - size * 0.7, height * 0.115 + (shift > 0.1 ? height * 0.02 : 0)));
  // The sun, or the moon, is the degree sign. When neither is out the printed ring takes its place, so there is always exactly one circle. Where the big word is not a temperature it has the sky to itself, except beside a percent sign: there it has set.
  const up = h && w ? orbOf(p, h) : null, now = tab.value === 'now' && size > 0, degree = now && !!up, last = useRef<Moon | null>(null); if (up) last.current = up.moon;
  const at = degree ? { x: w / 2 + (k * size) / 2 - 0.136 * size, y: height * 0.485 - lift - 0.6 * size, r: 0.122 * size } : up && words ? { x: w * 0.83, y: (height * (0.485 - shift) - safe) * 0.36 + safe + shift * height + 28, r: Math.min(wide ? 58 : 32, w * 0.082) } : null, orb = at && { ...at, moon: up!.moon }, rest = { x: w * (tab.value === 'now' ? 0.74 : 0.8), y: height * 0.6, r: Math.min(46, w * 0.09) }, show = orb ?? { ...rest, moon: last.current };
  useEffect(() => wear(theme), [theme]);

  // Sky: two sheets of paper, the fresh one fades in over the old one.
  useEffect(() => {
    if (!w) return; const key = [theme.id, w, height, orb ? Math.round(orb.x / 12) + ',' + Math.round(orb.y / 12) : '-'].join(); if (key === painted.current) return; const first = !painted.current; painted.current = key;
    const next = front.current ? a.current! : b.current!, old = front.current ? b.current! : a.current!; paintSky(next, w, Math.ceil(height * (wide ? 1 : 0.7)), { sky: theme.sky, stars: theme.stars, disc: theme.disc, horizon: wide ? 0.62 : 0.8, glow: orb ? { x: orb.x, y: orb.y, r: orb.r, k: orb.moon ? 0.18 * orb.moon.lit : theme.id === 'dusk' || theme.id === 'dawn' ? 0.75 : 0.5 } : null });
    next.style.zIndex = '1'; old.style.zIndex = '0'; next.animate([{ opacity: first ? 1 : 0 }, { opacity: 1 }], { duration: first || still.value ? 0 : 650, fill: 'both', easing: 'ease-out' }); front.current ^= 1;
  }, [theme, w, height, orb?.x, orb?.y]);

  // Stage: arrives a moment after the sky and the number, so the forecast never waits for it.
  useEffect(() => {
    let off = false; void import('../scene/stage').then(({ Stage: S }) => { if (off || !gl.current) return; try { stage = new S(gl.current, still.value); if (import.meta.env.DEV) (window as unknown as { stage: Stage }).stage = stage; setReady(true); } catch { gl.current.remove(); document.documentElement.classList.add('flat'); } });
    return () => { off = true; stage?.dispose(); stage = null; };
  }, []);
  useEffect(() => { if (ready && w) stage!.resize(w, height, devicePixelRatio, wide ? 1 : 0.69); }, [ready, w, height, wide]);
  useEffect(() => { if (ready && w) stage!.show(p.scene, theme, h ? airAt(p, h, p.ski ? (slopes.peek()?.pack ?? pack.value?.packs) : null) : CALM); }, [ready, w > 0, p, h, theme]);
  useSignalEffect(() => { if (ready && still.value) stage?.play(false); });

  // Lean with the pointer; swipe across to the next place.
  useEffect(() => {
    const el = box.current!; let x0 = 0, y0 = 0, down = false; const mv = (e: PointerEvent) => stage?.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const pd = (e: PointerEvent) => { x0 = e.clientX; y0 = e.clientY; down = e.pointerType !== 'mouse'; }, pu = (e: PointerEvent) => { if (!down) return; down = false; const dx = e.clientX - x0; if (Math.abs(dx) > 56 && Math.abs(dx) > 1.7 * Math.abs(e.clientY - y0) ) { const l = places.value, k = l.findIndex((q) => q.id === placeId.value); placeId.value = l[(k + (dx < 0 ? 1 : -1) + l.length) % l.length].id; } };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); return () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); };
  }, []);
  // Out of sight, out of work.
  useEffect(() => { if (!ready) return; const o = new IntersectionObserver(([e]) => stage?.play(e.isIntersecting && !still.value)); o.observe(box.current!); const v = () => stage?.play(!document.hidden && !still.value); document.addEventListener('visibilitychange', v); return () => { o.disconnect(); document.removeEventListener('visibilitychange', v); }; }, [ready]);

  // The word on its way out sinks behind the landscape while the next one rises.
  const key = p.id + tab.value, style = { fontSize: `${size}px`, textAlign: words && !wide ? 'left' : 'center', paddingLeft: words && !wide ? `${from}px` : 0, bottom: `${height * 0.515 - size * 0.112 + lift}px`, color: theme.num, visibility: size ? 'visible' : 'hidden' } as const;
  type Gone = { key: string; word: string; bare: boolean; style: typeof style }; const kept = useRef<Gone | null>(null), [gone, setGone] = useState<Gone | null>(null);
  useLayoutEffect(() => { const was = kept.current; if (was && was.key !== key && was.word && !still.value) setGone(was); kept.current = { key, word, bare: degree, style }; });
  return (
    <div class="poster" ref={box} style={{ height: wide ? '100%' : `${Math.round(height * (0.68 - shift))}px` }} aria-hidden>
      <div class="set" ref={set} style={{ height: `${height}px`, transform: `translateY(${-shift * height}px)` }}>
        <canvas class="sky" ref={a} /><canvas class="sky" ref={b} />
        <div class="float">{w > 0 && <svg class={cls('orb', !orb && 'down')} viewBox="0 0 100 100" style={{ transform: `translate(${show.x - 50}px, ${show.y - 50}px) scale(${show.r / 50})` }}>{show.moon ? <><circle cx={50} cy={50} r={50} fill={theme.sky[1]} opacity={0.55} /><path d={moonPath(show.moon.lit, show.moon.age)} fill={theme.disc} /></> : <circle cx={50} cy={50} r={50} fill={theme.disc} />}</svg>}
          {gone && gone.key !== key && <div class="big gone" key={'x' + gone.key} style={gone.style} onAnimationEnd={() => setGone(null)}>{gone.bare ? ringless(gone.word) : gone.word}</div>}
          <div class="big" key={key} style={style}>{degree ? ringless(word) : word}</div></div>
        <canvas class="stage" ref={gl} style={{ height: `${wide ? 100 : 69}%` }} />
      </div>
    </div>
  );
}
