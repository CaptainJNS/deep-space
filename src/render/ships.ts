import * as THREE from 'three';

/** Appearance of the ship. Flight does not depend on it. */
export const SHIP_IDS = ['explorer', 'streamlined', 'industrial', 'fighter'] as const;
export type ShipId = (typeof SHIP_IDS)[number];

/** `em`: 1 lamp, 2 engine, 3 glowing seam, 4 blinking light. `wear` 0..1 shows bare metal and dirt. `plain` has no plating lines. */
export interface Mat { c: [number, number, number]; metal: number; rough?: number; wear?: number; em?: number; plain?: boolean }
type V = [number, number, number];
export interface ShipModel {
  geometry: THREE.BufferGeometry;
  /** Nozzles: position and radius. */
  engines: [number, number, number, number][];
  /** Side thrusters on the right side; the left side mirrors them. */
  puffs: V[];
}

// ---- Geometry helpers. The nose looks along -Z, one unit is the ship's length ----
function paint(g: THREE.BufferGeometry, m: Mat): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g, n = f.getAttribute('position').count;
  if (!f.getAttribute('normal')) f.computeVertexNormals();
  const col = new Float32Array(n * 3), k = new Float32Array(n * 4);
  // The mouth of an engine knows how far each point is from its middle: 2 there, 2.4 at the rim.
  let em = (_: number) => m.em ?? 0;
  if (m.em === 2) { f.computeBoundingBox(); const b = f.boundingBox!, p = f.getAttribute('position'), mid = b.getCenter(new THREE.Vector3()), half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); em = (i) => 2 + 0.4 * Math.min(1, Math.hypot((p.getX(i) - mid.x) / half.x, (p.getY(i) - mid.y) / half.y)); }
  for (let i = 0; i < n; i++) { col.set(m.c, i * 3); k.set([m.metal, em(i), m.rough ?? 0.45, (m.wear ?? 0) + (m.plain ? 2 : 0)], i * 4); }
  f.setAttribute('color', new THREE.BufferAttribute(col, 3)); f.setAttribute('aK', new THREE.BufferAttribute(k, 4));
  f.deleteAttribute('uv');
  return f;
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
class Kit {
  parts: THREE.BufferGeometry[] = [];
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
  pipe(pts: V[], r: number, m: Mat, seg = 40) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25), seg, r, 7), m); }
  /** Bell nozzle with a glowing throat. */
  bell(x: number, y: number, z: number, r: number, l: number, m: Mat) {
    const pts = Array.from({ length: 12 }, (_, i) => { const t = i / 11; return new THREE.Vector2(r * (0.42 + 0.58 * Math.sqrt(t)), t * l); });
    const g = new THREE.LatheGeometry([...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x * 0.93, p.y))], 32); g.rotateX(Math.PI / 2);
    this.add(g, m, [x, y, z]);
    return this.add(new THREE.CircleGeometry(r * 0.80, 28), ENGINE, [x, y, z + l * 0.55]);
  }
  dish(r: number, at: V, tilt: [number, number], m: Mat) {
    const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector2((r * i) / 8, (r * 0.34 * i * i) / 64)), g = new THREE.LatheGeometry([...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x, p.y - r * 0.03))], 32);
    g.rotateX(tilt[0]); g.rotateZ(tilt[1]);
    return this.add(g, m, at);
  }
  both(f: (s: 1 | -1) => void) { f(1); f(-1); return this; }
  done(engines: ShipModel['engines'], puffs: V[]): ShipModel {
    this.both((s) => puffs.forEach(([x, y, z]) => { this.cyl(0.007, 0.0045, 0.012, [s * (x - 0.004), y, z], DARK, 'x', 10); }));
    return { geometry: merge(this.parts), engines, puffs };
  }
}
/** Sections along Z: [z, half width, half height, y offset, superellipse exponent]. */
function loft(sec: [number, number, number, number, number][], seg = 40, flat = false): THREE.BufferGeometry {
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
function wing(root: [number, number, number, number], tip: [number, number, number, number], thick: number): THREE.BufferGeometry {
  const prof = [[0, 0], [0.04, 0.55], [0.18, 0.95], [0.45, 1], [1, 0.12]], ring = ([x, y, f, b]: number[], t: number): V[] => [...prof.map(([u, h]): V => [x, y + h * t, f + (b - f) * u]), ...prof.slice(1).reverse().map(([u, h]): V => [x, y - h * t, f + (b - f) * u])];
  const A = ring(root, thick), B = ring(tip, thick * 0.32), n = A.length, pos: number[] = [], flip = tip[0] < root[0];
  const tri = (a: V, b: V, c: V) => { if (flip) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c); };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(A[i], B[j], B[i]); tri(A[i], A[j], B[j]); }
  for (let i = 1; i < n - 1; i++) tri(B[0], B[i], B[i + 1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

// ---- Materials ----
const DARK: Mat = { c: [0.055, 0.06, 0.07], metal: 0.6, rough: 0.5 }, STEEL: Mat = { c: [0.42, 0.43, 0.45], metal: 0.85, rough: 0.38 }, GLASS: Mat = { c: [0.012, 0.018, 0.028], metal: 0.95, rough: 0.08, plain: true };
const ENGINE: Mat = { c: [0.55, 0.75, 1], metal: 0, em: 2 }, WARM: Mat = { c: [1, 0.72, 0.42], metal: 0, em: 1 };
const RED: Mat = { c: [1, 0.08, 0.05], metal: 0, em: 1 }, GREEN: Mat = { c: [0.08, 1, 0.3], metal: 0, em: 1 }, STROBE: Mat = { c: [1, 1, 1], metal: 0, em: 4 };
const nav = (k: Kit, x: number, y: number, z: number, r = 0.0048) => { k.ball(r, [-x, y, z], RED); k.ball(r, [x, y, z], GREEN); };

/** Modules on a truss, in the manner of real deep-space missions. */
function explorer(): ShipModel {
  const k = new Kit(), WHITE: Mat = { c: [0.74, 0.74, 0.72], metal: 0.05, rough: 0.6 }, FOIL: Mat = { c: [0.80, 0.50, 0.16], metal: 0.9, rough: 0.34 }, GREY: Mat = { c: [0.30, 0.31, 0.33], metal: 0.4, rough: 0.55 }, PANEL: Mat = { c: [0.82, 0.83, 0.84], metal: 0.05, rough: 0.35, plain: true };
  // Capsule and docking port
  k.cyl(0.020, 0.020, 0.024, [0, 0, -0.522], STEEL); k.ring(0.020, 0.004, [0, 0, -0.533], DARK); k.cyl(0.026, 0.064, 0.082, [0, 0, -0.47], WHITE); k.cyl(0.066, 0.066, 0.018, [0, 0, -0.42], GREY);
  for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; k.ball(0.0085, [0.047 * Math.sin(a), 0.047 * Math.cos(a), -0.474], GLASS, [1, 1, 1.2]); }
  // Living module
  k.cyl(0.060, 0.060, 0.17, [0, 0, -0.326], WHITE, 'z', 40);
  for (const z of [-0.405, -0.35, -0.30, -0.246]) k.ring(0.060, 0.0028, [0, 0, z], GREY, 44);
  k.cyl(0.063, 0.063, 0.022, [0, 0, -0.325], { c: [0.72, 0.20, 0.07], metal: 0.1, rough: 0.55 }, 'z', 40);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + 0.13; k.ball(0.0048, [0.0585 * Math.cos(a), 0.0585 * Math.sin(a), -0.278], i % 4 ? WARM : DARK); }
  k.cyl(0.048, 0.034, 0.045, [0, 0, -0.218], GREY); k.ball(0.044, [0, 0, -0.175], WHITE);
  k.both((s) => { k.cyl(0.026, 0.026, 0.052, [s * 0.062, 0, -0.175], WHITE, 'x'); k.ring(0.026, 0.003, [s * 0.09, 0, -0.175], DARK); k.cyl(0.018, 0.018, 0.012, [s * 0.092, 0, -0.175], STEEL, 'x'); });
  // Truss
  const w = 0.026, z0 = -0.14, z1 = 0.25, n = 9;
  for (const [x, y] of [[-w, -w], [w, -w], [w, w], [-w, w]]) k.strut([x, y, z0], [x, y, z1], 0.0036, STEEL);
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n, zn = z0 + ((z1 - z0) * (i + 1)) / n, c: V[] = [[-w, -w, z], [w, -w, z], [w, w, z], [-w, w, z]];
    for (let j = 0; j < 4; j++) { const p = c[j], q = c[(j + 1) % 4]; k.strut(p, q, 0.0022, STEEL, 5); if (i < n) k.strut(p, [q[0], q[1], zn], 0.0018, STEEL, 5); }
  }
  // Propellant tanks wrapped in foil
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = 0.076 * Math.cos(a), y = 0.076 * Math.sin(a);
    k.cyl(0.039, 0.039, 0.15, [x, y, 0.115], FOIL, 'z', 28); k.ball(0.039, [x, y, 0.04], FOIL, [1, 1, 0.75]); k.ball(0.039, [x, y, 0.19], FOIL, [1, 1, 0.75]);
    for (const z of [0.07, 0.16]) k.ring(0.0395, 0.0022, [x, y, z], DARK, 28);
    k.pipe([[x, y, 0.21], [x * 0.7, y * 0.7, 0.235], [x * 0.5, y * 0.5, 0.262]], 0.005, STEEL, 12);
  }
  // Radiators
  k.both((s) => {
    k.strut([s * 0.03, 0, -0.08], [s * 0.40, 0, -0.08], 0.0045, STEEL); k.strut([s * 0.03, 0, 0.02], [s * 0.40, 0, 0.02], 0.0032, STEEL);
    for (let i = 0; i < 5; i++) { const x = s * (0.108 + i * 0.066); k.box(0.060, 0.0035, 0.155, [x, 0, -0.03], PANEL); for (let j = 0; j < 6; j++) k.box(0.056, 0.0046, 0.0022, [x, 0, -0.095 + j * 0.026], GREY); }
    k.ball(0.007, [s * 0.402, 0, -0.08], GREY);
  });
  // High-gain antenna, sensor booms
  k.strut([0, 0.026, -0.10], [0, 0.125, -0.13], 0.004, STEEL); k.dish(0.062, [0, 0.13, -0.13], [-0.75, 0], WHITE); k.strut([0, 0.13, -0.13], [0, 0.172, -0.17], 0.0018, DARK); k.ball(0.006, [0, 0.172, -0.17], DARK);
  k.strut([0, -0.026, -0.05], [0, -0.17, -0.09], 0.0025, STEEL); k.box(0.022, 0.03, 0.022, [0, -0.175, -0.091], FOIL); k.strut([0.02, -0.03, 0.0], [0.06, -0.15, 0.03], 0.0016, STEEL); k.strut([-0.045, 0.04, -0.4], [-0.10, 0.11, -0.44], 0.0013, STEEL); k.strut([0.045, -0.04, -0.4], [0.09, -0.11, -0.45], 0.0013, STEEL);
  // Engine section
  k.cyl(0.05, 0.088, 0.045, [0, 0, 0.268], GREY, 'z', 32); k.cyl(0.092, 0.092, 0.022, [0, 0, 0.300], DARK, 'z', 36);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.box(0.02, 0.012, 0.03, [0.09 * Math.cos(a), 0.09 * Math.sin(a), 0.285], i % 2 ? FOIL : STEEL); }
  const eng: ShipModel['engines'] = [];
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, x = 0.063 * Math.cos(a), y = 0.063 * Math.sin(a); k.cyl(0.015, 0.018, 0.04, [x, y, 0.325], STEEL); k.bell(x, y, 0.335, 0.040, 0.115, { ...STEEL, c: [0.24, 0.23, 0.24], rough: 0.42 }); eng.push([x, y, 0.41, 0.033]); }
  nav(k, 0.405, 0.008, -0.03); k.ball(0.005, [0, 0.03, 0.262], STROBE); k.ball(0.004, [0, -0.182, -0.105], STROBE);
  return k.done(eng, [[0.105, 0.018, -0.175], [0.105, -0.018, -0.175], [0.105, 0, 0.285]]);
}

