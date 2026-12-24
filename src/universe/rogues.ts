import { mul, norm, type V3 } from '../core/math';
import { Lru } from '../core/lru';
import { hash, Rng, WORLD_SEED } from '../core/rng';
import { KM_PER_LY, R_SUN } from '../space/units';
import { density, getGalaxy } from './galaxies';
import { designation, forCells, starsNear } from './stars';
import { rogueBody } from './system';
import type { Galaxy, StarRec, System } from './types';

/**
 * Planets without a star, adrift between the systems. Like stars they come from a grid of cells, and each of them is the
 * only body of a small system of its own, so everything that works for systems works for them too.
 */
export const ROGUE_CELL = 10;
const PER_CELL = 1.4, FRAME_LY = 0.004, ALL_LAYERS = [0, 1, 2, 3, 4, 5, 6];
const cells = new Lru<string, StarRec[]>(4000);
function cellRogues(g: Galaxy, ix: number, iy: number, iz: number): StarRec[] {
  const key = `${g.idx}/${ix}.${iy}.${iz}`, hit = cells.get(key); if (hit) return hit;
  const c = ROGUE_CELL, r = new Rng(hash(WORLD_SEED, 25, g.idx, ix, iy, iz)), out: StarRec[] = [], n = r.poisson(PER_CELL * Math.min(2, density(g, [(ix + 0.5) * c, (iy + 0.5) * c, (iz + 0.5) * c])));
  for (let i = 0; i < n; i++) {
    const p: V3 = [(ix + r.f()) * c, (iy + r.f()) * c, (iz + r.f()) * c], seed = r.seed();
    // Closer to a star it would not be alone.
    if (starsNear(g, p, 0.8, ALL_LAYERS).length) continue;
    out.push({ sid: `P.${ix}.${iy}.${iz}.${i}`, x: p[0], y: p[1], z: p[2], seed, type: 'rogue', temp: 0, lum: 0, rad: 6000 / R_SUN, mass: 0, name: designation('DPR', seed) });
  }
  cells.set(key, out);
  return out;
}
export function roguesNear(g: Galaxy, p: V3, range: number): StarRec[] {
  const out: StarRec[] = [];
  forCells(p, ROGUE_CELL, range, (x, y, z) => { for (const s of cellRogues(g, x, y, z)) if ((s.x - p[0]) ** 2 + (s.y - p[1]) ** 2 + (s.z - p[2]) ** 2 < range * range) out.push(s); });
  return out;
}
export function findRogue(gal: number, sid: string): StarRec | null {
  const g = getGalaxy(gal), m = /^P\.(-?\d{1,6})\.(-?\d{1,6})\.(-?\d{1,6})\.\d{1,2}$/.exec(sid);
  return g && m ? cellRogues(g, +m[1], +m[2], +m[3]).find((s) => s.sid === sid) ?? null : null;
}
export function generateRogue(gal: number, s: StarRec): System {
  const id = `${gal}/${s.sid}`, b = rogueBody(id, s);
  return { id, gal, star: s, pos: [s.x, s.y, s.z], radius: FRAME_LY * KM_PER_LY, tilt: [0, 0, 0, 1], bodies: [b], byKey: new Map([['0', b]]) };
}
/** All the light such a world gets: the glow of the sky, strongest from the centre of the galaxy. */
export const starlight = (pos: V3): V3 => norm(mul(pos, -1), [0, 1, 0]);
