/** Seven places, one stand-in for anywhere else. World units are roughly two metres; the camera stands at z = 24 looking up the z axis. */
import * as THREE from 'three';
import { Kit, calden, fbm, fence, fir, flag, noise2, poplar, rng, round, willow, windows } from './kit';
import { ink } from './print';
import type { SceneId } from '../engine/places';

export interface Built { group: THREE.Group; tick?: (t: number, wind: number, dt: number) => void; snowLine?: (m: number) => number; lamps?: THREE.Object3D[]; camera?: { y?: number; look?: number; x?: number } }
type V3 = [number, number, number];
const flat = (k: Kit, y = 0) => k.land('grass', 160, 34, 40, 10, [0, 0, 12], () => y);

function delta(): Built {
  const k = new Kit(), r = rng(4), win: { at: V3; w: number; h: number; ry?: number }[] = [];
  k.add('water', new THREE.PlaneGeometry(220, 120).rotateX(-Math.PI / 2), { at: [0, -0.35, -30] });
  const bank = (x: number, z: number) => { const c = 4.2 + Math.sin(x * 0.18) * 1.4; return z > c ? 0.05 + Math.min(1, (z - c) * 0.35) * 0.55 + noise2(x, z) * 0.12 : -0.8; };
  k.land('grass', 120, 22, 110, 22, [0, 0, 12], bank);
  k.land('grass', 150, 14, 90, 10, [0, 0, -19], (x, z) => (z < -14.5 - Math.sin(x * 0.2) ? 0.15 + noise2(x * 0.5, z) * 0.3 : -0.8));
  k.land('far', 220, 8, 60, 4, [0, 0, -44], (x) => 1.2 + fbm(x * 0.09, 3) * 2.6);
  // The house on stilts, as they build them where the river rises.
  const hx = 2.1, hz = 1.4; for (const [a, b] of [[-1.25, -0.9], [1.25, -0.9], [-1.25, 0.9], [1.25, 0.9], [0, 0.9]]) k.box('stone', 0.16, 2.2, 0.16, [hx + a, -0.8, hz + b]);
  k.box('stone', 3.5, 0.14, 2.9, [hx, 1.3, hz + 0.3]); k.box('wall', 2.7, 1.7, 1.9, [hx, 1.42, hz]); k.gable('roof', 3.3, 1.15, 2.7, [hx, 3.1, hz]); k.box('stone', 0.34, 1, 0.34, [hx + 0.75, 3.45, hz - 0.35]);
  for (let i = 0; i <= 6; i++) k.box('wall', 0.06, 0.55, 0.06, [hx - 1.65 + i * 0.55, 1.44, hz + 1.7]); k.box('wall', 3.4, 0.07, 0.07, [hx, 1.98, hz + 1.7]);
  for (let i = 0; i < 5; i++) k.box('stone', 0.8, 0.08, 0.24, [hx - 2.1 - i * 0.12, 1.15 - i * 0.26, hz + 1 + i * 0.12]);
  win.push({ at: [hx - 0.72, 2.32, hz + 0.96], w: 0.52, h: 0.68 }, { at: [hx + 0.72, 2.32, hz + 0.96], w: 0.52, h: 0.68 }); k.box('roof', 0.55, 1.15, 0.05, [hx, 1.44, hz + 0.95]);
  // Dock and boat
  k.box('stone', 0.7, 0.08, 4.6, [-1.6, 0.12, 2.6]); for (let i = 0; i < 4; i++) k.box('stone', 0.1, 1.1, 0.1, [-1.9 + (i % 2) * 0.6, -0.5, 0.6 + Math.floor(i / 2) * 2.4]);
  willow(k, -4.1, 0.3, 5.2, 3.7); willow(k, 6.8, -0.1, -0.5, 5.4); willow(k, 11.5, 0, 3.5, 5); willow(k, -9.5, 0, 2.5, 6);
  for (let i = 0; i < 16; i++) { const x = -40 + i * 5.4 + r() * 3; (r() > 0.5 ? poplar : round)(k, x, 0.2, -18 - r() * 4, 3.4 + r() * 2.6); }
  for (let i = 0; i < 90; i++) { const x = -14 + r() * 28, z = 3.7 + Math.sin(x * 0.18) * 1.4 + r() * 0.7, h = 0.6 + r() * 0.9; if (Math.abs(x + 1.9) > 0.7) k.add('leaf', new THREE.ConeGeometry(0.035, h, 3).translate(0, h / 2, 0), { at: [x, -0.1, z], rot: [0, 0, (r() - 0.5) * 0.3] }, { sway: 0.16 }); }
  const g = k.build(), b = new Kit(); b.add('roof', new THREE.CylinderGeometry(0.42, 0.2, 2.3, 8, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), { size: [1, 0.8, 1] }); b.box('wall', 0.5, 0.06, 0.62, [0, 0, 0]); const boat = b.build(); boat.position.set(-3.5, -0.18, 1); g.add(boat);
  const lamps = [windows(win)]; g.add(...lamps);
  return { group: g, lamps, tick: (t) => { boat.position.y = -0.18 + Math.sin(t * 1.1) * 0.04; boat.rotation.z = Math.sin(t * 0.9) * 0.03; boat.rotation.y = 0.2 + Math.sin(t * 0.2) * 0.06; } };
}

