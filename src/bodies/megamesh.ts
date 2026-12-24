import { add, cross, dot, len, mad, mul, norm, qRot, sub, type V3 } from '../core/math';
import type { MegaModel } from '../universe/mega';
import type { Part } from '../universe/solids';

/**
 * Triangles of a megastructure, made from the same parts as its approach boundary. Knows nothing about Three.js, so
 * the tests can compare the two.
 * uv: along and across the surface, in radii; on shells x runs along the border and y grows from 0 at the border to 1.
 * info: group, material, random number, preserved part of a ruin (1) or not.
 */
export interface MeshData { pos: Float32Array; nor: Float32Array; uv: Float32Array; info: Float32Array; index: Uint32Array }

/** Added to the material where uv.y runs from the border to the middle. */
export const SHELL = 32;

class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; info: number[] = []; idx: number[] = [];
  private p!: Part; private tag: [number, number, number, number] = [0, 0, 0, 0];
  begin(p: Part, group: number) { this.p = p; this.tag = [group, p.m + (p.s.k === 'cell' || p.s.k === 'hex' ? SHELL : 0), p.rnd, p.life ? 1 : 0]; }
  /** A corner in the axes of the part. */
  v(at: V3, n: V3, u: number, w: number): number {
    const a = add(qRot(this.p.q, at), this.p.c), m = qRot(this.p.q, n), i = this.pos.length / 3;
    this.pos.push(a[0], a[1], a[2]); this.nor.push(m[0], m[1], m[2]); this.uv.push(u, w); this.info.push(...this.tag);
    return i;
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Turns the triangle so that its front is on the side of the normals. */
  tri(a: number, b: number, c: number) {
    const p = this.pos, A = a * 3, B = b * 3, C = c * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const s = (uy * vz - uz * vy) * this.nor[A] + (uz * vx - ux * vz) * this.nor[A + 1] + (ux * vy - uy * vx) * this.nor[A + 2];
    if (s >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  done(): MeshData { return { pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), uv: new Float32Array(this.uv), info: new Float32Array(this.info), index: new Uint32Array(this.idx) }; }
}

function box(m: Mesh, h: V3) {
  // Beams run along Z: their sides carry the length in u.
  const face = (n: V3, a: V3, b: V3, la: number, lb: number) => {
    const c: V3 = [n[0] * h[0], n[1] * h[1], n[2] * h[2]], A = mul(a, la), B = mul(b, lb);
    m.quad(m.v(sub(sub(c, A), B), n, -la, -lb), m.v(sub(add(c, A), B), n, la, -lb), m.v(add(add(c, A), B), n, la, lb), m.v(add(sub(c, A), B), n, -la, lb));
  };
  face([1, 0, 0], [0, 0, 1], [0, -1, 0], h[2], h[1]); face([-1, 0, 0], [0, 0, 1], [0, 1, 0], h[2], h[1]);
  face([0, 1, 0], [0, 0, 1], [1, 0, 0], h[2], h[0]); face([0, -1, 0], [0, 0, 1], [-1, 0, 0], h[2], h[0]);
  face([0, 0, 1], [1, 0, 0], [0, 1, 0], h[0], h[1]); face([0, 0, -1], [-1, 0, 0], [0, 1, 0], h[0], h[1]);
}
function hexPlate(m: Mesh, r: number, t: number) {
  const c = (i: number): V3 => [Math.cos((i * Math.PI) / 3), 0, Math.sin((i * Math.PI) / 3)];
  for (const s of [1, -1]) {
    const n: V3 = [0, s, 0], mid = m.v([0, s * t, 0], n, 0, 1);
    for (let i = 0; i < 6; i++) { const a = m.v(add(mul(c(i), r), mul(n, t)), n, i * r, 0), b = m.v(add(mul(c(i + 1), r), mul(n, t)), n, (i + 1) * r, 0); if (s > 0) m.tri(mid, b, a); else m.tri(mid, a, b); }
  }
  for (let i = 0; i < 6; i++) { const n = norm(add(c(i), c(i + 1))), at = (k: number, y: number) => m.v(add(mul(c(k), r), [0, y, 0]), n, k * r, 0); m.quad(at(i, -t), at(i, t), at(i + 1, t), at(i + 1, -t)); }
}
function shellCell(m: Mesh, v: V3[], r: number, t: number) {
  let u: V3 = [0, 0, 0]; for (const x of v) u = add(u, x); u = norm(u);
  let size = 0; for (const x of v) size = Math.max(size, Math.acos(Math.min(1, dot(u, x))));
  const k = Math.max(1, Math.ceil(size / 0.085)); let s0 = 0;
  for (let e = 0; e < v.length; e++) {
    const a = v[e], b = v[(e + 1) % v.length], l = Math.acos(Math.min(1, dot(a, b)));
    // One slice of the fan, divided into k rows
    const grid = (R: number, sg: number) => {
      const row: number[][] = [];
      for (let i = 0; i <= k; i++) { const c: number[] = []; for (let j = 0; j <= i; j++) { const w = i ? j / i : 0, p = norm(add(mul(u, 1 - i / k), mul(add(mul(a, 1 - w), mul(b, w)), i / k))); c.push(m.v(mul(p, R), mul(p, sg), s0 + l * (i ? w : 0.5), 1 - i / k)); } row.push(c); }
      for (let i = 0; i < k; i++) for (let j = 0; j <= i; j++) { const T = (x: number, y: number, z: number) => (sg > 0 ? m.tri(x, y, z) : m.tri(x, z, y)); T(row[i][j], row[i + 1][j], row[i + 1][j + 1]); if (j < i) T(row[i][j], row[i + 1][j + 1], row[i][j + 1]); }
    };
    grid(r + t, 1); grid(r - t, -1);
    const n = norm(cross(b, a));
    for (let j = 0; j < k; j++) { const p = norm(add(mul(a, 1 - j / k), mul(b, j / k))), q = norm(add(mul(a, 1 - (j + 1) / k), mul(b, (j + 1) / k))); m.quad(m.v(mul(p, r + t), n, s0, 0), m.v(mul(p, r - t), n, s0, 0), m.v(mul(q, r - t), n, s0 + l, 0), m.v(mul(q, r + t), n, s0 + l, 0)); }
    s0 += l;
  }
}
/** Splits a simple outline into triangles. */
export function ears(p: [number, number][]): [number, number, number][] {
  const left = p.map((_, i) => i), out: [number, number, number][] = [];
  const area = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  for (let guard = 0; left.length > 3 && guard < 500; guard++) {
    let done = false;
    for (let i = 0; i < left.length && !done; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
      if (area(a, b, c) <= 1e-14) continue;
      if (left.some((q) => q !== a && q !== b && q !== c && area(a, b, q) >= -1e-14 && area(b, c, q) >= -1e-14 && area(c, a, q) >= -1e-14)) continue;
      out.push([a, b, c]); left.splice(i, 1); done = true;
    }
    if (!done) left.splice(0, 1);
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  return out;
}
function turned(m: Mesh, prof: [number, number][], a: number) {
  let area = 0; for (let i = 0; i < prof.length; i++) { const [x0, y0] = prof[i], [x1, y1] = prof[(i + 1) % prof.length]; area += x0 * y1 - x1 * y0; }
  const p = area < 0 ? [...prof].reverse() : prof, N = p.length, R = Math.max(...p.map((x) => x[0])), full = a >= Math.PI;
  const seg = Math.max(full ? 10 : 1, Math.ceil(((a / Math.PI) * (18 + 180 * Math.sqrt(R) * Math.min(1, R * 1.6)))));
  // Outward normals of the edges; corners flatter than about 35 degrees are smoothed.
  const n = p.map((q, i) => { const w = p[(i + 1) % N], d = [w[1] - q[1], q[0] - w[0]], l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; });
  const soft = (i: number, j: number) => (n[i][0] * n[j][0] + n[i][1] * n[j][1] > 0.82 ? [n[i][0] + n[j][0], n[i][1] + n[j][1]] : n[i]);
  let run = 0;
  for (let i = 0; i < N; i++) {
    const A = p[i], B = p[(i + 1) % N], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (l < 1e-9 || (A[0] < 1e-9 && B[0] < 1e-9)) continue;
    const na = soft(i, (i + N - 1) % N), nb = soft(i, (i + 1) % N); let last: [number, number] | null = null;
    for (let s = 0; s <= seg; s++) {
      const t = -a + (2 * a * s) / seg, c = Math.cos(t), d = Math.sin(t), at = (q: [number, number], w: number[], y: number) => m.v([q[0] * c, q[1], q[0] * d], norm([w[0] * c, w[1], w[0] * d]), t * R, y);
      const x = at(A, na, run), y = at(B, nb, run + l);
      if (last) m.quad(last[0], last[1], y, x);
      last = [x, y];
    }
    run += l;
  }
  if (!full) for (const s of [-1, 1]) {
    const c = Math.cos(s * a), d = Math.sin(s * a), nn: V3 = [-d * s, 0, c * s], id = p.map((q) => m.v([q[0] * c, q[1], q[0] * d], nn, q[0], q[1]));
    for (const [x, y, z] of ears(p)) if (s > 0) m.tri(id[x], id[z], id[y]); else m.tri(id[x], id[y], id[z]);
  }
}
export function addPart(m: Mesh, p: Part, group: number) {
  m.begin(p, group);
  switch (p.s.k) {
    case 'box': box(m, p.s.h); break;
    case 'hex': hexPlate(m, p.s.r, p.s.t); break;
    case 'cell': shellCell(m, p.s.v, p.s.r, p.s.t); break;
    case 'turn': turned(m, p.s.p, p.s.a);
  }
}
export function buildMesh(model: MegaModel, only: (p: Part, group: number) => boolean = () => true): MeshData {
  const m = new Mesh();
  model.groups.forEach((g, i) => { for (const p of g.parts) if (only(p, i)) addPart(m, p, i); });
  return m.done();
}
/** A jagged slab that fills the box of -1..1: a torn piece of plating or a beam once it is scaled. */
export function shard(rnd: () => number): { pos: Float32Array; nor: Float32Array } {
  const pos: number[] = [], nor: number[] = [], n = 7, rim: [number, number][] = [];
  for (let i = 0; i < n; i++) { const a = ((i + 0.35 * rnd()) * Math.PI * 2) / n, s = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const k = (i % 2 ? 0.72 : 0.94) + 0.06 * rnd(); rim.push([Math.cos(a) * s * k, Math.sin(a) * s * k]); }
  const face = (a: V3, b: V3, c: V3) => { let u = norm(cross(sub(b, a), sub(c, a))); if (dot(u, mad(add(a, b), c, 1)) < 0) { [b, c] = [c, b]; u = mul(u, -1); } for (const x of [a, b, c]) { pos.push(...x); nor.push(...u); } };
  for (let i = 0; i < n; i++) {
    const p = rim[i], q = rim[(i + 1) % n], h = [1, 0.7, 0.9, 0.6, 1, 0.8, 0.75], y0 = h[i], y1 = h[(i + 1) % n];
    face([0, 0.9, 0], [p[0], y0, p[1]], [q[0], y1, q[1]]); face([0, -0.95, 0], [p[0], -y1, p[1]], [q[0], -y0, q[1]]);
    face([p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], -y1, p[1]]); face([q[0], y1, q[1]], [q[0], -y0, q[1]], [p[0], -y1, p[1]]);
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor) };
}
export const spread = (d: MeshData) => { let r = 0; for (let i = 0; i < d.pos.length; i += 3) r = Math.max(r, len([d.pos[i], d.pos[i + 1], d.pos[i + 2]])); return r; };
