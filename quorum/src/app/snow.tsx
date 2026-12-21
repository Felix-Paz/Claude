import { useEffect, useRef, useState } from 'preact/hooks';
import { dateWord, deg, nice, weekday } from '../engine/brief';
import { BANDS, SURFACE, winterWeek, type Band, type Mountain, type Season, type SkiDay } from '../engine/snow';
import { climate, far, forecastFor, inSeason, now, pack, skiPlace, slopes, today, winter } from './store';
import { curve, useWidth } from './charts';
import { cls, dayName, wind } from './shared';
import { Waiting } from './tabs';
import { themeAt } from './Poster';
import { heightAt, paintSlope } from '../scene/slope';

const NAME: Record<Band, string> = { top: 'Top', mid: 'Middle', base: 'Base' };
const cm = (x: number) => (x < 0.5 ? 0 : x < 10 ? Math.round(x) : Math.round(x / 5) * 5);
const cmRange = (a: number, b: number) => { const x = cm(a), y = cm(b); return y < 1 ? 'no new snow' : x < 1 ? `up to ${y} cm` : x === y ? `about ${y} cm` : `${x} to ${y} cm`; };
const seeWord = (km: number) => (km < 0.2 ? 'White-out' : km < 1 ? 'Poor' : km < 4 ? 'Fair' : 'Good');
const holdWord = (h: number) => (h < 0.12 ? 'Lifts should run' : h < 0.4 ? 'Upper lifts may pause' : h < 0.7 ? 'Upper lifts likely shut' : 'Expect closed lifts');

/** The mountain in profile, with what is lying at each height. */
function Profile({ m, z }: { m: Mountain; z: Record<Band, number> }) {
  const [ref, W] = useWidth<HTMLDivElement>(), cv = useRef<HTMLCanvasElement>(null), H = 268, y = (e: number) => H - 62 - ((e - z.base) / (2330 - z.base)) * 190, h = m.now, p = skiPlace.value, f = forecastFor(p)!, d = m.days[0], live = f.hours[f.nowIndex], theme = themeAt(p, live), k = m.pack;
  const cover = k.base.swe >= 70 ? 0 : k.mid.swe >= 70 ? z.mid - 170 : k.top.swe >= 70 ? z.top - 170 : 9999, patch = k.top.swe >= 18 && k.top.swe < 70 ? z.top - 230 : cover - 260;
  useEffect(() => { if (W) paintSlope(cv.current!, W, H, y, theme, cover, patch); }, [W, theme.id, cover, patch]);
  const at: Record<Band, number> = { base: 0.09, mid: 0.435, top: 0.69 }, line = d.line > z.base && d.line < 2330 ? d.line : null;
  return (
    <div class="profile"><div class="face" ref={ref} style={{ height: `${H}px` }}><canvas ref={cv} style={{ width: '100%', height: `${H}px` }} />
      {line && <div class="zero" style={{ top: `${y(line)}px` }}><span>Snow above {line} m</span></div>}
      {BANDS.map((b) => <i key={b} class="mk" style={{ top: `${y(heightAt(at[b]))}px`, left: `${at[b] * 100}%` }} />)}</div>
      <dl>{[...BANDS].reverse().map((b) => <div key={b}><dt>{NAME[b]} <small>{z[b]} m</small></dt><dd>{SURFACE[h.surf[b]].name}</dd><dd class="n">{deg(h.t[b])}</dd><dd class="n">{b === 'top' ? `Wind ${wind(h.wind)}` : b === 'mid' ? (h.see < 1 ? 'In cloud' : 'Clear of cloud') : `Wind ${wind(live.w)}`}</dd></div>)}</dl>
    </div>
  );
}