function river(): Built {
  const k = new Kit(), r = rng(8), win: { at: V3; w: number; h: number; ry?: number }[] = [];
  k.add('water', new THREE.PlaneGeometry(260, 150).rotateX(-Math.PI / 2), { at: [0, -1.35, -70] });
  const hill = (x: number, z: number) => 0.1 - Math.max(0, -z - 3.5) * 0.3 + fbm(x * 0.12, z * 0.12) * 0.7; // the barranca
  k.land('grass', 130, 40, 90, 34, [0, 0, 6], (x, z) => Math.max(-2, hill(x, z)));
  // Neo-gothic cathedral with its single spire
  const cx = 3.1, cz = -2.4, y = 0.2; k.box('stone', 1.5, 4.2, 1.5, [cx, y, cz + 2.3]); k.box('stone', 2.7, 2.4, 5, [cx, y, cz - 0.6]); k.gable('roof', 5, 1.5, 2.95, [cx, y + 2.4, cz - 0.6], [0, Math.PI / 2, 0]);
  k.box('stone', 1.24, 1.5, 1.24, [cx, y + 4.2, cz + 2.3]); k.add('roof', new THREE.ConeGeometry(0.78, 4.4, 8).translate(0, 2.2, 0), { at: [cx, y + 5.7, cz + 2.3], rot: [0, 0.39, 0] });
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { k.cone('roof', 0.17, 1.1, [cx + a * 0.62, y + 5.6, cz + 2.3 + b * 0.62], 4); k.box('stone', 0.26, 1.7, 0.26, [cx + a * 0.62, y + 4, cz + 2.3 + b * 0.62]); k.cone('roof', 0.2, 0.9, [cx + a * 1.35, y + 2.7, cz + 1.9], 4); k.box('stone', 0.32, 2.8, 0.32, [cx + a * 1.35, y, cz + 1.9]); }
  k.box('metal', 0.05, 0.55, 0.05, [cx, y + 10.05, cz + 2.3]); k.box('metal', 0.32, 0.05, 0.05, [cx, y + 10.35, cz + 2.3]);
  k.add('roof', new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20).rotateX(Math.PI / 2), { at: [cx, y + 3.2, cz + 3.07] });
  win.push({ at: [cx, y + 5.0, cz + 2.94], w: 0.3, h: 0.95 }, { at: [cx, y + 0.62, cz + 3.07], w: 0.52, h: 1.15 });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) win.push({ at: [cx + s * 1.37, y + 1.35, cz + 1 - i * 1.05], w: 0.32, h: 1.2, ry: (s * Math.PI) / 2 });
  // Old quarter: low houses down the slope
  for (let i = 0; i < 17; i++) { const x = -21 + i * 2.7 + r(), z = -4.8 - r() * 2.6; if (Math.abs(x - cx) < 2.6) continue; const w = 1.4 + r(), h = 0.9 + r() * 0.8, yy = hill(x, z) - 0.2; k.box('wall', w, h, 1.5, [x, yy, z]); (r() > 0.4 ? k.hip.bind(k) : k.gable.bind(k))('accent', w * 1.15, 0.7, 1.8, [x, yy + h, z]); if (r() > 0.4) win.push({ at: [x - 0.3, yy + h * 0.55, z + 0.76], w: 0.24, h: 0.34 }); }
  round(k, -1.2, 0.3, -0.6, 2.9); round(k, 6.1, 0.2, -0.4, 4.2); round(k, -4.9, 0.3, 1.6, 3.9); round(k, 8.8, 0.2, 1.6, 5.2); round(k, 13, 0.1, -1, 5); round(k, -11, 0.2, 0, 5.2); poplar(k, -3, 0, -2.6, 3.4); poplar(k, 5.2, -0.3, -3.6, 4);
  k.land('far', 240, 6, 50, 2, [30, 0, -128], (x) => -1.3 + fbm(x * 0.05, 7) * 2.2);
  const g = k.build(), boats: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) { const b = new Kit(); b.add('wall', new THREE.BoxGeometry(1.3, 0.24, 0.4)); const s = new THREE.Shape([new THREE.Vector2(0, 0.2), new THREE.Vector2(0, 2.3), new THREE.Vector2(0.95, 0.3)]); b.add('metal', new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false })); const s2 = new THREE.Shape([new THREE.Vector2(-0.08, 0.3), new THREE.Vector2(-0.08, 1.9), new THREE.Vector2(-0.7, 0.3)]); b.add(i % 3 ? 'metal' : 'accent', new THREE.ExtrudeGeometry(s2, { depth: 0.03, bevelEnabled: false })); const o = b.build(); o.position.set(-15 + i * 6.3, -1.25, -36 - (i % 3) * 9); o.scale.setScalar(1.5); g.add(o); boats.push(o); }
  const lamps = [windows(win)]; g.add(...lamps);
  return { group: g, lamps, tick: (t, w, dt) => boats.forEach((b, i) => { b.position.x += dt * (0.06 + w * 0.22); if (b.position.x > 24) b.position.x = -24; b.rotation.z = -0.05 - w * 0.16 + Math.sin(t + i) * 0.03; }) };
}

