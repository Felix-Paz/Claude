/**
 * The press. Every surface is printed with three inks (lit, middle, shade) and a stippled edge
 * between them, the way old travel posters were cut. Lighting is real, the colour is chosen.
 */
import * as THREE from 'three';
import type { Role, Theme } from './theme';

THREE.ColorManagement.enabled = false; // inks are final colours, not light

export const press = {
  uTime: { value: 0 }, uWind: { value: 0.3 }, uGust: { value: 0 }, uPx: { value: 1.6 }, uH: { value: 800 }, uY0: { value: 0 }, uFlash: { value: 0 },
  uHaze: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uFog: { value: 0.5 }, uNear: { value: 26 }, uFar: { value: 95 },
  uSnowLine: { value: 99 }, uSnow: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] }, uCut: { value: new THREE.Vector2(0.3, 0.42) }, uStep: { value: new THREE.Vector2(0.25, 0.56) },
};
const ramps = {} as Record<Role, { value: THREE.Color[] }>;
const ROLES: Role[] = ['grass', 'leaf', 'stone', 'wall', 'roof', 'water', 'metal', 'far', 'accent', 'cloud', 'snow'];
for (const r of ROLES) ramps[r] = { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] };

let from: number[] | null = null, to: number[] = [], k = 1;
const slots = () => [press.uHaze.value, press.uGround.value, ...press.uSnow.value, ...ROLES.flatMap((r) => ramps[r].value)];
export function setTheme(t: Theme, instant = false) {
  to = [t.haze, t.groundRGB, ...t.ramps.snow, ...ROLES.flatMap((r) => t.ramps[r])].flat();
  from = slots().flatMap((c) => [c.r, c.g, c.b]); k = instant ? 1 : 0; if (instant) stepTheme(1);
}
/** Re-inks the scene over about a second. */
export function stepTheme(dt: number) {
  if (!from) return false; k = Math.min(1, k + dt); const e = k * k * (3 - 2 * k);
  slots().forEach((c, i) => c.setRGB(...([0, 1, 2].map((j) => from![i * 3 + j] + (to[i * 3 + j] - from![i * 3 + j]) * e) as [number, number, number])));
  if (k >= 1) from = null; return true;
}

export interface InkOpts { sway?: number; snow?: boolean; shiny?: boolean; flat?: boolean; lift?: number; haze?: number }
const cache = new Map<string, THREE.Material>();
export function ink(role: Role, o: InkOpts = {}): THREE.Material {
  const key = role + JSON.stringify(o), hit = cache.get(key); if (hit) return hit;
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: role === 'leaf' ? THREE.DoubleSide : THREE.FrontSide });
  m.customProgramCacheKey = () => JSON.stringify(o) + (role === 'cloud' ? 'c' : '') + (role === 'water' ? 'w' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, press, { uRamp: ramps[role] });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec3 vN; uniform float uTime, uWind, uGust;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${o.sway ? `{ vec4 b = modelMatrix * vec4(position, 1.0); float s = sin(uTime * (1.3 + uWind) + b.x * 1.7 + b.z) * 0.5 + 0.5; float a = max(0.0, position.y) * ${o.sway.toFixed(3)} * uWind; transformed.x += a * (0.35 + s * (0.35 + uGust)); }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q;
      #endif
      vW = (modelMatrix * q).xyz; vN = normalize(mat3(modelMatrix) * objectNormal); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec3 vN; uniform vec3 uRamp[3]; uniform vec3 uSnow[3]; uniform vec3 uHaze, uGround; uniform vec2 uCut, uStep;
      uniform float uTime, uPx, uH, uY0, uFlash, uFog, uNear, uFar, uSnowLine;
      float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <opaque_fragment>', `
      // Even grain: a cell that differs from its neighbours. Plain noise clumps, and clumps look like dirt.
      vec2 cell = floor(gl_FragCoord.xy / uPx); float n = hash21(cell) - 0.25 * (hash21(cell + vec2(1, 0)) + hash21(cell - vec2(1, 0)) + hash21(cell + vec2(0, 1)) + hash21(cell - vec2(0, 1))); n = 1.0 / (1.0 + exp(-5.3 * n));
      float L = dot(outgoingLight, vec3(0.3333)) + uFlash * 0.5 + ${(o.lift ?? 0).toFixed(3)};
      ${role === 'water' ? `{ // long horizontal strokes, tighter toward the horizon
        float d = length(cameraPosition.xz - vW.xz); float w = vnoise(vec2(vW.x * 0.55 + uTime * 0.16, vW.z * 2.6 + sin(uTime * 0.25) * 0.4)) * 0.6 + vnoise(vec2(vW.x * 1.3 - uTime * 0.1, vW.z * 6.0)) * 0.4; L += (w - 0.52) * 1.15; }` : ''}
      // Dots belong where the light turns: round a tree, along the edge of a shadow. A flat wall or roof has one brightness, so it takes one ink.
      float e = (n - 0.5) * min(0.15, fwidth(L) * uPx * 9.0);
      vec3 col = mix(uRamp[2], uRamp[1], step(uStep.x, L + e)); col = mix(col, uRamp[0], step(uStep.y, L + e));
      ${o.snow ? `{ float edge = uSnowLine + (vnoise(vW.xz * 0.9) - 0.5) * 2.2 + (1.0 - vN.y) * 1.6; float s = step(edge, vW.y + e * 1.5) * step(0.34, vN.y + e * 0.6);
        vec3 sc = mix(uSnow[2], uSnow[1], step(0.24, L + e)); sc = mix(sc, uSnow[0], step(0.5, L + e)); col = mix(col, sc, s); }` : ''}
      float hz = clamp((length(cameraPosition - vW) - uNear) / (uFar - uNear), 0.0, 1.0) * uFog * ${(o.haze ?? 1).toFixed(2)};
      hz = floor(hz * 20.0 + n) / 20.0; col = mix(col, uHaze, hz);
      ${role === 'cloud' ? '' : 'float sy = (gl_FragCoord.y + uY0) / uH; col = mix(col, uGround, step(0.5, 1.0 - smoothstep(uCut.x, uCut.y, sy) + (n - 0.5) * 0.85));'}
      gl_FragColor = vec4(col, 1.0);`);
  };
  cache.set(key, m); return m;
}
