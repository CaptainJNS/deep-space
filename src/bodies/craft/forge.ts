import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { Kit, type Mat, type V } from '../../render/kit';

/**
 * Surfaces the hull shader paints by itself, on top of those of the kit (1 lamp, 2 engine, 3 seam, 4 blinking light).
 * 5 rows of windows, 6 warning stripes, 7 gardens under glass, 8 solar cells, 9 a living skin, 10 a wall lit by lamps of its own, 11 ribs of a container, 12 bare rock.
 */
export const WINDOWS = 5, STRIPES = 6, GARDEN = 7, SOLAR = 8, SKIN = 9, LIT = 10, RIBS = 11, ROCKY = 12;
export interface Lamp { at: V; c: V; r: number; /** Flashes instead of shining; the number shifts the moment. */ blink: number; /** Turns together with a ring: 0, 1 or -1. */ spin: number }
export interface CraftModel {
  geometry: THREE.BufferGeometry; lamps: Lamp[];
  /** Nozzles: place and radius. */
  engines: [number, number, number, number][];
  /** Half sizes of the box around it and the radius of the ball. */
  half: V; radius: number; bytes: number;
}
/** Models are built piece by piece between frames: every `yield` is a place to stop. */
export type Build = (k: Forge) => Generator<void, void>;

const M = THREE.Matrix4, tau = Math.PI * 2;
/** How fast the living rings turn, radians per second: about as fast as a real ring of a kilometre has to. */
export const SPIN = 0.07;

/** The kit of the ships with coordinates for plating and windows, turning parts, lamps and shapes made for stations. */
export class Forge extends Kit {
  lamps: Lamp[] = []; engines: CraftModel['engines'] = [];
  private us: [number, number] | null = null; private cap = -1; private turning = 0;
  constructor(/** False on weak cards: fewer sides and small parts. */ readonly fine: boolean, readonly r: Rng) { super(); }
  n(seg: number) { return this.fine || seg < 6 ? seg : Math.max(5, Math.round(seg * 0.5)); }