function city(): Built {
  const k = new Kit(), r = rng(21), win: { at: V3; w: number; h: number; ry?: number }[] = [];
  k.land('water', 200, 60, 10, 10, [0, 0, -6], () => 0); // Avenida 9 de Julio, wide as a river
  // The Obelisk: 67.5 m, square, with a sharp cap
  const ox = 3.35, oz = 0.5; k.add('stone', new THREE.CylinderGeometry(0.47, 0.72, 9.4, 4).rotateY(Math.PI / 4).translate(0, 4.7, 0), { at: [ox, 0.3, oz] }); k.add('stone', new THREE.ConeGeometry(0.47, 0.85, 4).rotateY(Math.PI / 4).translate(0, 0.42, 0), { at: [ox, 9.7, oz] }); k.box('stone', 1.9, 0.3, 1.9, [ox, 0, oz]); k.cyl('grass', 2.5, 2.4, 0.14, [ox, 0, oz], 24);
  win.push({ at: [ox, 9.35, oz + 0.36], w: 0.13, h: 0.28 });
  const tower = (x: number, z: number, w: number, d: number, h: number, role: 'wall' | 'far' | 'stone' | 'roof', top = 0) => {
    k.box(role, w, h, d, [x, 0, z]); k.box(role, w * 1.05, 0.12, d * 1.05, [x, h, z]);
    if (top === 1) { k.box(role, w * 0.6, h * 0.12, d * 0.6, [x, h, z]); k.cyl('metal', 0.03, 0.02, 1.2, [x, h * 1.12, z], 4); } if (top === 2) { k.cyl(role, w * 0.3, w * 0.3, 0.7, [x, h, z], 10); k.ball('roof', w * 0.33, [x, h + 0.75, z], [1, 1.15, 1], 2); k.cyl('metal', 0.03, 0.02, 0.9, [x, h + 1.1, z], 4); } if (top === 3) k.cyl('stone', 0.32, 0.32, 0.55, [x + w * 0.2, h, z], 8);
    const nx = Math.max(2, Math.round(w / 0.5)), ny = Math.floor((h - 0.7) / 0.6); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (r() > 0.52) win.push({ at: [x - w / 2 + ((i + 0.5) * w) / nx, 0.8 + j * 0.6, z + d / 2 + 0.02], w: 0.18, h: 0.3 });
  };
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = 3 - i * 5.2, x = s * (4.9 + i * 0.16) + (s > 0 ? 1.4 : 0); tower(x + s * 0.9, z, 2.5 + r(), 3.8, (s < 0 ? 2.7 + i * 0.16 : 4.4) + r() * (s < 0 ? 1.7 : 3.4), i % 2 ? 'wall' : 'stone', [3, 2, 0, 1, 3][i % 5]); }
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) tower(s * (9.5 + (i % 4) * 3.4 + r()), 1 - Math.floor(i / 4) * 7 - r() * 2, 2.6 + r(), 3, (s < 0 ? 2.6 : 3.6) + r() * (s < 0 ? 3 : 6), (['stone', 'wall', 'far'] as const)[i % 3], [0, 3, 1][i % 3]);
  for (let i = 0; i < 22; i++) { const x = -34 + i * 3.2; tower(x, -52 - r() * 8, 2.6, 3, 5 + r() * 10 * (Math.abs(x) < 6 ? 0.45 : 1), 'far', i % 4 === 0 ? 1 : 0); }
  // Jacarandas along the median, violet in November
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { round(k, ox + s * (2.5 + i * 0.07), 0, 5.5 - i * 4.6, 2.5 + r() * 0.5); }
  k.box('grass', 1.1, 0.12, 50, [ox - 2.6, 0, -14]); k.box('grass', 1.1, 0.12, 50, [ox + 2.6, 0, -14]);
  const g = k.build(), cars: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) { const c = new Kit(); const bus = i % 4 === 0; c.box(bus ? 'accent' : i % 2 ? 'accent' : 'metal', bus ? 0.72 : 0.46, bus ? 0.72 : 0.24, bus ? 1.9 : 0.95, [0, 0.08, 0]); c.box(bus ? 'metal' : 'roof', bus ? 0.74 : 0.4, bus ? 0.26 : 0.2, bus ? 1.7 : 0.5, [0, bus ? 0.42 : 0.32, 0]); const o = c.build(); o.position.set(ox + (i % 2 ? 1 : -1) * (0.98 + 0.85 * 3.1), 0, 8 - i * 6); g.add(o); cars.push(o); }
  const lamps = [windows(win)]; g.add(...lamps);
  return { group: g, lamps, tick: (_, __, dt) => cars.forEach((c, i) => { const s = i % 2 ? -1 : 1; c.position.z += s * dt * (i % 4 ? 1.7 : 1.1); if (c.position.z > 12) c.position.z = -40; if (c.position.z < -40) c.position.z = 12; }) };
}

