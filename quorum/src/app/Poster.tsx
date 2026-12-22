import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import type { Forecast, Hour } from '../engine/fuse';
import type { Place } from '../engine/places';
import { moon, sun } from '../engine/sun';
import type { Pack, Band } from '../engine/snow';
import { lightFor, themeOf, type Theme } from '../scene/theme';
import { contrast, hex } from '../scene/color';
import { paintSky } from '../scene/sky';
import type { Air, Stage } from '../scene/stage';
import { forecast, pack, peek, place, places, placeId, shownStretch, still, tab, winter, inSeason, slopes } from './store';
import { cap, pct, snow, tempNum, tr } from '../engine/words';
import { mainMonth } from '../engine/outlook';
import { shownDay } from './shared';

export const WIDE = '(min-width: 1000px) and (min-height: 560px)';
/** How much of a phone's width a long word may take before the tower, the windmill or the peaks get in its way. */
const ROOM: Partial<Record<Place['scene'], number>> = { city: 0.72, river: 0.66, pampa: 0.68, cape: 0.74, mountain: 0.84 };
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
  const s = document.documentElement.style; for (const [k, v] of Object.entries({ ground: t.ground, raise: t.raise, deep: t.deep, paper: t.paper, quiet: t.quiet, accent: t.accent, wet: t.wet, 'wet-soft': t.wetSoft, hot: t.hot, num: t.num, sky: t.sky[0], 'sky-mid': t.sky[1], 'sky-low': t.sky[2], top: contrast(hex(t.paper), hex(t.sky[0])) >= 3.4 ? t.paper : t.deep })) s.setProperty('--' + k, v);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.sky[0]);
}

interface Orb { x: number; y: number; r: number; moon: null | { lit: number; age: number } }
/** Where the sun or moon hangs: its real height, kept to the right so it never sits on the number. */
function orbAt(p: Place, h: Hour, w: number, H: number, wide: boolean): Orb | null {
  if (h.c > 88 || h.sky === 'storm' || h.sky === 'rain' || h.sky === 'heavy' || h.sky === 'fog') return null; const ms = (h.at + 1800) * 1000, s = sun(ms, p.lat, p.lon), y = (alt: number) => H * (0.475 - 0.3 * Math.min(1, Math.max(0, (alt + 2) / 52)) ** 0.8), r = wide ? Math.min(62, H * 0.07) : Math.min(38, w * 0.088), side = (az: number) => { const e = Math.sin((az * Math.PI) / 180); return w * ((wide ? 0.8 : 0.83) + e * 0.05); };
  if (s.alt > -3) return { x: side(s.az), y: y(s.alt), r, moon: null }; const m = moon(ms, p.lat, p.lon); return m.alt > 1 && m.lit > 0.03 ? { x: side(m.az), y: y(m.alt), r: r * 0.86, moon: { lit: m.lit, age: m.age } } : null;
}
/** Under the degree sign a sun or moon turns it into an 8. The sun moves up behind the ring and the moon well below it. The moon is too pale to share the sky with a percent sign. */
function clear(o: Orb | null, ring: { x: number; y: number; r: number } | null, percent: boolean): Orb | null {
  if (!o || (o.moon && percent)) return null; if (!ring || Math.hypot(o.x - ring.x, o.y - ring.y) > o.r + ring.r * 1.9) return o;
  return o.moon ? { ...o, y: ring.y + ring.r * 1.9 + o.r } : { ...o, x: ring.x - ring.r * 0.15, y: Math.min(o.y, ring.y - ring.r * 0.95) };
}
/** Lit part of the moon, as seen from the south: a waxing moon is lit on the left. */
const moonPath = (lit: number, age: number) => { const k = 1 - 2 * lit, wax = age < 180, s = wax ? 0 : 1, rx = Math.abs(k) * 50; return `M50 0A50 50 0 0 ${s} 50 100A${rx} 50 0 0 ${(k > 0) === wax ? 1 : 0} 50 0Z`; };

export function bigWord(f: Forecast | null, h: Hour | null): string {
  const t = tab.value; if (t === 'days') return tr('Ten days', 'Diez días');
  if (t === 'ahead') { const s = shownStretch.value; return s ? cap(mainMonth(s)) : ''; }
  if (t === 'snow') { const m = slopes.value, w = winter.value; if (inSeason.value && m) return snow(m.days.slice(0, 3).reduce((s, d) => s + d.cm.mid, 0)); return w ? `${Math.round((w.expect / w.normal) * 100)}%` : ''; }
  if (!f || !h) return ''; if (t === 'rain') { const d = shownDay(f); return `${pct(d === f.days[0] ? d.pLeft : d.p)}%`; }
  return `${tempNum(h.t)}`.replace('-', '−') + '°';
}

const measure = (() => { let el: HTMLSpanElement | null = null; const memo = new Map<string, number>(); return (s: string) => { const hit = memo.get(s); if (hit) return hit; el ??= Object.assign(document.body.appendChild(document.createElement('span')), { className: 'big ruler' }); el.textContent = s; const w = el.getBoundingClientRect().width / 100; if (document.fonts.check('800 20px Truculenta')) memo.set(s, w); return w; }; })();

