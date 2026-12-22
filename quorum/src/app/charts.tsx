import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Day, Forecast, Hour } from '../engine/fuse';
import { hourWords } from '../engine/brief';
import { cap, clock, deg, hourOf, pct, tick, tr, weekday } from '../engine/words';
import { peek } from './store';
import { cls } from './shared';
import { SkyIcon } from './icons';

/** Monotone curve through points: smooth, and never dips below a real value to look pretty. */
export function curve(p: [number, number][]): string {
  if (p.length < 2) return ''; const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return `M${p[0].map((x) => x.toFixed(1))}` + p.slice(1).map((q, i) => { const h = (q[0] - p[i][0]) / 3; return `C${[p[i][0] + h, p[i][1] + m[i] * h, q[0] - h, q[1] - m[i + 1] * h, ...q].map((x) => x.toFixed(1))}`; }).join('');
}
/** Drops, rain, heavy: three depths of one blue. */
export const depth = (mm: number, p: number) => { const x = mm / Math.max(0.2, p); return x < 0.5 ? 1 : x < 3 ? 2 : 3; };

const COL = 60;
/** Hours on a ribbon. Pulling it moves the clock, and the landscape above moves with it. */
export function HourRibbon({ f }: { f: Forecast }) {
  const el = useRef<HTMLDivElement>(null), n = Math.min(60, f.hours.length - f.nowIndex), hs = f.hours.slice(f.nowIndex, f.nowIndex + n), T = hs.map((h) => h.t), a = Math.min(...T), b = Math.max(...T), y = (t: number) => 108 - ((t - a) / Math.max(4, b - a)) * 30, u = f.where.utc, at = peek.value == null ? 0 : peek.value - f.nowIndex, mine = useRef(0);
  useEffect(() => { const s = el.current!; let raf = 0; const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const i = Math.max(0, Math.min(n - 1, Math.round(s.scrollLeft / COL))); mine.current = performance.now(); peek.value = i === 0 ? null : f.nowIndex + i; }); }; s.addEventListener('scroll', on, { passive: true }); return () => { s.removeEventListener('scroll', on); cancelAnimationFrame(raf); }; }, [f, n]);
  useEffect(() => { if (peek.value == null && el.current && el.current.scrollLeft > COL / 2 && performance.now() - mine.current > 200) el.current.scrollTo({ left: 0, behavior: 'smooth' }); }, [peek.value]);
  const go = (i: number) => el.current!.scrollTo({ left: i * COL, behavior: 'smooth' });
  return (
    <div class="ribbon" role="group" aria-label={tr('Hour by hour', 'Hora por hora')}>
      <div class="ribbon-mark" aria-hidden />
      <div class="ribbon-scroll" ref={el} tabIndex={0} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); go(Math.max(0, Math.min(n - 1, at + k))); } }}>
        <div class="ribbon-in" style={{ width: `calc(${n * COL}px + 100% - ${COL}px)` }}>
          <svg class="ribbon-line" width={n * COL} height={150} aria-hidden><path d={curve(hs.map((h, i) => [i * COL + COL / 2 - 8, y(h.t)]))} fill="none" stroke="var(--accent)" stroke-width={3} stroke-linecap="round" /></svg>
          {hs.map((h, i) => (
            <button key={h.at} type="button" tabIndex={-1} class={cls('hr', i === at && 'on')} style={{ left: `${i * COL}px` }} onClick={() => go(i)} aria-label={`${i ? clock(h.at, u) : tr('Now', 'Ahora')}, ${deg(h.t)}, ${hourWords(h)}, ${Math.round(h.p * 100)}% ${tr('chance of rain', 'de probabilidad de lluvia')}`}>
              <b class={cls(h.lh === 0 && 'day')}>{i === 0 ? tr('Now', 'Ahora') : h.lh === 0 ? cap(weekday(new Date((h.at + u) * 1000).toISOString(), true)) : tick(hourOf(h.at, u))}</b>
              <SkyIcon sky={h.sky} night={h.alt < -1} size={32} />
              <span class="t" style={{ top: `${y(h.t) + 7}px` }}>{deg(h.t)}</span>
              <i class={`rb d${depth(h.mm, h.p)}`} style={{ height: `${h.p < 0.04 ? 0 : Math.max(3, h.p * 46)}px` }} />
              {h.p >= 0.15 && <small style={{ bottom: `${h.p * 46 + 3}px` }}>{pct(h.p)}%</small>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function useWidth<T extends HTMLElement>(): [preact.RefObject<T | null>, number] {
  const r = useRef<T>(null), [w, set] = useState(0); useLayoutEffect(() => { const o = new ResizeObserver(() => set(r.current?.clientWidth ?? 0)); o.observe(r.current!); set(r.current!.clientWidth); return () => o.disconnect(); }, []); return [r, w];
}

/** Chance of rain hour by hour: one day, or for today the next 24 hours. Height is the chance, depth of blue is how hard. */
export function RainHours({ f, d }: { f: Forecast; d: Day }) {
  const live = d === f.days[0], from = live ? f.nowIndex : d.hours[0], hs = f.hours.slice(from, from + 24), n = hs.length, [pick, set] = useState<number | null>(null), u = f.where.utc, i = Math.min(n - 1, pick ?? hs.reduce((m, h, j) => (h.p > hs[m].p ? j : m), 0)), h = hs[i];
  useEffect(() => set(null), [d.date]);
  const move = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)))); }, day = (h: Hour) => cap(weekday(new Date((h.at + u) * 1000).toISOString(), true));
  const marks = live ? hs.flatMap((h, j) => (h.lh % 6 === 0 && j < n - 1 ? [{ j, s: h.lh ? tick(h.lh) : day(h), day: !h.lh }] : [])) : [0, 6, 12, 18, 24].map((j) => ({ j, s: tick(j), day: false }));
  return (
    <figure class="rh">
      <figcaption><b>{live && h.lh < hs[0].lh ? `${day(h)} ` : ''}{clock(h.at, u)}</b> {h.p < 0.05 ? tr('dry', 'seco') : <>{tr(`${pct(h.p)}% chance`, `${pct(h.p)}%`)}, {[tr('a few drops', 'unas gotas'), tr('rain', 'lluvia'), tr('heavy rain', 'lluvia fuerte')][depth(h.mm, h.p) - 1]}</>}</figcaption>
      <div class="bars" style={{ height: '132px' }} role="slider" tabIndex={0} aria-label={tr('Hour', 'Hora')} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${clock(h.at, u)}, ${Math.round(h.p * 100)}% ${tr('chance of rain', 'de probabilidad de lluvia')}`} onPointerDown={move} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && move(e)} onPointerLeave={(e) => e.pointerType === 'mouse' && set(null)} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); set(Math.max(0, Math.min(n - 1, i + k))); } }}>
        {[0.5, 1].map((q) => <span class="grid" key={q} style={{ bottom: `${q * 100}%` }}><em>{q * 100}%</em></span>)}{marks.map((m) => m.day && <span key={m.j} class="eve" style={{ left: `${(m.j / n) * 100}%` }} />)}
        {hs.map((x, j) => <i key={x.at} class={cls(`d${depth(x.mm, x.p)}`, j === i && 'on')} style={{ height: `${Math.max(x.p < 0.03 ? 1.2 : 3, x.p * 100)}%` }} />)}
      </div>
      <div class={cls('axis', live && 'loose')}>{marks.map((m) => <span key={m.j} class={cls(m.day && 'day')} style={{ left: `${(m.j / n) * 100}%` }}>{m.s}</span>)}</div>
    </figure>
  );
}
export const DepthKey = () => <p class="key"><i class="d1" /> {tr('a few drops', 'unas gotas')} <i class="d2" /> {tr('rain', 'lluvia')} <i class="d3" /> {tr('heavy', 'fuerte')}</p>;

/** Where a day's rain lands between a few drops and a lot, in the same three blues as the hours. */
const at = (mm: number) => (mm <= 1 ? mm * 0.24 : Math.min(1, 0.24 + (0.76 * Math.log10(mm)) / Math.log10(80))) * 100;
export function Gauge({ mm }: { mm: [number, number] }) {
  const l = Math.min(94, at(mm[0])), r = Math.max(l + 6, at(mm[1])), zones = [[0, 1, tr('a few drops', 'unas gotas')], [1, 10, tr('rain', 'lluvia')], [10, 80, tr('a lot', 'mucha')]] as [number, number, string][], blues = zones.map(([a, b], i) => <i key={i} class={`d${i + 1}`} style={{ width: `${at(b) - at(a)}%` }} />);
  return <div class="gauge" aria-hidden><div class="tr"><div class="dim">{blues}</div><div class="lit" style={{ clipPath: `inset(0 ${100 - r}% 0 ${l}%)` }}>{blues}</div><b style={{ left: `${l}%`, width: `${r - l}%` }} /></div><p>{zones.map(([a, b, n]) => <span key={n} style={{ width: `${at(b) - at(a)}%` }}>{n}</span>)}</p></div>;
}
/** Seven dots for a week, or one per day of a trip. Filled is wet. */
export function WetDays({ n, wet }: { n: number; wet: number }) { return <span class="wetdays" role="img" aria-label={tr(`${Math.round(wet)} wet days out of ${n}`, `${Math.round(wet)} días de lluvia de ${n}`)}>{Array.from({ length: n }, (_, i) => { const k = Math.max(0, Math.min(1, wet - i)); return <i key={i} style={{ '--k': k > 0.85 ? 1 : k < 0.15 ? 0 : k }} />; })}</span>; }

export function DayCurve({ f, d }: { f: Forecast; d: Day }) {
  const [ref, W] = useWidth<HTMLDivElement>(), hs = f.hours.slice(d.hours[0], Math.min(f.hours.length, d.hours[1] + 1)), T = hs.map((h) => h.t), a = Math.min(...T), b = Math.max(...T), X = (i: number) => 14 + (i / 24) * (W - 28), Y = (t: number) => 62 - ((t - a) / Math.max(3, b - a)) * 34, hi = T.indexOf(b), lo = T.indexOf(a);
  return <div class="dc" ref={ref}><svg width={W} height={158} aria-hidden>{hs.slice(0, 24).map((h, i) => h.p >= 0.04 && <rect key={i} class={`d${depth(h.mm, h.p)}`} x={X(i) + 1} width={Math.max(2, (W - 28) / 24 - 2)} y={136 - h.p * 46} height={Math.max(1.5, h.p * 46)} rx={1.5} />)}<path d={curve(hs.map((h, i) => [X(i), Y(h.t)]))} fill="none" stroke="var(--accent)" stroke-width={3} stroke-linecap="round" />{[[hi, -10], [lo, 19]].map(([i, dy]) => <g key={dy}><circle cx={X(i)} cy={Y(T[i])} r={4.2} fill="var(--accent)" /><text class="tt" x={Math.max(16, Math.min(W - 16, X(i)))} y={Y(T[i]) + dy} text-anchor="middle">{deg(T[i])}</text></g>)}{[0, 6, 12, 18, 24].map((i) => <text key={i} x={X(i)} y={154} text-anchor={i === 0 ? 'start' : i === 24 ? 'end' : 'middle'}>{tick(i)}</text>)}</svg></div>;
}
