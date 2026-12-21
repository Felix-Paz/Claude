/** Paper-model kit: simple solids, merged by ink so a whole landscape is a handful of draw calls. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ink, press, type InkOpts } from './print';
import type { Role } from './theme';

export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function noise2(x: number, y: number) {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
export const fbm = (x: number, y: number, o = 4) => { let a = 0, w = 0.5; for (let k = 0; k < o; k++) { a += noise2(x, y) * w; x = x * 2.03 + 17; y = y * 2.03 + 9; w *= 0.5; } return a; };

type V3 = [number, number, number];
export interface Put { at?: V3; rot?: V3; size?: number | V3 }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Z = new THREE.Vector3();
const matrix = ({ at = [0, 0, 0], rot = [0, 0, 0], size = 1 }: Put) => M.compose(P.set(...at), Q.setFromEuler(E.set(...rot)), typeof size === 'number' ? Z.setScalar(size) : Z.set(...size)).clone();

export class Kit {
  private bins = new Map<string, { role: Role; o: InkOpts; g: THREE.BufferGeometry[] }>();
  constructor(readonly group = new THREE.Group()) {}
  add(role: Role, g: THREE.BufferGeometry, put: Put = {}, o: InkOpts = {}) {
    let x = g.index ? g.toNonIndexed() : g.clone(); x.applyMatrix4(matrix(put));
    for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k);
    if (o.flat !== false) x.computeVertexNormals();
    const key = role + JSON.stringify(o); let b = this.bins.get(key); if (!b) this.bins.set(key, (b = { role, o, g: [] })); b.g.push(x); return this;
  }
  box(role: Role, w: number, h: number, d: number, at: V3, rot?: V3, o?: InkOpts) { return this.add(role, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), { at, rot }, o); }
  cyl(role: Role, r0: number, r1: number, h: number, at: V3, n = 10, rot?: V3, o?: InkOpts) { return this.add(role, new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0), { at, rot }, o); }
  cone(role: Role, r: number, h: number, at: V3, n = 7, rot?: V3, o?: InkOpts) { return this.add(role, new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0), { at, rot }, o); }
  ball(role: Role, r: number, at: V3, squash: V3 = [1, 1, 1], detail = 1, o?: InkOpts) { return this.add(role, new THREE.IcosahedronGeometry(r, detail), { at, size: squash }, o); }
  /** Gable roof: ridge along x. */
  gable(role: Role, w: number, h: number, d: number, at: V3, rot?: V3) {
    const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    return this.add(role, new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2), { at, rot });
  }
  hip(role: Role, w: number, h: number, d: number, at: V3, rot?: V3) { return this.add(role, new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), { at, rot, size: [w, h, d] }); }
  /** A limb between two points. */
  limb(role: Role, a: V3, b: V3, r0: number, r1: number, n = 6, o?: InkOpts) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, n).translate(0, l / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.add(role, g, { at: a }, o);
  }
  land(role: Role, w: number, d: number, nx: number, nz: number, at: V3, f: (x: number, z: number) => number, o?: InkOpts) {
    const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, f(p.getX(i) + at[0], p.getZ(i) + at[2]));
    return this.add(role, g, { at }, o);
  }
  build(): THREE.Group {
    for (const b of this.bins.values()) { const m = new THREE.Mesh(mergeGeometries(b.g), ink(b.role, b.o)); m.castShadow = b.role !== 'water'; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    this.bins.clear(); return this.group;
  }
}

