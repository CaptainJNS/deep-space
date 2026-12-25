import * as THREE from 'three';

/** `em`: 1 lamp, 2 engine, 3 glowing seam, 4 blinking light. `wear` 0..1 shows bare metal and dirt. `plain` has no plating lines. */
export interface Mat { c: [number, number, number]; metal: number; rough?: number; wear?: number; em?: number; plain?: boolean; /** Takes the colours of a livery: 1 the main one, 2 the accent. */ paint?: 1 | 2 }
export type V = [number, number, number];
export interface ShipModel {
  geometry: THREE.BufferGeometry;
  /** Nozzles: position and radius. */
  engines: [number, number, number, number][];
  /** Side thrusters on the right side; the left side mirrors them. */
  puffs: V[];
  /** Places for docking, weapons, the antenna and mounted parts, so that every perk works and looks equally good on every model. */
  places?: Places;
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
  for (let i = 0; i < n; i++) { col.set(m.c, i * 3); k.set([m.metal, em(i), m.rough ?? 0.45, (m.wear ?? 0) + (m.plain ? 2 : 0)], i * 4); }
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

// ---- Materials ----
export const DARK: Mat = { c: [0.055, 0.06, 0.07], metal: 0.6, rough: 0.5 }, STEEL: Mat = { c: [0.42, 0.43, 0.45], metal: 0.85, rough: 0.38 }, GLASS: Mat = { c: [0.012, 0.018, 0.028], metal: 0.95, rough: 0.08, plain: true };
export const ENGINE: Mat = { c: [0.55, 0.75, 1], metal: 0, em: 2 }, WARM: Mat = { c: [1, 0.72, 0.42], metal: 0, em: 1 };
export const RED: Mat = { c: [1, 0.08, 0.05], metal: 0, em: 1 }, GREEN: Mat = { c: [0.08, 1, 0.3], metal: 0, em: 1 }, STROBE: Mat = { c: [1, 1, 1], metal: 0, em: 4 };
export const nav = (k: Kit, x: number, y: number, z: number, r = 0.0048) => { k.ball(r, [-x, y, z], RED); k.ball(r, [x, y, z], GREEN); };