function mountain(): Built {
  const k = new Kit(), r = rng(12), win: { at: V3; w: number; h: number; ry?: number }[] = [];
  // Cerro Catedral: a wall of granite needles over a broad flank
  const flank = (x: number, z: number) => { const d = -z - 10; if (d < 0) return 0; const up = Math.min(1, d / 24), ridge = 3.4 + 5 * Math.exp(-(((x - 7) / 8.5) ** 2)) + 1.7 * Math.exp(-(((x + 13) / 6) ** 2)) + Math.sin(x * 0.7) * 0.5, gully = Math.abs(noise2(x * 0.62, 3) - 0.5) * 2; return ridge * up ** 1.35 * (0.8 + fbm(x * 0.35, z * 0.16) * 0.42) - gully * up * (1 - up * 0.4) * 1.5 + Math.max(0, d) * 0.02; };
  k.land('stone', 84, 30, 120, 40, [0, 0, -25], (x, z) => flank(x, z), { snow: true });
  // The needles stand in families, tallest first, leaning on one another
  const needles: [number, number, number][] = [[6.6, 5.6, 5], [9.4, 4.2, 4], [3.4, 3.1, 4], [12.6, 3, 3], [0.2, 1.9, 3], [16.5, 2.4, 3], [-4.5, 1.2, 2], [-11, 2, 3], [-15, 1.5, 3], [21, 2, 3]];
  for (const [x0, h0, n] of needles) for (let i = 0; i < n; i++) { const x = x0 + (i ? (r() - 0.5) * 2.6 : 0), z = -34 + (r() - 0.5) * 1.6, h = h0 * (i ? 0.45 + r() * 0.34 : 1), w = 0.62 + h * 0.13 + r() * 0.2; k.add('stone', new THREE.CylinderGeometry(w * 0.16, w, h + 1.6, 5, 3).translate(0, (h + 1.6) / 2 - 1.6, 0), { at: [x, flank(x, z), z], rot: [0, r() * 3, (r() - 0.5) * 0.14] }, { snow: true }); }
  k.land('far', 170, 10, 80, 5, [-6, 0, -62], (x) => 2.4 + fbm(x * 0.11, 5) * 8, { snow: true }); k.land('far', 170, 8, 60, 4, [20, 0, -48], (x) => 1 + fbm(x * 0.15, 11) * 5, { snow: true });
  const near = (x: number, z: number) => fbm(x * 0.16, z * 0.16) * 1.2 - 0.3 + Math.max(0, -z - 6) * 0.11;
  k.land('grass', 100, 44, 70, 30, [0, 0, 8], near, { snow: true });
  for (let i = 0; i < 260; i++) { const x = -26 + r() * 52, z = -2 - r() * 17, g = near(x, z), f = z < -10 ? flank(x, z) : 0, y = Math.max(g, f); if (Math.abs(x + 1.05 + (z - 1.5) * 0.18) < 1.2 || y > 3.2) continue; fir(k, x, y - 0.1, z, 1 + r() * 0.9, { snow: true }); }
  fir(k, -3.9, 0.2, 4.6, 3.3, { snow: true }); fir(k, -5.1, 0.1, 2.4, 3, { snow: true }); fir(k, 0.9, 0.1, 0.5, 2, { snow: true }); fir(k, 7.2, 0.1, 4.4, 4.4, { snow: true }); fir(k, 10.5, 0, 1, 4, { snow: true }); fir(k, -8.4, 0, 1.5, 4.2, { snow: true });
  // Stone-and-timber refuge
  const x = 3, z = 1.2, y = near(x, z) - 0.1; k.box('stone', 2.3, 0.7, 1.6, [x, y, z]); k.box('wall', 2.3, 0.9, 1.6, [x, y + 0.7, z]); k.gable('roof', 2.8, 1.5, 2.3, [x, y + 1.55, z]); k.box('stone', 0.3, 1, 0.3, [x - 0.7, y + 2, z - 0.2]);
  win.push({ at: [x - 0.6, y + 1.15, z + 0.82], w: 0.4, h: 0.42 }, { at: [x + 0.55, y + 1.15, z + 0.82], w: 0.4, h: 0.42 });
  // Chairlift line
  const a = new THREE.Vector3(-1.3, 1.4, 1.5), b = new THREE.Vector3(4.6, 9.6, -31), pts = [0, 0.2, 0.42, 0.66, 1].map((q) => { const p = a.clone().lerp(b, q); const gy = p.z < -10 ? flank(p.x, p.z) : near(p.x, p.z); return new THREE.Vector3(p.x, gy + 2.2 - q * 0.5, p.z); });
  pts.forEach((p, i) => { const gy = p.z < -10 ? flank(p.x, p.z) : near(p.x, p.z); k.limb('metal', [p.x, gy - 0.3, p.z], [p.x, p.y, p.z], 0.075, 0.055, 6); k.box('metal', 1.1, 0.09, 0.09, [p.x, p.y, p.z]); if (i) for (const s of [-0.5, 0.5]) k.limb('metal', [pts[i - 1].x + s, pts[i - 1].y, pts[i - 1].z], [p.x + s, p.y, p.z], 0.014, 0.014, 3); });
  const g = k.build(), curve = new THREE.CurvePath<THREE.Vector3>(); for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i])); const cabins: THREE.Group[] = [];
  for (let i = 0; i < 14; i++) { const c = new Kit(); c.box('metal', 0.02, 0.42, 0.02, [0, -0.42, 0]); c.box('accent', 0.4, 0.34, 0.3, [0, -0.76, 0]); const o = c.build(); g.add(o); cabins.push(o); }
  const lamps = [windows(win)]; g.add(...lamps); const v = new THREE.Vector3(); let run = 0;
  return { group: g, lamps, snowLine: (m) => (m - 1030) / 118 + 0.4, tick: (t, w, dt) => { run += dt * (w > 0.85 ? 0 : 0.012); cabins.forEach((c, i) => { const up = i % 2 === 0, q = (((i / 14 + (up ? run : -run)) % 1) + 1) % 1; curve.getPointAt(q, v); c.position.set(v.x + (up ? 0.5 : -0.5), v.y, v.z); c.rotation.z = Math.sin(t * 1.4 + i) * (0.03 + w * 0.16); }); } };
}