/** Things that glow after dark: windows, lamps. */
export const glow = new THREE.MeshBasicMaterial({ color: 0xffd45a });
glow.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { uCut: press.uCut, uH: press.uH, uY0: press.uY0, uPx: press.uPx });
  s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec2 uCut; uniform float uH, uY0, uPx; float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main() { if (1.0 - smoothstep(uCut.x, uCut.y, (gl_FragCoord.y + uY0) / uH) + (h21(floor(gl_FragCoord.xy / uPx)) - 0.5) * 0.85 > 0.5) discard;`);
};
export function windows(list: { at: V3; w: number; h: number; ry?: number }[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glow, list.length);
  list.forEach((x, i) => m.setMatrixAt(i, matrix({ at: x.at, rot: [0, x.ry ?? 0, 0], size: [x.w, x.h, 1] }))); m.frustumCulled = false; return m;
}

// Trees, each cut the way it grows in its own place.
export function poplar(k: Kit, x: number, y: number, z: number, h: number, r = rng(x * 99)) { k.cyl('stone', 0.05 * h * 0.4, 0.03 * h * 0.4, h * 0.25, [x, y, z], 5); for (let i = 0; i < 4; i++) k.ball('leaf', h * (0.15 - i * 0.022), [x + (r() - 0.5) * 0.06 * h, y + h * (0.27 + i * 0.19), z], [0.85, 1.75, 0.85], 1, { sway: 0.012 }); }
export function willow(k: Kit, x: number, y: number, z: number, h: number, r = rng(x * 31 + z)) {
  k.limb('stone', [x, y, z], [x + 0.08 * h, y + h * 0.55, z], 0.05 * h, 0.03 * h);
  k.ball('leaf', h * 0.34, [x + 0.08 * h, y + h * 0.72, z], [1.15, 0.72, 1.05], 1, { sway: 0.03 });
  for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.28 + r() * 0.3, d = h * (0.28 + r() * 0.12), l = h * (0.34 + r() * 0.24); k.add('leaf', new THREE.ConeGeometry(h * 0.075, l, 5).rotateX(Math.PI).translate(0, -l / 2, 0), { at: [x + 0.08 * h + Math.cos(a) * d, y + h * 0.7, z + Math.sin(a) * d] }, { sway: 0.05 }); }
}
export function round(k: Kit, x: number, y: number, z: number, h: number, role: Role = 'leaf', r = rng(x * 53 + z * 7)) {
  k.limb('stone', [x, y, z], [x + (r() - 0.5) * 0.1 * h, y + h * 0.5, z], 0.045 * h, 0.028 * h);
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), d = i ? 0.2 * h : 0; k.ball(role, h * (i ? 0.17 + r() * 0.06 : 0.26), [x + Math.cos(a) * d, y + h * (0.66 + r() * 0.16), z + Math.sin(a) * d], [1.1, 0.85, 1.1], 1, { sway: 0.02 }); }
}
export function fir(k: Kit, x: number, y: number, z: number, h: number, o: InkOpts = {}) { for (let i = 0; i < 3; i++) k.cone('leaf', h * (0.23 - i * 0.055), h * 0.48, [x, y + h * (0.1 + i * 0.25), z], 7, [0, i + x, 0], { sway: 0.008, ...o }); k.cyl('stone', 0.03 * h, 0.03 * h, h * 0.15, [x, y, z], 5); }
/** Trees at the end of the continent grow sideways, combed by the west wind. */
export function flag(k: Kit, x: number, y: number, z: number, h: number, r = rng(x * 71 + z)) {
  const p: V3[] = [[x, y, z], [x + 0.16 * h, y + 0.32 * h, z], [x + 0.42 * h, y + 0.55 * h, z], [x + 0.8 * h, y + 0.68 * h, z]];
  for (let i = 0; i < 3; i++) k.limb('stone', p[i], p[i + 1], h * (0.06 - i * 0.016), h * (0.044 - i * 0.014));
  for (let i = 0; i < 9; i++) { const t = i / 8; k.ball('leaf', h * (0.17 - Math.abs(t - 0.35) * 0.1), [x + h * (0.24 + t * 0.86), y + h * (0.56 + t * 0.2 + (r() - 0.5) * 0.08), z + (r() - 0.5) * 0.24 * h], [1.7, 0.6, 1], 1, { sway: 0.03 }); }
}
/** Caldén: short trunk, wide flat crown. */
export function calden(k: Kit, x: number, y: number, z: number, h: number, r = rng(x * 17 + z * 3)) {
  const top: V3 = [x + 0.03 * h, y + 0.34 * h, z]; k.limb('stone', [x, y, z], top, 0.075 * h, 0.055 * h, 7);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + 0.4, d = h * (0.3 + r() * 0.26), e: V3 = [x + Math.cos(a) * d, y + h * (0.62 + r() * 0.12), z + Math.sin(a) * d * 0.7]; k.limb('stone', top, e, 0.035 * h, 0.012 * h, 5); k.ball('leaf', h * (0.17 + r() * 0.05), [e[0], e[1] + 0.04 * h, e[2]], [1.55, 0.58, 1.3], 1, { sway: 0.015 }); }
  k.ball('leaf', 0.24 * h, [x, y + 0.8 * h, z], [1.7, 0.55, 1.4], 1, { sway: 0.015 });
}
export function fence(k: Kit, x0: number, x1: number, z: number, f: (x: number) => number, h = 0.7) { const n = Math.round((x1 - x0) / 1.5); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; k.box('stone', 0.07, h, 0.07, [x, f(x), z]); if (i) for (const q of [0.45, 0.8]) k.limb('stone', [x - (x1 - x0) / n, f(x - (x1 - x0) / n) + h * q, z], [x, f(x) + h * q, z], 0.012, 0.012, 3); } }