let stage: Stage | null = null; export const theStage = () => stage;
export function Poster({ height, wide }: { height: number; wide: boolean }) {
  const box = useRef<HTMLDivElement>(null), gl = useRef<HTMLCanvasElement>(null), a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), front = useRef(0), painted = useRef(''), set = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0), [fonts, setFonts] = useState(false), [ready, setReady] = useState(false);
  const p = place.value, f = forecast.value, i = peek.value ?? f?.nowIndex ?? 0, h = f?.hours[i] ?? null;
  const shift = wide ? 0 : ({ now: 0.055, rain: 0.055, days: 0.215, ahead: 0.215, snow: 0.055 } as const)[tab.value] - (p.scene === 'mountain' && (tab.value === 'days' || tab.value === 'ahead') ? 0.045 : 0), words = tab.value === 'days' || tab.value === 'ahead';
  const theme = useMemo(() => (h ? themeAt(p, h) : themeOf(p.scene, 'day')), [h, p]);
  useEffect(() => { const o = new ResizeObserver(() => setW(box.current!.clientWidth)); o.observe(box.current!); void document.fonts.load('800 100px Truculenta').then(() => setFonts(true)); return () => o.disconnect(); }, []);
  const word = bigWord(f, h), k = fonts && word ? measure(word) : 0, room = height * (0.485 - shift) - (wide ? 70 : words ? 62 : 74), size = k ? Math.min(room / 0.7, (0.915 * (wide ? Math.min(w, height * 0.98) : w) * (words ? (wide ? (p.scene === 'mountain' ? 0.84 : p.scene === 'city' ? 0.74 : 1) : ROOM[p.scene] ?? 1) : 1)) / k) : 0;
  // A short word floats up until only its feet are behind the landscape.
  const lift = Math.max(0, Math.min(room - size * 0.7, height * 0.115 + (shift > 0.1 ? height * 0.02 : 0)));
  const ring = tab.value === 'now' && size ? { x: w / 2 + (k * size) / 2 - 0.136 * size, y: height * 0.485 - lift - 0.6 * size, r: 0.104 * size } : null, orb = h && w ? clear(orbAt(p, h, w, height, wide), ring, tab.value === 'rain') : null;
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
  useEffect(() => { if (ready && w && h) stage!.show(p.scene, theme, airAt(p, h, p.ski ? (slopes.peek()?.pack ?? pack.value?.packs) : null)); }, [ready, w > 0, p, h, theme]);
  useSignalEffect(() => { if (ready && still.value) stage?.play(false); });

  // Lean with the pointer; swipe across to the next place.
  useEffect(() => {
    const el = box.current!; let x0 = 0, y0 = 0, down = false; const mv = (e: PointerEvent) => stage?.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const pd = (e: PointerEvent) => { x0 = e.clientX; y0 = e.clientY; down = e.pointerType !== 'mouse'; }, pu = (e: PointerEvent) => { if (!down) return; down = false; const dx = e.clientX - x0; if (Math.abs(dx) > 56 && Math.abs(dx) > 1.7 * Math.abs(e.clientY - y0) ) { const l = places.value, k = l.findIndex((q) => q.id === placeId.value); placeId.value = l[(k + (dx < 0 ? 1 : -1) + l.length) % l.length].id; } };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); return () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); };
  }, []);
  // Out of sight, out of work.
  useEffect(() => { if (!ready) return; const o = new IntersectionObserver(([e]) => stage?.play(e.isIntersecting && !still.value)); o.observe(box.current!); const v = () => stage?.play(!document.hidden && !still.value); document.addEventListener('visibilitychange', v); return () => { o.disconnect(); document.removeEventListener('visibilitychange', v); }; }, [ready]);

  return (
    <div class="poster" ref={box} style={{ height: wide ? '100%' : `${Math.round(height * (0.68 - shift))}px` }} aria-hidden>
      <div class="set" ref={set} style={{ height: `${height}px`, transform: `translateY(${-shift * height}px)` }}>
        <canvas class="sky" ref={a} /><canvas class="sky" ref={b} />
        {orb && <svg class="orb" viewBox="0 0 100 100" style={{ width: `${orb.r * 2}px`, transform: `translate(${orb.x - orb.r}px, ${orb.y - orb.r}px)` }}>{orb.moon ? <><circle cx={50} cy={50} r={50} fill={theme.sky[1]} opacity={0.55} /><path d={moonPath(orb.moon.lit, orb.moon.age)} fill={theme.disc} /></> : <circle cx={50} cy={50} r={50} fill={theme.disc} />}</svg>}
        <div class="big" key={p.id + tab.value} style={{ fontSize: `${size}px`, textAlign: words && !wide ? 'left' : 'center', paddingLeft: words && !wide ? (p.scene === 'city' ? '14%' : '18px') : 0, bottom: `${height * 0.515 - size * 0.112 + lift}px`, color: theme.num, visibility: size ? 'visible' : 'hidden', opacity: tab.value === 'now' || tab.value === 'rain' || tab.value === 'snow' ? 1 : 0.94 }}>{word}</div>
        <canvas class="stage" ref={gl} style={{ height: `${wide ? 100 : 69}%` }} />
      </div>
    </div>
  );
}