function cape(): Built {
  const k = new Kit(), r = rng(33), win: { at: V3; w: number; h: number; ry?: number }[] = [];
  k.add('water', new THREE.PlaneGeometry(260, 160).rotateX(-Math.PI / 2), { at: [0, -1.1, -70] });
  const top = (x: number, z: number) => { const edge = -4.5 + x * 0.28 + Math.sin(x * 0.7) * 0.8; const y = -0.1 + fbm(x * 0.15, z * 0.2) * 0.6 + Math.max(0, x - 1) * 0.09; return z < edge ? Math.max(-3.4, y - (edge - z) * 3.4) : y; };
  k.land('stone', 90, 44, 130, 70, [0, 0, 8], (x, z) => top(x, z) - 0.06); k.land('grass', 90, 40, 130, 60, [0, 0, 10], (x, z) => { const e = -4.1 + x * 0.28 + Math.sin(x * 0.7) * 0.8; return z < e ? -4 : top(x, z) + 0.05; });
  k.land('stone', 40, 14, 40, 14, [22, 0, -34], (x, z) => Math.max(-3.2, 2.6 - Math.abs(z + 34) * 0.9 - Math.max(0, 12 - x) * 0.75 + fbm(x * 0.4, z * 0.4) * 1.2)); // Cabo Domingo across the bay
  // Lighthouse
  const x = 3.1, z = -1.2, y = top(x, z) - 0.1; k.cyl('wall', 1.0, 0.92, 0.5, [x, y, z], 14); for (let i = 0; i < 5; i++) k.cyl(i % 2 ? 'roof' : 'wall', 0.72 - i * 0.065, 0.66 - i * 0.065, 1.12, [x, y + 0.5 + i * 1.12, z], 14); k.cyl('metal', 0.62, 0.62, 0.12, [x, y + 6.1, z], 14); k.cyl('metal', 0.3, 0.3, 0.62, [x, y + 6.2, z], 8); k.cone('roof', 0.46, 0.55, [x, y + 6.82, z], 12); k.cyl('metal', 0.02, 0.02, 0.5, [x, y + 7.3, z], 4);
  win.push({ at: [x, y + 6.52, z + 0.31], w: 0.36, h: 0.44 }, { at: [x, y + 2.1, z + 0.64], w: 0.2, h: 0.36 }, { at: [x, y + 4.3, z + 0.5], w: 0.18, h: 0.32 });
  k.box('wall', 2.1, 0.95, 1.4, [x + 2.1, y + 0.1, z + 0.2]); k.gable('roof', 2.4, 0.75, 1.8, [x + 2.1, y + 1.05, z + 0.2]); win.push({ at: [x + 1.7, y + 0.6, z + 0.92], w: 0.28, h: 0.34 });
  flag(k, -3.8, top(-3.8, 3.8), 3.8, 2.7); flag(k, 4.6, top(4.6, 5), 5, 2.3); flag(k, -9, top(-9, 2), 2, 3.2); flag(k, 10, top(10, 3.4), 3.4, 3); flag(k, -6.2, top(-6.2, 0.2), 0.2, 2);
  for (let i = 0; i < 260; i++) { const a = -20 + r() * 40, b = -3.5 + r() * 12, yy = top(a, b); if (b > -3 + a * 0.28) k.add('grass', new THREE.ConeGeometry(0.13, 0.42 + r() * 0.34, 4).translate(0, 0.2, 0), { at: [a, yy, b], rot: [0, r() * 3, -0.3] }, { sway: 0.3 }); }
  fence(k, -12, 0, 1.2, (q) => top(q, 1.2), 0.62);
  const g = k.build(), beam = new THREE.Group(); const bm = new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide }); for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.5, 17, 20, 1, true).rotateZ((s * Math.PI) / 2).translate(s * 8.5, 0, 0), bm); beam.add(c); } beam.position.set(x, y + 6.5, z); g.add(beam);
  const gulls: THREE.Mesh[] = []; for (let i = 0; i < 5; i++) { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.5, 0.18, 0.05, -0.12, 0.02, 0.16, 0, 0, 0, 0.12, 0.02, 0.16, 0.5, 0.18, 0.05], 3)); s.computeVertexNormals(); const m = new THREE.Mesh(s, ink('metal', { lift: 0.5 })); g.add(m); gulls.push(m); }
  const lamps: THREE.Object3D[] = [windows(win), beam]; g.add(lamps[0]);
  return { group: g, lamps, tick: (t, w) => { beam.rotation.y = t * 0.5; gulls.forEach((b, i) => { b.position.set(-1 + Math.sin(t * 0.16 + i * 1.9) * 6, 4.6 + i * 0.5 + Math.sin(t * 0.5 + i) * 0.5, -7 + Math.cos(t * 0.16 + i * 1.9) * 5); b.rotation.y = t * 0.16 + i * 1.9; b.scale.set(1, 1 + Math.sin(t * (5 + w * 3) + i * 2) * 0.9, 1); }); } };
}