/** One continuous surface with light flowing along its seams. */
function streamlined(): ShipModel {
  const k = new Kit(), PEARL: Mat = { c: [0.66, 0.70, 0.76], metal: 0.55, rough: 0.2, plain: true }, BELLY: Mat = { c: [0.07, 0.085, 0.11], metal: 0.6, rough: 0.28, plain: true }, GLOW: Mat = { c: [0.25, 0.85, 1], metal: 0, em: 3 };
  // The hull swells from a thin nose into wings that belong to the same body.
  const S: [number, number, number, number, number][] = [[-0.56, 0.003, 0.003, -0.004, 2], [-0.52, 0.018, 0.010, -0.003, 2], [-0.44, 0.042, 0.021, 0, 2], [-0.33, 0.068, 0.034, 0.003, 1.95], [-0.2, 0.098, 0.044, 0.005, 1.8], [-0.06, 0.150, 0.049, 0.004, 1.55], [0.06, 0.225, 0.048, 0.001, 1.32], [0.16, 0.305, 0.043, -0.003, 1.18], [0.24, 0.345, 0.036, -0.006, 1.12], [0.30, 0.318, 0.031, -0.006, 1.14], [0.35, 0.215, 0.028, -0.004, 1.3], [0.385, 0.12, 0.024, -0.002, 1.7], [0.40, 0.085, 0.02, 0, 2]];
  k.add(loft(S, 72), PEARL);
  k.add(loft(S.slice(3, 12).map(([z, w, h, y, e]) => [z, w * 0.72, h * 0.72, y - h * 0.40, e]), 56), BELLY);
  // Canopy flows into the spine
  k.add(loft([[-0.40, 0.004, 0.003, 0.022, 2], [-0.35, 0.026, 0.014, 0.027, 2], [-0.27, 0.036, 0.02, 0.034, 2], [-0.18, 0.031, 0.017, 0.041, 2], [-0.08, 0.016, 0.009, 0.047, 2], [0.0, 0.003, 0.002, 0.05, 2]], 32), GLASS);
  const top = (z: number, u: number): V => {
    let i = 0; while (i < S.length - 2 && S[i + 1][0] < z) i++;
    const t = (z - S[i][0]) / (S[i + 1][0] - S[i][0]), m = (j: number) => S[i][j] + (S[i + 1][j] - S[i][j]) * t, w = m(1), h = m(2), y = m(3), e = m(4);
    return [u * w, y + h * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), e)), 1 / e) + 0.0004, z];
  };
  k.both((s) => {
    k.pipe([-0.46, -0.36, -0.24, -0.1, 0.04, 0.16, 0.26, 0.335].map((z, i) => top(z, s * [0.5, 0.62, 0.72, 0.74, 0.68, 0.6, 0.5, 0.36][i])), 0.0021, GLOW, 90);
    k.pipe([-0.02, 0.08, 0.17, 0.25, 0.30].map((z, i) => top(z, s * [0.3, 0.36, 0.42, 0.44, 0.38][i])), 0.0014, GLOW, 60);
    // Tips turned up like a fin
    k.add(wing([s * 0.325, -0.004, 0.19, 0.285], [s * 0.392, 0.075, 0.285, 0.345], 0.010), PEARL); k.pipe([[s * 0.33, 0.0, 0.2], [s * 0.36, 0.036, 0.245], [s * 0.392, 0.076, 0.287]], 0.0018, GLOW, 24);
  });
  // Engines: a glowing slit and two rings sunk into the tail
  k.both((s) => { k.add(loft([[0.335, 0.05, 0.02, 0, 2.4], [0.39, 0.048, 0.019, 0, 2.4], [0.402, 0.043, 0.0155, 0, 2.4]], 36), BELLY, [s * 0.108, -0.002, 0]); const c = new THREE.CircleGeometry(1, 32); c.scale(0.040, 0.0135, 1); k.add(c, ENGINE, [s * 0.108, -0.002, 0.4035]); });
  k.cyl(0.03, 0.026, 0.02, [0, 0, 0.404], BELLY); k.add(new THREE.CircleGeometry(0.023, 28), ENGINE, [0, 0, 0.4145]);
  nav(k, 0.394, 0.078, 0.318, 0.004); k.ball(0.0038, [0, 0.049, 0.02], STROBE);
  return k.done([[0.108, -0.002, 0.40, 0.024], [-0.108, -0.002, 0.40, 0.024], [0, 0, 0.41, 0.022]], [[0.17, -0.004, -0.06], [0.335, -0.006, 0.225]]);
}

