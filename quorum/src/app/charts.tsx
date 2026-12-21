import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Ballot, Day, Forecast, Hour } from '../engine/fuse';
import { hourWords } from '../engine/brief';
import { amount, cap, clock, deg, hourOf, pct, prefs, rain, rainTick, rainUnit, tick, tr, weekday } from '../engine/words';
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
  const live = d === f.days[0], from = live ? f.nowIndex : d.hours[0], hs = f.hours.slice(from, from + 24), n = hs.length, [pick, set] = useState<number | null>(null), u = f.where.utc, i = Math.min(n - 1, pick ?? hs.reduce((m, h, j) => (h.p > hs[m].p ? j : m), 0)), h = hs[i], mm = h.mm / Math.max(0.3, h.p);
  useEffect(() => set(null), [d.date]);
  const move = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)))); }, day = (h: Hour) => cap(weekday(new Date((h.at + u) * 1000).toISOString(), true));
  const marks = live ? hs.flatMap((h, j) => (h.lh % 6 === 0 && j < n - 1 ? [{ j, s: h.lh ? tick(h.lh) : day(h), day: !h.lh }] : [])) : [0, 6, 12, 18, 24].map((j) => ({ j, s: tick(j), day: false }));
  return (
    <figure class="rh">
      <figcaption><b>{live && h.lh < hs[0].lh ? `${day(h)} ` : ''}{clock(h.at, u)}</b> {h.p < 0.05 ? tr('dry', 'seco') : <>{tr(`${pct(h.p)}% chance`, `${pct(h.p)}%`)}, {mm < 0.5 ? tr('a few drops', 'unas gotas') : tr(`about ${rain(Math.max(1, mm))} an hour if it rains`, `unos ${rain(Math.max(1, mm))} por hora si llueve`)}</>}</figcaption>
      <div class="bars" style={{ height: '132px' }} role="slider" tabIndex={0} aria-label={tr('Hour', 'Hora')} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${clock(h.at, u)}, ${Math.round(h.p * 100)}% ${tr('chance of rain', 'de probabilidad de lluvia')}`} onPointerDown={move} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && move(e)} onPointerLeave={(e) => e.pointerType === 'mouse' && set(null)} onKeyDown={(e) => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { e.preventDefault(); set(Math.max(0, Math.min(n - 1, i + k))); } }}>
        {[0.5, 1].map((q) => <span class="grid" key={q} style={{ bottom: `${q * 100}%` }}><em>{q * 100}%</em></span>)}{marks.map((m) => m.day && <span key={m.j} class="eve" style={{ left: `${(m.j / n) * 100}%` }} />)}
        {hs.map((x, j) => <i key={x.at} class={cls(`d${depth(x.mm, x.p)}`, j === i && 'on')} style={{ height: `${Math.max(x.p < 0.03 ? 1.2 : 3, x.p * 100)}%` }} />)}
      </div>
      <div class={cls('axis', live && 'loose')}>{marks.map((m) => <span key={m.j} class={cls(m.day && 'day')} style={{ left: `${(m.j / n) * 100}%` }}>{m.s}</span>)}</div>
    </figure>
  );
}
/** The day's odds at three amounts, longest first. */
export function Odds({ d, share }: { d: Day; share: number }) {
  const rows = [[tr('Any drop', 'Alguna gota'), d.p * share, 1], [tr(`Over ${rain(1)}`, `Más de ${rain(1)}`), d.p1 * share, 2], [tr(`Over ${rain(10)}`, `Más de ${rain(10)}`), Math.min(d.p10, d.p1) * share, 3]] as const;
  return <dl class="howlikely">{rows.map(([k, p, c]) => <div key={c}><dt>{k}</dt><dd><span><i class={`d${c}`} style={{ width: `${Math.max(1, p * 100)}%` }} /></span><b>{p < 0.03 ? '<5' : pct(p)}%</b></dd></div>)}</dl>;
}
export const DepthKey = () => <p class="key"><i class="d1" /> {tr('a few drops', 'unas gotas')} <i class="d2" /> {tr('rain', 'lluvia')} <i class="d3" /> {tr('heavy', 'fuerte')}</p>;

const lg = (mm: number) => Math.log(1 + Math.min(mm, 110) / 1.4) / Math.log(1 + 110 / 1.4);
/** Every source, placed at the amount it forecasts. Dot area is its share of the vote. The dry ones share a corner of their own. */
export function VoteScale({ d }: { d: Day }) {
  const [ref, W] = useWidth<HTMLDivElement>(), [pick, set] = useState<string | null>(null), R = 14, rad = (b: Ballot) => 4 + Math.sqrt(b.w) * 24, isDry = (b: Ballot) => b.mm < 0.15, dryBs = d.ballots.filter(isDry), wetBs = d.ballots.filter((b) => !isDry(b)), n = d.ballots.length;
  // Sources that say "dry" are packed into a block whose width grows with how many there are.
  const dryW = !dryBs.length ? 0 : !wetBs.length ? W : Math.min(W * 0.55, 34 + Math.max(0, dryBs.length - 3) * 13), L = dryW ? dryW + 16 : 6, x = (mm: number) => L + 10 + lg(Math.max(0.15, mm)) * (W - L - 10 - R), placed: { b: Ballot; x: number; y: number; r: number }[] = [];
  if (W) {
    let cx = 0, base = 0, row = 0; for (const b of [...dryBs].sort((p, q) => q.w - p.w)) { const r = rad(b); if (cx && cx + r * 2 > dryW) { base += row + 3; cx = 0; row = 0; } placed.push({ b, x: cx + r, y: base + r, r }); cx += r * 2 + 3; row = Math.max(row, r * 2); }
    const k = placed.length; for (const b of [...wetBs].sort((p, q) => q.w - p.w)) { const r = rad(b), X = Math.max(L + r, x(b.mm)); let y = r; for (let j = 0; j < 60; j++) { const hit = placed.slice(k).find((q) => Math.hypot(q.x - X, q.y - y) < q.r + r + 1.6); if (!hit) break; y = hit.y + Math.sqrt(Math.max(0, (hit.r + r + 1.8) ** 2 - (hit.x - X) ** 2)); } placed.push({ b, x: X, y, r }); }
  }
  const top = Math.max(wetBs.length ? 70 : 24, ...placed.map((q) => q.y + q.r)) + 8, inches = prefs().rain === 'in', marks = inches ? [0.1, 0.25, 0.5, 1, 2, 4].map((v) => [v, v * 25.4]) : [1, 5, 10, 20, 40, 100].map((v) => [v, v]);
  /** The dots are packed tight, so a finger picks whichever is nearest. The keyboard picks the one in focus. */
  const near = (e: MouseEvent, id: string) => { if (!e.detail) return id; const o = ref.current!.getBoundingClientRect(), X = e.clientX - o.left, Y = e.clientY - o.top; return placed.reduce((a, b) => (Math.hypot(b.x - X, top - b.y - Y) - b.r < Math.hypot(a.x - X, top - a.y - Y) - a.r ? b : a)).b.id; };
  const sel = d.ballots.find((b) => b.id === pick), s = sel && source(sel.id), wet = d.p >= 0.12 && wetBs.length > 0, big = tr('Bigger dots have been right more often here, so they count for more.', 'Los puntos más grandes acertaron más seguido acá, así que pesan más.'), share = (b: Ballot) => Math.max(1, Math.round(b.w * 100));
  return (
    <div class="votes" ref={ref}>
      <svg width={W} height={top + (wetBs.length ? 34 : 30)} role="img" aria-label={tr(`Amounts forecast by ${n} sources`, `Cantidades que pronostican ${n} fuentes`)}>
        {wet && <rect class="band" x={x(Math.max(0.2, d.mm0))} width={Math.max(6, x(Math.max(0.6, d.mm1)) - x(Math.max(0.2, d.mm0)))} y={0} height={top + 6} />}
        {dryW > 0 && <><line x1={0} x2={dryW} y1={top + 6} y2={top + 6} class="base" /><text x={0} y={top + 26}>{tr('dry', 'seco')}</text></>}
        {wetBs.length > 0 && <><line x1={L} x2={W} y1={top + 6} y2={top + 6} class="base" />{marks.filter(([, mm], i) => i === marks.length - 1 || (x(mm) > L + 16 && x(mm) < W - 62)).reduce<number[][]>((l, m, i, all) => (i === all.length - 1 || !l.length || x(m[1]) - x(l.at(-1)![1]) > (inches ? 34 : 26) ? [...l, m] : l), []).map(([v, mm], i, l) => <g key={v}><line x1={x(mm)} x2={x(mm)} y1={top + 6} y2={top + 11} class="base" /><text x={i === l.length - 1 ? W : x(mm)} y={top + 26} text-anchor={i === l.length - 1 ? 'end' : 'middle'}>{rainTick(v)}{i === l.length - 1 ? ` ${rainUnit()}` : ''}</text></g>)}</>}
        {placed.map((q) => <circle key={q.b.id} class={cls(isDry(q.b) ? 'dry' : 'wet', pick === q.b.id && 'on')} cx={q.x} cy={top - q.y} r={q.r} />)}
      </svg>
      <div class="hits">{placed.map((q) => <button key={q.b.id} type="button" aria-label={`${q.b.name}, ${amt(q.b.mm)}, ${share(q.b)}% ${tr('of the vote', 'del voto')}`} aria-pressed={pick === q.b.id} onClick={(e) => { const id = near(e, q.b.id); set(pick === id && !matchMedia('(hover: hover)').matches ? null : id); }} onPointerEnter={(e) => e.pointerType === 'mouse' && set(q.b.id)} style={{ left: `${q.x - Math.max(q.r, 13)}px`, top: `${top - q.y - Math.max(q.r, 13)}px`, width: `${Math.max(q.r, 13) * 2}px`, height: `${Math.max(q.r, 13) * 2}px` }} />)}</div>
      <p class="say" aria-live="polite">{sel ? <><b>{sel.name}</b> ({s && tr(s.who, s.es[0])}) {tr(`says ${amt(sel.mm)}. It carries ${share(sel)}% of the vote.`, `dice ${amt(sel.mm)}. Lleva el ${share(sel)}% del voto.`)}</> : wet ? `${tr(`Shaded: the likely range, ${amount(d.mm0, d.mm1)}.`, `Sombreado: el rango probable, ${amount(d.mm0, d.mm1)}.`)} ${big}` : big}</p>
    </div>
  );
}
export const amt = (mm: number) => (mm < 0.15 ? tr('dry', 'seco') : mm < 1 ? `<${rain(1)}` : rain(mm));

/** One dot per source: filled if it has rain. */
export function Tally({ d }: { d: Day }) { return <span class="tally" aria-hidden>{d.ballots.map((b) => <i key={b.id} class={b.says >= 0.5 ? 'wet' : 'dry'} style={{ width: `${8 + Math.sqrt(b.w) * 26}px` }} />)}</span>; }
/** Seven dots for a week, or one per day of a trip. Filled is wet. */
export function WetDays({ n, wet }: { n: number; wet: number }) { return <span class="wetdays" role="img" aria-label={tr(`${Math.round(wet)} wet days out of ${n}`, `${Math.round(wet)} días de lluvia de ${n}`)}>{Array.from({ length: n }, (_, i) => { const k = Math.max(0, Math.min(1, wet - i)); return <i key={i} style={{ '--k': k > 0.85 ? 1 : k < 0.15 ? 0 : k }} />; })}</span>; }

export function DayCurve({ f, d }: { f: Forecast; d: Day }) {
  const [ref, W] = useWidth<HTMLDivElement>(), hs = f.hours.slice(d.hours[0], Math.min(f.hours.length, d.hours[1] + 1)), T = hs.map((h) => h.t), a = Math.min(...T), b = Math.max(...T), X = (i: number) => 14 + (i / 24) * (W - 28), Y = (t: number) => 62 - ((t - a) / Math.max(3, b - a)) * 34, hi = T.indexOf(b), lo = T.indexOf(a);
  return <div class="dc" ref={ref}><svg width={W} height={158} aria-hidden>{hs.slice(0, 24).map((h, i) => h.p >= 0.04 && <rect key={i} class={`d${depth(h.mm, h.p)}`} x={X(i) + 1} width={Math.max(2, (W - 28) / 24 - 2)} y={136 - h.p * 46} height={Math.max(1.5, h.p * 46)} rx={1.5} />)}<path d={curve(hs.map((h, i) => [X(i), Y(h.t)]))} fill="none" stroke="var(--accent)" stroke-width={3} stroke-linecap="round" />{[[hi, -10], [lo, 19]].map(([i, dy]) => <g key={dy}><circle cx={X(i)} cy={Y(T[i])} r={4.2} fill="var(--accent)" /><text class="tt" x={Math.max(16, Math.min(W - 16, X(i)))} y={Y(T[i]) + dy} text-anchor="middle">{deg(T[i])}</text></g>)}{[0, 6, 12, 18, 24].map((i) => <text key={i} x={X(i)} y={154} text-anchor={i === 0 ? 'start' : i === 24 ? 'end' : 'middle'}>{tick(i)}</text>)}</svg></div>;
}
