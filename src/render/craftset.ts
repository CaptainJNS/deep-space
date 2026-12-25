import * as THREE from 'three';
import { hash } from '../core/rng';
import { clamp, smooth, type V3 } from '../core/math';
import { craftModel, FLAMES, modelKey } from '../bodies/craft/models';
import { craftLight, fxMaterial, glowMaterial, hullMaterial, SIDE_LIGHT, sideIndex } from '../bodies/craft/looks';
import { SPIN, type CraftModel } from '../bodies/craft/forge';
import type { Craft, CraftKind, Flash, Side } from '../space/craft';
import { SHARED } from './glsl';
import type { Preset } from './presets';
import type { Shaders } from './shaders';
import { SHIP_KM } from './ship';
import type { Vram } from './vram';

export interface CraftView {
  /** Camera relative to the ship, km. Axes are those of the world, as everywhere. */
  cam: V3; sun: V3; sunCol: V3; fill?: V3; fillDir?: V3; sky?: V3; time: number; dt: number;
}
/** Where a model is drawn: among the bodies, docked to the ship, as an outline and its depth. */
interface Batch { mesh: THREE.InstancedMesh; i: THREE.InstancedBufferAttribute; j: THREE.InstancedBufferAttribute; room: number }
interface Slot { key: string; make: Generator<void, CraftModel>; model: CraftModel | null; hull: Batch | null; dock: Batch | null; glow: Batch | null; mark: Batch | null; used: number }

/** Below this many pixels a thing is only a light; above the second number the light is gone. */
const POINT = 1.6, WHOLE = 9, EDGES = 12;
const FLOATS = 13, IDLE = 90;
const Y = new THREE.Vector3(0, 1, 0), hide = (b: Batch | null) => { if (b) { b.mesh.count = 0; b.mesh.visible = false; } };

/** Draws stations, traffic, enemies, cargo, shots and blasts. One program for all hulls, one mesh for all lights. */
export class CraftSet {
  /** Km relative to the camera, axes of the world. */
  readonly scene = new THREE.Scene();
  /** Cargo docked to the ship, in ship lengths and its axes: it belongs into the picture of the ship. */
  readonly carried = new THREE.Group();
  /** Corners of boxes around the docked cargo, for the frame of that picture. */
  bounds: number[][] = [];
  /** Something is large enough for its edges to show. Smooth edges cost about a millisecond for the whole picture, so a station of ten pixels does without them. */
  solid = false;
  private slots = new Map<string, Slot>(); private fine: boolean;
  private light = craftLight(); private dockLight = { ...this.light, uDepth: { value: 0 } };
  private hullMat = hullMaterial(this.light); private dockMat = hullMaterial(this.dockLight); private glowMat = glowMaterial(this.light); private markMat = glowMaterial(this.light, true); private fxMat = fxMaterial(this.light);
  private fx: THREE.Mesh; private room = 0; private quads = 0; private data = new Float32Array(0); private buf!: THREE.InterleavedBuffer;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private a = new THREE.Vector3(); private s = new THREE.Vector3(); private time = 0;

  constructor(private shaders: Shaders, preset: Preset, private vram?: Vram) {
    this.fine = preset.rock >= 14; this.fx = new THREE.Mesh(new THREE.BufferGeometry(), this.fxMat); this.fx.frustumCulled = false; this.fx.renderOrder = 20; this.scene.add(this.fx); this.grow(256);
  }
  /** Weak cards get simpler shapes, so they are built again. */
  setPreset(q: Preset) { const fine = q.rock >= 14; if (fine === this.fine) return; this.fine = fine; this.clear(); }
  clear() { for (const s of this.slots.values()) this.drop(s); this.slots.clear(); this.count(); }
  dispose() { this.clear(); this.fx.geometry.dispose(); for (const m of [this.hullMat, this.dockMat, this.glowMat, this.markMat, this.fxMat]) m.dispose(); }
  /** Starts building a model that will be needed soon. */
  warm(kind: CraftKind, side: Side, seed: number) { this.slot(kind, side, seed); }
  /** Everything in the list has its shape. */
  complete(list: readonly Craft[]) { return list.every((c) => this.slot(c.kind, c.side, c.seed).model); }

