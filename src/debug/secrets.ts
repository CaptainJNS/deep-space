import { len, type V3 } from '../core/math';
import { relKm, type Loc } from '../space/frames';
import type { Catalog } from '../universe/catalog';
import { fromDisc } from '../universe/galaxies';
import { EXOTIC_LAYER, starsNear } from '../universe/stars';
import { hasDiscovery } from '../universe/system';
import type { Body, Obj, ObjType, StarRec, System } from '../universe/types';

const ALL = [0, 1, 2, 3, 4, EXOTIC_LAYER];
const withBody = (cat: Catalog, gal: number, s: StarRec): [System, Body] => { const y = cat.systemOf(gal, s); return [y, y.bodies[0]]; };
/** Nearest megastructures or wormholes of one type, found or not, with distances in km. */
export function secretsNear(cat: Catalog, type: ObjType, from: Loc, t: number, count: number, fits: (b: Body) => boolean = () => true): { o: Obj; km: number }[] {
  const { g, p } = cat.homeGalaxy(from, t);
  if (type === 'rogue') { let list: Obj[] = []; for (const r of [12, 25, 50, 100]) { list = cat.rogues(g.idx, p, r).map((s) => cat.bodyObj(...withBody(cat, g.idx, s))); if (list.length >= count) break; } return list.map((o) => ({ o, km: len(relKm(cat, from, cat.locOf(o), t)) })).sort((a, b) => a.km - b.km).slice(0, count); }
  const key = type === 'wormhole' ? 'w0' : 'm0';
  const search = (c: V3) => {
    let out: Obj[] = [];
    for (const [range, layers] of [[30, ALL], [55, ALL], [90, ALL], [150, ALL], [320, [1, 2, 3, 4, EXOTIC_LAYER]]] as const) {
      out = [];
      for (const s of starsNear(g, c, range, [...layers])) {
        if (!hasDiscovery(s)) continue;
        const sys = cat.systemOf(g.idx, s), b = sys.byKey.get(key);
        if (b?.type === type && fits(b)) out.push(cat.bodyObj(sys, b));
      }
      if (out.length >= count) break;
    }
    return out;
  };
  let list = search(p);
  // Too few stars at the rim or above the disc: look half way to the centre.
  if (!list.length) { const c: V3 = [g.radius * 0.45, 0, 0]; list = search(g.idx === 0 ? c : fromDisc(g, c)); }
  return list.map((o) => ({ o, km: len(relKm(cat, from, cat.locOf(o), t)) })).sort((a, b) => a.km - b.km).slice(0, count);
}
