/** The living part: camera, light, weather. Sits transparent over the painted sky and the big number. */
import * as THREE from 'three';
import { SCENES, type Built } from './places';
import { ink, press, setTheme, stepTheme } from './print';
import { glow, rng } from './kit';
import type { Theme } from './theme';
import type { SceneId } from '../engine/places';

export interface Air { /** 0..100 */ cloud: number; mm: number; snow: boolean; storm: number; gust: number; wd: number; fog: number; alt: number; az: number; /** metres; null hides snow */ snowLine: number | null }

const rainVS = `attribute vec4 seed; uniform float uTime, uSpeed, uSlant, uLen, uWide, uH; uniform float uFlake; varying float vA; varying vec2 vQ;
void main(){ float y = mod(seed.y * 20.0 - uTime * uSpeed * (0.75 + seed.w * 0.5), 20.0) - 3.5; float x = (seed.x - 0.5) * uWide; float z = 13.0 - seed.z * 24.0;
  x += (y - 6.0) * uSlant + uFlake * sin(uTime * (0.7 + seed.w) + seed.x * 40.0) * 0.5; x = mod(x + uWide * 0.5, uWide) - uWide * 0.5;
  vec4 mv = viewMatrix * vec4(x, y, z, 1.0); float k = uFlake > 0.5 ? (0.045 + seed.w * 0.05) : 0.0; vec2 dir = normalize(vec2(uSlant, 1.0));
  vec2 o = uFlake > 0.5 ? position.xy * k * 2.0 : dir * position.y * uLen * (0.6 + seed.w * 0.8) + vec2(dir.y, -dir.x) * position.x * (0.018 + 0.012 * seed.w); mv.xy += o; vQ = position.xy; vA = 0.45 + seed.w * 0.55; gl_Position = projectionMatrix * mv; }`;
const rainFS = `uniform vec3 uCol; uniform float uFlake, uH, uY0; uniform vec2 uCut; varying float vA; varying vec2 vQ; void main(){ if (uFlake > 0.5 && length(vQ) > 0.5) discard; float sy = (gl_FragCoord.y + uY0) / uH; gl_FragColor = vec4(uCol, vA * smoothstep(uCut.x - 0.06, uCut.y, sy)); }`;