function SlopeDays({ m, open: season }: { m: Mountain; open: boolean }) {
  const f = forecastFor(skiPlace.value)!, [open, set] = useState<string | null>(null), ds = m.days.slice(0, 10), most = Math.max(10, ...ds.map((d) => d.range.top[1]));
  return (
    <ol class="days slope">{ds.map((d, i) => { const day = f.days[i], on = open === d.date, any = d.range.top[1] >= 0.5; return (
      <li key={d.date} class={cls(on && 'open')}>
        <button type="button" aria-expanded={on} onClick={() => set(on ? null : d.date)}>
          <span class="nm"><b>{dayName(f, day, true)}</b><small>{dateWord(d.date, true)}</small></span>
          <span class="flakes"><i style={{ width: `${(Math.min(most, d.range.top[1]) / most) * 100}%` }} /><b style={{ width: `${(Math.min(most, d.cm.top) / most) * 100}%` }} /></span>
          <span class="cm">{any ? cm(d.cm.top) || '<1' : 0}<small> cm</small></span><span class="lift">{season ? holdWord(d.hold) : `Ridge gusts ${wind(nice(d.gust))}${d.line < 2300 && any ? `, snow above ${Math.max(700, d.line)} m` : ''}`}</span>
        </button>
        {on && <div class="more"><p>{slopeBrief(d, season)}</p><dl class="mini"><div><dt>New snow, top</dt><dd>{cap(cmRange(...d.range.top))}</dd></div><div><dt>Middle</dt><dd>{cap(cmRange(...d.range.mid))}</dd></div><div><dt>Base</dt><dd>{cap(cmRange(...d.range.base))}</dd></div><div><dt>Snow falls above</dt><dd>{d.line < 700 ? 'All heights' : `${d.line} m`}</dd></div><div><dt>Ridge gusts</dt><dd>{wind(nice(d.gust))}</dd></div><div><dt>Visibility</dt><dd>{seeWord(d.see)}</dd></div></dl></div>}
      </li>); })}</ol>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function slopeBrief(d: SkiDay, season = true): string {
  const out: string[] = [], s = d.surf; if (d.range.top[1] >= 1) out.push(`${cap(cmRange(...d.range.top))} at the top${d.range.base[1] >= 1 ? ` and ${cmRange(...d.range.base)} at the base` : d.line > 1030 ? `, rain below ${d.line} m` : ''}.`); else out.push('No new snow.');
  if (s.mid !== 'none' || s.top !== 'none') out.push(s.mid === s.top ? `${SURFACE[s.top].name} from the middle up. ${SURFACE[s.top].say}` : `${SURFACE[s.top].name} up top, ${SURFACE[s.mid].name.toLowerCase()} in the middle.`);
  out.push(d.gust >= 60 ? `Gusts near ${wind(nice(d.gust))} on the ridge.${season ? ` ${holdWord(d.hold)}.` : ''}` : `Light wind on the ridge.`); if (d.see < 1) out.push('Cloud on the upper slopes for much of the day.'); return out.join(' ');
}

/** How deep the pack usually gets, week by week, against the winters that began like this one. */
function SeasonCurve({ s }: { s: Season }) {
  const [ref, W] = useWidth<HTMLDivElement>(), [at, set] = useState<number | null>(null), H = 190, L = 0, R = 0, n = s.curve.normal.length, depth = (swe: number) => swe / 3.6, top = depth(Math.max(...s.curve.high)) * 1.06, X = (i: number) => L + 4 + (i / (n - 1)) * (W - L - R - 8), Y = (v: number) => H - 24 - (depth(v) / top) * (H - 44), pts = (a: number[]) => a.map((v, i) => [X(i), Y(v)] as [number, number]);
  const band = W ? `${curve(pts(s.curve.high))}L${pts(s.curve.low).reverse().map((p) => p.map((x) => x.toFixed(1)).join(' ')).join('L')}Z` : '', months = [['May', 4.3], ['Jun', 8.7], ['Jul', 13], ['Aug', 17.4], ['Sep', 21.9], ['Oct', 26.1]] as [string, number][], i = at ?? Math.round((s.best[0] + s.best[1]) / 2);
  const mv = (e: PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - 4) / (W - 8)) * (n - 1))))); };
  return (
    <figure class="sc"><figcaption><b>{dateWord(winterWeek(s.year, i))}</b> usually {Math.round(depth(s.curve.normal[i]) / 5) * 5} cm deep{s.curve.like.length ? `, ${Math.round(depth(s.curve.like[i]) / 5) * 5} in winters that began like this` : ''}</figcaption>
      <div ref={ref} class="plot" onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && mv(e)} onPointerDown={mv} onPointerLeave={() => set(null)}><svg width={W} height={H} role="img" aria-label="Usual snow depth through the season at mid-mountain">
        <path d={band} fill="var(--wet-soft)" opacity={0.55} /><path d={curve(pts(s.curve.normal))} fill="none" stroke="var(--paper)" stroke-width={2.5} />{s.curve.like.length > 0 && <path d={curve(pts(s.curve.like))} fill="none" stroke="var(--accent)" stroke-width={2.5} />}
        <line x1={X(i)} x2={X(i)} y1={10} y2={H - 24} stroke="var(--quiet)" stroke-width={1} />{[s.curve.normal, s.curve.like].map((c, k) => c.length > 0 && <circle key={k} cx={X(i)} cy={Y(c[i])} r={4.5} fill={k ? 'var(--accent)' : 'var(--paper)'} stroke="var(--ground)" stroke-width={2} />)}
        {months.map(([m, w]) => <text key={m} x={X(w)} y={H - 5}>{m}</text>)}
      </svg></div>
      <p class="key"><span><u class="pl" /> usual</span><span><u class="al" /> after a Pacific like this one</span><span><u class="bl" /> three winters in five</span></p>
    </figure>
  );
}

