import { add, len, mad, mul, sub, type V3 } from '../core/math';
import { getGalaxy } from '../universe/galaxies';
import { bodyPositions } from '../universe/system';
import type { Catalog } from '../universe/catalog';
import { KM_PER_LY } from './units';

/**
 * A place in nested coordinates: universe → galaxy → system → object vicinity.
 * `p` is in light-years for the outer two frames and in kilometres for the inner two, so a double
 * always has enough precision next to the ship. The renderer only ever receives differences.
 */
export interface Loc {
  /** Galaxy index, -1 in intergalactic space. */
  gal: number;
  sys: string | null;
  body: string | null;
  p: V3;
}
export const cloneLoc = (l: Loc): Loc => ({ ...l, p: [...l.p] });
export const unitKm = (l: Loc) => (l.sys ? 1 : KM_PER_LY);

/** Position relative to the system's primary star, km. */
export function systemKm(cat: Catalog, l: Loc, t: number): V3 {
  if (!l.body) return l.p;
  const sys = cat.system(l.sys!);
  const b = sys && bodyPositions(sys, t).get(l.body);
  return b ? add(b, l.p) : l.p;
}
/** Position within the galaxy, ly. */
export function galaxyLy(cat: Catalog, l: Loc, t: number): V3 {
  if (!l.sys) return l.p;
  const sys = cat.system(l.sys);
  return sys ? mad(sys.pos, systemKm(cat, l, t), 1 / KM_PER_LY) : l.p;
}
export function universeLy(cat: Catalog, l: Loc, t: number): V3 {
  if (l.gal < 0) return l.p;
  return add(getGalaxy(l.gal)!.pos, galaxyLy(cat, l, t));
}
/** Vector from a to b in km, computed in the innermost frame the two places share. */
export function relKm(cat: Catalog, a: Loc, b: Loc, t: number): V3 {
  if (a.gal === b.gal && a.gal >= 0) {
    if (a.sys && a.sys === b.sys) {
      if (a.body === b.body) return sub(b.p, a.p);
      return sub(systemKm(cat, b, t), systemKm(cat, a, t));
    }
    const pa = a.sys ? cat.system(a.sys)?.pos ?? a.p : a.p, pb = b.sys ? cat.system(b.sys)?.pos ?? b.p : b.p;
    let d = mul(sub(pb, pa), KM_PER_LY);
    if (a.sys) d = sub(d, systemKm(cat, a, t));
    if (b.sys) d = add(d, systemKm(cat, b, t));
    return d;
  }
  return mul(sub(universeLy(cat, b, t), universeLy(cat, a, t)), KM_PER_LY);
}
export const distKm = (cat: Catalog, a: Loc, b: Loc, t: number) => len(relKm(cat, a, b, t));

/** Re-expresses a place in another frame without moving it. */
export function toFrame(cat: Catalog, l: Loc, gal: number, sys: string | null, body: string | null, t: number): Loc {
  if (gal < 0) return { gal, sys: null, body: null, p: universeLy(cat, l, t) };
  if (!sys) {
    return { gal, sys: null, body: null, p: l.gal === gal ? [...galaxyLy(cat, l, t)] : sub(universeLy(cat, l, t), getGalaxy(gal)!.pos) };
  }
  return { gal, sys, body, p: mul(relKm(cat, l, { gal, sys, body, p: [0, 0, 0] }, t), -1) };
}