export class Stage {
  readonly renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(31, 1, 1, 260);
  private sun = new THREE.DirectionalLight(0xffffff, Math.PI); private amb = new THREE.AmbientLight(0xffffff, Math.PI * 0.2);
  private built: Built | null = null; private place: SceneId | null = null; private store = new Map<SceneId, Built>();
  private clouds: { m: THREE.InstancedMesh; bits: { x: number; y: number; z: number; s: number; v: number; puffs: [number, number, number, number][] }[] };
  private rain: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private bolt: THREE.Mesh; private fog: THREE.Mesh[] = [];
  private air: Air = { cloud: 20, mm: 0, snow: false, storm: 0, gust: 15, wd: 0, fog: 0, alt: 40, az: 300, snowLine: null }; private theme: Theme | null = null;
  private t = 20; private last = 0; private raf = 0; private flashAt = 6; private look = new THREE.Vector2(); private aim = new THREE.Vector2(); private W = 1; private H = 1; private crop = 1; private sink = 0; private swap: { t: number; done: boolean; go: () => void } | null = null; private slow = 0; private still: boolean; private live = true;
  constructor(readonly canvas: HTMLCanvasElement, still = false) {
    this.still = still;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.setClearColor(0, 0); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.shadowMap.autoUpdate = false;
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1536, 1536); const c = this.sun.shadow.camera; c.left = -22; c.right = 22; c.top = 18; c.bottom = -14; c.near = 1; c.far = 120; this.sun.shadow.bias = -0.0012; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target, this.amb); this.sun.target.position.set(0, 1, -8);
    // Clouds: loose clusters
    const r = rng(77), bits: Stage['clouds']['bits'] = []; let n = 0;
    for (let i = 0; i < 26; i++) { const high = i % 2 === 0, puffs: [number, number, number, number][] = [], q = 5 + Math.floor(r() * 5); for (let j = 0; j < q; j++) { const u = (j / (q - 1)) * 2 - 1; puffs.push([u * 1.9 + (r() - 0.5) * 0.3, (1 - u * u) * 0.55 + r() * 0.3, (r() - 0.5) * 0.9, 0.52 + (1 - u * u) * 0.42 + r() * 0.16]); n++; } bits.push({ x: (r() - 0.5) * 72, y: high ? 14.2 + r() * 2.4 : 4 + r() * 1.7, z: high ? -6 - r() * 8 : -44 - r() * 12, s: high ? 1.3 + r() * 0.9 : 1.1 + r() * 0.8, v: 0.5 + r(), puffs }); }
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), ink('cloud', { flat: false, haze: 0.35 }), n); m.frustumCulled = false; this.clouds = { m, bits }; this.scene.add(m);
    // Rain and snow share one draw call
    const g = new THREE.InstancedBufferGeometry(), N = 1100, seeds = new Float32Array(N * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: rainVS, fragmentShader: rainFS, transparent: true, depthWrite: false, uniforms: { uTime: press.uTime, uSpeed: { value: 24 }, uSlant: { value: 0.1 }, uLen: { value: 1 }, uWide: { value: 40 }, uFlake: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uH: press.uH, uY0: press.uY0, uCut: press.uCut } })); this.rain.frustumCulled = false; this.rain.renderOrder = 5; this.scene.add(this.rain);
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xfff7cf, side: THREE.DoubleSide })); this.bolt.visible = false; this.bolt.frustumCulled = false; this.scene.add(this.bolt);
    for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(120, 1.6 + i * 0.3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); f.position.set(0, 0.7 + i * 0.85, 4 - i * 7); f.renderOrder = 4; this.scene.add(f); this.fog.push(f); }
  }
  setPlace(id: SceneId) {
    if (id === this.place) return; if (this.built) this.scene.remove(this.built.group);
    let b = this.store.get(id); if (!b) { b = SCENES[id](); this.store.set(id, b); } this.built = b; this.place = id; this.scene.add(b.group); b.group.position.y = -this.sink; this.lamps(); this.light(); this.kick();
  }
  /** Change the set like a stage crew would: the old one goes down through the floor, the new one comes up. */
  show(id: SceneId, theme: Theme, air: Air, swapped?: () => void) {
    if (this.swap && !this.swap.done) { this.swap.go = () => { this.setPlace(id); this.setTheme(theme, true); this.setAir(air); swapped?.(); }; return; }
    if (id === this.place) { this.setTheme(theme); this.setAir(air); return; }
    const go = () => { this.setPlace(id); this.setTheme(theme, true); this.setAir(air); swapped?.(); }; if (!this.built || this.still) return go();
    this.swap = { t: 0, done: false, go }; this.kick();
  }
  get scenePlace() { return this.place; }
  private change(dt: number) {
    const s = this.swap; if (!s) return; s.t += dt; const DOWN = 0.34, UP = 0.62;
    if (s.t < DOWN) this.sink = 15 * (s.t / DOWN) ** 2.4; else { if (!s.done) { s.done = true; this.sink = 15; s.go(); s.t = DOWN; } const k = Math.min(1, (s.t - DOWN) / UP); this.sink = 15 * (1 - k) ** 3.2; if (k >= 1) { this.sink = 0; this.swap = null; } }
    if (this.built) this.built.group.position.y = -this.sink; this.renderer.shadowMap.needsUpdate = true;
  }
  setTheme(t: Theme, instant = false) { this.theme = t; setTheme(t, instant || this.still); this.rain.material.uniforms.uCol.value.setRGB(...t.rain); for (const f of this.fog) (f.material as THREE.MeshBasicMaterial).color.setRGB(...t.haze); this.lamps(); this.light(); this.kick(); }
  setAir(a: Air) { this.air = a; press.uWind.value = Math.min(1, a.gust / 95); press.uSnowLine.value = a.snowLine == null ? 999 : this.built?.snowLine?.(a.snowLine) ?? (a.snowLine < 40 ? -5 : 999); this.light(); this.weather(); this.kick(); }
  private lamps() { const on = (this.theme?.night ?? 0) > 0.5; glow.color.set(on ? 0xffd45a : this.theme ? new THREE.Color().setRGB(...this.theme.ramps.metal[2]).getHex() : 0x333333); this.built?.lamps?.forEach((l, i) => { if (i) l.visible = on; }); }
  private light() {
    const a = this.air, night = a.alt < -4, el = ((night ? 38 : Math.max(16, Math.min(62, a.alt))) * Math.PI) / 180, az = (a.az * Math.PI) / 180; let x = night ? -0.75 : -Math.sin(az), z = night ? 0.66 : Math.cos(az); if (Math.abs(x) < 0.45) x = x < 0 ? -0.45 : 0.45; z = Math.max(0.25, z); const l = Math.hypot(x, z);
    this.sun.position.set((x / l) * Math.cos(el) * 50, 1 + Math.sin(el) * 50, (z / l) * Math.cos(el) * 50 - 8); const soft = Math.max(a.cloud > 85 ? 0.55 : 0, a.fog, this.theme?.id === 'rain' ? 0.5 : 0); this.sun.intensity = Math.PI * (1.02 - soft * 0.4); this.amb.intensity = Math.PI * (0.13 + soft * 0.24); // Keep flat façades clear of the ink seams, or whole walls turn to speckle.
    const face = (Math.cos(el) * z) / l * (this.sun.intensity / Math.PI) + this.amb.intensity / Math.PI, seam = (v: number) => { const t = v < 0.4 ? 0.25 : 0.56; return Math.abs(face - t) < 0.1 ? face - 0.1 : t; };
    press.uStep.value.set(Math.max(0.16, seam(0)), Math.max(0.4, seam(1))); this.renderer.shadowMap.needsUpdate = true;
  }
  private weather() {
    const a = this.air, u = this.rain.material.uniforms, wet = a.mm > 0.02; this.rain.visible = wet; this.rain.geometry.instanceCount = Math.round(Math.min(1, 0.12 + Math.sqrt(a.mm) * 0.32) * 1100);
    u.uFlake.value = a.snow ? 1 : 0; u.uSpeed.value = a.snow ? 1.5 + a.gust * 0.02 : 23; u.uSlant.value = (a.snow ? 0.3 : 0.1) + Math.min(a.snow ? 1.3 : 0.55, a.gust / 90) * (a.snow ? 1 : 0.8); u.uLen.value = 0.75 + Math.min(1, a.mm / 6) * 0.7; press.uFog.value = 0.42 + a.fog * 0.5 + (wet ? 0.16 : 0); this.fog.forEach((f, i) => ((f.material as THREE.MeshBasicMaterial).opacity = a.fog * (0.62 - i * 0.05)));
  }
  /** `crop`: how much of the height, from the top, is worth drawing. Below that it is all ground. */
  resize(w: number, h: number, dpr: number, crop = 1) { this.W = w; this.H = h; this.crop = crop; const d = Math.min(dpr, w * h * crop > 9e5 ? 1.5 : 2); this.renderer.setPixelRatio(d); this.renderer.setSize(w, Math.round(h * crop), false); press.uPx.value = Math.max(1, 1.15 * d); press.uH.value = h * d; press.uY0.value = h * (1 - crop) * d; this.kick(); }
  /** Pointer or tilt, -1..1. */
  lean(x: number, y: number) { this.aim.set(x, y); this.kick(); }
  private camera() {
    const c = this.cam, asp = this.W / this.H, w = asp > 0.82; c.aspect = asp; c.fov = w ? 42 : 46;
    c.position.set(this.look.x * 1.1 + Math.sin(this.t * 0.09) * 0.25 + (this.built?.camera?.x ?? 0), 1.75 + this.look.y * 0.4 + (this.built?.camera?.y ?? 0), 24.5); c.lookAt(this.look.x * 0.2 + (this.built?.camera?.x ?? 0), (w ? 2.1 : 2.35) + (this.built?.camera?.look ?? 0), 0);
    if (this.crop < 1) c.setViewOffset(this.W, this.H, 0, 0, this.W, this.H * this.crop); else c.clearViewOffset(); c.updateProjectionMatrix();
    press.uCut.value.set(w ? 0.3 : 0.325, w ? 0.4 : 0.415);
  }
  private frame = (now: number) => {
    this.raf = 0; const dt = Math.min(0.06, (now - this.last) / 1000 || 0.016); this.change(dt); const busy = stepTheme(dt) || !!this.swap; const calm = !busy && this.air.mm < 0.02 && this.air.gust < 45; // a calm scene doesn't need sixty frames
    this.slow = calm ? (this.slow + 1) % 2 : 0; if (this.slow && this.live) { this.raf = requestAnimationFrame(this.frame); return; } this.last = now; this.t += dt; press.uTime.value = this.t; press.uGust.value = Math.max(0, Math.sin(this.t * 0.7) * Math.sin(this.t * 0.23)) * press.uWind.value;
    this.look.lerp(this.aim, 0.06); this.camera(); this.built?.tick?.(this.t, press.uWind.value, dt); this.drift(dt); this.lightning(dt); this.renderer.render(this.scene, this.cam);
    if (this.live && !this.still) this.raf = requestAnimationFrame(this.frame);
  };
  private drift(dt: number) {
    const { m, bits } = this.clouds, want = this.air.cloud < 6 ? 0 : Math.round(2 + (this.air.cloud / 100) ** 1.15 * 24), M = new THREE.Matrix4(), dark = this.air.storm > 0.3; let k = 0;
    bits.forEach((b, i) => { b.x += dt * b.v * (0.12 + press.uWind.value * 0.9) * (this.air.wd > 180 || this.air.wd === 0 ? 1 : -1); if (b.x > 38) b.x = -38; if (b.x < -38) b.x = 38; const on = i < want, s = b.s * (dark ? 1.35 : 1) * (this.air.cloud > 85 && b.y > 10 ? 1.25 : 1); for (const [x, y, z, r] of b.puffs) { if (on) M.makeScale(r * s * 1.12, r * s * 0.78, r * s).setPosition(b.x + x * s, b.y + y * s * 0.8 - (dark && b.y > 10 ? 0.7 : 0), b.z + z * s); else M.makeScale(0, 0, 0); m.setMatrixAt(k++, M); } }); m.instanceMatrix.needsUpdate = true;
  }
  private lightning(dt: number) {
    if (this.air.storm < 0.3 || this.still) { press.uFlash.value = 0; this.bolt.visible = false; return; }
    this.flashAt -= dt; if (this.flashAt < 0) { this.flashAt = 5 + Math.random() * 11; press.uFlash.value = 1; const pts: number[] = []; let x = (Math.random() - 0.5) * 9, y = 14; const w = 0.09; while (y > 1.5) { const nx = x + (Math.random() - 0.5) * 1.7, ny = y - 0.7 - Math.random() * 1.1; pts.push(x - w, y, 0, x + w, y, 0, nx, ny, 0, x + w, y, 0, nx + w, ny, 0, nx, ny, 0); x = nx; y = ny; } this.bolt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.bolt.position.z = -26; this.bolt.visible = true; }
    press.uFlash.value *= Math.exp(-dt * 7); if (press.uFlash.value < 0.25) this.bolt.visible = false;
  }
  kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }
  play(on: boolean) { this.live = on; if (on) this.kick(); }
  /** Mid-change: not the moment to borrow the set for a still. */
  get moving() { return !!this.swap; }
  /** A small still of any place, for the places menu. Drawn off screen, so the landscape on show never blinks. */
  portrait(id: SceneId, theme: Theme, air: Air, w: number, h: number): HTMLCanvasElement {
    const was = { place: this.place, theme: this.theme, air: this.air, px: press.uPx.value, uh: press.uH.value, y0: press.uY0.value, cut: press.uCut.value.clone() }, W = w * 2, H = h * 2, r = this.renderer; this.setPlace(id); this.setTheme(theme, true); this.setAir(air); press.uPx.value = 2.3; press.uH.value = H; press.uY0.value = 0;
    const c = this.cam; c.aspect = w / h; c.fov = 20; c.clearViewOffset(); c.position.set(1.4, 1.9, 24.5); c.lookAt(1.4, 3.5, 0); c.updateProjectionMatrix(); press.uCut.value.set(-1, -0.9); this.drift(0); this.built?.tick?.(this.t, 0.2, 0);
    const t = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), px = new Uint8Array(W * H * 4); r.setRenderTarget(t); r.clear(); r.render(this.scene, c); r.readRenderTargetPixels(t, 0, 0, W, H, px); r.setRenderTarget(null); t.dispose();
    const o = document.createElement('canvas'); o.width = W; o.height = H; const g = o.getContext('2d')!, im = g.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((H - 1 - y) * W + x) * 4, b = (y * W + x) * 4, k = px[a + 3] / 255 || 1; for (let q = 0; q < 3; q++) im.data[b + q] = px[a + q] / k; im.data[b + 3] = px[a + 3]; } g.putImageData(im, 0, 0);
    if (was.place && was.theme) { this.setPlace(was.place); this.setTheme(was.theme, true); this.setAir(was.air); } press.uPx.value = was.px; press.uH.value = was.uh; press.uY0.value = was.y0; press.uCut.value.copy(was.cut); return o;
  }
  dispose() { cancelAnimationFrame(this.raf); this.renderer.dispose(); }
}
