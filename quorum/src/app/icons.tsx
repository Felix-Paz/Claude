/** Drawn for this app: flat shapes with one printed shadow, the same way the landscapes are cut. */
import type { Sky } from '../engine/fuse';

const CLOUD = 'M12.5 35.5a8.2 8.2 0 0 1-.6-16.4 11 11 0 0 1 20.7-3.4A10 10 0 0 1 36 35.5Z', SHADE = 'M4.6 29.6c4.6 1.7 9.8.6 12.8-2.6 3.8 3.2 9.8 3.4 13.6.2 3.6 2.2 9.4 1.4 13.6-3.3A10 10 0 0 1 36 35.5H12.5a8.2 8.2 0 0 1-7.9-5.9Z';
const Cloud = ({ dy = 0, s = 1, dx = 0 }: { dy?: number; s?: number; dx?: number }) => <g transform={`translate(${dx} ${dy}) scale(${s})`}><path d={CLOUD} fill="var(--ic-cloud)" /><path d={SHADE} fill="var(--ic-shade)" /></g>;
const Drop = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <path transform={`translate(${x} ${y}) rotate(18) scale(${s})`} d="M0 0c1.9 3.4 2.9 5 2.9 6.6a2.9 2.9 0 0 1-5.8 0C-2.9 5-1.9 3.4 0 0Z" fill="var(--ic-wet)" />;
const Flake = ({ x, y, r = 1.9 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="var(--ic-cloud)" />;
const Orb = ({ night, x, y, r }: { night: boolean; x: number; y: number; r: number }) => (night ? <path d={`M${x + r * 0.35} ${y - r * 0.94}a${r} ${r} 0 1 0 ${r * 0.6} ${r * 1.5}a${r * 0.86} ${r * 0.86} 0 0 1 ${-r * 0.6} ${-r * 1.5}Z`} fill="var(--ic-moon)" /> : <circle cx={x} cy={y} r={r} fill="var(--ic-sun)" />);

/** `maybe` hangs one drop under a dry sky, for days when rain is possible but not the likely outcome. */
export function SkyIcon({ sky, night = false, maybe = false, size = 34, title }: { sky: Sky; night?: boolean; maybe?: boolean; size?: number; title?: string }) {
  const body = maybe && /^(clear|few|cloudy|overcast)$/.test(sky) ? <><Orb night={night} x={32} y={12.5} r={9.5} /><Cloud dy={-1} /><Drop x={25} y={37} s={0.95} /></> : {
    clear: <Orb night={night} x={24} y={24} r={13} />,
    few: <><Orb night={night} x={27} y={20} r={12} /><Cloud dy={18} dx={3} s={0.66} /></>,
    cloudy: <><Orb night={night} x={32} y={15.5} r={9.5} /><Cloud dy={6} /></>,
    overcast: <><g opacity={0.6}><Cloud dx={13} dy={0} s={0.72} /></g><Cloud dy={7} dx={-1} s={0.96} /></>,
    fog: <g fill="var(--ic-cloud)"><rect x={9} y={12} width={26} height={5} rx={2.5} /><rect x={4} y={21} width={34} height={5} rx={2.5} opacity={0.75} /><rect x={13} y={30} width={31} height={5} rx={2.5} opacity={0.55} /></g>,
    drizzle: <><Cloud dy={-6} /><Drop x={19} y={34} s={0.8} /><Drop x={31} y={34} s={0.8} /></>,
    rain: <><Cloud dy={-7} /><Drop x={15} y={32} /><Drop x={25} y={35} /><Drop x={35} y={32} /></>,
    heavy: <><Cloud dy={-9} /><Drop x={13} y={29} s={1.15} /><Drop x={22} y={34} s={1.35} /><Drop x={31} y={29} s={1.15} /><Drop x={39} y={34} s={1.15} /></>,
    storm: <><Cloud dy={-8} /><path d="M27 24 17 37h6.4L20 47l12.4-14.4h-6.6L31 24Z" fill="var(--ic-sun)" /><Drop x={13} y={32} s={0.95} /><Drop x={38} y={32} s={0.95} /></>,
    snow: <><Cloud dy={-7} /><Flake x={13} y={35} /><Flake x={24} y={34} r={2.4} /><Flake x={34} y={36} /><Flake x={18.5} y={42} r={1.5} /><Flake x={29} y={43} /></>,
    sleet: <><Cloud dy={-7} /><Drop x={15} y={32} s={0.95} /><Flake x={25} y={37} r={2.3} /><Drop x={35} y={32} s={0.95} /><Flake x={19} y={44} r={1.6} /></>,
  }[sky];
  return <svg class="ic" viewBox="0 0 48 48" width={size} height={size} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>{body}</svg>;
}

const nav = (c: preact.ComponentChildren) => <svg viewBox="0 0 28 28" width={26} height={26} aria-hidden fill="currentColor">{c}</svg>;
export const NavIcon = {
  now: nav(<><path d="M5.2 18a8.8 8.8 0 1 1 17.6 0Z" /><rect x={2} y={20.6} width={24} height={3.2} rx={1.6} /></>),
  rain: nav(<path transform="rotate(18 14 14)" d="M14 1.8c4.8 6.6 7.8 10.5 7.8 14.8a7.8 7.8 0 0 1-15.6 0C6.2 12.3 9.2 8.4 14 1.8Z" />),
  days: nav(<><rect x={9} y={3.4} width={14} height={3.8} rx={1.9} /><rect x={5} y={9.4} width={14} height={3.8} rx={1.9} /><rect x={11} y={15.4} width={15} height={3.8} rx={1.9} /><rect x={3} y={21.4} width={12} height={3.8} rx={1.9} /></>),
  ahead: nav(<><circle cx={7} cy={19} r={5.6} /><circle cx={17} cy={13} r={3.8} /><circle cx={24} cy={7.4} r={2.4} /></>),
  snow: nav(<><path d="M9.6 9.2 13 3.4c.5-.9 1.6-.9 2.1 0l3.6 6.2-2.6 2-2.3-2-2 2.2Z" /><path d="m8.3 11.4 3.2 3.4 2.3-2.4 2.6 2.2 3.6-2.6 6.2 10.6c.6 1-.1 2.2-1.2 2.2H3c-1.1 0-1.8-1.2-1.2-2.2Z" opacity={0.72} /></>),
};
export const Gear = () => <svg viewBox="0 0 28 28" width={24} height={24} aria-hidden fill="currentColor"><rect x={3} y={6} width={22} height={2.6} rx={1.3} /><circle cx={18.5} cy={7.3} r={4} /><rect x={3} y={19} width={22} height={2.6} rx={1.3} /><circle cx={9.5} cy={20.3} r={4} /></svg>;
export const Down = () => <svg viewBox="0 0 12 8" width={13} height={9} aria-hidden fill="none" stroke="currentColor" stroke-width={2.4} stroke-linecap="round" stroke-linejoin="round"><path d="m1.5 1.5 4.5 4.6 4.5-4.6" /></svg>;
export const Month = () => <svg viewBox="0 0 22 22" width={21} height={21} aria-hidden fill="currentColor"><path d="M4.6 3h12.8A2.6 2.6 0 0 1 20 5.6V7H2V5.6A2.6 2.6 0 0 1 4.6 3Z" /><path d="M2 9h18v7.4a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 16.4Z" opacity={0.5} /><rect x={5.4} y={0.8} width={2.6} height={4.4} rx={1.3} /><rect x={14} y={0.8} width={2.6} height={4.4} rx={1.3} /></svg>;
export const Cross = () => <svg viewBox="0 0 20 20" width={20} height={20} aria-hidden fill="none" stroke="currentColor" stroke-width={2.8} stroke-linecap="round"><path d="m3.5 3.5 13 13m0-13-13 13" /></svg>;
/** Wind vane. The arrow flies with the wind. */
export const Vane = ({ from, size = 30 }: { from: number; size?: number }) => <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden style={{ transform: `rotate(${from + 180}deg)`, transition: 'transform .5s cubic-bezier(.3,1.4,.5,1)' }}><path d="M16 2.5 23 14h-4.6v7.2l4.3 3.6v4.7L16 25.4l-6.7 4.1v-4.7l4.3-3.6V14H9Z" fill="currentColor" /></svg>;

/** A Q made of voices, no two the same size, with a raindrop for a tail. */
export const MARK = { dots: [8.6, 6.2, 9.4, 7, 10, 7.6, 5.8, 9, 6.6, 9.8], drop: 'M0 -4C7 12 13.5 21 13.5 30.5a13.5 13.5 0 0 1-27 0C-13.5 21-7 12 0-4Z' };
export const markDots = () => { const total = MARK.dots.reduce((a, r) => a + r * 2 + 1.6, 0), arc = Math.PI * 2 * 0.845; let a = Math.PI * 0.25 + (Math.PI * 2 - arc) / 2; return MARK.dots.map((r) => { const w = ((r * 2 + 1.6) / total) * arc, m = a + w / 2; a += w; return { x: 46 + Math.cos(m) * 34, y: 45 + Math.sin(m) * 34, r }; }); };
export function Mark({ size = 40, ring = 'var(--paper)', drop = 'var(--accent)' }: { size?: number; ring?: string; drop?: string }) {
  return <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>{markDots().map((d) => <circle key={d.x} cx={d.x} cy={d.y} r={d.r} fill={ring} />)}<path transform="translate(54 53) rotate(-45)" d={MARK.drop} fill={drop} /></svg>;
}