function beach(): Built {
  const k = new Kit(), r = rng(5);
  k.add('water', new THREE.PlaneGeometry(260, 150).rotateX(-Math.PI / 2), { at: [0, -0.25, -76] });
  const sand = (x: number, z: number) => { const s = z + 3.5 + Math.sin(x * 0.12) * 2; return s < 0 ? -0.6 : Math.min(0.7, s * 0.085) + fbm(x * 0.25, z * 0.3) * 0.5 - 0.1; };
  k.land('stone', 120, 44, 100, 50, [0, 0, 12], sand, { lift: 0.12 });
  // La Mano: five fingertips coming up out of the sand (Mario Irarrázabal, 1982)
  const finger = (x: number, z: number, h: number, r0: number, lx: number, lz: number) => {
    const N = 26, R = 18, pos: number[] = [], idx: number[] = [], y0 = sand(x, z) - 0.5, curve = (t: number): V3 => [x + lx * t ** 1.5, y0 + h * t, z + lz * t * t - 0.12 * Math.sin(t * 3.1) * h * 0.2];
    // Cross-section of a real finger: thick at the root, pinched between joints, tapering to a flat pad
    const width = (t: number) => (1.12 - t * 0.3 + 0.07 * Math.exp(-(((t - 0.42) / 0.07) ** 2)) + 0.06 * Math.exp(-(((t - 0.72) / 0.06) ** 2))) * (t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : 1);
    for (let i = 0; i <= N; i++) { const t = i / N < 0.8 ? i / N : 0.8 + 0.2 * Math.sin((((i / N - 0.8) / 0.2) * Math.PI) / 2), c = curve(t), w = Math.max(0.001, width(t)) * r0; for (let j = 0; j < R; j++) { const a = (j / R) * Math.PI * 2; pos.push(c[0] + Math.cos(a) * w * 1.12, c[1], c[2] + Math.sin(a) * w * (0.92 - 0.2 * t)); if (i < N) { const p = i * R + j, q = i * R + ((j + 1) % R); idx.push(p, p + R, q, q, p + R, q + R); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); k.add('wall', g, {}, { flat: false });
    const n = curve(0.845), nw = width(0.8) * r0; k.ball('stone', 1, [n[0], n[1] - 0.02, n[2] + nw * 0.52], [nw * 0.86, h * 0.093, nw * 0.3], 3, { flat: false }); k.ball('metal', 1, [n[0], n[1] + 0.015, n[2] + nw * 0.56], [nw * 0.72, h * 0.083, nw * 0.3], 3, { flat: false });
    for (const [t, q] of [[0.7, 0.8], [0.745, 0.62], [0.4, 0.86], [0.44, 0.7]] as const) { const c = curve(t), w = width(t) * r0; k.add('stone', new THREE.TorusGeometry(w * 1.12 * q, 0.022, 4, 14, Math.PI * 0.7).rotateZ(Math.PI * 1.15).rotateX(-0.25), { at: [c[0], c[1] + w * 0.5, c[2] + w * 0.66] }); }
  };
  finger(-0.15, 2.4, 2.2, 0.5, -0.75, -0.3); finger(1.25, 1.5, 3.5, 0.52, -0.3, -0.5); finger(2.45, 1.2, 3.95, 0.54, 0, -0.5); finger(3.6, 1.5, 3.6, 0.51, 0.22, -0.45); finger(4.62, 2.3, 2.7, 0.42, 0.5, -0.25);
  k.land('far', 120, 8, 60, 4, [52, 0, -62], (x) => -0.6 + Math.max(0, x - 6) * 0.05 + fbm(x * 0.1, 2) * 2); for (let i = 0; i < 24; i++) { const x = 13 + i * 2.1 + r(); k.box('far', 1.2 + r(), 1.5 + r() * 5, 1.4, [x, 0.4, -58 - r() * 4]); }
  k.land('far', 34, 6, 30, 3, [-26, 0, -78], (x) => Math.max(-0.6, 1.8 - Math.abs(x + 26) * 0.14 + fbm(x * 0.3, 1))); k.cyl('wall', 0.4, 0.3, 3.4, [-24, 1.2, -78], 8); // Isla de Lobos and its lighthouse
  for (let i = 0; i < 26; i++) { const x = -18 + r() * 36, z = 6 + r() * 6; if (Math.abs(x - 2.2) < 4.2) continue; for (let q = 0; q < 6; q++) k.add('grass', new THREE.ConeGeometry(0.05, 0.9 + r() * 0.5, 3).translate(0, 0.4, 0), { at: [x + r() * 0.4, sand(x, z), z + r() * 0.4], rot: [0, 0, (r() - 0.5) * 0.7] }, { sway: 0.24 }); }
  const g = k.build(), foam: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) { const geo = new THREE.PlaneGeometry(120, 0.3, 120, 1).rotateX(-Math.PI / 2), p = geo.attributes.position; for (let q = 0; q < p.count; q++) p.setZ(q, p.getZ(q) * (0.4 + noise2(p.getX(q) * 0.7 + i * 9, i) * 1.5) - Math.sin(p.getX(q) * 0.12) * 2); const m = new THREE.Mesh(geo, ink('metal', { lift: 0.6 })); m.frustumCulled = false; g.add(m); foam.push(m); }
  const s = new Kit(); s.add('wall', new THREE.BoxGeometry(1.6, 0.26, 0.5)); s.add('metal', new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.2), new THREE.Vector2(0, 3), new THREE.Vector2(1.2, 0.35)]), { depth: 0.03, bevelEnabled: false })); s.add('accent', new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.1, 0.35), new THREE.Vector2(-0.1, 2.5), new THREE.Vector2(-0.9, 0.35)]), { depth: 0.03, bevelEnabled: false })); const sail = s.build(); sail.position.set(-6, -0.1, -34); sail.scale.setScalar(1.4); g.add(sail);
  return { group: g, tick: (t, w, dt) => { foam.forEach((m, i) => { const q = (t * 0.07 + i / 3) % 1; m.position.set(0, -0.2, -13 + q * 9.6); m.scale.z = 0.5 + q * 0.9; m.visible = q < 0.97; }); sail.position.x += dt * (0.05 + w * 0.25); if (sail.position.x > 26) sail.position.x = -26; sail.rotation.z = -0.06 - w * 0.14 + Math.sin(t) * 0.02; } };
}

