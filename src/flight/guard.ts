import { add, clamp, dot, len, mad, mul, smooth, type V3 } from '../core/math';
import { boundaryDistance, boundaryNormal } from '../universe/shapes';
import type { Body } from '../universe/types';

/** Approach policy (section 4.3). */
export type DangerPhase = 'none' | 'warning' | 'intercept' | 'lockout';
export interface Contact {
  body: Body;
  /** Ship position relative to the body, km. */
  rel: V3;
  /** Distance to the approach boundary, km. */
  d: number;
  /** Length scale used for thresholds: roughly the size of the boundary. */
  scale: number;
}
export const contactScale = (b: Body) => (b.key === 'm0' ? b.radius * 0.3 : b.boundary);

/** How far aside of a body a straight path goes, in its boundaries; Infinity when it leads away. */
export function missOf(c: Contact, dir: V3): number { const along = -dot(c.rel, dir); return along <= 0 ? Infinity : Math.sqrt(Math.max(0, dot(c.rel, c.rel) - along * along)) / Math.max(c.body.boundary, 1e-9); }
/** 0: the path leads into the body, 1: it goes past. Only structures full of holes are always looked at closely. */
export const goesPast = (c: Contact, dir: V3) => (c.body.key === 'm0' ? 0 : smooth(1.04, 1.5, missOf(c, dir)));

/** Cancels the part of the velocity that points at an object faster than its boundary allows. */
export function limitInward(vel: V3, contacts: Contact[], rate: number, dt: number, t: number): { vel: V3; hit: Contact | null } {
  let hit: Contact | null = null;
  for (const c of contacts) {
    if (c.d > c.scale * 4 && len(vel) * dt < c.d) continue;
    const n = boundaryNormal(c.body, c.rel, t);
    const vin = -dot(vel, n);
    if (vin <= 0) continue;
    // A path that goes past the object is not held back.
    const past = goesPast(c, mul(vel, 1 / len(vel))); if (past >= 1) continue;
    const allowed = (Math.max(0, c.d) * (1 - Math.exp(-rate * dt))) / dt / (1 - past);
    if (vin > allowed) { vel = mad(vel, n, vin - allowed); hit = c; }
  }
  return { vel, hit };
}

/**
 * Moves the ship by `delta` km, checking the whole path. Marches by the distance to the nearest
 * boundary, so nothing can be skipped at any speed; at a boundary the ship slides along it.
 */
export function sweep(contacts: Contact[], delta: V3, t: number): { moved: V3; blocked: Body | null } {
  let moved: V3 = [0, 0, 0], rest = delta, blocked: Body | null = null;
  for (let i = 0; i < 48; i++) {
    const L = len(rest);
    if (L < 1e-9) break;
    let min = Infinity, at: Contact | null = null;
    for (const c of contacts) {
      const d = boundaryDistance(c.body, add(c.rel, moved), t);
      if (d < min) { min = d; at = c; }
    }
    if (!at || min >= L) { moved = add(moved, rest); break; }
    const eps = at.scale * 1e-5;
    if (min > eps) {
      // Shapes of megastructures are approximate distance fields, hence the safety factor.
      const step = Math.min(L, min * (at.body.key === 'm0' ? 0.8 : 1));
      moved = mad(moved, rest, step / L);
      rest = mul(rest, 1 - step / L);
      continue;
    }
    const n = boundaryNormal(at.body, add(at.rel, moved), t);
    if (min < 0) moved = mad(moved, n, -min + eps);
    const vn = dot(rest, n);
    if (vn < 0) { rest = mad(rest, n, -vn); blocked = at.body; }
    const l2 = len(rest);
    if (l2 < 1e-9) break;
    const step = Math.min(l2, at.scale * 0.03);
    moved = mad(moved, rest, step / l2);
    rest = mul(rest, 1 - step / l2);
  }
  // Leaves the ship outside even if the last slide ended slightly inside a concave shape.
  for (let i = 0; i < 4; i++) {
    let ok = true;
    for (const c of contacts) {
      const p = add(c.rel, moved), d = boundaryDistance(c.body, p, t);
      if (d < 0) { moved = mad(moved, boundaryNormal(c.body, p, t), -d + c.scale * 1e-5); ok = false; }
    }
    if (ok) break;
  }
  return { moved, blocked };
}

export function dangerPhase(c: Contact | null, vin: number, pushing: boolean): DangerPhase {
  if (!c) return 'none';
  const x = c.d / c.scale;
  if (x < 0.008 && pushing) return 'lockout';
  if (x < 0.05 && vin > 0) return 'intercept';
  if (x < 0.25 && vin > 0 && c.d / Math.max(vin, 1e-6) < 12) return 'warning';
  return 'none';
}

/**
 * Direction that reaches `goal` without crossing any sphere. Goes around the first one in the way.
 * Everything is relative to the ship.
 */
export function steerAround(goal: V3, spheres: { c: V3; r: number }[]): V3 {
  let aim = goal;
  for (let pass = 0; pass < 3; pass++) {
    const L = len(aim);
    if (L < 1e-6) return goal;
    const d = mul(aim, 1 / L);
    let first: { c: V3; r: number } | null = null, best = Infinity;
    for (const s of spheres) {
      const along = clamp(dot(s.c, d), 0, L);
      const off = len(mad(s.c, d, -along));
      if (off >= s.r || (along === 0 && len(s.c) > s.r)) continue;
      // Already inside the safety margin and moving out: nothing to avoid.
      if (len(s.c) < s.r && dot(s.c, d) <= 0) continue;
      if (along < best) { best = along; first = s; }
    }
    if (!first) return aim;
    const { c, r } = first, D = len(c);
    let side = mad(mul(d, dot(c, d)), c, -1); // from the centre to the closest point of the line
    if (len(side) < r * 1e-4) side = Math.abs(d[1]) < 0.9 ? [d[2], 0.3 * r * 1e-9, -d[0]] : [1, 0, 0];
    side = mul(side, 1 / len(side));
    if (D < r * 1.02) {
      // Inside the margin: circle around at the present height while drifting outwards.
      const out = mul(c, -1 / D), tang = mad(d, out, -dot(d, out));
      const tl = len(tang);
      aim = mul(add(tl > 1e-3 ? mul(tang, 1 / tl) : side, mul(out, 0.35)), r);
      return aim;
    }
    aim = add(c, mul(side, r * 1.12));
  }
  return aim;
}
