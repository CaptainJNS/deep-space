import { len, mul, norm, perp, qAxis, qConj, qRot, add, cross, TAU, type V3 } from '../core/math';
import { Rng } from '../core/rng';
import { TIME_SCALE } from '../core/time';
import { bodyRotation } from './system';
import type { Body } from './types';

/** Collision shapes. All return the signed distance in km from a point to the approach boundary. */

const holes = new WeakMap<Body, { dirs: V3[]; half: number }>();
/** Large openings of a Dyson sphere, in local coordinates. */
export function dysonHoles(b: Body) {
  let h = holes.get(b);
  if (!h) {
    const r = new Rng(b.seed), dirs: V3[] = [];
    for (let i = 0; i < 400 && dirs.length < 7; i++) {
      const d = r.dir();
      if (dirs.every((e) => d[0] * e[0] + d[1] * e[1] + d[2] * e[2] < 0.55)) dirs.push(d);
    }
    holes.set(b, (h = { dirs, half: 0.3 }));
  }
  return h;
}

export const SWARM_COUNT = 420;
export const SWARM_PANEL = 0.022;
const swarms = new WeakMap<Body, { u: V3; v: V3; r: number; ph: number; w: number }[]>();
export function swarmElements(b: Body) {
  let s = swarms.get(b);
  if (!s) {
    const r = new Rng(b.seed);
    s = [];
    for (let k = 0; k < 12; k++) {
      const n = r.dir(), u = perp(n), v = cross(n, u), rad = 0.82 + 0.016 * k, w = (r.chance(0.5) ? 1 : -1) / Math.pow(rad, 1.5);
      const q = qAxis(n, r.range(0, TAU));
      for (let i = 0; i < SWARM_COUNT / 12; i++) s.push({ u: qRot(q, u), v: qRot(q, v), r: rad, ph: (i / (SWARM_COUNT / 12)) * TAU, w });
    }
    swarms.set(b, s);
  }
  return s;
}
/** Panel positions in units of the swarm radius. */
export function swarmPos(e: { u: V3; v: V3; r: number; ph: number; w: number }, t: number): V3 {
  const a = e.ph + ((t * e.w * TAU) / (12 * 86400)) % TAU;
  return add(mul(e.u, e.r * Math.cos(a)), mul(e.v, e.r * Math.sin(a)));
}

export const RINGWORLD = { width: 0.1, thick: 0.012, wall: 0.03 };
export const ENGINE_HALF = 1.15;
export const STATION = { shaft: 0.24, trench: 0.05 };
export const GATE_TUBE = 0.085;

/** Signed distance to the approach boundary; positive means the ship may be there. `rel` is relative to the body, km. */
export function boundaryDistance(b: Body, rel: V3, t: number): number {
  if (b.mode === 'free') return Infinity;
  const d = len(rel);
  if (b.key !== 'm0') return d - b.boundary;
  const R = b.radius;
  // Far away a sphere is enough.
  if (d > R * 1.6) return d - R * 1.12;
  const p = qRot(qConj(bodyRotation(b, t)), rel);
  switch (b.type) {
    case 'dyson': {
      const h = dysonHoles(b), u = norm(p);
      let hole = -Infinity;
      for (const c of h.dirs) hole = Math.max(hole, h.half - Math.acos(Math.min(1, Math.max(-1, u[0] * c[0] + u[1] * c[1] + u[2] * c[2]))));
      return Math.max(Math.abs(d - R) - R * 0.035, d * hole) - R * 0.02;
    }
    case 'ringworld': {
      const rho = Math.hypot(p[0], p[2]);
      const qx = Math.abs(rho - R) - R * 0.03, qy = Math.abs(p[1]) - R * RINGWORLD.width;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R * 0.025;
    }
    case 'engine': {
      const ang = Math.acos(Math.min(1, Math.max(-1, p[1] / Math.max(d, 1e-9))));
      return Math.max(Math.abs(d - R) - R * 0.02, d * (ang - ENGINE_HALF)) - R * 0.03;
    }
    case 'station': {
      const shaft = Math.hypot(p[0], p[2]) - R * STATION.shaft;
      return Math.max(d - R, -shaft) - R * 0.03;
    }
    case 'gate': return Math.hypot(Math.hypot(p[0], p[2]) - R, p[1]) - R * (GATE_TUBE + 0.03);
    case 'swarm': {
      let m = Infinity;
      const q = mul(rel, 1 / R);
      for (const e of swarmElements(b)) {
        const s = swarmPos(e, t);
        const x = (s[0] - q[0]) ** 2 + (s[1] - q[1]) ** 2 + (s[2] - q[2]) ** 2;
        if (x < m) m = x;
      }
      return (Math.sqrt(m) - SWARM_PANEL * 1.3) * R;
    }
    default: return d - b.boundary;
  }
}
/** Outward direction of the boundary at `rel`. */
export function boundaryNormal(b: Body, rel: V3, t: number): V3 {
  if (b.key !== 'm0' || len(rel) > b.radius * 1.6) return norm(rel, [0, 1, 0]);
  const e = b.radius * 1e-3, f = (x: number, y: number, z: number) => boundaryDistance(b, [rel[0] + x, rel[1] + y, rel[2] + z], t);
  return norm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)], norm(rel, [0, 1, 0]));
}

/** Where a point is relative to the accretion disk: `gas` 0..1 inside the glowing gas, `deep` 0..1 toward the inner edge. */
export function diskAt(b: Body, rel: V3, t: number): { gas: number; deep: number } {
  const h = b.hole;
  if (!h?.disk || len(rel) > h.rs * (h.diskOut + 3)) return { gas: 0, deep: 0 };
  const p = qRot(qConj(bodyRotation(b, t)), rel), r = Math.hypot(p[0], p[2]) / h.rs, y = Math.abs(p[1]) / h.rs, H = diskHeight(r);
  const s = (a: number, c: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (c - a))); return k * k * (3 - 2 * k); };
  return { gas: s(h.diskOut + 0.8, h.diskOut - 1.2, r) * s(h.diskIn - 0.5, h.diskIn + 0.3, r) * s(H * 3.2, H * 0.8, y), deep: s(h.diskOut, h.diskIn, r) * s(H * 9, H, y) };
}
/** Half thickness of the disk in units of the hole's radius. The shader uses the same formula. */
export const diskHeight = (r: number) => 0.10 + 0.055 * r;

/** Direction of a pulsar's beam in its own axes: 0.62 rad away from the axis of rotation. */
export const BEAM: V3 = [Math.sin(0.62), Math.cos(0.62), 0];
/** When the beams of a pulsar sweep past a point: seconds of the player between flashes and until the next one. */
export function flashOf(b: Body, rel: V3, t: number): { period: number; at: number } {
  const turn = (2 * Math.PI) / b.spin, n = Math.hypot(...rel) || 1;
  const a = (dt: number) => { const m = qRot(bodyRotation(b, t + dt), BEAM); return (m[0] * rel[0] + m[1] * rel[1] + m[2] * rel[2]) / n; };
  // The projection of the beam is A + B cos(wt + p); both of its extremes are flashes.
  const a0 = a(0), a1 = a(turn / 4), mid = (a0 + a(turn / 2)) / 2, p = Math.atan2(mid - a1, a0 - mid);
  return { period: turn / 2 / TIME_SCALE, at: ((((-p % Math.PI) + Math.PI) % Math.PI) / b.spin) / TIME_SCALE };
}