  // ---- Models ----
  private slot(kind: CraftKind, side: Side, seed: number): Slot {
    const key = modelKey(kind, side, seed); let s = this.slots.get(key);
    if (!s) this.slots.set(key, (s = { key, make: craftModel(kind, side, seed, this.fine), model: null, hull: null, dock: null, glow: null, mark: null, used: this.time }));
    s.used = this.time; return s;
  }
  /** Goes on with one shape for a few milliseconds: no frame waits for a whole station. */
  private build(ms: number) {
    const end = performance.now() + ms;
    for (const s of this.slots.values()) while (!s.model) { const x = s.make.next(); if (x.done) { s.model = x.value; this.count(); } if (performance.now() > end) return; }
  }
  private drop(s: Slot) { for (const b of [s.hull, s.dock, s.glow, s.mark]) if (b) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); b.mesh.dispose(); } s.model?.geometry.dispose(); }
  private count() { let n = 0; for (const s of this.slots.values()) n += s.model?.bytes ?? 0; this.vram?.hold('craft', n); }
  private batch(s: Slot, what: 'hull' | 'dock' | 'glow' | 'mark', n: number): Batch {
    let b = s[what]; if (b && b.room >= n) return b;
    if (b) { b.mesh.removeFromParent(); b.mesh.dispose(); }
    // The shape is shared; only the places and states of the copies are of its own.
    const room = Math.max(4, n * 2), g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(s.model!.geometry.attributes)) g.setAttribute(k, v);
    const i = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4), j = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); g.setAttribute('aI', i); g.setAttribute('aJ', j);
    const mesh = new THREE.InstancedMesh(g, what === 'hull' ? this.hullMat : what === 'dock' ? this.dockMat : what === 'glow' ? this.glowMat : this.markMat, room); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = what === 'mark' ? 8 : what === 'glow' ? 9 : 0;
    (what === 'dock' ? this.carried : this.scene).add(mesh); return (s[what] = { mesh, i, j, room });
  }
  private put(b: Batch, c: Craft, p: V3, scale: number, i: [number, number, number, number], glow: number) {
    const n = b.mesh.count++; b.mesh.visible = true;
    b.mesh.setMatrixAt(n, this.m.compose(this.a.set(p[0], p[1], p[2]), this.q.set(c.q[0], c.q[1], c.q[2], c.q[3]), this.s.setScalar(scale))); b.i.setXYZW(n, ...i); b.j.setXYZW(n, glow, scale, c.size, sideIndex(c.side));
    b.mesh.instanceMatrix.needsUpdate = b.i.needsUpdate = b.j.needsUpdate = true;
  }

  /** Light from a planet, half way to a cold grey: in the pure colour of its lands a whole station would look painted. */
  private pale(c: V3): V3 { const m = (c[0] + c[1] + c[2]) / 3; return [c[0] * 0.35 + m * 0.58, c[1] * 0.35 + m * 0.66, c[2] * 0.35 + m * 0.80]; }

  // ---- Frame ----
  update(list: readonly Craft[], flashes: readonly Flash[], view: CraftView) {
    const { cam, time } = view, u = this.light, pix = SHARED.uPix.value, set = (x: { value: THREE.Vector3 }, v: V3) => x.value.set(v[0], v[1], v[2]);
    set(u.uSun, view.sun); set(u.uSunCol, view.sunCol); set(u.uFill, this.pale(view.fill ?? [0, 0, 0])); set(u.uFillDir, view.fillDir ?? [0, -1, 0]); set(u.uSkyCol, view.sky ?? [0.012, 0.014, 0.02]);
    this.time = time; this.quads = 0; this.bounds = []; this.solid = false; let seen = false;
    for (const s of this.slots.values()) { hide(s.hull); hide(s.dock); hide(s.glow); hide(s.mark); }
    const p: V3 = [0, 0, 0], ready = new Map<Slot, number>(); let near = flashes.length ? 0.02 : 1e4;
    for (const c of list) { const s = this.slot(c.kind, c.side, c.seed); ready.set(s, (ready.get(s) ?? 0) + 1); }
    this.build(2.5);
    for (const c of list) {
      const s = this.slot(c.kind, c.side, c.seed), { model } = s, seed = (hash(c.seed, 17) % 1000) / 100, n = ready.get(s)!;
      if (c.carried) {
        if (!model) continue; const k = c.size / SHIP_KM, b = this.batch(s, 'dock', n); if (!this.shaders.ready(b.mesh)) continue;
        this.put(b, c, c.p, k, [c.power, c.hurt, c.hit ?? 0, seed], c.glow ?? 0);
        for (let i = 0; i < 8; i++) { this.a.set((i & 1 ? 1 : -1) * model.half[0] * k, (i & 2 ? 1 : -1) * model.half[1] * k, (i & 4 ? 1 : -1) * model.half[2] * k).applyQuaternion(this.q); this.bounds.push([this.a.x + c.p[0], this.a.y + c.p[1], this.a.z + c.p[2]]); }
        continue;
      }
      for (let i = 0; i < 3; i++) p[i] = c.p[i] - cam[i];
      const d = Math.hypot(p[0], p[1], p[2]), px = c.size / Math.max(d, 1e-9) / pix, ghost = c.ghost !== undefined;
      if (!ghost) { this.star(c, p, d, model ? px : POINT, pix, seed); near = Math.min(near, d * 0.5); }
      if (px < POINT || !model) continue;
      const b = this.batch(s, ghost ? 'glow' : 'hull', ghost ? n * 2 : n); if (!this.shaders.ready(b.mesh)) continue;
      near = Math.min(near, (d - model.radius * c.size) * 0.8); seen = true; if (px > EDGES) this.solid = true;
      if (ghost) { const g: [number, number, number, number] = [0, clamp(c.ghost!), 0, seed]; this.put(this.batch(s, 'mark', n), c, p, c.size, g, 0); this.put(b, c, p, c.size, g, 0); continue; }
      this.put(b, c, p, c.size, [c.power, c.hurt, c.hit ?? 0, seed], c.glow ?? 0);
      // Edges and shields are drawn out along smooth normals; stations have none.
      if (model.geometry.getAttribute('aS') && ((c.glow ?? 0) > 0.01 || (c.hit ?? 0) > 0.01)) { const g = this.batch(s, 'glow', n * 2); if (this.shaders.ready(g.mesh)) { if ((c.glow ?? 0) > 0.01) this.put(g, c, p, c.size, [1, c.glow!, 0, seed], 0); if ((c.hit ?? 0) > 0.01) this.put(g, c, p, c.size, [2, c.hit!, 0, seed], 0); } }
      if (px > 5) this.lights(c, model, p, d, px, pix, seed);
      if (c.hurt > 0.15 && px > 6) this.smoke(c, model, p, d, seed);
    }
    for (const f of flashes) this.flash(f, cam, pix);
    u.uDepth.value = clamp(near, 0.002, 1e4);
    const g = this.fx.geometry; g.setDrawRange(0, this.quads * 6); this.fx.visible = this.quads > 0 && this.shaders.ready(this.fx);
    if (this.quads) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.quads * 4 * FLOATS); this.buf.needsUpdate = true; }
    // Shapes nobody has asked for in a while give their memory back.
    for (const [k, s] of this.slots) if (time - s.used > IDLE || time < s.used - 1) { this.drop(s); this.slots.delete(k); this.count(); break; }
    this.scene.visible = seen || this.fx.visible; this.carried.visible = this.bounds.length > 0;
  }

  // ---- Flat pieces of light ----
  private grow(n: number) {
    const old = this.data; this.room = n; this.data = new Float32Array(n * 4 * FLOATS); this.data.set(old.subarray(0, Math.min(old.length, this.data.length)));
    const g = this.fx.geometry, idx = new Uint32Array(n * 6); for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.dispose(); this.buf = new THREE.InterleavedBuffer(this.data, FLOATS); this.buf.setUsage(THREE.DynamicDrawUsage); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buf, 3, 0)); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.buf, 4, 3)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.buf, 4, 7)); g.setAttribute('aD', new THREE.InterleavedBufferAttribute(this.buf, 2, 11));
  }
  private corner(i: number, x: number, y: number, z: number, u: number, v: number, kind: number, seed: number, c: readonly number[], gain: number, age: number, d0: number, d1: number) {
    const D = this.data, o = (this.quads * 4 + i) * FLOATS; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = u; D[o + 4] = v; D[o + 5] = kind; D[o + 6] = seed; D[o + 7] = c[0] * gain; D[o + 8] = c[1] * gain; D[o + 9] = c[2] * gain; D[o + 10] = age; D[o + 11] = d0; D[o + 12] = d1;
  }
  private next() { if (++this.quads >= this.room) this.grow(this.room * 2); }
  /** A round piece facing the camera. `pull` moves it nearer without changing its picture, so that a hull does not cut it. */
  private disc(x: number, y: number, z: number, r: number, kind: number, seed: number, c: readonly number[], gain: number, age: number, d0 = 0, pull = 0) {
    const d = Math.hypot(x, y, z); if (d < 1e-6) return; const k = pull ? Math.max(0.15, (d - pull) / d) : 1; x *= k; y *= k; z *= k; r *= k;
    let ax = z, az = -x, l = Math.hypot(ax, az); if (l < d * k * 1e-3) { ax = 1; az = 0; l = 1; } ax /= l; az /= l; const n = 1 / (d * k), bx = (y * az) * n, by = (z * ax - x * az) * n, bz = (-y * ax) * n;
    for (let i = 0; i < 4; i++) { const u = i & 1 ? 1 : -1, v = i & 2 ? 1 : -1; this.corner(i, x + (ax * u + bx * v) * r, y + by * v * r, z + (az * u + bz * v) * r, u, v, kind, seed, c, gain, age, d0, 0); }
    this.next();
  }
  /** A streak between two points with round ends. */
  private streak(a: readonly number[], b: readonly number[], w: number, kind: number, seed: number, c: readonly number[], gain: number, age: number, taper: number) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1e-9; dx /= l; dy /= l; dz /= l;
    // Seen from its end a long streak is as short as it looks. One length for both ends: the shader measures along it.
    const mx = a[0] + b[0], my = a[1] + b[1], mz = a[2] + b[2], md = Math.hypot(mx, my, mz) || 1e-9, cs = Math.hypot(dy * mz - dz * my, dz * mx - dx * mz, dx * my - dy * mx) / md, half = Math.max((l / (2 * w)) * Math.min(1, cs * 1.02 + 0.001), 0.001);
    for (let e = 0; e < 2; e++) {
      const p = e ? b : a, d = Math.hypot(p[0], p[1], p[2]) || 1e-9, x = p[0] / d, y = p[1] / d, z = p[2] / d;
      // The end is rounded in the plane of the picture, whichever way the streak goes.
      let sx = dy * z - dz * y, sy = dz * x - dx * z, sz = dx * y - dy * x, s = Math.hypot(sx, sy, sz); if (s < 1e-4) { sx = z; sy = 0; sz = -x; s = Math.hypot(sx, sz) || 1; } sx /= s; sy /= s; sz /= s;
      const ex = y * sz - z * sy, ey = z * sx - x * sz, ez = x * sy - y * sx, o = e ? 1 : -1, dir = (ex * dx + ey * dy + ez * dz) * o >= 0 ? 1 : -1;
      for (let i = 0; i < 2; i++) { const v = i ? 1 : -1; this.corner(e * 2 + i, p[0] + (sx * v + ex * dir) * w, p[1] + (sy * v + ey * dir) * w, p[2] + (sz * v + ez * dir) * w, o * (half + 1), v, kind, seed, c, gain, age, half, taper); }
    }
    this.next();
  }
  /** A strip across the view through many points. */
  private ribbon(pts: readonly (readonly number[])[], width: (t: number) => number, kind: number, seed: number, c: readonly number[], gain: number, age: number, d0: number | null, d1: number) {
    const n = pts.length; let px = 0, py = 0, pz = 0, pw = 0, pt = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; let sx = dy * p[2] - dz * p[1], sy = dz * p[0] - dx * p[2], sz = dx * p[1] - dy * p[0]; const l = Math.hypot(sx, sy, sz) || 1, t = i / (n - 1), w = width(t); sx *= w / l; sy *= w / l; sz *= w / l;
      if (i) { const q = pts[i - 1]; for (const [e, P, X, Yy, Z, W, T] of [[0, q, px, py, pz, pw, pt], [2, p, sx, sy, sz, w, t]] as const) for (let s = 0; s < 2; s++) { const v = s ? 1 : -1, W1 = d0 === null ? W : d0; this.corner(e + s, P[0] + X * v, P[1] + Yy * v, P[2] + Z * v, T, d0 === null ? v * W1 : v, kind, seed, c, gain, age, W1, d1); } this.next(); }
      px = sx; py = sy; pz = sz; pw = w; pt = t;
    }
  }

  // ---- What the lights show ----
  /** Far away everything is a soft point in the colour of its side. */
  private star(c: Craft, p: V3, d: number, px: number, pix: number, seed: number) {
    const big = c.size > 0.8, k = 1 - smooth(POINT, big ? WHOLE * 3 : WHOLE, px); if (k <= 0) return;
    const small = c.kind === 'scrap' || c.kind === 'crate' || c.kind === 'drone', base = big ? 3.4 : small ? 1.6 : 3.0, dim = Math.pow(Math.min(1, (c.size * 14000) / d), 0.32), beat = big ? 0.85 + 0.15 * Math.sin(this.time * 1.7 + seed) : c.side === 'civil' ? 1 : 0.8 + 0.2 * Math.sin(this.time * 3.1 + seed);
    this.disc(p[0], p[1], p[2], base * pix * d * (0.75 + 0.6 * dim), 0, seed, SIDE_LIGHT[c.side], k * dim * beat * (big ? 2.3 : small ? 0.35 : 2.0), 0, 1.2);
  }
  private lights(c: Craft, model: CraftModel, p: V3, d: number, px: number, pix: number, seed: number) {
    const k = c.size, a = this.a, q = this.q.set(c.q[0], c.q[1], c.q[2], c.q[3]), t = this.time, col = SIDE_LIGHT[c.side], flame = FLAMES[c.side], dead = c.hurt > 0.5 ? smooth(1, 0.5, c.hurt) : 1;
    for (const l of model.lamps) {
      const g = l.blink ? smooth(0.93, 1, Math.sin(t * 2.6 + seed)) * 1.6 : 0.5 + (c.hurt > 0.5 && Math.sin(t * 23 + l.at[2] * 90) > 0 ? -0.4 : 0); if (g < 0.02) continue;
      a.set(l.at[0], l.at[1], l.at[2]); if (l.spin) a.applyAxisAngle(Z, t * SPIN * l.spin); a.applyQuaternion(q).multiplyScalar(k); a.x += p[0]; a.y += p[1]; a.z += p[2];
      const e = a.length(), r = Math.max(l.r * k * 5, 1.9 * pix * e); this.disc(a.x, a.y, a.z, r, 0, 0, l.c, g * Math.min(1, 0.25 + (l.r * k * 5) / (1.9 * pix * e)), 0, 0.6, l.r * k * 1.5);
    }
    if (c.power > 0.02) for (const e of model.engines) {
      const L = e[3] * k * (3.5 + 6.5 * c.power), w = e[3] * k * 1.15; a.set(e[0], e[1], e[2]).applyQuaternion(q).multiplyScalar(k); const x = a.x + p[0], y = a.y + p[1], z = a.z + p[2]; a.set(0, 0, L).applyQuaternion(q);
      const pts = [[x, y, z], [x + a.x, y + a.y, z + a.z]]; this.ribbon(pts, () => w, 3, seed, flame, 1.5 * dead, 0.35 + c.power, w, 0); this.disc(x, y, z, Math.max(w * 2.6, 2 * pix * d), 0, 0, flame, (0.35 + 0.9 * c.power) * dead, 0, 0.5, w * 1.5);
    }
    if (c.hit && !model.geometry.getAttribute('aS')) this.disc(p[0], p[1], p[2], model.radius * k * 0.7, 0, 0, col, c.hit * 0.5, 0, 0, model.radius * k);
    if (c.glow) this.disc(p[0], p[1], p[2], Math.max(model.radius * k * 2.4, 5 * pix * d), 0, 0, [0.25, 1, 0.62], c.glow * (0.16 + 0.05 * Math.sin(t * 3.4)) * (px < 20 ? 2 : 1), 0, 0);
  }
  /** Sparks and smoke of a damaged hull. They depend only on the time, nothing is remembered about them. */
  private smoke(c: Craft, model: CraftModel, p: V3, d: number, seed: number) {
    const a = this.a, q = this.q.set(c.q[0], c.q[1], c.q[2], c.q[3]), k = c.size, col: V3 = c.side === 'aliens' ? [0.6, 0.25, 1] : c.side === 'ai' ? [0.55, 0.85, 1] : [1, 0.42, 0.10], n = Math.round((this.fine ? 11 : 6) * c.hurt), rnd = (i: number, j: number) => (hash(Math.round(seed * 100), i, j) % 1024) / 1024;
    for (let i = 0; i < n; i++) {
      const T = 1.5 + 1.2 * rnd(i, 0), s = this.time / T + rnd(i, 1), age = s - Math.floor(s), spot = i % 3, x = (rnd(spot, 2) - 0.5) * model.half[0] * 0.9, y = (rnd(spot, 3) - 0.3) * model.half[1] * 0.9, z = (rnd(spot, 4) - 0.4) * model.half[2] * 1.1;
      a.set(x + (rnd(i, 5) - 0.5) * 0.25 * age, y + (rnd(i, 6) - 0.5) * 0.25 * age + 0.03, z + age * (0.15 + 0.75 * c.power)).applyQuaternion(q).multiplyScalar(k);
      this.disc(a.x + p[0], a.y + p[1], a.z + p[2], k * (0.05 + 0.20 * age), 4, i * 1.7 + seed, col, 1, age, 0, k * 0.06);
    }
    if (c.hurt > 0.3) for (let i = 0; i < (this.fine ? 7 : 4); i++) {
      const s = this.time * (1.3 + rnd(i, 7)) + rnd(i, 8), no = Math.floor(s), age = s - no, spot = no % 3; if ((hash(no, i, 5) % 100) / 100 > c.hurt) continue;
      const w = (j: number) => (hash(no, i, j) % 1000) / 500 - 1, at = (g: number): V3 => { a.set((rnd(spot, 2) - 0.5) * model.half[0] * 0.9 + w(1) * g * 0.28, (rnd(spot, 3) - 0.3) * model.half[1] * 0.9 + w(2) * g * 0.28, (rnd(spot, 4) - 0.4) * model.half[2] * 1.1 + w(3) * g * 0.28).applyQuaternion(q).multiplyScalar(k); return [a.x + p[0], a.y + p[1], a.z + p[2]]; };
      this.streak(at(Math.max(0, age - 0.09)), at(age), Math.max(k * 0.007, SHARED.uPix.value * d * 1.3), 1, 0, col, 3.2 * (1 - age) ** 2, 1, 1);
    }
  }
  private flash(f: Flash, cam: V3, pix: number) {
    const rel = (v: V3): V3 => [v[0] - cam[0], v[1] - cam[1], v[2] - cam[2]], len3 = (v: readonly number[]) => Math.hypot(v[0], v[1], v[2]);
    if (f.kind === 'bolt') {
      const a = rel(f.from), b = rel(f.to), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], c = SIDE_LIGHT[f.side], wide = (w: number, e: V3) => Math.max(w, 1.5 * pix * len3(e));
      if (f.side === 'aliens') { const w = wide(0.007, at(0.5)), g = (1 - f.age) * (1 - f.age); this.streak(a, b, w, 7, 0, c, 1.3 * g, 1, 0); this.disc(b[0], b[1], b[2], w * 4, 0, 0, c, g * 1.4, 0, 0.8, w * 4); return; }
      // The shape of a shot is a sign of its side: slugs, needles, short bursts, plain streaks.
      const [len, w, n, gap] = f.side === 'pirates' ? [0.045, 0.0052, 1, 0] : f.side === 'ai' ? [0.26, 0.0026, 1, 0] : f.side === 'hostile' ? [0.030, 0.0030, 3, 0.055] : [0.10, 0.0036, 1, 0], end = f.age * (1 + (len + gap * n) / Math.max(L, 1e-6)), fade = 1 - smooth(0.92, 1, f.age) * 0.4;
      for (let i = 0; i < n; i++) { const h = end - (i * gap) / Math.max(L, 1e-6), head = Math.min(1, h), tail = Math.max(0, h - len / Math.max(L, 1e-6)); if (head <= tail || head <= 0) continue; const e = at(head), s = at(tail); this.streak(s, e, wide(w, e), 1, 0, c, 2.1 * fade, 1, 0.85); this.disc(e[0], e[1], e[2], wide(w, e) * 3.6, 0, 0, c, 0.55 * fade, 0, 0); }
      if (f.age < 0.12) this.disc(a[0], a[1], a[2], wide(w * 5, a), 0, 0, c, 1.6 * (1 - f.age / 0.12), 0, 0.8);
    } else if (f.kind === 'burst') {
      const p = rel(f.p), d = len3(p), c = SIDE_LIGHT[f.side], small = (f.r / Math.max(d, 1e-9)) / pix, s = (f.seed % 977) * 0.37, tint: V3 = f.side === 'civil' || f.side === 'pirates' || f.side === 'player' ? [1, 0.42, 0.10] : c;
      const mix: V3 = [c[0] * 0.6 + tint[0] * 0.4, c[1] * 0.6 + tint[1] * 0.4, c[2] * 0.6 + tint[2] * 0.4]; if (small < 2) { this.disc(p[0], p[1], p[2], 3 * pix * d, 0, 0, mix, 3 * (1 - f.age) ** 3, 0, 1.5); return; }
      // Glowing pieces fly apart and cool down.
      const n = Math.min(this.fine ? 26 : 12, 4 + Math.round(small * 0.5)), R = f.r, ease = (t: number) => 1 - Math.pow(1 - clamp(t), 2.2);
      for (let i = 0; i < n; i++) { const h = (j: number) => (hash(f.seed, i, j) % 4096) / 4096, z = h(1) * 2 - 1, an = h(2) * 6.2832, k = Math.sqrt(1 - z * z), v = R * (0.45 + 1.0 * h(3) * h(3)) , life = 0.45 + 0.55 * h(4), t = f.age / life; if (t >= 1) continue; const at = (q: number): V3 => { const g = v * ease(q * life); return [p[0] + k * Math.cos(an) * g, p[1] + z * g, p[2] + k * Math.sin(an) * g]; }; this.streak(at(Math.max(0, t - 0.10 - 0.12 * h(5))), at(t), Math.max(R * (0.010 + 0.022 * h(6)), 1.4 * pix * d), 1, 0, mix, 2.6 * (1 - t) ** 1.5, 1, 1); }
      this.disc(p[0], p[1], p[2], R * 1.45, 2, s % 50, mix, 1, clamp(f.age), this.fine ? 11 : 6, R * 1.2);
      if (f.age < 0.35) this.disc(p[0], p[1], p[2], R * 3.6, 0, 0, mix, 0.6 * (1 - f.age / 0.35) ** 2, 0, 0, R * 1.2);
    } else if (f.kind === 'beam') {
      const a = rel([0, 0, 0]), b = rel(f.to), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = clamp(f.power), pts = Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }), w1 = Math.min(0.026, 0.007 + L * 0.07), c: V3 = [0.30, 0.95, 0.80];
      this.ribbon(pts, (t) => 0.003 + (w1 - 0.003) * Math.pow(t, 0.8), 6, 0, c, 1.6, g, null, L / 0.05); this.disc(b[0], b[1], b[2], w1 * 2.0, 0, 0, c, 0.45 * g, 0, 0.1, w1 * 1.5);
      for (let i = 0; i < (this.fine ? 22 : 10); i++) { const h = (j: number) => (hash(i, j, 3) % 1000) / 1000, s = this.time * (0.22 + 0.25 * h(0)) + h(1), t = 1 - (s - Math.floor(s)), k = w1 * Math.pow(t, 0.8) * 0.75 * Math.sqrt(h(2)), an = h(3) * 6.28 + this.time * 0.9 + t * 3, up = this.a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), sx = up.clone().cross(Math.abs(up.y) < 0.9 ? Y : X).normalize(), sy = up.clone().cross(sx), x = Math.cos(an) * k, y = Math.sin(an) * k, q = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * t + sx.getComponent(j) * x + sy.getComponent(j) * y), e = len3(q); this.disc(q[0], q[1], q[2], Math.max(0.0011, 1.6 * pix * e), 0, 0, c, g * 1.3 * smooth(0, 0.12, t) * smooth(1, 0.85, t), 0, 0.6); }
    } else {
      if (f.points.length < 2) return; const pts = f.points.map(rel), h = pts[0], c = f.side === 'civil' ? ([1, 0.50, 0.16] as V3) : SIDE_LIGHT[f.side], d = len3(h), w = Math.max(f.width, 1.2 * pix * d);
      this.ribbon(pts, (t) => w * (0.55 + 1.1 * Math.sqrt(t)), 5, w % 7, c, 1.5, clamp(f.power), 1, 0); this.disc(h[0], h[1], h[2], w * 3.2, 0, 0, c, 1.1 * clamp(f.power), 0, 1);
    }
  }
}
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

/** Samples of the three programs for the queue of shaders. */
export function craftSample(what: 'hull' | 'glow' | 'flash'): THREE.Object3D {
  const u = craftLight(); let o: THREE.Mesh;
  if (what === 'flash') { const g = new THREE.PlaneGeometry(2, 2), n = 4; g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); o = new THREE.Mesh(g, fxMaterial(u)); g.translate(0, 0, -3); }
  else {
    const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), n = g.getAttribute('position').count, b = (s: number) => new THREE.BufferAttribute(new Float32Array(n * s).fill(0.3), s), i = (v: number[]) => new THREE.InstancedBufferAttribute(new Float32Array(v), 4);
    for (const [k, s] of [['color', 4], ['aK', 4], ['aS', 4], ['aUV', 2]] as const) g.setAttribute(k, b(s)); g.setAttribute('aI', i([0, 0.5, 0, 0])); g.setAttribute('aJ', i([0, 1, 1, 0]));
    const m = new THREE.InstancedMesh(g, what === 'hull' ? hullMaterial(u) : glowMaterial(u), 1); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -3)); o = m;
  }
  o.frustumCulled = false; return o;
}
