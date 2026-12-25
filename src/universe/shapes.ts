import { len, norm, qConj, qRot, type V3 } from '../core/math';
import { TIME_SCALE } from '../core/time';
import { megaDistance } from './mega';
import { bodyRotation } from './system';
import type { Body } from './types';

/** Collision shapes. All return the signed distance in km from a point to the approach boundary. */

/** Signed distance to the approach boundary; positive means the ship may be there. `rel` is relative to the body, km. */
export function boundaryDistance(b: Body, rel: V3, t: number): number {
  if (b.mode === 'free') return Infinity;
  const d = len(rel);
  if (b.key !== 'm0') return d - b.boundary;
  // Far away a sphere is enough.
  return d > b.radius * 1.6 ? d - b.radius * 1.12 : megaDistance(b, rel, t);
}
/** Outward direction of the boundary at `rel`. */
export function boundaryNormal(b: Body, rel: V3, t: number): V3 {
  if (b.key !== 'm0' || len(rel) > b.radius * 1.6) return norm(rel, [0, 1, 0]);
  const e = b.radius * 1e-3, f = (x: number, y: number, z: number) => boundaryDistance(b, [rel[0] + x, rel[1] + y, rel[2] + z], t);
  return norm([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)], norm(rel, [0, 1, 0]));
}

/** The way out of the docking bay of a station. */
export const bayOf = (b: Body): V3 => qRot(b.axis, [0, 0, -1]);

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
