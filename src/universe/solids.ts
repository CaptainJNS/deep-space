import { add, cross, dot, len, mad, mul, norm, perp, qConj, qLook, qRot, sub, type Quat, type V3 } from '../core/math';

/**
 * Solid parts a megastructure is made of. Each kind gives an exact distance for the approach boundary here and
 * triangles for the picture in bodies/megamesh.ts, so what is seen and what stops the ship cannot differ.
 * Units: radius of the structure. Every part has a place `c` and a rotation `q` from its own axes.
 */
export type Shape =
  /** Half sizes. Beams run along Z, their Y points outward. */
  | { k: 'box'; h: V3 }
  /** A closed outline [distance from the axis, height] turned around Y within ±a of +X; a = PI closes the circle. */
  | { k: 'turn'; p: [number, number][]; a: number }
  /** A piece of a spherical shell around the origin of the part: corners as unit vectors, counterclockwise from outside. */
  | { k: 'cell'; v: V3[]; n: V3[]; r: number; t: number }
  /** Hexagonal plate: radius to the corners and half thickness, facing Y. */
  | { k: 'hex'; r: number; t: number };
export interface Part {
  s: Shape; c: V3; q: Quat; m: number;
  /** Bounding sphere. */
  bc: V3; br: number;
  /** 0..1 random number for the look; `life` marks a preserved part of a ruin. */
  rnd: number; life: boolean;
}

/** Signed distance from a point to a closed outline. */
function outline(p: [number, number][], x: number, y: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
    const k = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12))), qx = wx - ex * k, qy = wy - ey * k;
    d = Math.min(d, qx * qx + qy * qy);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return (inside ? -1 : 1) * Math.sqrt(d);
}

/** Signed distance to a part; never more than the true one. */
export function partDistance(o: Part, at: V3): number {
  const p = qRot(qConj(o.q), sub(at, o.c)), s = o.s;
  switch (s.k) {
    case 'box': {
      const x = Math.abs(p[0]) - s.h[0], y = Math.abs(p[1]) - s.h[1], z = Math.abs(p[2]) - s.h[2];
      return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(0, Math.max(x, y, z));
    }
    case 'turn': {
      const rho = Math.hypot(p[0], p[2]);
      if (s.a >= Math.PI) return outline(s.p, rho, p[1]);
      const over = Math.abs(Math.atan2(p[2], p[0])) - s.a;
      if (over <= 0) return Math.max(outline(s.p, rho, p[1]), rho * Math.sin(Math.max(over, -Math.PI / 2)));
      return Math.hypot(Math.max(0, outline(s.p, rho * Math.cos(over), p[1])), rho * Math.sin(Math.min(over, Math.PI / 2)));
    }
    case 'cell': {
      const l = len(p); let side = -Infinity;
      for (const n of s.n) side = Math.max(side, dot(n, p));
      const deep = Math.abs(l - s.r) - s.t;
      if (side <= 0) return deep > 0 ? deep : Math.max(deep, side);
      const near = Math.min(s.r + s.t, Math.max(s.r - s.t, l)), c = Math.sqrt(Math.max(0, 1 - Math.min(1, side / Math.max(l, 1e-9)) ** 2));
      return Math.sqrt((l - near) ** 2 + 2 * l * near * (1 - c));
    }
    case 'hex': {
      // Corners lie on the X axis and every 60 degrees from it.
      const ax = Math.abs(p[0]), az = Math.abs(p[2]), e = Math.max(az, ax * 0.8660254 + az * 0.5) - s.r * 0.8660254, y = Math.abs(p[1]) - s.t;
      return Math.hypot(Math.max(e, 0), Math.max(y, 0)) + Math.min(0, Math.max(e, y));
    }
  }
}

export function bound(s: Shape, c: V3, q: Quat): { bc: V3; br: number } {
  if (s.k === 'box') return { bc: c, br: len(s.h) };
  if (s.k === 'hex') return { bc: c, br: Math.hypot(s.r, s.t) };
  const pts: V3[] = [];
  if (s.k === 'cell') for (const v of s.v) pts.push(mul(v, s.r + s.t), mul(v, s.r - s.t));
  else {
    const n = s.a >= Math.PI ? 12 : Math.max(2, Math.ceil(s.a * 5));
    for (let i = -n; i <= n; i++) for (const [x, y] of s.p) pts.push([x * Math.cos((i / n) * s.a), y, x * Math.sin((i / n) * s.a)]);
  }
  let m: V3 = [0, 0, 0]; for (const p of pts) m = mad(m, p, 1 / pts.length);
  // The bulge between the samples is small but must stay inside.
  let r = 0; for (const p of pts) r = Math.max(r, len(sub(p, m)));
  if (s.k === 'cell') r = Math.max(r, len(sub(mul(norm(m), s.r + s.t), m)));
  return { bc: add(c, qRot(q, m)), br: r * (s.k === 'turn' ? 1.04 : 1) + 1e-6 };
}

