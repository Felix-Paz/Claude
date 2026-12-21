import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './app.css';
import { boot, busy, place, problem, sheet, skiPlace, still, tab, type Tab } from './store';
import { Poster, WIDE } from './Poster';
import { Ahead, Days, Now, Rain } from './tabs';
import { Snow } from './snow';
import { About, Places } from './sheets';
import { Down, Gear, NavIcon } from './icons';
import { cls } from './shared';

const TABS: [Tab, string][] = [['now', 'Now'], ['rain', 'Rain'], ['days', 'Days'], ['ahead', 'Ahead'], ['snow', 'Snow']];
const VIEW = { now: Now, rain: Rain, days: Days, ahead: Ahead, snow: Snow };

/** A strip of printed dots, used wherever one flat colour meets another. */
function stipple() {
  const w = 512, h = 30, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, im = g.createImageData(w, h); let s = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; im.data[(y * w + x) * 4 + 3] = (s >> 8) % 1000 / 1000 < (y / h) ** 1.5 ? 255 : 0; }
  g.putImageData(im, 0, 0); document.documentElement.style.setProperty('--stipple', `url(${c.toDataURL()})`);
}
/** The tallest the page has been at this width, so the poster doesn't jump when a phone's toolbar slides away. */
function useFrame() {
  const read = () => ({ w: innerWidth, h: innerHeight, wide: matchMedia(WIDE).matches }), [s, set] = useState(read);
  useEffect(() => { const on = () => set((p) => { const n = read(); return n.w === p.w && Math.abs(n.h - p.h) < 140 && !n.wide ? p : n; }); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []); return s;
}
function App() {
  const { h, w, wide } = useFrame(), V = VIEW[tab.value], p = tab.value === 'snow' ? skiPlace.value : place.value, H = wide ? h : Math.min(h, w * 2.2, 1100);
  useEffect(() => scrollTo(0, 0), [tab.value, place.value.id]);
  useEffect(() => { document.documentElement.classList.toggle('still', still.value); }, [still.value]);
  useEffect(() => { document.title = `${p.name}, Quorum`; }, [p]);
  const nav = <nav aria-label="Sections">{TABS.map(([k, n]) => <a key={k} href={k === 'now' ? '#' : '#' + k} aria-current={tab.value === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); if (tab.value === k) scrollTo({ top: 0, behavior: still.value ? 'auto' : 'smooth' }); tab.value = k; }}>{NavIcon[k]}<span>{n}</span></a>)}</nav>;
  return (
    <div class={cls('app', wide && 'wide', 't-' + tab.value)}>
      <div class="stagebox"><Poster height={H} wide={wide} />
        <header class="top"><button type="button" class="where" onClick={() => (sheet.value = 'places')} aria-label={`${p.name}. Change place`}><b>{p.name}</b><Down /></button><button type="button" class="ico" aria-label="How it works and settings" onClick={() => (sheet.value = 'about')}><Gear /></button></header>
      </div>
      <main>{wide && nav}<div class="page" key={tab.value}><V /></div>{problem.value && tab.value !== 'now' && <p class="made">{problem.value}</p>}</main>
      {!wide && nav}
      <span class={cls('busy', busy.value && 'on')} role="status">{busy.value ? <span class="sr">Refreshing</span> : null}</span>
      {sheet.value === 'places' && <Places />}{sheet.value === 'about' && <About />}
    </div>
  );
}
stipple(); void boot(); render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
