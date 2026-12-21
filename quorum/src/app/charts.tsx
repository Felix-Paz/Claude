import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Ballot, Day, Forecast, Hour } from '../engine/fuse';
import { amount, clock, deg, hourWords, pct, weekday } from '../engine/brief';
import { source } from '../data/sources';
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

const COL = 60, PAD = 22;
/** Hours on a ribbon. Pulling it moves the clock, and the landscape above moves with it. */
export function HourRibbon({ f }: { f: Forecast }) {
  const el = useRef<HTMLDivElement>(null), n = Math.min(60, f.hours.length - f.nowIndex), hs = f.hours.slice(f.nowIndex, f.nowIndex + n), T = hs.map((h) => h.t), a = Math.min(...T), b = Math.max(...T), y = (t: number) => 108 - ((t - a) / Math.max(4, b - a)) * 30, u = f.where.utc, at = peek.value == null ? 0 : peek.value - f.nowIndex, mine = useRef(0);
  useEffect(() => { const s = el.current!; let raf = 0; const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const i = Math.max(0, Math.min(n - 1, Math.round(s.scrollLeft / COL))); mine.current = performance.now(); peek.value = i === 0 ? null : f.nowIndex + i; }); }; s.addEventListener('scroll', on, { passive: true }); return () => { s.removeEventListener('scroll', on); cancelAnimationFrame(raf); }; }, [f, n]);
  useEffect(() => { if (peek.value == null && el.current && el.current.scrollLeft > COL / 2 && performance.now() - mine.current > 200) el.current.scrollTo({ left: 0, behavior: 'smooth' }); }, [peek.value]);
  const go = (i: number) => el.current!.scrollTo({ left: i * COL, behavior: 'smooth' });
  return (
    <div class="ribbon" role="group" aria-label="Hour by hour">
      <div class="ribbon-mark" aria-hidden />
      <div class="ribbon-scroll" ref={el} tabIndex={0} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); go(Math.max(0, Math.min(n - 1, at + k))); } }}>
        <div class="ribbon-in" style={{ width: `calc(${n * COL}px + 100% - ${COL}px)` }}>
          <svg class="ribbon-line" width={n * COL} height={150} aria-hidden><path d={curve(hs.map((h, i) => [i * COL + COL / 2 - 8, y(h.t)]))} fill="none" stroke="var(--accent)" stroke-width={3} stroke-linecap="round" /></svg>
          {hs.map((h, i) => (
            <button key={h.at} type="button" tabIndex={-1} class={cls('hr', i === at && 'on')} style={{ left: `${i * COL}px` }} onClick={() => go(i)} aria-label={`${i ? clock(h.at, u) : 'Now'}, ${deg(h.t)}, ${hourWords(h)}, ${Math.round(h.p * 100)}% chance of rain`}>
              <b class={cls(h.lh === 0 && 'day')}>{i === 0 ? 'Now' : h.lh === 0 ? weekday(new Date((h.at + u) * 1000).toISOString().slice(0, 10), true) : clock(h.at, u).slice(0, 2)}</b>
              <SkyIcon sky={h.sky} night={h.alt < -1} size={32} />
              <span class="t" style={{ top: `${y(h.t) + 7}px` }}>{deg(h.t)}</span>
              <i class={`rb d${depth(h.mm, h.p)}`} style={{ height: `${h.p < 0.04 ? 0 : Math.max(3, h.p * 34)}px` }} />
              {h.p >= 0.15 && <small style={{ bottom: `${h.p * 34 + 3}px` }}>{pct(h.p)}</small>}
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

/** Chance of rain through one day. Height is the chance, depth of blue is how hard. */
export function RainHours({ f, d, short }: { f: Forecast; d: Day; short?: boolean }) {
  const hs = f.hours.slice(...d.hours), [pick, set] = useState<number | null>(null), u = f.where.utc, H = short ? 74 : 132, past = (h: Hour) => h.at + 3600 <= f.now, top = hs.reduce((m, h, i) => (!past(h) && h.p > hs[m].p ? i : m), Math.max(0, hs.findIndex((h) => !past(h)))), i = pick ?? top, h = hs[i];
  useEffect(() => set(null), [d.date]);
  const move = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(23, Math.floor(((e.clientX - r.left) / r.width) * 24)))); };
  return (
    <figure class="rh">
      <figcaption>{h.p < 0.05 ? <><b>{clock(h.at, u)}</b> dry</> : <><b>{clock(h.at, u)}</b> {pct(h.p)}% chance, {h.mm / Math.max(0.3, h.p) < 0.5 ? 'a few drops' : `about ${Math.max(1, Math.round(h.mm / Math.max(0.3, h.p)))} mm an hour if it rains`}</>}</figcaption>
      <div class="bars" style={{ height: `${H}px` }} role="slider" tabIndex={0} aria-label="Hour" aria-valuemin={0} aria-valuemax={23} aria-valuenow={i} aria-valuetext={`${clock(h.at, u)}, ${Math.round(h.p * 100)}% chance of rain`} onPointerDown={move} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && move(e)} onPointerLeave={(e) => e.pointerType === 'mouse' && set(null)} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); set(Math.max(0, Math.min(23, i + k))); } }}>
        {!short && [0.5, 1].map((q) => <span class="grid" key={q} style={{ bottom: `${q * 100}%` }}>{q === 1 && <em>100%</em>}</span>)}
        {hs.map((x, j) => <i key={x.at} class={cls(`d${depth(x.mm, x.p)}`, past(x) && 'past', j === i && 'on')} style={{ height: `${Math.max(x.p < 0.03 ? 1.2 : 3, x.p * 100)}%` }} />)}
      </div>
      <div class="axis">{[0, 6, 12, 18, 24].map((x) => <span key={x} style={{ left: `${(x / 24) * 100}%` }}>{String(x % 24).padStart(2, '0')}</span>)}</div>
    </figure>
  );
}
export const DepthKey = () => <p class="key"><i class="d1" /> a few drops <i class="d2" /> rain <i class="d3" /> heavy</p>;

