import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Day, Forecast, Hour } from '../engine/fuse';
import { hourWords, hoursLeft } from '../engine/brief';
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

/** The rest of the day in one look. A finger drawn along it moves the clock, and the landscape above moves with it. */
export function HoursLeft({ f }: { f: Forecast }) {
  const [ref, W] = useWidth<HTMLDivElement>(), grab = useRef<{ x: number; on: boolean } | null>(null), { hs } = hoursLeft(f), n = hs.length, u = f.where.utc, at = Math.min(n - 1, peek.value == null ? 0 : Math.max(0, peek.value - f.nowIndex)), h = hs[at];
  const col = W / n, X = (i: number) => (i + 0.5) * col, T = hs.map((x) => x.t), a = Math.min(...T), b = Math.max(...T), Y = (t: number) => 92 - ((t - a) / Math.max(4, b - a)) * 32, step = Math.max(1, Math.ceil(n / Math.min(n, Math.max(1, Math.floor(W / 52))))), slots = hs.map((_, i) => i).filter((i) => i % step === 0), top = hs.reduce((m, x, i) => (x.p > hs[m].p ? i : m), 0), line = curve(hs.map((x, i) => [X(i), Y(x.t)])), wide = Math.max(col, 38), hold = (x: number, half: number) => Math.max(half, Math.min(W - half, x));
  const go = (i: number) => { const k = Math.max(0, Math.min(n - 1, i)); peek.value = k ? f.nowIndex + k : null; }, to = (e: PointerEvent) => go(Math.floor((e.clientX - ref.current!.getBoundingClientRect().left) / col));
  // A finger on its way down the page must not move the clock, so nothing happens until it goes sideways or lifts.
  const move = (e: PointerEvent) => { const g = grab.current; if (!g || (!g.on && Math.abs(e.clientX - g.x) < 5)) return; g.on = true; to(e); }, up = (e: PointerEvent) => { if (grab.current && !grab.current.on) to(e); grab.current = null; };
  const say = `${at ? clock(h.at, u) : tr('Now', 'Ahora')}, ${deg(h.t)}, ${hourWords(h)}, ${h.p < 0.05 ? tr('no rain', 'sin lluvia') : tr(`${pct(h.p)}% chance of rain`, `${pct(h.p)}% de probabilidad de lluvia`)}`;
  return (
    <div class="hl">
      <p class="read" aria-hidden><b>{at ? clock(h.at, u) : tr('Now', 'Ahora')}</b><span>{deg(h.t)}, {hourWords(h).toLowerCase()}</span><em class={cls(h.p < 0.05 && 'no')}>{h.p < 0.05 ? tr('no rain', 'sin lluvia') : tr(`${pct(h.p)}% rain`, `${pct(h.p)}% lluvia`)}</em></p>
      <div class="hl-in" ref={ref} role="slider" tabIndex={0} aria-label={tr('Hour', 'Hora')} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at} aria-valuetext={say} onPointerDown={(e) => { grab.current = { x: e.clientX, on: false }; if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (grab.current = null)}
        onKeyDown={(e) => { const k = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: n - 1 }[e.key]; if (k != null) { e.preventDefault(); go(k); } }}>
        {W > 0 && <><i class="glide" style={{ width: `${wide}px`, transform: `translateX(${hold(X(at), wide / 2) - wide / 2}px)` }} />
          {slots.map((i, k) => <span key={hs[i].at} class="slot" style={{ transform: `translateX(${hold(X(i), 21) - 26}px)`, '--i': k }}><b class={cls(hs[i].lh === 0 && 'day')}>{i ? tick(hourOf(hs[i].at, u)) : tr('Now', 'Ahora')}</b></span>)}
          <svg width={W} height={104} aria-hidden style={{ top: '26px' }}><path class="draw" pathLength={1} d={line} /><circle cx={X(at)} cy={Y(h.t)} r={5.5} /></svg>
          {slots.map((i, k) => <span key={hs[i].at} class="deg" style={{ transform: `translate(${hold(X(i), 18) - 26}px, ${Y(hs[i].t) - 1}px)`, '--i': k }}>{deg(hs[i].t)}</span>)}
          <div class="drops">{hs.map((x, i) => <i key={x.at} class={`d${depth(x.mm, x.p)}`} style={{ height: `${x.p < 0.04 ? 0 : Math.max(5, x.p * 100)}%`, '--i': i }} />)}{hs[top].p >= 0.12 && <em style={{ left: `${hold(X(top), 18)}px`, bottom: `calc(${hs[top].p * 100}% + 4px)` }}>{pct(hs[top].p)}%</em>}</div>
          <div class="skies">{slots.map((i, k) => <span key={hs[i].at} style={{ transform: `translateX(${hold(X(i), 15) - 15}px)`, '--i': k }}><SkyIcon sky={hs[i].sky} night={hs[i].alt < -1} maybe={i > 0 && hs[i].p >= 0.275} size={30} /></span>)}</div></>}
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