  override add(g: THREE.BufferGeometry, m: Mat, at: V = [0, 0, 0]) {
    const f = g.index ? g.toNonIndexed() : g; if (f !== g) g.dispose(); if (!f.getAttribute('normal')) f.computeVertexNormals();
    if (!f.getAttribute('aUV')) f.setAttribute('aUV', unwrap(f, this.us, this.cap)); this.us = null; this.cap = -1;
    super.add(f, m, at);
    if (this.turning) { const k = this.parts[this.parts.length - 1].getAttribute('aK'); for (let i = 0; i < k.count; i++) k.setW(i, k.getW(i) + (this.turning > 0 ? 4 : 8)); }
    return this;
  }
  override box(w: number, h: number, d: number, at: V, m: Mat, bevel = 0) { return this.add(bevel && this.fine ? chamfer(w, h, d, Math.min(bevel, w * 0.45, h * 0.45, d * 0.45)) : new THREE.BoxGeometry(w, h, d), m, at); }
  override cyl(r0: number, r1: number, l: number, at: V, m: Mat, axis: 'x' | 'y' | 'z' = 'z', seg = 24, open = false) { this.us = [tau * Math.max(r0, r1), l]; this.cap = 'xyz'.indexOf(axis); return super.cyl(r0, r1, l, at, m, axis, this.n(seg), open); }
  override ring(r: number, tube: number, at: V, m: Mat, seg = 32, sides = 6) { this.us = [tau * r, tau * tube]; return this.add(new THREE.TorusGeometry(r, tube, this.fine ? sides : 4, this.n(seg)), m, at); }
  override ball(r: number, at: V, m: Mat, squash: V = [1, 1, 1], seg = 18) { this.us = [tau * r, Math.PI * r]; const g = new THREE.SphereGeometry(r, this.n(seg), Math.max(4, this.n(seg) >> 1)); g.scale(...squash); return this.add(g, m, at); }
  override strut(a: V, b: V, r: number, m: Mat, seg = 5) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, this.fine ? seg : 3, 1, true); this.us = [tau * r, l];
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return this.add(g, m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }
  override dish(r: number, at: V, tilt: [number, number], m: Mat) { return this.at(new M().makeRotationZ(tilt[1]).multiply(new M().makeRotationX(tilt[0] - Math.PI / 2)).setPosition(...at), () => { this.lathe([[0.02 * r, 0], [0.45 * r, 0.07 * r], [0.78 * r, 0.22 * r], [r, 0.36 * r]], m, 20, true); this.strut([0, 0, 0], [0, 0, 0.55 * r], r * 0.03, m); this.ball(r * 0.07, [0, 0, 0.55 * r], m, [1, 1, 1], 6); }); }

  // ---- Places and turns ----
  /** Everything added inside is moved by the matrix. */
  at(m: THREE.Matrix4, f: () => void) {
    const p = this.parts.length, l = this.lamps.length, e = this.engines.length, s = m.getMaxScaleOnAxis(), v = new THREE.Vector3(); f();
    for (const g of this.parts.slice(p)) g.applyMatrix4(m);
    for (const x of this.lamps.slice(l)) { v.set(...x.at).applyMatrix4(m); x.at = [v.x, v.y, v.z]; x.r *= s; }
    for (const x of this.engines.slice(e)) { v.set(x[0], x[1], x[2]).applyMatrix4(m); x[0] = v.x; x[1] = v.y; x[2] = v.z; x[3] *= s; }
    return this;
  }
  move(x: number, y: number, z: number, f: () => void, scale = 1) { return this.at(new M().makeScale(scale, scale, scale).setPosition(x, y, z), f); }
  turn(axis: 'x' | 'y' | 'z', a: number, f: () => void) { return this.at(axis === 'x' ? new M().makeRotationX(a) : axis === 'y' ? new M().makeRotationY(a) : new M().makeRotationZ(a), f); }
  /** The same thing n times around the long axis. */
  around(n: number, f: (i: number) => void, from = 0) { for (let i = 0; i < n; i++) this.turn('z', from + (i / n) * tau, () => f(i)); return this; }
  /** Everything added inside turns around the long axis. */
  spin(dir: 1 | -1, f: () => void) { const l = this.lamps.length; this.turning = dir; f(); this.turning = 0; for (const x of this.lamps.slice(l)) x.spin = dir; return this; }

  // ---- Shapes ----
  lamp(at: V, c: V, r = 0.004, blink = 0) { this.lamps.push({ at: [...at], c, r, blink, spin: 0 }); return this.add(new THREE.OctahedronGeometry(r, 0), { c, metal: 0, em: blink ? 4 : 1 }, at); }
  engine(x: number, y: number, z: number, r: number) { this.engines.push([x, y, z, r]); return this; }
  /** A body of rotation around Z from pairs of radius and z. Every edge may have a material of its own; `soft` smooths the edges between them, `arc` leaves only a part of the circle. */
  lathe(prof: [number, number][], m: Mat | (Mat | null)[], seg = 40, soft = false, arc: [number, number] = [0, tau]) {
    const s = Math.max(1, this.n(seg)), turn = arc[1] - arc[0], nr = prof.slice(1).map((b, i) => { const a = prof[i], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], out = (mat: Mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); pos.length = nor.length = uv.length = 0; this.add(g, mat); };
    let run = 0;
    for (let e = 0; e < nr.length; e++) {
      const a = prof[e], b = prof[e + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), R = Math.max(a[0], b[0]), mat = Array.isArray(m) ? m[e] : m, na = soft && e ? avg(nr[e - 1], nr[e]) : nr[e], nb = soft && e < nr.length - 1 ? avg(nr[e], nr[e + 1]) : nr[e];
      if (mat) for (let i = 0; i < s; i++) {
        const p = arc[0] + (i / s) * turn, q = arc[0] + ((i + 1) / s) * turn, cp = Math.cos(p), sp = Math.sin(p), cq = Math.cos(q), sq = Math.sin(q);
        const v = (r: number, z: number, c: number, sn: number, n: number[], u: number, w: number) => { pos.push(r * c, r * sn, z); nor.push(n[0] * c, n[0] * sn, n[1]); uv.push(u * R, w); };
        v(a[0], a[1], cp, sp, na, p, run); v(b[0], b[1], cq, sq, nb, q, run + l); v(b[0], b[1], cp, sp, nb, p, run + l); v(a[0], a[1], cp, sp, na, p, run); v(a[0], a[1], cq, sq, na, q, run); v(b[0], b[1], cq, sq, nb, q, run + l);
      }
      run += l; if (Array.isArray(m) && pos.length && mat) out(mat);
    }
    if (pos.length) out(m as Mat);
    return this;
  }
  /** A flat-sided hull: one outline, scaled at several places along Z: [z, x scale, y scale, y shift]. */
  hull(shape: [number, number][], sec: [number, number, number, number?][], m: Mat) {
    // Drawn clockwise it would be inside out, and its outline would hide in it.
    const outline = shape.reduce((s, [x, y], i) => { const [a, b] = shape[(i + 1) % shape.length]; return s + x * b - a * y; }, 0) < 0 ? [...shape].reverse() : shape;
    const pos: number[] = [], n = outline.length, P = sec.map(([z, x, y, dy = 0]) => outline.map(([a, b]): V => [a * x, b * y + dy, z])), quad = (a: V, b: V, c: V, d: V) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let j = 0; j < sec.length - 1; j++) for (let i = 0; i < n; i++) quad(P[j][i], P[j][(i + 1) % n], P[j + 1][(i + 1) % n], P[j + 1][i]);
    for (const [ring, back] of [[P[0], false], [P[sec.length - 1], true]] as const) for (let i = 1; i < n - 1; i++) pos.push(...ring[0], ...(back ? ring[i] : ring[i + 1]), ...(back ? ring[i + 1] : ring[i]));
    return this.add(flat(pos), m);
  }
  /** A thick plate from a flat outline in space. */
  slab(o: V[], t: number, m: Mat) {
    const a = new THREE.Vector3(...o[0]), n = new THREE.Vector3(...o[1]).sub(a).cross(new THREE.Vector3(...o[2]).sub(a)).normalize().multiplyScalar(t / 2), A = o.map(([x, y, z]): V => [x + n.x, y + n.y, z + n.z]), B = o.map(([x, y, z]): V => [x - n.x, y - n.y, z - n.z]), pos: number[] = [];
    for (let i = 1; i < o.length - 1; i++) pos.push(...A[0], ...A[i], ...A[i + 1], ...B[0], ...B[i + 1], ...B[i]);
    for (let i = 0; i < o.length; i++) { const j = (i + 1) % o.length; pos.push(...A[i], ...B[i], ...B[j], ...A[i], ...B[j], ...A[j]); }
    return this.add(flat(pos), m);
  }
  /** A smooth skin over a function of two numbers 0..1; it closes on itself along the first one. */
  surf(f: (u: number, v: number) => V, nu: number, nv: number, m: Mat, closed = true) {
    const U = this.n(nu), W = this.n(nv), pos: number[] = [], idx: number[] = [], cols = closed ? U : U + 1;
    for (let j = 0; j <= W; j++) for (let i = 0; i < cols; i++) pos.push(...f(i / U, j / W));
    for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) { const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return this.add(g, m);
  }
  /** A tube whose thickness changes along the way. */
  horn(pts: V[], r: (t: number) => number, m: Mat, seg = 24, sides = 10, flatten = 1) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), N = this.n(seg), fr = c.computeFrenetFrames(N), P = Array.from({ length: N + 1 }, (_, i) => c.getPointAt(i / N));
    return this.surf((u, v) => { const i = Math.min(N, Math.round(v * N)), a = u * tau, k = r(v), x = Math.cos(a) * k, y = Math.sin(a) * k * flatten, p = P[i], n = fr.normals[i], b = fr.binormals[i]; return [p.x + n.x * x + b.x * y, p.y + n.y * x + b.y * y, p.z + n.z * x + b.z * y]; }, this.fine ? sides : Math.max(8, sides), N, m);
  }
  /** A square lattice beam along Z. */
  truss(z0: number, z1: number, w: number, bays: number, m: Mat, r = w * 0.12, x = 0, y = 0) {
    const n = this.fine ? bays : Math.max(2, bays >> 1), c = [[-w, -w], [w, -w], [w, w], [-w, w]].map(([a, b]) => [a + x, b + y]);
    for (const [a, b] of c) this.strut([a, b, z0], [a, b, z1], r, m, 5);
    for (let i = 0; i <= n; i++) for (let j = 0; j < 4; j++) { const z = z0 + ((z1 - z0) * i) / n, p = c[j], q = c[(j + 1) % 4]; this.strut([p[0], p[1], z], [q[0], q[1], z], r * 0.7, m, 4); if (i < n) { const e = (i + j) % 2 ? [p, q] : [q, p]; this.strut([e[0][0], e[0][1], z], [e[1][0], e[1][1], z + (z1 - z0) / n], r * 0.55, m, 4); } }
    return this;
  }
  /** Small boxes scattered over a flat place: `w` along x, `d` along z, growing up along y. */
  clutter(w: number, d: number, count: number, h: [number, number], s: [number, number], mats: Mat[]) {
    const { r } = this;
    for (let i = 0; i < (this.fine ? count : count >> 1); i++) { const a = r.log(...s), b = r.log(...s), y = r.log(...h); this.box(a, y, b, [r.range(-0.5, 0.5) * Math.max(0, w - a), y / 2, r.range(-0.5, 0.5) * Math.max(0, d - b)], r.pick(mats)); }
    return this;
  }
  /** Digits cut with a stencil. `right` and `up` lie in the wall, `s` is the height. */
  digits(text: string, at: V, right: V, up: V, s: number, m: Mat) {
    const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'], w = s * 0.5, t = s * 0.13, bar: Record<string, number[]> = { a: [0, 1, 1], d: [0, 0, 1], g: [0, 0.5, 1], f: [0, 0.75, 0], e: [0, 0.25, 0], b: [1, 0.75, 0], c: [1, 0.25, 0] }, pos: number[] = [];
    [...text].forEach((ch, i) => { const x0 = (i - (text.length - 1) / 2) * w * 1.65 - w / 2; for (const c of SEG[+ch] ?? 'g') {
      const [bx, by, flatBar] = bar[c], cx = x0 + (flatBar ? w / 2 : bx * w), cy = (by - 0.5) * s, hx = flatBar ? w / 2 - t * 0.35 : t / 2, hy = flatBar ? t / 2 : s * 0.25 - t * 0.35, p = (a: number, b: number): V => [0, 1, 2].map((q) => at[q] + right[q] * (cx + a * hx) + up[q] * (cy + b * hy)) as V;
      pos.push(...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, -1), ...p(1, 1), ...p(-1, 1));
    } });
    return this.add(flat(pos), m);
  }
  /** A wing of solar cells in a frame, lying in the plane of x and z. */
  solar(w: number, d: number, at: V, m: Mat, frame: Mat) { const t = Math.min(w, d) * 0.02; this.box(w, t, d, at, m); for (const s of [-1, 1]) { this.box(w, t * 2.2, t * 1.6, [at[0], at[1], at[2] + (s * d) / 2], frame); this.box(t * 1.6, t * 2.2, d, [at[0] + (s * w) / 2, at[1], at[2]], frame); } return this; }

  // ---- The end: one shape in a compact form ----
  /** `skin`: also find smooth normals, along which outlines and shields are drawn out. */
  *finish(skin: boolean): Generator<void, CraftModel> {
    const { parts } = this, n = parts.reduce((s, g) => s + g.getAttribute('position').count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), col = new Uint8Array(n * 4), ak = new Uint8Array(n * 4), uv = new Float32Array(n * 2);
    let o = 0; const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    for (const g of parts) {
      const c = g.getAttribute('color').array, k = g.getAttribute('aK').array, m = g.getAttribute('position').count; P.set(g.getAttribute('position').array as Float32Array, o * 3); N.set(g.getAttribute('normal').array as Float32Array, o * 3); uv.set(g.getAttribute('aUV').array as Float32Array, o * 2);
      // Dark paint needs fine steps, so the root of a colour is kept.
      for (let i = 0; i < m; i++) { const a = (o + i) * 4; for (let j = 0; j < 3; j++) col[a + j] = byte(Math.sqrt(c[i * 3 + j]) * 255); ak[a] = byte(k[i * 4] * 255); ak[a + 1] = byte(k[i * 4 + 1] * 20); ak[a + 2] = byte(k[i * 4 + 2] * 255); ak[a + 3] = byte(k[i * 4 + 3] * 20); }
      o += m; g.dispose();
    }
    parts.length = 0; yield;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let radius = 0;
    for (let i = 0; i < n * 3; i += 3) { for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], P[i + j]); hi[j] = Math.max(hi[j], P[i + j]); } radius = Math.max(radius, Math.hypot(P[i], P[i + 1], P[i + 2])); }
    // Light that does not reach corners: a grid of filled cells is smeared, and every point asks it what stands in front of it.
    const G = this.fine ? 60 : 36, cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / G, pad = 6, dim = [0, 1, 2].map((j) => Math.ceil((hi[j] - lo[j]) / cell) + pad * 2), [X, Y, Z] = dim, at = (i: number, j: number, d: number) => Math.floor((P[i + j] + N[i + j] * d * cell - lo[j]) / cell) + pad;
    const A = new Float32Array(X * Y * Z), cellOf = (x: number, y: number, z: number) => (Math.floor((z - lo[2]) / cell) + pad) * X * Y + (Math.floor((y - lo[1]) / cell) + pad) * X + Math.floor((x - lo[0]) / cell) + pad;
    for (let i = 0; i < n * 3; i += 9) {
      const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3] - ax, by = P[i + 4] - ay, bz = P[i + 5] - az, cx = P[i + 6] - ax, cy = P[i + 7] - ay, cz = P[i + 8] - az, area = Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) / 2, m = Math.min(4000, Math.ceil((area / (cell * cell)) * 2.5));
      for (let q = 0; q < m; q++) { let u = (q * 0.7548777) % 1, v = (q * 0.5698403) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; } A[cellOf(ax + bx * u + cx * v, ay + by * u + cy * v, az + bz * u + cz * v)] = 1; }
      if (i % 90000 === 0 && i) yield;
    }
    yield;
    const blur = function* (src: Float32Array, R: number): Generator<void, Float32Array> {
      let a = src; for (const step of [1, X, X * Y]) { const b = new Float32Array(a.length), L = step === 1 ? X : step === X ? Y : Z, k = 1 / (2 * R + 1);
        for (let s = 0; s < a.length; s++) { const c = step === 1 ? s % X : step === X ? Math.floor(s / X) % Y : Math.floor(s / (X * Y)); if (c) continue; let sum = 0; for (let q = 0; q < Math.min(L, R); q++) sum += a[s + q * step]; for (let q = 0; q < L; q++) { if (q + R < L) sum += a[s + (q + R) * step]; if (q - R - 1 >= 0) sum -= a[s + (q - R - 1) * step]; b[s + q * step] = sum * k; } }
        a = b; yield; }
      return a;
    };
    const near = yield* blur(A, 1), wide = yield* blur(A, 3);
    for (let i = 0, v = 0; v < n; v++, i += 3) {
      const f = (g: Float32Array, d: number) => { const x = at(i, 0, d), y = at(i, 1, d), z = at(i, 2, d); return x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z ? 0 : g[(z * Y + y) * X + x]; };
      col[v * 4 + 3] = byte(255 * Math.max(0.1, Math.exp(-1.5 * f(near, 2.1) - 3.4 * f(wide, 4.2)))); if (v % 30000 === 0 && v) yield;
    }
    yield;
    let S = N; if (skin) {
      S = new Float32Array(n * 3); const w = new Map<number, number>(), key = (i: number) => (Math.round(P[i] * 4000) + 8192) * 268435456 + (Math.round(P[i + 1] * 4000) + 8192) * 16384 + Math.round(P[i + 2] * 4000) + 8192, first = new Int32Array(n);
      for (let v = 0; v < n; v++) { const q = key(v * 3), f = w.get(q) ?? v; if (f === v) w.set(q, v); first[v] = f; for (let j = 0; j < 3; j++) S[f * 3 + j] += N[v * 3 + j]; }
      for (let v = 0; v < n; v++) { const f = first[v] * 3, l = Math.hypot(S[f], S[f + 1], S[f + 2]) || 1; if (f === v * 3) for (let j = 0; j < 3; j++) S[f + j] /= l; else for (let j = 0; j < 3; j++) S[v * 3 + j] = S[f + j]; }
      yield;
    }
    const small = (a: Float32Array) => { const b = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 4 + j] = Math.round(a[i * 3 + j] * 127); return new THREE.BufferAttribute(b, 4, true); };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', small(N)); if (skin) g.setAttribute('aS', small(S));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aK', new THREE.BufferAttribute(ak, 4, true)); g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
    return { geometry: g, lamps: this.lamps, engines: this.engines, half: [0, 1, 2].map((j) => Math.max(-lo[j], hi[j])) as V, radius, bytes: n * (skin ? 36 : 32) };
  }
}

