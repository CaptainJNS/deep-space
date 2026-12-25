import * as THREE from 'three';

/** `em`: 1 lamp, 2 engine, 3 glowing seam, 4 blinking light. `wear` 0..1 shows bare metal and dirt. `plain` has no plating lines. */
export interface Mat { c: [number, number, number]; metal: number; rough?: number; wear?: number; em?: number; plain?: boolean; /** Takes the colours of a livery: 1 the main one, 2 the accent. */ paint?: 1 | 2 }
export type V = [number, number, number];
/** A part that turns all the time: its shape in the axes of the ship, a point on its axle, the axle and radians per second. */
export interface Spin { geometry: THREE.BufferGeometry; at: V; axis: V; speed: number }
/**
 * Where a number or a sign fits: the middle and half the size. `top` is read from behind, `side` from the side; a place off the middle is repeated on the other side of the ship.
 * The camera sees the top of the hull at a low angle, so signs there are drawn longer along the ship, like letters on a road: the last number of `top` says how much.
 */
export interface Marks { top: [number, number, number, number, number]; side: [number, number, number, number] }
export interface ShipModel {
  geometry: THREE.BufferGeometry;
  spin?: Spin[];
  marks: Marks;
  /** Nozzles: position and radius. */
  engines: [number, number, number, number][];
  /** Side thrusters on the right side; the left side mirrors them. */
  puffs: V[];
  /** Places for docking, weapons, the antenna and mounted parts, so that every perk works and looks equally good on every model. */
  places: Places;
}
export interface Places {
  /** The Industrial: four docks for large cargo, the middle of each. The Fighter: muzzles. The Explorer: the middle of its main dish. */
  docks?: V[]; guns?: V[]; dish?: V;
  /** Where the beam comes from. */
  beam?: V;
  /** Four places for details: position, the way out of the hull and the size that fits. */
  spots?: { at: V; out: V; size: number }[];
}