function pampa(): Built {
  const k = new Kit(), r = rng(9); const ground = (x: number, z: number) => fbm(x * 0.05, z * 0.05) * 1.5 - 0.5 + Math.max(0, -z - 20) * 0.012;
  k.land('grass', 220, 96, 90, 50, [0, 0, -20], ground);
  // American windmill over a round Australian tank
  const mx = 3, mz = 0.2, y = ground(mx, mz), H = 6.9; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.limb('metal', [mx + a * 0.95, y, mz + b * 0.95], [mx + a * 0.1, y + H, mz + b * 0.1], 0.055, 0.04, 4);
  for (let i = 0; i < 5; i++) { const q = i / 5, w = 0.95 - 0.85 * q, w2 = 0.95 - 0.85 * (q + 0.2), h0 = y + H * q, h1 = y + H * (q + 0.2); for (const s of [-1, 1]) { k.limb('metal', [mx - w, h0, mz + s * w], [mx + w2, h1, mz + s * w2], 0.02, 0.02, 3); k.limb('metal', [mx - w, h0, mz + s * w], [mx + w, h0, mz + s * w], 0.024, 0.024, 3); k.limb('metal', [mx + s * w, h0, mz - w], [mx + s * w, h0, mz + w], 0.024, 0.024, 3); } }
  k.add('metal', new THREE.CylinderGeometry(1.9, 1.9, 0.75, 26, 1, true).translate(0, 0.37, 0), { at: [mx + 3.3, y - 0.05, mz + 0.9] }); k.cyl('water', 1.84, 1.84, 0.02, [mx + 3.3, y + 0.58, mz + 0.9], 26);
  calden(k, -4.4, ground(-4.4, 0.6) - 0.1, 0.6, 4.1); calden(k, -11.5, ground(-11.5, -9) - 0.1, -9, 5.6); calden(k, 13, ground(13, -7) - 0.1, -7, 6); calden(k, 7.5, ground(7.5, -22) - 0.1, -22, 5); calden(k, -20, ground(-20, -26), -26, 6); calden(k, 24, ground(24, -30), -30, 6); calden(k, -1.5, ground(-1.5, -40), -40, 5);
  fence(k, -30, 30, 4.9, (x) => ground(x, 4.9), 0.72);
  for (let i = 0; i < 420; i++) { const x = -22 + r() * 44, z = -10 + r() * 20; k.add('grass', new THREE.ConeGeometry(0.1, 0.5 + r() * 0.5, 4).translate(0, 0.24, 0), { at: [x, ground(x, z), z], rot: [(r() - 0.5) * 0.4, r() * 3, (r() - 0.5) * 0.4] }, { sway: 0.22 }); }
  k.land('far', 260, 8, 70, 3, [0, 0, -78], (x) => 0.7 + fbm(x * 0.05, 3) * 2.6);
  for (let i = 0; i < 9; i++) { const x = -9.5 + i * 2.6 + r() * 1.6, z = -13 - r() * 6, yy = ground(x, z), c = 'roof'; k.ball(c, 0.44, [x, yy + 0.72, z], [1.45, 0.8, 0.72], 1); k.box('wall', 0.34, 0.3, 0.28, [x - 0.8, yy + 0.72, z + 0.02]); for (const [a, b] of [[-0.42, -0.15], [0.42, -0.15], [-0.42, 0.15], [0.42, 0.15]]) k.box(c, 0.1, 0.5, 0.1, [x + a, yy, z + b]); }
  const g = k.build(), head = new THREE.Group(), w = new Kit(); for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; w.add('metal', new THREE.PlaneGeometry(0.27, 0.95).rotateY(0.5).translate(0, 0.98, 0), { rot: [0, 0, a] }, { lift: 0.24 }); } w.add('metal', new THREE.TorusGeometry(1.1, 0.025, 4, 36)); w.add('metal', new THREE.TorusGeometry(0.55, 0.02, 4, 28)); w.cyl('metal', 0.12, 0.12, 0.2, [0, 0, 0], 8, [Math.PI / 2, 0, 0]);
  const rotor = w.build(); rotor.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = (m.material as THREE.Material).clone(); const src = ink('metal', { lift: 0.24 }) as THREE.MeshLambertMaterial, me = m.material as THREE.MeshLambertMaterial; me.side = THREE.DoubleSide; me.onBeforeCompile = src.onBeforeCompile; me.customProgramCacheKey = () => 'rotor'; } });
  rotor.position.z = 0.42; const tail = new Kit(); tail.limb('metal', [0, 0, 0.3], [0, 0, -1.5], 0.03, 0.03, 4); tail.add('accent', new THREE.BoxGeometry(0.04, 0.72, 1.05), { at: [0, 0.02, -1.85] }); head.add(rotor, tail.build()); head.position.set(mx, y + H + 0.1, mz); head.rotation.y = -0.45; g.add(head);
  return { group: g, tick: (t, wind, dt) => { rotor.rotation.z -= dt * (0.12 + wind * 5.5); head.rotation.y = -0.45 + Math.sin(t * 0.3) * 0.06; } };
}