const avg = (a: number[], b: number[]) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return l > 0.2 ? [x / l, y / l] : a; };
function flat(pos: number[]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
/** Lengths along the surface for plating and windows. What has no unwrapping of its own is projected, triangle by triangle, so that lines never break inside of one. */
function unwrap(g: THREE.BufferGeometry, scale: [number, number] | null, cap: number): THREE.BufferAttribute {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = scale && g.getAttribute('uv'), out = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const nx = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), ny = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)), nz = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
    const own = uv && !([nx, ny, nz][cap] > 2.99) && Math.max(Math.abs(uv.getX(i) - uv.getX(i + 1)), Math.abs(uv.getX(i) - uv.getX(i + 2)), Math.abs(uv.getX(i + 1) - uv.getX(i + 2))) < 0.45;
    for (let j = i; j < i + 3; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j); if (own) out.set([uv!.getX(j) * scale![0], uv!.getY(j) * scale![1]], j * 2); else out.set(nx > ny && nx > nz ? [z, y] : ny > nz ? [z, x] : [x, y], j * 2); }
  }
  return new THREE.BufferAttribute(out, 2);
}
/** A box with cut edges: 44 triangles that catch the light. */
function chamfer(w: number, h: number, d: number, b: number): THREE.BufferGeometry {
  const X = w / 2, Y = h / 2, Z = d / 2, pos: number[] = [], S = [-1, 1], v = (sx: number, sy: number, sz: number, a: number): V => [sx * (a === 0 ? X : X - b), sy * (a === 1 ? Y : Y - b), sz * (a === 2 ? Z : Z - b)];
  // Which way a triangle faces is found from its middle: the box is convex.
  const tri = (a: V, c: V, e: V) => { const nx = (c[1] - a[1]) * (e[2] - a[2]) - (c[2] - a[2]) * (e[1] - a[1]), ny = (c[2] - a[2]) * (e[0] - a[0]) - (c[0] - a[0]) * (e[2] - a[2]), nz = (c[0] - a[0]) * (e[1] - a[1]) - (c[1] - a[1]) * (e[0] - a[0]); if (nx * (a[0] + c[0] + e[0]) + ny * (a[1] + c[1] + e[1]) + nz * (a[2] + c[2] + e[2]) > 0) pos.push(...a, ...c, ...e); else pos.push(...a, ...e, ...c); };
  const quad = (a: V, c: V, e: V, f: V) => { tri(a, c, e); tri(a, e, f); };
  for (const s of S) { quad(v(s, -1, -1, 0), v(s, 1, -1, 0), v(s, 1, 1, 0), v(s, -1, 1, 0)); quad(v(-1, s, -1, 1), v(1, s, -1, 1), v(1, s, 1, 1), v(-1, s, 1, 1)); quad(v(-1, -1, s, 2), v(1, -1, s, 2), v(1, 1, s, 2), v(-1, 1, s, 2)); }
  for (const s of S) for (const t of S) { quad(v(s, t, -1, 0), v(s, t, 1, 0), v(s, t, 1, 1), v(s, t, -1, 1)); quad(v(s, -1, t, 0), v(s, 1, t, 0), v(s, 1, t, 2), v(s, -1, t, 2)); quad(v(-1, s, t, 1), v(1, s, t, 1), v(1, s, t, 2), v(-1, s, t, 2)); for (const u of S) tri(v(s, t, u, 0), v(s, t, u, 1), v(s, t, u, 2)); }
  return flat(pos);
}
