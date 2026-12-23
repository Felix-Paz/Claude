/**
 * Colour follows the sky. Every combination of light and weather has its own hand-picked sky;
 * every place has its own inks. The two are printed together, so San Isidro at noon and Río Grande
 * at noon share a sky and nothing else.
 */
import type { SceneId } from '../engine/places';
import type { Sky } from '../engine/fuse';
import { contrast, css, hex, lab, mix, unlab, until, type RGB } from './color';

export type Role = 'grass' | 'leaf' | 'stone' | 'wall' | 'roof' | 'water' | 'metal' | 'far' | 'accent' | 'cloud' | 'snow';
export type Ramp = [RGB, RGB, RGB];
type Inks = Record<Exclude<Role, 'cloud' | 'snow'>, [string, string, string]> & { ground: string };

const INKS: Record<SceneId, Inks> = {
  barrio: { grass: ['#bfd158', '#6ba24a', '#235f49'], leaf: ['#a5c84e', '#458a48', '#18503f'], stone: ['#f4dcb0', '#c98f63', '#6e4346'], wall: ['#fffaf0', '#f0d3ae', '#a36f63'], roof: ['#ef6a3a', '#c1402f', '#672238'], water: ['#b8dccb', '#5aa3a0', '#256872'], metal: ['#f2e6cc', '#b99e88', '#5b4a55'], far: ['#8dbb6c', '#4a8a66', '#25605c'], accent: ['#ffd84a', '#f2a93b', '#b8602f'], ground: '#12382f' },
  river: { grass: ['#c4d15e', '#74a24b', '#2f6046'], leaf: ['#8fb84a', '#3f7f46', '#1c4a3f'], stone: ['#ffe9c4', '#dba878', '#855050'], wall: ['#fbdcae', '#d98f63', '#803f45'], roof: ['#7fa3a0', '#476f7c', '#263f58'], water: ['#efcf9f', '#cf9f70', '#946854'], metal: ['#fff4dc', '#c9b39c', '#5f5061'], far: ['#c99f7a', '#a47566', '#6d4f5c'], accent: ['#ff7a4d', '#d9432f', '#7c2239'], ground: '#1b3a38' },
  city: { grass: ['#b6c56a', '#6b9350', '#2f5a4d'], leaf: ['#c79bea', '#8a66cf', '#423580'], stone: ['#fff3da', '#e2bd98', '#7d5d70'], wall: ['#f5d3a4', '#cf8f72', '#734a62'], roof: ['#9fc0c4', '#5f8a9d', '#33506f'], water: ['#e6d5bd', '#b9a49a', '#6b6076'], metal: ['#d9e2de', '#92a8b4', '#465a78'], far: ['#c3c9cf', '#8f9fb5', '#56688c'], accent: ['#ffcf3f', '#f08a2c', '#a8422f'], ground: '#20304e' },
  mountain: { grass: ['#b4b765', '#728a4e', '#33574b'], leaf: ['#7dab5c', '#2f7058', '#153f47'], stone: ['#f0d3b8', '#b48291', '#544168'], wall: ['#f3c58b', '#b86f4c', '#5f3240'], roof: ['#e2583a', '#a8342f', '#551f36'], water: ['#8fd3ee', '#3488cb', '#1a4d8c'], metal: ['#fff0d4', '#c5b4ae', '#57506b'], far: ['#b7a9cb', '#8583b4', '#565b96'], accent: ['#ff6a3d', '#d43c2e', '#7a1f35'], ground: '#15353d' },
  cape: { grass: ['#efd98b', '#bfa257', '#635f40'], leaf: ['#9aa757', '#5f7548', '#2f4840'], stone: ['#ecc99a', '#ab8570', '#584a57'], wall: ['#fff6e2', '#d6c7b6', '#6f6a7d'], roof: ['#f0603c', '#c43a30', '#6b2036'], water: ['#a3d2d8', '#478fab', '#215577'], metal: ['#fff6e2', '#bdbab4', '#59607a'], far: ['#a9b7a8', '#7b9399', '#4d6a80'], accent: ['#ffdf5a', '#f0a035', '#a8552f'], ground: '#17394a' },
  beach: { grass: ['#d6d07a', '#9aa65a', '#4d6b4f'], leaf: ['#7fb05c', '#3b7d58', '#1a4f4e'], stone: ['#ffe0bd', '#e0a585', '#935c68'], wall: ['#fff4de', '#e6c8b0', '#8a7285'], roof: ['#f26b4a', '#c9443c', '#6d2541'], water: ['#93ebdd', '#25afbd', '#136b94'], metal: ['#fff8e8', '#cfc6c0', '#666a86'], far: ['#8fc4c4', '#5a9bae', '#34708f'], accent: ['#ff6f52', '#de3f42', '#80214a'], ground: '#0f4356' },
  pampa: { grass: ['#fadb6c', '#e0a838', '#966030'], leaf: ['#9db355', '#587f42', '#284b3c'], stone: ['#f5d9a6', '#c4906a', '#714a4b'], wall: ['#fff0d0', '#e8b98b', '#8c5350'], roof: ['#e8603a', '#b03a30', '#5d2035'], water: ['#c8e6e4', '#7ab4c0', '#3b6d88'], metal: ['#fbf4e2', '#b1bcbc', '#566674'], far: ['#e0b75c', '#b98548', '#7a5542'], accent: ['#ff7043', '#d4412f', '#7c2338'], ground: '#4b2519' },
  chacra: { grass: ['#d8cf66', '#97a84a', '#476b40'], leaf: ['#93b265', '#4a7a58', '#1f4a49'], stone: ['#f2d9ae', '#b98a66', '#664a4c'], wall: ['#ffc7ad', '#e58d7a', '#863f4d'], roof: ['#e3bd77', '#b07f45', '#5f4030'], water: ['#d3d7da', '#8f98a6', '#4a5164'], metal: ['#fffaec', '#cfc6b4', '#6b6467'], far: ['#a9bb72', '#6f8f63', '#41655a'], accent: ['#ff8a5c', '#d64f3a', '#7c2a3c'], ground: '#4a2136' },
  plain: { grass: ['#c9d264', '#7fa64c', '#366648'], leaf: ['#93bb50', '#437f48', '#1c4e42'], stone: ['#f4dcb4', '#c49a74', '#6d5054'], wall: ['#fff0d2', '#e5b48b', '#8b5254'], roof: ['#e9653c', '#b53d31', '#602138'], water: ['#b0dcd8', '#58a2b0', '#266680'], metal: ['#f7f0dd', '#b6b8b2', '#59606e'], far: ['#a3c078', '#5f9272', '#356468'], accent: ['#ffc845', '#ee8c34', '#a3472f'], ground: '#1a3b35' },
};

