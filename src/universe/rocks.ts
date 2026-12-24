import { add, dot, len, qConj, qRot, type V3 } from '../core/math';
import { Lru } from '../core/lru';
import { hash, Rng } from '../core/rng';
import type { Body } from './types';

/** Individual asteroids, generated in cells around the ship when it is inside a belt. */
export interface Rock { p: V3; r: number; seed: number; axis: V3; spin: number }
export const ROCK_CELL = 420;
/** Above this speed (km/s) the local field is neither drawn nor solid. */
export const ROCK_SPEED = 2500;
const cache = new Lru<string, Rock[]>(4000);

export function cellRocks(belt: Body, ix: number, iy: number, iz: number): Rock[] {
  const key = `${belt.id}/${ix}/${iy}/${iz}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = new Rng(hash(belt.seed, ix, iy, iz)), out: Rock[] = [];
  const n = r.poisson(1.1);
  for (let i = 0; i < n; i++) {
    out.push({
      p: [(ix + r.f()) * ROCK_CELL, (iy + r.f()) * ROCK_CELL, (iz + r.f()) * ROCK_CELL],
      r: 1.2 + 52 * Math.pow(r.f(), 4), seed: r.seed(), axis: r.dir(), spin: r.range(-0.12, 0.12),
    });
  }
  cache.set(key, out);
  return out;
}
/** Rocks around a point given relative to the star, km. */
export function rocksNear(belt: Body, p: V3, cells: number): Rock[] {
  const c = p.map((x) => Math.floor(x / ROCK_CELL)), out: Rock[] = [];
  const { a, width, height } = belt.belt!;
  const q = qRot(qConj(belt.axis), p);
  if (Math.abs(Math.hypot(q[0], q[2]) - a) > width * 1.05 || Math.abs(q[1]) > height * 1.05) return out;
  for (let x = -cells; x <= cells; x++) for (let y = -cells; y <= cells; y++) for (let z = -cells; z <= cells; z++) {
    if (x * x + y * y + z * z <= cells * cells + 1) out.push(...cellRocks(belt, c[0] + x, c[1] + y, c[2] + z));
  }
  return out;
}
/** Distance along `dir` to the first rock in the way, or Infinity. */
export function rockAhead(rocks: Rock[], p: V3, dir: V3): number {
  let best = Infinity;
  for (const r of rocks) {
    const d = add(r.p, [-p[0], -p[1], -p[2]]), along = dot(d, dir);
    if (along <= 0) continue;
    const off2 = dot(d, d) - along * along, lim = r.r * 1.3 + 0.5;
    if (off2 < lim * lim) best = Math.min(best, Math.max(0, len(d) - r.r));
  }
  return best;
}