/** A tug that has seen a lot: beams, tanks and pipes in the open. */
function industrial(): ShipModel {
  const k = new Kit(), RUST: Mat = { c: [0.52, 0.30, 0.10], metal: 0.25, rough: 0.7, wear: 1 }, HULL: Mat = { c: [0.30, 0.31, 0.30], metal: 0.4, rough: 0.65, wear: 0.9 }, IRON: Mat = { c: [0.17, 0.165, 0.16], metal: 0.7, rough: 0.6, wear: 0.6 }, TANK: Mat = { c: [0.46, 0.46, 0.43], metal: 0.35, rough: 0.6, wear: 0.8 }, BLACK: Mat = { c: [0.04, 0.04, 0.042], metal: 0.4, rough: 0.75, wear: 0.4 };
  // Backbone
  k.both((s) => { k.box(0.024, 0.036, 0.70, [s * 0.048, 0, -0.02], IRON, 0.003); }); for (let i = 0; i < 9; i++) k.box(0.10, 0.018, 0.012, [0, 0, -0.34 + i * 0.075], IRON);
  // Off-centre bridge with a stepped front
  k.box(0.13, 0.085, 0.12, [0.012, 0.050, -0.385], RUST, 0.008); k.box(0.115, 0.05, 0.05, [0.012, 0.036, -0.462], HULL, 0.007); k.box(0.07, 0.034, 0.075, [0.028, 0.108, -0.370], HULL, 0.006);
  for (let i = 0; i < 4; i++) k.box(0.023, 0.020, 0.006, [-0.029 + i * 0.028, 0.074, -0.4465], GLASS); for (let i = 0; i < 2; i++) k.box(0.024, 0.014, 0.005, [0.012 + i * 0.031, 0.112, -0.4085], WARM); k.both((s) => { for (let i = 0; i < 3; i++) k.box(0.004, 0.012, 0.016, [0.012 + s * 0.0655, 0.062, -0.42 + i * 0.03], i === 1 ? WARM : GLASS); });
  k.box(0.09, 0.05, 0.09, [-0.012, -0.045, -0.38], IRON, 0.006); k.cyl(0.021, 0.021, 0.05, [-0.012, -0.04, -0.446], STEEL); k.ring(0.022, 0.005, [-0.012, -0.04, -0.47], RUST);
  // Tanks of different sizes, strapped on
  const tank = (r: number, l: number, at: V, m: Mat) => { k.cyl(r, r, l, at, m, 'z', 26); k.ball(r, [at[0], at[1], at[2] - l / 2], m, [1, 1, 0.45]); k.ball(r, [at[0], at[1], at[2] + l / 2], m, [1, 1, 0.45]); for (const q of [-0.3, 0, 0.3]) k.ring(r + 0.001, 0.0032, [at[0], at[1], at[2] + q * l], IRON, 28); };
  tank(0.050, 0.27, [-0.118, 0.012, -0.10], TANK); tank(0.034, 0.19, [0.108, 0.030, -0.15], RUST); tank(0.034, 0.17, [0.110, -0.038, -0.12], TANK); tank(0.026, 0.13, [-0.10, -0.062, 0.02], RUST);
  // Machinery on top
  k.box(0.085, 0.045, 0.14, [0.0, 0.042, -0.19], HULL, 0.005); k.box(0.06, 0.03, 0.10, [-0.012, 0.075, -0.18], RUST, 0.004); for (let i = 0; i < 6; i++) k.box(0.075, 0.034, 0.004, [0.0, 0.045, -0.075 + i * 0.014], STEEL);
  k.cyl(0.018, 0.018, 0.05, [0.024, 0.09, -0.15], BLACK, 'y', 16); k.cyl(0.012, 0.012, 0.07, [-0.03, 0.10, -0.21], STEEL, 'y', 14); k.box(0.07, 0.055, 0.1, [0.012, 0.046, 0.055], HULL, 0.005); k.box(0.028, 0.02, 0.12, [0.036, 0.082, 0.06], IRON, 0.003);
  // Pipes
  k.pipe([[-0.118, 0.064, -0.2], [-0.08, 0.082, -0.18], [-0.045, 0.07, -0.1], [-0.045, 0.066, 0.05], [-0.07, 0.05, 0.14], [-0.075, 0.03, 0.2]], 0.0065, STEEL); k.pipe([[0.108, 0.066, -0.2], [0.075, 0.08, -0.14], [0.06, 0.07, 0.0], [0.07, 0.05, 0.12], [0.08, 0.03, 0.2]], 0.005, RUST); k.pipe([[0.112, -0.074, -0.16], [0.08, -0.085, -0.05], [0.05, -0.05, 0.08], [0.05, -0.04, 0.2]], 0.006, IRON); k.pipe([[-0.1, -0.09, 0.06], [-0.05, -0.075, 0.12], [-0.03, -0.045, 0.2]], 0.0045, STEEL); k.pipe([[-0.166, 0.01, -0.05], [-0.15, -0.03, 0.05], [-0.12, -0.03, 0.17]], 0.004, RUST);
  // Outriggers with a lattice
  k.both((s) => {
    const a: V = [s * 0.06, 0.006, 0.09], b: V = [s * 0.27, 0.006, 0.17], c: V = [s * 0.06, 0.006, 0.19], d: V = [s * 0.27, 0.006, 0.225];
    k.strut(a, b, 0.0065, IRON, 8); k.strut(c, d, 0.0065, IRON, 8); for (let i = 0; i < 5; i++) { const t = i / 5, u = (i + 1) / 5, L = (p: V, q: V, x: number): V => [p[0] + (q[0] - p[0]) * x, p[1], p[2] + (q[2] - p[2]) * x]; k.strut(L(a, b, t), L(c, d, u), 0.003, STEEL, 5); k.strut(L(a, b, u), L(c, d, u), 0.003, STEEL, 5); }
    k.box(0.05, 0.07, 0.13, [s * 0.285, 0.004, 0.20], RUST, 0.007); k.box(0.054, 0.018, 0.05, [s * 0.285, 0.004, 0.17], BLACK); for (let i = 0; i < 3; i++) k.box(0.0535, 0.005, 0.016, [s * 0.285, -0.022 + i * 0.026, 0.235], STEEL);
  });
  // Engine block
  k.box(0.21, 0.138, 0.12, [0, 0, 0.245], HULL, 0.01); k.box(0.17, 0.03, 0.09, [0, 0.0775, 0.24], RUST, 0.006); k.box(0.225, 0.022, 0.04, [0, 0, 0.27], BLACK); for (let i = 0; i < 7; i++) k.box(0.006, 0.05, 0.05, [-0.075 + i * 0.025, 0.0945, 0.255], IRON);
  const eng: ShipModel['engines'] = [];
  for (const [x, y] of [[-0.062, 0.040], [0.062, 0.040], [-0.062, -0.040], [0.062, -0.040]]) { k.cyl(0.022, 0.033, 0.062, [x, y, 0.332], IRON, 'z', 24, true); k.ring(0.033, 0.0036, [x, y, 0.362], STEEL, 28); k.cyl(0.024, 0.024, 0.03, [x, y, 0.312], BLACK); k.add(new THREE.CircleGeometry(0.0262, 24), ENGINE, [x, y, 0.342]); eng.push([x, y, 0.35, 0.026]); }
  k.both((s) => { k.cyl(0.015, 0.02, 0.04, [s * 0.285, 0.004, 0.283], IRON, 'z', 16, true); k.add(new THREE.CircleGeometry(0.0155, 18), ENGINE, [s * 0.285, 0.004, 0.292]); eng.push([s * 0.285, 0.004, 0.297, 0.015]); });
  // Mast, lamps
  k.strut([0.045, 0.12, -0.35], [0.045, 0.215, -0.34], 0.003, STEEL); k.strut([0.02, 0.19, -0.342], [0.07, 0.19, -0.342], 0.0018, STEEL); k.dish(0.022, [0.058, 0.142, -0.35], [-1.3, 0.2], TANK); k.strut([-0.02, 0.09, -0.33], [-0.05, 0.17, -0.31], 0.0014, STEEL);
  k.ball(0.005, [0.045, 0.218, -0.34], STROBE); k.box(0.02, 0.008, 0.006, [-0.02, 0.03, -0.489], WARM); k.box(0.02, 0.008, 0.006, [0.045, 0.03, -0.489], WARM); nav(k, 0.312, 0.03, 0.16, 0.0055);
  return k.done(eng, [[0.315, 0.004, 0.20], [0.082, 0.045, -0.40]]);
}