interface Light { sky: [string, string, string]; num: string; disc: string; cloud: [string, string, string]; /** how land inks are pushed: colour and strength for lit side and shade */ hi: [string, number]; lo: [string, number]; dim: number; ground: [string, number]; rain: string; accent: string; stars?: boolean }
const LIGHT = {
  day: { sky: ['#1a4bd6', '#3d88ef', '#b5e1f1'], num: '#fff6de', disc: '#ffd23c', cloud: ['#ffffff', '#cfe3f6', '#86aee0'], hi: ['#fff1c9', 0.08], lo: ['#28449c', 0.12], dim: 0, ground: ['#17316b', 0.12], rain: '#ffffff', accent: '#ffcf3a' },
  hot: { sky: ['#e2432a', '#ff8a34', '#ffe08c'], num: '#fff3d2', disc: '#fff0a8', cloud: ['#fff1cf', '#ffc58a', '#e87a52'], hi: ['#ffd98a', 0.18], lo: ['#8a1f45', 0.22], dim: 0, ground: ['#5a1232', 0.9], rain: '#fff3d2', accent: '#ffd24a' },
  gold: { sky: ['#2c5fc0', '#e9a469', '#ffdf93'], num: '#fff4d8', disc: '#fff3b8', cloud: ['#fff0c9', '#f7b489', '#b0709a'], hi: ['#ffce78', 0.28], lo: ['#4a2f7a', 0.24], dim: 0.03, ground: ['#2b2463', 0.55], rain: '#fff4d8', accent: '#ffcf5a' },
  dusk: { sky: ['#3b1f66', '#d93a5e', '#ffa246'], num: '#ffebbd', disc: '#ffe07a', cloud: ['#ffc48a', '#e0607a', '#6f3380'], hi: ['#ff9a5c', 0.34], lo: ['#3a1a5e', 0.4], dim: 0.09, ground: ['#3a1257', 0.78], rain: '#ffe6c2', accent: '#ffc24a' },
  dawn: { sky: ['#30509c', '#ea8f86', '#ffdc9c'], num: '#fff2dc', disc: '#fff0b0', cloud: ['#fff0dc', '#f4b0a8', '#8d7ab8'], hi: ['#ffc7a0', 0.26], lo: ['#34407f', 0.32], dim: 0.05, ground: ['#26306b', 0.62], rain: '#fff2dc', accent: '#ffd06a' },
  night: { sky: ['#0a1238', '#173573', '#4c86a8'], num: '#fff0c8', disc: '#fff4d6', cloud: ['#5f86b4', '#345a90', '#1c3566'], hi: ['#5f96c8', 0.5], lo: ['#0b1440', 0.62], dim: 0.22, ground: ['#0a1136', 0.62], rain: '#cfe4f5', accent: '#ffd45a', stars: true },
  nightcloud: { sky: ['#141b2e', '#2a3d58', '#6d8391'], num: '#f6ead0', disc: '#e8e2d0', cloud: ['#6a7c90', '#45586f', '#27354b'], hi: ['#6f8ca6', 0.5], lo: ['#121a33', 0.6], dim: 0.2, ground: ['#10182b', 0.6], rain: '#c9dbe4', accent: '#ffc65a' },
  cloudy: { sky: ['#3f74b8', '#8bb4d0', '#ebe6d2'], num: '#fff8e6', disc: '#fff1c0', cloud: ['#ffffff', '#d9dfe2', '#8f9fb8'], hi: ['#fff3d6', 0.08], lo: ['#3b4f80', 0.16], dim: 0.02, ground: ['#20345c', 0.16], rain: '#ffffff', accent: '#ffcb45' },
  overcast: { sky: ['#8f9c9c', '#b9bfb6', '#e4dcc6'], num: '#22323a', disc: '#f3ead4', cloud: ['#eae6da', '#c0c4bf', '#7f8d92'], hi: ['#dcd6c4', 0.22], lo: ['#45525e', 0.26], dim: 0.03, ground: ['#26323a', 0.35], rain: '#f7f3e6', accent: '#ff6a42' },
  rain: { sky: ['#35505f', '#66838c', '#bcc4b4'], num: '#f8efda', disc: '#dfe2d6', cloud: ['#b8c3c1', '#7b9199', '#465e6d'], hi: ['#a9bdb8', 0.3], lo: ['#22384a', 0.38], dim: 0.08, ground: ['#17293a', 0.48], rain: '#eef4ee', accent: '#ff7446' },
  storm: { sky: ['#083533', '#1c6b57', '#dcc64c'], num: '#fbf3da', disc: '#efe08a', cloud: ['#6f9a72', '#2c6455', '#0c3537'], hi: ['#c9c45a', 0.32], lo: ['#06292c', 0.52], dim: 0.12, ground: ['#06211f', 0.68], rain: '#f3f0cf', accent: '#ffd43f' },
  nightstorm: { sky: ['#0d0c28', '#2f2466', '#8a63a4'], num: '#fbefd2', disc: '#e9dff5', cloud: ['#8478b4', '#4a417f', '#211b47'], hi: ['#9384cf', 0.46], lo: ['#0e0930', 0.62], dim: 0.2, ground: ['#160d36', 0.68], rain: '#ddd6f5', accent: '#ffd743' },
  snow: { sky: ['#8aa2ca', '#c0cfe6', '#f6ebee'], num: '#22326e', disc: '#fff8ea', cloud: ['#ffffff', '#dbe3f2', '#a3b2d6'], hi: ['#f2ecf4', 0.3], lo: ['#4a5a9c', 0.32], dim: 0, ground: ['#23306a', 0.62], rain: '#ffffff', accent: '#ff6a4a' },
  fog: { sky: ['#aeb8b4', '#cbd0c6', '#e6e2d3'], num: '#34474b', disc: '#f6f0e0', cloud: ['#eeebe0', '#d3d5cc', '#aab3b0'], hi: ['#dcdbd0', 0.45], lo: ['#7f8e90', 0.5], dim: 0, ground: ['#2b3b41', 0.5], rain: '#ffffff', accent: '#ff7a4c' },
} satisfies Record<string, Light>;
export type LightId = keyof typeof LIGHT;
const VEIL: Partial<Record<LightId, number>> = { overcast: 0.42, rain: 0.3, snow: 0.3, cloudy: 0.24, storm: 0.14, nightcloud: 0.14 };
export const LIGHTS = Object.keys(LIGHT) as LightId[];

