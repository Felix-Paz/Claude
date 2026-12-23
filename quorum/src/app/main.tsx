import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import './app.css';
import { boot, busy, forecast, place, planned, problem, sheet, snowOpen, still, tab, type Tab } from './store';
import { APP, tr } from '../engine/words';
import { Poster, WIDE } from './Poster';
import { Days, Now, Rain } from './tabs';
import { Ahead } from './ahead';
import { Snow } from './snow';
import { Dates } from './dates';
import { About, Places, Settings, warmUp } from './sheets';
import { Down, Gear, NavIcon } from './icons';
import { cls } from './shared';

/** Snow is only there when the place has a ski hill and the season is near enough to say something about it. */
const tabs = (): [Tab, string][] => [['now', tr('Now', 'Ahora')], ['days', tr('Days', 'Días')], ['rain', tr('Rain', 'Lluvia')], ['ahead', tr('Ahead', 'Meses')], ...(snowOpen.value ? [['snow', tr('Snow', 'Nieve')] as [Tab, string]] : [])];
const VIEW = { now: Now, days: Days, rain: Rain, ahead: Ahead, snow: Snow };

/** A strip of printed dots, used wherever one flat colour meets another. */
function stipple() {
  const w = 512, h = 30, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, im = g.createImageData(w, h); let s = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; im.data[(y * w + x) * 4 + 3] = (s >> 8) % 1000 / 1000 < (y / h) ** 1.5 ? 255 : 0; }
  g.putImageData(im, 0, 0); const root = document.documentElement.style; root.setProperty('--stipple', `url(${c.toDataURL()})`);
  // The specks where ink didn't take, for the flat boxes.
  c.width = c.height = 192; const q = g.createImageData(192, 192); for (let i = 3; i < q.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; q.data[i] = (s >> 8) % 1000 < 34 ? 46 : 0; } g.putImageData(q, 0, 0); root.setProperty('--grain', `url(${c.toDataURL()})`);
}
/** The tallest the page has been at this width, so the poster doesn't jump when a phone's toolbar slides away. */
function useFrame() {
  const read = () => ({ w: innerWidth, h: innerHeight, wide: matchMedia(WIDE).matches }), [s, set] = useState(read);
  useEffect(() => { const on = () => set((p) => { const n = read(); return n.w === p.w && Math.abs(n.h - p.h) < 140 && !n.wide ? p : n; }); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []); return s;
}
/** How tall the strip for the clock and the camera is, with the blur iOS hangs under it (--safe in the styles). Only an app on the home screen has one, and it can arrive late or change with a turn of the phone. */
function useSafe() {
  const [top, set] = useState(0);
  useLayoutEffect(() => { const el = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'safe' })), read = () => set(Math.round(el.offsetHeight * 1.17)), o = new ResizeObserver(read); read(); o.observe(el); return () => { o.disconnect(); el.remove(); }; }, []); return top;
}
/** The island ducks out of the way while the page is being read downwards, and is back with the first move up. */
function useDuck() {
  const [away, set] = useState(false);
  useEffect(() => { let last = scrollY, run = 0; const on = () => { const y = Math.max(0, scrollY); document.documentElement.classList.toggle('past', y > (document.querySelector<HTMLElement>('.poster')?.offsetHeight ?? 0) - 50); const end = document.documentElement.scrollHeight - innerHeight, d = y - last; last = y; run = d * run > 0 ? run + d : d; if (y < 40 || y > end - 28) set(false); else if (run > 14) set(true); else if (run < -8) set(false); }; addEventListener('scroll', on, { passive: true }); return () => removeEventListener('scroll', on); }, []); return away;
}
function App() {
  const { h, w, wide } = useFrame(), safe = useSafe(), V = VIEW[tab.value], p = place.value, H = wide ? h * 1.07 : Math.min(h, w * 2.2, 1100), away = useDuck(), all = tabs(), at = Math.max(0, all.findIndex(([k]) => k === tab.value));
  // New boxes come in from the side you are heading to. A new place comes up from below, like its landscape.
  const was = useRef({ at, id: p.id, dir: 0 }); if (was.current.at !== at || was.current.id !== p.id) was.current = { at, id: p.id, dir: was.current.id !== p.id ? 0 : Math.sign(at - was.current.at) };
  useLayoutEffect(() => scrollTo(0, 0), [tab.value, p.id]);
  useEffect(() => { document.documentElement.classList.toggle('still', still.value); }, [still.value]);
  useEffect(() => { document.title = `${p.name}, ${APP}`; }, [p]);
  const nav = <nav class={cls(away && !wide && 'away')} aria-label={tr('Sections', 'Secciones')} style={{ '--n': all.length, '--at': at }}><i aria-hidden />{all.map(([k, n]) => <a key={k} href={k === 'now' ? '#' : '#' + k} aria-current={tab.value === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); if (tab.value === k) scrollTo({ top: 0, behavior: still.value ? 'auto' : 'smooth' }); tab.value = k; }}>{NavIcon[k]}<span>{n}</span></a>)}</nav>;
  return (
    <div class={cls('app', wide && 'wide', 't-' + tab.value)}>
      <div class="stagebox"><Poster height={H} view={h} wide={wide} safe={safe} />
        <header class="top"><button type="button" class="where" onClick={() => (sheet.value = 'places')} aria-label={`${p.name}. ${tr('Change place', 'Cambiar de lugar')}`}><b key={p.id}>{p.name}</b><Down /></button><button type="button" class="ico" aria-label={tr('Settings', 'Ajustes')} onClick={() => (sheet.value = 'settings')}><Gear /></button></header>
      </div>
      <main>{wide && nav}<div class="page" key={tab.value + p.id} style={{ '--dir': was.current.dir }}><V /></div>{problem.value && forecast.value && <p class="made">{problem.value}</p>}</main>
      {!wide && nav}
      <span class={cls('busy', busy.value && 'on')} role="status">{busy.value ? <span class="sr">{tr('Refreshing', 'Actualizando')}</span> : null}</span>
      {sheet.value === 'places' && <Places />}{sheet.value === 'settings' && <Settings />}{sheet.value === 'about' && <About />}{sheet.value === 'dates' && planned.value && <Dates />}
    </div>
  );
}
stipple(); void boot().then(warmUp); render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