const lg = (mm: number) => Math.log(1 + Math.min(mm, 110) / 1.4) / Math.log(1 + 110 / 1.4);
/** Every source, placed at the amount it forecasts. Dot area is its share of the vote. */
export function VoteScale({ d }: { d: Day }) {
  const [ref, W] = useWidth<HTMLDivElement>(), [pick, set] = useState<string | null>(null), L = 40, R = 14, x = (mm: number) => (mm < 0.15 ? 18 : L + lg(mm) * (W - L - R)), rad = (b: Ballot) => 4 + Math.sqrt(b.w) * 24, placed: { b: Ballot; x: number; y: number; r: number }[] = [];
  if (W) for (const b of [...d.ballots].sort((p, q) => q.w - p.w)) { const r = rad(b), X = x(b.mm); let y = r; for (let k = 0; k < 60; k++) { const hit = placed.find((q) => Math.hypot(q.x - X, q.y - y) < q.r + r + 1.6); if (!hit) break; y = hit.y + Math.sqrt(Math.max(0, (hit.r + r + 1.8) ** 2 - (hit.x - X) ** 2)); } placed.push({ b, x: X, y, r }); }
  const top = Math.max(70, ...placed.map((q) => q.y + q.r)) + 8;
  /** The dots are packed tight, so a finger picks whichever is nearest. The keyboard picks the one in focus. */
  const near = (e: MouseEvent, id: string) => { if (!e.detail) return id; const o = ref.current!.getBoundingClientRect(), X = e.clientX - o.left, Y = e.clientY - o.top; return placed.reduce((a, b) => (Math.hypot(b.x - X, top - b.y - Y) - b.r < Math.hypot(a.x - X, top - a.y - Y) - a.r ? b : a)).b.id; };
  const sel = d.ballots.find((b) => b.id === pick), s = sel && source(sel.id), wet = d.p >= 0.12;
  return (
    <div class="votes" ref={ref}>
      <svg width={W} height={top + 48} role="img" aria-label={`Amounts forecast by ${d.ballots.length} sources`}>
        {wet && <rect class="band" x={x(Math.max(0.2, d.mm0))} width={Math.max(6, x(Math.max(0.6, d.mm1)) - x(Math.max(0.2, d.mm0)))} y={0} height={top + 6} />}
        <line x1={L - 8} x2={W} y1={top + 6} y2={top + 6} class="base" /><line x1={0} x2={34} y1={top + 6} y2={top + 6} class="base" />
        {placed.map((q) => <circle key={q.b.id} class={cls(q.b.mm < 0.15 ? 'dry' : 'wet', pick === q.b.id && 'on')} cx={q.x} cy={top - q.y} r={q.r} />)}
        <text x={18} y={top + 26} text-anchor="middle">dry</text>{[1, 5, 10, 20, 40, 100].map((m) => <g key={m}><line x1={x(m)} x2={x(m)} y1={top + 6} y2={top + 11} class="base" /><text x={m === 100 ? W : x(m)} y={top + 26} text-anchor={m === 100 ? 'end' : 'middle'}>{m}{m === 100 ? ' mm' : ''}</text></g>)}
      </svg>
      <div class="hits">{placed.map((q) => <button key={q.b.id} type="button" aria-label={`${q.b.name}, ${amt(q.b.mm)}, ${Math.round(q.b.w * 100)}% of the vote`} aria-pressed={pick === q.b.id} onClick={(e) => { const id = near(e, q.b.id); set(pick === id && !matchMedia('(hover: hover)').matches ? null : id); }} onPointerEnter={(e) => e.pointerType === 'mouse' && set(q.b.id)} style={{ left: `${q.x - Math.max(q.r, 13)}px`, top: `${top - q.y - Math.max(q.r, 13)}px`, width: `${Math.max(q.r, 13) * 2}px`, height: `${Math.max(q.r, 13) * 2}px` }} />)}</div>
      <p class="say" aria-live="polite">{sel ? <><b>{sel.name}</b> ({s?.who}) says {amt(sel.mm)}. It carries {Math.max(1, Math.round(sel.w * 100))}% of the vote.</> : wet ? <>Shaded: the likely range, {amount(d.mm0, d.mm1)}. Bigger dots have been right more often here, so they count for more.</> : <>Bigger dots have been right more often here, so they count for more.</>}</p>
    </div>
  );
}
export const amt = (mm: number) => (mm < 0.15 ? 'dry' : mm < 1 ? 'under 1 mm' : `${Math.round(mm)} mm`);