export interface Theme {
  id: LightId; scene: SceneId; sky: [string, string, string]; num: string; disc: string; stars: boolean;
  /** Page colours below the horizon: background, a step up, a step down, text, quieter text, highlight and rain. */
  ground: string; raise: string; deep: string; paper: string; quiet: string; accent: string; wet: string; wetSoft: string; hot: string;
  ramps: Record<Role, Ramp>; rain: RGB; haze: RGB; groundRGB: RGB; night: number;
}

export function lightFor(sky: Sky, alt: number, rising: boolean, feels: number): LightId {
  if (sky === 'storm') return alt < -5 ? 'nightstorm' : 'storm';
  if (alt < -5) return sky === 'clear' || sky === 'few' ? 'night' : sky === 'snow' ? 'night' : 'nightcloud';
  if (sky === 'snow' || sky === 'sleet') return 'snow';
  if (sky === 'rain' || sky === 'heavy' || sky === 'drizzle') return 'rain';
  if (sky === 'fog') return 'fog';
  if (sky === 'overcast') return 'overcast';
  if (alt < 4) return rising ? 'dawn' : 'dusk';
  if (alt < 14) return 'gold';
  if (feels >= 34) return 'hot';
  return sky === 'cloudy' ? 'cloudy' : 'day';
}