/** Rotation that carries +Y exactly to `n` and -Z as close to `twist` as possible. */
export const qUpTo = (n: V3, twist: V3 = perp(n)): Quat => { const t = mad(twist, n, -dot(twist, n)); return qLook(len(t) < 1e-3 ? perp(n) : norm(t), n); };

// ---- Search tree over the parts ----
interface Node { c: V3; r: number; a?: Node; b?: Node; list?: Part[] }
export function buildTree(parts: Part[]): Node | null {
  if (!parts.length) return null;
  let m: V3 = [0, 0, 0]; for (const p of parts) m = mad(m, p.bc, 1 / parts.length);
  let r = 0; for (const p of parts) r = Math.max(r, len(sub(p.bc, m)) + p.br);
  if (parts.length <= 3) return { c: m, r, list: parts };
  const spread = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (const p of parts) { lo = Math.min(lo, p.bc[k]); hi = Math.max(hi, p.bc[k]); } return hi - lo; });
  const k = spread.indexOf(Math.max(...spread)), s = [...parts].sort((x, y) => x.bc[k] - y.bc[k]), h = s.length >> 1;
  return { c: m, r, a: buildTree(s.slice(0, h))!, b: buildTree(s.slice(h))! };
}
/** Distance to the nearest part, or `best` when nothing is closer. */
export function treeDistance(n: Node | null, p: V3, best: number): number {
  if (!n) return best;
  const gap = (x: Node) => Math.hypot(p[0] - x.c[0], p[1] - x.c[1], p[2] - x.c[2]) - x.r;
  if (gap(n) >= best) return best;
  if (n.list) { for (const o of n.list) if (Math.hypot(p[0] - o.bc[0], p[1] - o.bc[1], p[2] - o.bc[2]) - o.br < best) best = Math.min(best, partDistance(o, p)); return best; }
  const ga = gap(n.a!), gb = gap(n.b!), [x, y] = ga < gb ? [n.a!, n.b!] : [n.b!, n.a!];
  return treeDistance(y, p, treeDistance(x, p, best));
}
export type Tree = Node | null;

// ---- Geodesic sphere ----
export interface Geo { v: V3[]; tri: [number, number, number][]; edge: [number, number][]; /** Hexagons and twelve pentagons around the vertices. */ cell: V3[][] }
const geos = new Map<number, Geo>();
/** An icosahedron with every edge divided into n. */
export function geodesic(n: number): Geo {
  const hit = geos.get(n); if (hit) return hit;
  const g = (1 + Math.sqrt(5)) / 2, base: V3[] = ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]] as V3[]).map((p) => norm(p));
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const v: V3[] = [], idx = new Map<string, number>(), tri: Geo['tri'] = [];
  const id = (p: V3) => { const u = norm(p), k = u.map((x) => Math.round(x * 1e5)).join(); let i = idx.get(k); if (i === undefined) { i = v.length; v.push(u); idx.set(k, i); } return i; };
  for (const [a, b, c] of faces) {
    const at = (i: number, j: number) => id(add(add(mul(base[a], n - i - j), mul(base[b], i)), mul(base[c], j)));
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { tri.push([at(i, j), at(i + 1, j), at(i, j + 1)]); if (i + j < n - 1) tri.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]); }
  }
  const edges = new Map<string, [number, number]>(), around: number[][] = v.map(() => []);
  tri.forEach((t, i) => { for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; edges.set(a < b ? `${a}.${b}` : `${b}.${a}`, a < b ? [a, b] : [b, a]); around[a].push(i); } });
  const mid = tri.map(([a, b, c]) => norm(add(add(v[a], v[b]), v[c])));
  const cell = v.map((u, i) => { const x = perp(u), y = cross(u, x); return around[i].map((k) => mid[k]).sort((p, q) => Math.atan2(dot(p, y), dot(p, x)) - Math.atan2(dot(q, y), dot(q, x))); });
  const out = { v, tri, edge: [...edges.values()], cell };
  geos.set(n, out);
  return out;
}
/** Planes through the origin along the edges of a spherical polygon, pointing out of it. */
export const edgePlanes = (v: V3[]): V3[] => v.map((a, i) => norm(cross(v[(i + 1) % v.length], a)));