// ---- Geometry helpers. The nose looks along -Z, one unit is the ship's length ----
export function paint(g: THREE.BufferGeometry, m: Mat): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g, n = f.getAttribute('position').count;
  if (!f.getAttribute('normal')) f.computeVertexNormals();
  const col = new Float32Array(n * 3), k = new Float32Array(n * 4);
  // The mouth of an engine knows how far each point is from its middle: 2 there, 2.4 at the rim.
  let em = (_: number) => m.em ?? 0;
  if (m.em === 2) { f.computeBoundingBox(); const b = f.boundingBox!, p = f.getAttribute('position'), mid = b.getCenter(new THREE.Vector3()), half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); em = (i) => 2 + 0.4 * Math.min(1, Math.hypot((p.getX(i) - mid.x) / half.x, (p.getY(i) - mid.y) / half.y)); }
  // The role in a livery travels together with the metal: twice the role on top of it.
  for (let i = 0; i < n; i++) { col.set(m.c, i * 3); k.set([m.metal + 2 * (m.paint ?? 0), em(i), m.rough ?? 0.45, (m.wear ?? 0) + (m.plain ? 2 : 0)], i * 4); }
  f.setAttribute('color', new THREE.BufferAttribute(col, 3)); f.setAttribute('aK', new THREE.BufferAttribute(k, 4));
  f.deleteAttribute('uv');
  return f;
}
export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aK', 4]] as const) {
    const a = new Float32Array(list.reduce((s, g) => s + g.getAttribute(name).count, 0) * size);
    let o = 0;
    for (const g of list) { a.set(g.getAttribute(name).array as Float32Array, o); o += g.getAttribute(name).count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  list.forEach((g) => g.dispose());
  return out;
}
export class Kit {
  parts: THREE.BufferGeometry[] = []; private spins: Spin[] = [];
  /** A group of parts made around the origin, then turned (around X, Y, Z in this order), scaled and put in its place. */
  part(f: (k: Kit) => void, at: V, turn: V = [0, 0, 0], scale = 1) {
    const k = new Kit(); f(k); const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'ZYX')), new THREE.Vector3(scale, scale, scale));
    for (const g of k.parts) { g.applyMatrix4(m); this.parts.push(g); }
    return this;
  }
  /** Parts that turn around an axle. */
  turning(at: V, axis: V, speed: number, f: (k: Kit) => void) { const k = new Kit(); f(k); this.spins.push({ geometry: merge(k.parts), at, axis, speed }); return this; }
  add(g: THREE.BufferGeometry, m: Mat, at: V = [0, 0, 0]) { g.translate(...at); this.parts.push(paint(g, m)); return this; }
  box(w: number, h: number, d: number, at: V, m: Mat, bevel = 0) {
    const g = bevel ? loft([[-d / 2, w / 2 - bevel, h / 2 - bevel, 0, 9], [-d / 2 + bevel, w / 2, h / 2, 0, 9], [d / 2 - bevel, w / 2, h / 2, 0, 9], [d / 2, w / 2 - bevel, h / 2 - bevel, 0, 9]], 36, true) : new THREE.BoxGeometry(w, h, d);
    return this.add(g, m, at);
  }
  /** Cylinder or cone along an axis; r0 at the negative end. */
  cyl(r0: number, r1: number, l: number, at: V, m: Mat, axis: 'x' | 'y' | 'z' = 'z', seg = 28, open = false) {
    const g = new THREE.CylinderGeometry(r1, r0, l, seg, 1, open);
    if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(-Math.PI / 2);
    return this.add(g, m, at);
  }
  ring(r: number, tube: number, at: V, m: Mat, seg = 36) { return this.add(new THREE.TorusGeometry(r, tube, 8, seg), m, at); }
  ball(r: number, at: V, m: Mat, squash: V = [1, 1, 1]) { const g = new THREE.SphereGeometry(r, 24, 16); g.scale(...squash); return this.add(g, m, at); }
  strut(a: V, b: V, r: number, m: Mat, seg = 6) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(g, m, [a[0] + d.x / 2, a[1] + d.y / 2, a[2] + d.z / 2]);
  }
  pipe(pts: V[], r: number, m: Mat, seg = 40, sides = 7) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25), seg, r, sides), m); }
  /** Bell nozzle with a glowing throat. */
  bell(x: number, y: number, z: number, r: number, l: number, m: Mat) {
    const pts = Array.from({ length: 12 }, (_, i) => { const t = i / 11; return new THREE.Vector2(r * (0.42 + 0.58 * Math.sqrt(t)), t * l); });
    const g = new THREE.LatheGeometry([...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x * 0.93, p.y))], 32); g.rotateX(Math.PI / 2);
    this.add(g, m, [x, y, z]);
    return this.add(new THREE.CircleGeometry(r * 0.80, 28), ENGINE, [x, y, z + l * 0.55]);
  }
  /** A nozzle of any shape: `far` tells how far a point is from the middle of the fire, 0..1. */
  slit(g: THREE.BufferGeometry, far: (x: number, y: number) => number) {
    const f = paint(g, ENGINE), p = f.getAttribute('position'), a = f.getAttribute('aK'); for (let i = 0; i < p.count; i++) a.setY(i, 2 + 0.4 * Math.min(1, far(p.getX(i), p.getY(i))));
    this.parts.push(f); return this;
  }
  dish(r: number, at: V, tilt: [number, number], m: Mat) {
    const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector2((r * i) / 8, (r * 0.34 * i * i) / 64)), g = new THREE.LatheGeometry([...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x, p.y - r * 0.03))], 32);
    // The profile runs inside out: the skin has to look outwards, signs are painted by it.
    const n = g.getAttribute('normal'); for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    g.rotateX(tilt[0]); g.rotateZ(tilt[1]);
    return this.add(g, m, at);
  }
  /** A body of revolution along Z: [radius, z] from the nose back. */
  lathe(prof: [number, number][], at: V, m: Mat, seg = 32) { const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), seg); g.rotateX(Math.PI / 2); return this.add(g, m, at); }
  /** A cylinder with flat sides. */
  prism(r0: number, r1: number, l: number, at: V, m: Mat, seg = 8, axis: 'x' | 'y' | 'z' = 'z') {
    let g: THREE.BufferGeometry = new THREE.CylinderGeometry(r1, r0, l, seg); g.rotateY(Math.PI / seg); g = g.toNonIndexed(); g.computeVertexNormals();
    if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(-Math.PI / 2);
    return this.add(g, m, at);
  }
  /** A small bead: windows and lamps that are too many for `ball`. */
  bead(r: number, at: V, m: Mat, squash: V = [1, 1, 1]) { const g = new THREE.SphereGeometry(r, 8, 6); g.scale(...squash); return this.add(g, m, at); }
  /** A lattice beam with four chords; `taper` is the size of its far end. */
  truss(a: V, b: V, w: number, h: number, n: number, r: number, m: Mat, thin: Mat = m, taper = 1) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), D = d.clone().normalize(), x = Math.abs(D.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(D, new THREE.Vector3(0, 1, 0)).normalize(), y = new THREE.Vector3().crossVectors(x, D);
    const p = (j: number, t: number): V => { const k = 1 + (taper - 1) * t; return A.clone().addScaledVector(d, t).addScaledVector(x, (j === 1 || j === 2 ? w : -w) * k).addScaledVector(y, (j > 1 ? h : -h) * k).toArray() as V; };
    for (let j = 0; j < 4; j++) { this.strut(p(j, 0), p(j, 1), r, m); for (let i = 0; i <= n; i++) { this.strut(p(j, i / n), p((j + 1) % 4, i / n), r * 0.6, thin, 5); if (i < n) this.strut(p(j, (i + (i + j) % 2) / n), p((j + 1) % 4, (i + 1 - (i + j) % 2) / n), r * 0.5, thin, 5); } }
    return this;
  }
  both(f: (s: 1 | -1) => void) { f(1); f(-1); return this; }
  done(engines: ShipModel['engines'], puffs: V[], places: Places, marks: Marks): ShipModel {
    this.both((s) => puffs.forEach(([x, y, z]) => { this.cyl(0.007, 0.0045, 0.012, [s * (x - 0.004), y, z], DARK, 'x', 10); }));
    return { geometry: merge(this.parts), engines, puffs, places, marks, spin: this.spins };
  }
}
/** Sections along Z: [z, half width, half height, y offset, superellipse exponent]. */
export function loft(sec: [number, number, number, number, number][], seg = 40, flat = false): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const [z, w, h, y, e] of sec) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * w, y + Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * h, z);
  }
  for (let j = 0; j < sec.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  // End caps
  for (const [j, dir] of [[0, 1], [sec.length - 1, -1]] as const) {
    const c = pos.length / 3; pos.push(0, sec[j][3], sec[j][0]);
    for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i; if (dir > 0) idx.push(c, a + 1, a); else idx.push(c, a, a + 1); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
/** Wing with a rounded front edge between a root and a tip: [x, y, front z, back z]. */
export function wing(root: [number, number, number, number], tip: [number, number, number, number], thick: number): THREE.BufferGeometry {
  const prof = [[0, 0], [0.04, 0.55], [0.18, 0.95], [0.45, 1], [1, 0.12]], ring = ([x, y, f, b]: number[], t: number): V[] => [...prof.map(([u, h]): V => [x, y + h * t, f + (b - f) * u]), ...prof.slice(1).reverse().map(([u, h]): V => [x, y - h * t, f + (b - f) * u])];
  const A = ring(root, thick), B = ring(tip, thick * 0.32), n = A.length, pos: number[] = [], flip = tip[0] < root[0];
  const tri = (a: V, b: V, c: V) => { if (flip) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c); };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(A[i], B[j], B[i]); tri(A[i], A[j], B[j]); }
  for (let i = 1; i < n - 1; i++) tri(B[0], B[i], B[i + 1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
/** A surface given by a function of two numbers 0..1. A closed direction shares its first and last points, so that no seam is seen. */
export function surface(f: (u: number, v: number) => V, nu: number, nv: number, closedU = false, closedV = false): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], U = closedU ? nu : nu + 1, W = closedV ? nv : nv + 1, at = (i: number, j: number) => (i % U) * W + (j % W);
  for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) pos.push(...f(i / nu, j / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); idx.push(a, d, b, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const pow2 = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), 2 / e);
/** A piece of a ring around the Z axis. Its section is a superellipse: half size outwards, half size along Z and the exponent. */
export function hoop(R: number, w: number, d: number, e: number, from = 0, to = Math.PI * 2, seg = 64, ring = 16): THREE.BufferGeometry {
  const full = to - from > 6.28, at = (a: number, b: number, k: number): V => { const r = R + w * k * pow2(Math.cos(b), e); return [r * Math.cos(a), r * Math.sin(a), d * k * pow2(Math.sin(b), e)]; };
  if (full) return surface((u, v) => at(from + u * (to - from), v * Math.PI * 2, 1), seg, ring, true, true);
  // The ends are closed with points of their own, so that the edge stays sharp.
  const list = [surface((u, v) => at(from + u * (to - from), v * Math.PI * 2, 1), seg, ring, false, true), ...[from, to].map((a) => surface((u, v) => at(a, v * Math.PI * 2, u), 1, ring, false, true))].map((g) => g.toNonIndexed());
  const out = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) { const parts = list.map((g) => g.getAttribute(n).array as Float32Array), a = new Float32Array(parts.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of parts) { a.set(x, o); o += x.length; } out.setAttribute(n, new THREE.BufferAttribute(a, 3)); }
  list.forEach((g) => g.dispose()); return out;
}
/** A smooth body along Z. `at` gives a point on its skin by the place along Z and the angle (0 right, 90 degrees up), `lift` raises it above the skin. */
export function skin(shape: (z: number) => [number, number, number, number], z0: number, z1: number) {
  const at = (z: number, a: number, lift = 0): V => { const [w, h, y, e] = shape(Math.min(z1, Math.max(z0, z))); return [pow2(Math.cos(a), e) * (w + lift), y + pow2(Math.sin(a), e) * (h + lift), z]; };
  return {
    at,
    /** The ends get more sections than the middle. */
    body: (nz: number, na: number) => surface((u, v) => at(z0 + ((z1 - z0) * (1 - Math.cos(Math.PI * u))) / 2, v * Math.PI * 2), nz, na, false, true),
    /** A panel that lies on the skin: from `a` to `b` along Z, around the angle `mid`, as wide as `half` says for 0..1 of its length; it bulges by `rise`. */
    panel: (a: number, b: number, mid: number, half: (t: number) => number, lift: number, rise: number, nz = 24, na = 16) => surface((u, v) => { const t = (1 - Math.cos(Math.PI * u)) / 2, s = v * 2 - 1; return at(a + (b - a) * t, mid + half(t) * s, lift + rise * (1 - s * s) * 4 * t * (1 - t)); }, nz, na),
    /** Points of a line on the skin. */
    line: (list: [number, number][], lift = 0): V[] => list.map(([z, a]) => at(z, a, lift)),
  };
}
/** A smooth curve through rows of numbers; the first number of a row is the place. */
export function curve(S: number[][]): (x: number) => number[] {
  const slope = (i: number, j: number) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; return (b[j] - a[j]) / (b[0] - a[0]); };
  return (x) => {
    let i = 0; while (i < S.length - 2 && S[i + 1][0] < x) i++;
    const h = S[i + 1][0] - S[i][0], t = Math.min(1, Math.max(0, (x - S[i][0]) / h)), t2 = t * t, t3 = t2 * t;
    return S[i].slice(1).map((p, n) => { const j = n + 1, q = S[i + 1][j]; return (2 * t3 - 3 * t2 + 1) * p + (t3 - 2 * t2 + t) * h * slope(i, j) + (3 * t2 - 2 * t3) * q + (t3 - t2) * h * slope(i + 1, j); });
  };
}
/** A smooth wing or strut that may swell where it meets a body. Rows from the root to the tip: x, y, z of the middle, chord, thickness. */
export function limb(rows: [number, number, number, number, number][], nu = 24, nv = 18): THREE.BufferGeometry {
  const c = curve(rows.map((r, i) => [i / (rows.length - 1), ...r]));
  return surface((u, v) => {
    const [x, y, z, ch, th] = c(u), a = c(Math.max(0, u - 0.01)), b = c(Math.min(1, u + 0.01)), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, q = v * Math.PI * 2, k = Math.cos(q), n = Math.sin(q) * (0.72 - 0.38 * k) * th;
    return [x - (dy / l) * n, y + (dx / l) * n, z + (k * ch) / 2];
  }, nu, nv, false, true);
}

// ---- Materials ----
export const DARK: Mat = { c: [0.055, 0.06, 0.07], metal: 0.6, rough: 0.5 }, STEEL: Mat = { c: [0.42, 0.43, 0.45], metal: 0.85, rough: 0.38 }, GLASS: Mat = { c: [0.012, 0.018, 0.028], metal: 0.95, rough: 0.08, plain: true };
export const ENGINE: Mat = { c: [0.55, 0.75, 1], metal: 0, em: 2 }, WARM: Mat = { c: [1, 0.72, 0.42], metal: 0, em: 1 };
export const RED: Mat = { c: [1, 0.08, 0.05], metal: 0, em: 1 }, GREEN: Mat = { c: [0.08, 1, 0.3], metal: 0, em: 1 }, STROBE: Mat = { c: [1, 1, 1], metal: 0, em: 4 };
export const nav = (k: Kit, x: number, y: number, z: number, r = 0.0048) => { k.ball(r, [-x, y, z], RED); k.ball(r, [x, y, z], GREEN); };
/** The same with few triangles. */
export const lights = (k: Kit, x: number, y: number, z: number, r = 0.0048) => { k.bead(r, [-x, y, z], RED); k.bead(r, [x, y, z], GREEN); };