export function themeOf(scene: SceneId, id: LightId): Theme {
  const L: Light = LIGHT[id], K = INKS[scene], paper = hex(id === 'snow' ? '#f7f4fb' : '#fdf3dc');
  const push = (c: string, by: [string, number]): RGB => { let x = mix(hex(c), hex(by[0]), by[1]); if (L.dim) { const l = lab(x); x = unlab([l[0] * (1 - L.dim), l[1], l[2]]); } return x; };
  const ramps = Object.fromEntries((Object.keys(K).filter((k) => k !== 'ground') as (keyof Inks)[]).map((k) => { const r = K[k] as [string, string, string]; return [k, [push(r[0], L.hi), push(r[1], [L.hi[0], (L.hi[1] + L.lo[1]) / 2.6]), push(r[2], L.lo)]]; })) as unknown as Record<Role, Ramp>;
  ramps.cloud = L.cloud.map(hex) as Ramp;
  ramps.snow = (id.startsWith('night') ? ['#cfe0f5', '#7d9fd0', '#3a5596'] : id === 'dusk' ? ['#ffe0c8', '#f09aa0', '#8a5aa0'] : id === 'gold' || id === 'dawn' ? ['#fff4dc', '#f3c3b4', '#8f8fce'] : id === 'storm' ? ['#e9efcf', '#9fc0a0', '#4b7f78'] : ['#ffffff', '#d3e0f5', '#8fa3d6']).map(hex) as Ramp;
  // Under cloud the light comes from everywhere, so shade is only a little darker than the rest.
  const veil = VEIL[id] ?? 0; if (veil) for (const r of Object.keys(ramps) as Role[]) ramps[r] = [ramps[r][0], ramps[r][1], mix(ramps[r][2], ramps[r][1], veil)];
  // Mixing two strong inks can cancel to mud. Give the result back some colour before using it as a page.
  const vivid = (c: RGB, least: number): RGB => { const l = lab(c), C = Math.hypot(l[1], l[2]) || 1e-6, k = Math.max(1, least / C); return unlab([l[0], l[1] * k, l[2] * k]); };
  const ground = until(vivid(mix(hex(K.ground), hex(L.ground[0]), L.ground[1]), id === 'fog' || id === 'overcast' ? 0.045 : 0.062), paper, 11), step = (d: number) => { const l = lab(ground); return unlab([l[0] + d, l[1] * 1.12, l[2] * 1.12]); };
  let wet = hex('#7cc4ff'); if (contrast(wet, ground) < 4.5) wet = until(wet, ground, 4.5);
  return {
    id, scene, sky: L.sky, num: L.num, disc: L.disc, stars: !!L.stars, ground: css(ground), raise: css(step(0.065)), deep: css(step(-0.045)), paper: css(paper), quiet: css(mix(paper, ground, 0.3)), accent: L.accent, wet: css(wet), wetSoft: css(mix(wet, ground, 0.58)), hot: '#ff8a5c',
    ramps, rain: hex(L.rain), haze: hex(L.sky[2]), groundRGB: ground, night: id.startsWith('night') ? 1 : id === 'dusk' || id === 'storm' ? 0.8 : id === 'rain' ? 0.35 : 0,
  };
}