const seasonWord = (s: Season) => { const r = s.expect / s.normal; return r < 0.85 ? 'below normal' : r < 0.965 ? 'a little below normal' : r <= 1.035 ? 'close to normal' : r <= 1.15 ? 'a little above normal' : 'above normal'; };
function why(s: Season): string[] {
  const c = climate.value!, n = c.nino.at(-1)!, v = n[1], met = s.like.filter((w) => w.at.mid.cm >= s.normal).length, lr = far.value[skiPlace.value.id]?.monthly.filter((m) => m.from >= `${s.year}-06` && m.from <= `${s.year}-09-30`) ?? [];
  const out = [`The Pacific sits ${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'above' : 'below'} normal, ${Math.abs(v) >= 1.5 ? 'a strong' : Math.abs(v) >= 0.5 ? 'a mild' : 'close to a neutral'} ${v >= 0.5 ? 'El Niño' : v <= -0.5 ? 'La Niña' : 'state'}.`];
  if (s.like.length > 2) out[0] += ` ${s.like.length} winters since 1981 followed a summer like that, and ${met} of them reached normal snowfall.`;
  out.push(`That link is weak here. The Pacific explains only a few percent of how much snow falls on Catedral, so most of this outlook is still the 45-year average, with a small push ${s.expect < s.normal ? 'down' : 'up'}.`);
  const snow = lr.filter((m) => m.s != null), mean = snow.reduce((q, m) => q + m.s!, 0) / (snow.length || 1), names = snow.map((m) => new Date(m.from + 'T12:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }));
  out.push(snow.length ? `The European Centre’s seasonal model can already see ${names.length > 1 ? `${names[0]} to ${names.at(-1)}` : names[0]}. ${Math.abs(mean) < 0.06 ? 'It has a normal amount of snow falling then.' : `It has ${Math.round(Math.abs(mean) * 20) * 5}% ${mean < 0 ? 'less' : 'more'} snow than normal falling then.`}${snow.length < 3 ? ' One view that far out counts for little, and it is asked again every month.' : ''}` : `The European Centre’s seasonal model reaches seven months ahead. It starts counting once June comes into view.`);
  return out;
}

export function Snow() {
  const m = slopes.value, s = winter.value, p = skiPlace.value, f = forecastFor(p); if (!m || !s || !f || !p.ski) return <Waiting />;
  const on = inSeason.value, big = m.days.slice(0, 10).reduce((a, d) => (d.cm.top > a.cm.top ? d : a)), bare = m.pack.mid.swe < 18, gone = m.pack.top.swe < 18, w0 = winterWeek(s.year, s.best[0]), w1 = winterWeek(s.year, s.best[1]), lead = Math.max(...s.like.map((x) => x.at.mid.cm), s.normal), fell = pack.value?.fell.mid;
  const outlook = <section class="alt" key="o"><h2>Winter {s.year}</h2><p class="answer">{cap(seasonWord(s))}</p>
    <p>Around {nice5(s.expect)} cm of snow should fall at mid-mountain between June and September, {on ? 'start to finish' : 'give or take a lot'}. The likely range is {nice5(s.lo)} to {nice5(s.hi)}. A normal winter brings {nice5(s.normal)}.</p>
    <div class="odds" role="img" aria-label={`${pc(s.below)}% below normal, ${pc(s.near)}% near normal, ${pc(s.above)}% above normal`}>{([['Below normal', s.below, 'b'], ['Normal', s.near, 'n'], ['Above', s.above, 'a']] as const).map(([k, v, c]) => <div key={k} class={c} style={{ flexGrow: v }}><b>{pc(v)}%</b><span>{k}</span></div>)}</div>
    <h3>Why</h3>{why(s).map((x) => <p key={x}>{x}</p>)}
    <h3>Winters that began this way</h3><ul class="like">{s.like.map((x) => <li key={x.y}><b>{x.y}</b><span class="bar"><i style={{ width: `${(x.at.mid.cm / lead) * 100}%` }} class={cls(x.at.mid.cm >= s.normal && 'ok')} /><u style={{ left: `${(s.normal / lead) * 100}%` }} /></span><span>{Math.round(x.at.mid.cm)} cm</span></li>)}</ul><p class="fine">The mark is a normal winter.</p></section>;
  const when = <section key="w"><h2>When to go</h2><p>Mid-mountain is reliably covered from {dateWord(w0)} to {dateWord(w1)}. Three winters in four have had enough to ski then. In a normal year the middle opens around {opens(s.opens)}.</p><SeasonCurve s={s} /><p>A normal winter has about {Math.round(s.powder)} powder days and {Math.round(s.hold)} days when wind shuts the upper lifts.</p></section>;
  const days = <section key="d"><h2>The next ten days up there</h2><p>{big.range.top[1] >= 1 ? `Most snow on ${weekday(big.date)}: ${cmRange(...big.range.top)} at the top.` : 'No snow in sight, at any height.'}</p><SlopeDays m={m} open={on} /><p class="fine">New snow at the top, {p.ski.top} m. The lighter bar is how much it could reach.</p></section>;
  return (
    <>
      <div class="lead"><h1>{on ? onHead(m) : s.expect / s.normal < 0.965 ? `${s.year} leans a little short on snow` : s.expect / s.normal > 1.035 ? `${s.year} leans snowier than normal` : `${s.year} looks like a normal winter`}</h1>
        <p>{on ? slopeBrief(m.days[0]) : `Expect about ${Math.round((s.expect / s.normal) * 100)}% of a normal winter’s snow. ${gone ? 'The mountain is bare.' : bare ? 'For now only patches are left near the top.' : 'There is still snow up there.'} ${fell && +today.value.slice(5, 7) > 9 ? `This year ${nice5(fell)} cm fell at mid-mountain, against ${nice5(s.normal)} in a normal one.` : ''} Skiing is ${Math.max(1, Math.round((Date.parse(`${s.year}-06-20`) - now.value * 1000) / 6048e5 / 4.35))} months away.`}</p></div>
      <section class="slim"><h2>Right now</h2><Profile m={m} z={p.ski} /><p class="fine">{m.days[0].line >= 2330 ? 'Too warm today for snow at any height. ' : m.days[0].line <= 1030 ? 'Any snow today would reach the base. ' : ''}Snow state is worked out from the weather since autumn, not measured.</p></section>
      {on ? [days, when, outlook] : [outlook, when, days]}
    </>
  );
}
const nice5 = (x: number) => Math.round(x / 10) * 10, pc = (x: number) => Math.round(x * 100), opens = (d: string) => (d ? dateWord('2027-' + d) : 'late June');
function onHead(m: Mountain): string { const d = m.days[0], n = m.days.slice(0, 3).reduce((s, x) => s + x.cm.top, 0); return d.hold >= 0.7 ? 'Too windy up top today' : n >= 25 ? 'A proper dump on the way' : d.cm.top >= 5 ? 'Fresh snow today' : `${SURFACE[d.surf.mid].name} today`; }