/** One dot per source: filled if it has rain. */
export function Tally({ d }: { d: Day }) { return <span class="tally" aria-hidden>{d.ballots.map((b) => <i key={b.id} class={b.says >= 0.5 ? 'wet' : 'dry'} style={{ width: `${8 + Math.sqrt(b.w) * 26}px` }} />)}</span>; }
/** Seven dots for a week, or one per day of a trip. Filled is wet. */
export function WetDays({ n, wet }: { n: number; wet: number }) { return <span class="wetdays" role="img" aria-label={`${Math.round(wet)} wet days out of ${n}`}>{Array.from({ length: n }, (_, i) => { const k = Math.max(0, Math.min(1, wet - i)); return <i key={i} style={{ '--k': k > 0.85 ? 1 : k < 0.15 ? 0 : k }} />; })}</span>; }

export function DayCurve({ f, d }: { f: Forecast; d: Day }) {
  const [ref, W] = useWidth<HTMLDivElement>(), hs = f.hours.slice(d.hours[0], Math.min(f.hours.length, d.hours[1] + 1)), T = hs.map((h) => h.t), a = Math.min(...T), b = Math.max(...T), X = (i: number) => 14 + (i / 24) * (W - 28), Y = (t: number) => 64 - ((t - a) / Math.max(3, b - a)) * 38, hi = T.indexOf(b), lo = T.indexOf(a);
  return <div class="dc" ref={ref}><svg width={W} height={132} aria-hidden>{hs.slice(0, 24).map((h, i) => h.p >= 0.04 && <rect key={i} class={`d${depth(h.mm, h.p)}`} x={X(i) + 1} width={Math.max(2, (W - 28) / 24 - 2)} y={112 - h.p * 24} height={h.p * 24} rx={1.5} />)}<path d={curve(hs.map((h, i) => [X(i), Y(h.t)]))} fill="none" stroke="var(--accent)" stroke-width={3} stroke-linecap="round" />{[[hi, -10], [lo, 19]].map(([i, dy]) => <g key={dy}><circle cx={X(i)} cy={Y(T[i])} r={4.2} fill="var(--accent)" /><text class="tt" x={Math.max(16, Math.min(W - 16, X(i)))} y={Y(T[i]) + dy} text-anchor="middle">{deg(T[i])}</text></g>)}{[0, 6, 12, 18, 24].map((i) => <text key={i} x={X(i)} y={128} text-anchor={i === 0 ? 'start' : i === 24 ? 'end' : 'middle'}>{String(i % 24).padStart(2, '0')}</text>)}</svg></div>;
}