/** Long nose, wings swept back and folded down, a split tail. */
function fighter(): ShipModel {
  const k = new Kit(), GRAPH: Mat = { c: [0.115, 0.125, 0.145], metal: 0.5, rough: 0.36 }, LITE: Mat = { c: [0.30, 0.32, 0.35], metal: 0.45, rough: 0.4 }, ACC: Mat = { c: [0.62, 0.045, 0.03], metal: 0.25, rough: 0.35 };
  k.add(loft([[-0.60, 0.002, 0.002, -0.016, 2], [-0.52, 0.010, 0.008, -0.014, 2.2], [-0.40, 0.020, 0.016, -0.009, 2.4], [-0.26, 0.032, 0.027, -0.002, 2.6], [-0.10, 0.044, 0.036, 0.002, 2.8], [0.08, 0.052, 0.038, 0.004, 3.2], [0.24, 0.056, 0.036, 0.004, 3.4], [0.36, 0.048, 0.032, 0.004, 3.2]], 44), GRAPH);
  k.add(loft([[-0.555, 0.0072, 0.003, -0.013, 2], [-0.44, 0.0165, 0.006, -0.0045, 2], [-0.31, 0.014, 0.006, 0.008, 2]], 24), ACC);
  k.add(loft([[-0.315, 0.004, 0.003, 0.017, 2], [-0.26, 0.018, 0.015, 0.022, 2], [-0.19, 0.022, 0.021, 0.029, 2], [-0.12, 0.018, 0.016, 0.035, 2], [-0.03, 0.006, 0.006, 0.041, 2]], 30), GLASS);
  k.add(loft([[-0.09, 0.006, 0.005, 0.038, 2], [0.02, 0.018, 0.016, 0.042, 2.4], [0.18, 0.020, 0.018, 0.042, 2.6], [0.34, 0.010, 0.009, 0.036, 2.4]], 26), LITE);
  k.both((s) => {
    // Shoulder ducts and engines
    k.add(loft([[-0.11, 0.015, 0.022, 0, 5], [-0.06, 0.022, 0.026, 0, 4.5], [0.10, 0.030, 0.029, 0, 3.2], [0.28, 0.034, 0.031, 0, 2.6], [0.385, 0.031, 0.029, 0, 2.2]], 32), LITE, [s * 0.066, -0.002, 0]);
    k.box(0.024, 0.036, 0.004, [s * 0.067, -0.002, -0.111], DARK); k.box(0.002, 0.04, 0.05, [s * 0.047, -0.002, -0.112], GRAPH);
    k.cyl(0.031, 0.026, 0.05, [s * 0.066, -0.002, 0.405], DARK, 'z', 28, true); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.box(0.012, 0.002, 0.03, [s * 0.066 + 0.029 * Math.cos(a), -0.002 + 0.029 * Math.sin(a), 0.42], STEEL); } k.add(new THREE.CircleGeometry(0.0235, 26), ENGINE, [s * 0.066, -0.002, 0.408]);
    // Main wing in two panels, the outer one bent down
    k.add(wing([s * 0.075, 0.004, -0.06, 0.29], [s * 0.235, 0.020, 0.165, 0.325], 0.013), GRAPH); k.add(wing([s * 0.235, 0.020, 0.165, 0.325], [s * 0.405, -0.050, 0.350, 0.405], 0.0065), GRAPH);
    k.add(wing([s * 0.236, 0.0215, 0.155, 0.185], [s * 0.408, -0.0485, 0.342, 0.362], 0.0045), ACC); k.add(wing([s * 0.12, 0.0135, 0.235, 0.300], [s * 0.225, 0.0225, 0.285, 0.322], 0.0085), LITE);
    // Canards and tail
    k.add(wing([s * 0.030, 0.006, -0.235, -0.150], [s * 0.118, 0.016, -0.128, -0.098], 0.005), LITE);
    k.add(wing([s * 0.060, 0.028, 0.215, 0.375], [s * 0.132, 0.150, 0.385, 0.445], 0.0062), GRAPH); k.add(wing([s * 0.1195, 0.129, 0.350, 0.434], [s * 0.1335, 0.1525, 0.383, 0.446], 0.0035), ACC); k.add(wing([s * 0.056, -0.028, 0.25, 0.36], [s * 0.086, -0.088, 0.345, 0.392], 0.005), GRAPH);
    k.strut([s * 0.236, 0.02, 0.17], [s * 0.236, 0.02, 0.085], 0.0024, STEEL); for (let i = 0; i < 3; i++) k.box(0.0022, 0.0055, 0.018, [s * 0.0505, 0.018, -0.05 + i * 0.03], WARM);
  });
  k.strut([0, -0.0155, -0.595], [0, -0.0155, -0.68], 0.0012, STEEL); nav(k, 0.407, -0.050, 0.372, 0.0042); k.ball(0.004, [0, 0.062, 0.12], STROBE);
  return k.done([[0.066, -0.002, 0.415, 0.025], [-0.066, -0.002, 0.415, 0.025]], [[0.058, 0, -0.18], [0.106, 0.004, 0.20]]);
}

const BUILD: Record<ShipId, () => ShipModel> = { explorer, streamlined, industrial, fighter };
export const buildShip = (id: ShipId) => BUILD[id]();