function plain(): Built {
  const k = new Kit(), r = rng(14), h = (x: number, z: number) => fbm(x * 0.07, z * 0.07) * 2.6 - 0.8 + Math.max(0, -z - 8) * 0.09;
  k.land('grass', 200, 90, 90, 50, [0, 0, -16], h); k.land('far', 220, 8, 60, 3, [0, 0, -70], (x) => 5 + fbm(x * 0.06, 3) * 8, { snow: true });
  for (let i = 0; i < 9; i++) poplar(k, 2.6 + i * 1.15, h(2.6 + i * 1.15, -1 - i * 1.4), -1 - i * 1.4, 5.4 - i * 0.1); for (let i = 0; i < 14; i++) { const x = -28 + r() * 56, z = -14 - r() * 26; round(k, x, h(x, z), z, 2.6 + r() * 2); } round(k, -4, h(-4, 2), 2, 3.4);
  const x = -0.4, z = -2.6, y = h(x, z) - 0.1; k.box('wall', 2, 1.2, 1.4, [x, y, z]); k.gable('roof', 2.4, 0.95, 1.9, [x, y + 1.2, z]); const g = k.build(), lamps = [windows([{ at: [x - 0.45, y + 0.68, z + 0.72], w: 0.32, h: 0.4 }, { at: [x + 0.45, y + 0.68, z + 0.72], w: 0.32, h: 0.4 }])]; g.add(...lamps); return { group: g, lamps };
}
export const SCENES: Record<SceneId, () => Built> = { delta, river, city, mountain, cape, beach, pampa, plain };
