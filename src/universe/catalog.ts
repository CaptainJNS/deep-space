import { add, dist, dot, len, norm, sub, type V3 } from '../core/math';
import { Lru } from '../core/lru';
import { hash, Rng } from '../core/rng';
import { galaxyLy, relKm, universeLy, type Loc } from '../space/frames';
import { KM_PER_LY, R_SUN } from '../space/units';
import { density, fromDisc, galaxies, getGalaxy } from './galaxies';
import { clusterStars, coreStar, dsosNear, EXOTIC_LAYER, findDso, findStar, LAYERS, realStarList, starName, starsNear } from './stars';
import { generateSystem, wormholeBody } from './system';
import { MEGA_TYPES, PLANET_TYPES, type Body, type Dso, type Galaxy, type Obj, type ObjType, type StarRec, type System } from './types';

/** What a player can search for: real types plus a few combined ones. */
export type Query = ObjType | 'ringed' | 'any' | 'superHole';

/** Black holes at galaxy centres are a kind of their own for the player. */
export const isSuperHole = (o: { type: string; star?: StarRec; id: string }) => o.type === 'blackHole' && /\/c#0$/.test(o.id);

const BLOCKED_TYPES = new Set<ObjType>([...MEGA_TYPES, 'wormhole']);
export const isMega = (t: ObjType) => (MEGA_TYPES as readonly string[]).includes(t);

/**
 * The only way for the interface to look things up. Undiscovered megastructures and wormholes are
 * filtered out here, so no panel can reveal them by accident.
 */
export class Catalog {
  private systems = new Lru<string, System>(1500);
  private objs = new Lru<string, Obj>(4000);
  /** Ids of discovered hidden bodies. */
  readonly known = new Set<string>();
  /** Opened wormholes: entrance body id → exit body id. */
  readonly links = new Map<string, string>();

  system(id: string): System | null {
    const hit = this.systems.get(id);
    if (hit) return hit;
    const m = /^(\d{1,3})\/(.+)$/.exec(id);
    if (!m) return null;
    const star = findStar(+m[1], m[2]);
    return star ? this.store(+m[1], star) : null;
  }
  private store(gal: number, star: StarRec): System {
    const s = generateSystem(gal, star);
    for (const [from, to] of this.links) if (to.startsWith(s.id + '#')) this.addExit(s, from, to);
    this.systems.set(s.id, s);
    return s;
  }
  systemOf(gal: number, star: StarRec): System {
    return this.systems.get(`${gal}/${star.sid}`) ?? this.store(gal, star);
  }

  /** Drops generated systems, so that exits of forgotten wormholes disappear. */
  forget() { this.systems.clear(); this.objs.clear(); }

  // ---- Wormhole links ----
  private addExit(s: System, from: string, to: string) {
    const key = to.split('#')[1];
    if (s.byKey.has(key)) return;
    const b = wormholeBody(s.id, key, new Rng(hash(s.star.seed, 71, parseInt(key.slice(1), 36))), s.bodies[0], null, from);
    s.bodies.push(b);
    s.byKey.set(key, b);
  }
  /** Registers a connection permanently. Both ends become ordinary known objects. */
  link(from: string, to: string) {
    this.links.set(from, to);
    const s = this.systems.get(to.split('#')[0]);
    if (s) this.addExit(s, from, to);
    this.known.add(from); this.known.add(to);
    this.objs.delete(to);
  }
  /** The other side of a wormhole: the stored link or, for an unexplored one, the place the seed dictates. */
  wormholeExit(id: string): string | null {
    const direct = this.links.get(id);
    if (direct) return direct;
    for (const [a, b] of this.links) if (b === id) return a;
    const from = this.system(id.split('#')[0]);
    const body = from?.byKey.get(id.split('#')[1]);
    if (!from || !body) return null;
    const r = new Rng(hash(body.seed, 81));
    for (let i = 0; i < 40; i++) {
      const all = galaxies();
      const g = r.chance(0.35) ? r.pick(all.filter((x) => x.kind !== 'elliptical' && dist(x.pos, all[0].pos) < 6e7)) : getGalaxy(from.gal)!;
      const p = add([0, 0, 0], this.randomDiscPoint(g, r));
      const wantMega = r.chance(0.35);
      const s = wantMega ? this.findMegaSystem(g, p) : this.nearestExotic(g, p);
      if (s && s.id !== from.id) return `${s.id}#x${(hash(body.seed, 82) % 46656).toString(36)}`;
    }
    return null;
  }
  private randomDiscPoint(g: Galaxy, r: Rng): V3 {
    for (let i = 0; i < 60; i++) {
      const a = r.range(0, 6.28), rad = g.radius * r.range(0.15, 0.75);
      const d: V3 = [rad * Math.cos(a), g.radius * 0.01 * r.gauss(), rad * Math.sin(a)];
      const p = g.idx === 0 ? d : add([0, 0, 0], fromDisc(g, d));
      if (density(g, p) > 0.2) return p;
    }
    return [0, 0, 0];
  }
  private nearestExotic(g: Galaxy, p: V3): System | null {
    const best = starsNear(g, p, 900, [EXOTIC_LAYER]).filter((s) => s.type === 'blackHole' || s.type === 'pulsar')
      .sort((a, b) => d2(a, p) - d2(b, p))[0];
    return best ? this.systemOf(g.idx, best) : null;
  }
  private findMegaSystem(g: Galaxy, p: V3): System | null {
    for (const s of starsNear(g, p, 55, [1]).sort((a, b) => d2(a, p) - d2(b, p))) {
      if (s.real !== undefined) continue;
      const sys = this.systemOf(g.idx, s);
      if (sys.byKey.has('m0')) return sys;
    }
    return null;
  }

  // ---- Objects ----
  isVisible(b: Body) { return !b.hidden || this.known.has(b.id); }
  bodyObj(sys: System, b: Body): Obj {
    const hit = this.objs.get(b.id);
    if (hit && hit.body === b) return hit;
    const o: Obj = {
      id: b.id, type: b.type, name: b.name, gal: sys.gal, sys: sys.id, key: b.key, radius: b.radius, boundary: b.boundary,
      arrive: b.arrive, mode: b.mode, hidden: b.hidden, body: b, star: b.key === '0' ? sys.star : undefined,
    };
    this.objs.set(b.id, o);
    return o;
  }
  dsoObj(d: Dso): Obj {
    const R = d.radius * KM_PER_LY;
    const k = d.type === 'cluster' || d.type === 'globular' ? 1.5 : 1.75;
    return { id: d.id, type: d.type, name: d.name, gal: d.gal, sys: null, key: null, radius: R, boundary: 0, arrive: R * k, mode: 'free', hidden: false, dso: d };
  }
  galaxyObj(g: Galaxy): Obj {
    const R = g.radius * KM_PER_LY;
    return { id: `G${g.idx}`, type: 'galaxy', name: g.name, gal: g.idx, sys: null, key: null, radius: R, boundary: 0, arrive: R * 1.7, mode: 'free', hidden: false, galaxy: g };
  }
  /** A star as a target, without generating its planets. */
  starObj(gal: number, s: StarRec): Obj {
    return {
      id: `${gal}/${s.sid}#0`, type: s.type, name: starName(gal, s), gal, sys: `${gal}/${s.sid}`, key: '0', radius: s.rad * R_SUN,
      boundary: 0, arrive: 0, mode: 'blocked', hidden: false, star: s,
    };
  }
  resolve(id: string): Obj | null {
    if (id[0] === 'G') {
      const g = getGalaxy(+id.slice(1));
      return g && /^G\d{1,3}$/.test(id) ? this.galaxyObj(g) : null;
    }
    const hash = id.indexOf('#');
    if (hash > 0) {
      const sys = this.system(id.slice(0, hash));
      const b = sys?.byKey.get(id.slice(hash + 1));
      return sys && b ? this.bodyObj(sys, b) : null;
    }
    const m = /^(\d{1,3})\/(.+)$/.exec(id);
    const d = m && findDso(+m[1], m[2]);
    return d ? this.dsoObj(d) : null;
  }
  /** Same as resolve, but returns nothing for undiscovered objects. For use by the interface. */
  lookup(id: string): Obj | null {
    const o = this.resolve(id);
    return o && (!o.hidden || this.known.has(o.id)) ? o : null;
  }
  locOf(o: Obj): Loc {
    if (o.sys) return { gal: o.gal, sys: o.sys, body: o.key, p: [0, 0, 0] };
    if (o.dso) return { gal: o.gal, sys: null, body: null, p: [...o.dso.pos] };
    return { gal: o.gal, sys: null, body: null, p: [0, 0, 0] };
  }

  /** Galaxy the search should run in when the ship is between galaxies. */
  private homeGalaxy(l: Loc, t: number): { g: Galaxy; p: V3 } {
    if (l.gal >= 0) return { g: getGalaxy(l.gal)!, p: galaxyLy(this, l, t) };
    const u = universeLy(this, l, t);
    let g = galaxies()[0], best = Infinity;
    for (const x of galaxies()) { const d = dist(x.pos, u) - x.radius; if (d < best) { best = d; g = x; } }
    // Start from the point of the disc closest to the ship.
    const dir = norm(sub(u, g.pos));
    return { g, p: [dir[0] * g.radius * 0.5, dir[1] * g.radius * 0.5, dir[2] * g.radius * 0.5] };
  }

  /** Nearest objects of a type, closest first. */
  nearest(q: Query, from: Loc, t: number, count: number, exclude: (id: string) => boolean = () => false): Obj[] {
    const seen = new Set<string>();
    const ok = (o: Obj) => !exclude(o.id) && (!o.hidden || this.known.has(o.id)) && !seen.has(o.id) && (seen.add(o.id), true);
    const sorted = (list: Obj[]) => list.map((o) => ({ o, d: len(relKm(this, from, this.locOf(o), t)) }))
      .sort((a, b) => a.d - b.d).slice(0, count).map((x) => x.o);

    if (q === 'any') {
      const per = (['blackHole', 'nebula', 'superHole', 'pulsar', 'cluster', 'ringed', 'supergiant', 'remnant', 'earthlike', 'planetaryNebula', 'comet'] as Query[])
        .map((k) => this.nearest(k, from, t, Math.max(1, Math.ceil(count / 4)), exclude));
      const out: Obj[] = [];
      for (let i = 0; out.length < count && i < count; i++) for (const p of per) if (p[i] && ok(p[i]) && out.length < count) out.push(p[i]);
      return out;
    }
    if (q === 'galaxy') return sorted(galaxies().filter((g) => g.idx !== from.gal).map((g) => this.galaxyObj(g)).filter(ok));
    if (q === 'quasar') return sorted(galaxies().filter((g) => g.agn).map((g) => this.starObj(g.idx, coreStar(g))).filter(ok));
    if (q === 'superHole') return sorted(galaxies().filter((g) => !g.agn).map((g) => this.starObj(g.idx, coreStar(g))).filter(ok));
    if (BLOCKED_TYPES.has(q as ObjType)) {
      return sorted([...this.known].map((id) => this.resolve(id)).filter((o): o is Obj => !!o && o.type === q).filter(ok));
    }

    const { g, p } = this.homeGalaxy(from, t);
    if (q === 'nebula' || q === 'planetaryNebula' || q === 'remnant' || q === 'cluster' || q === 'globular') {
      for (let range = 2500; ; range *= 2) {
        const list = dsosNear(g, p, Math.min(range, 26000)).filter((d) => d.type === q).map((d) => this.dsoObj(d)).filter((o) => !exclude(o.id));
        if (list.length >= count || range >= 26000) return sorted(list.filter(ok));
      }
    }
    const layers = STAR_LAYERS[q as string];
    if (layers) {
      for (let range = LAYERS[layers[0]].range * 0.5; ; range *= 2) {
        const list = starsNear(g, p, range, layers).filter((s) => s.type === q && s.sid !== 'c').map((s) => this.starObj(g.idx, s)).filter((o) => !exclude(o.id));
        if (list.length >= count || range > 9000) return sorted(list.filter(ok));
      }
    }
    // Planets and small bodies: look through the systems around, nearest first.
    const found: Obj[] = [];
    const match = (b: Body) => (q === 'ringed' ? !!b.ring : b.type === q);
    let prev = 0;
    for (const range of [14, 30, 55, 90]) {
      const stars = starsNear(g, p, range, [0, 1, 2]).map((s) => ({ s, d: d2(s, p) })).filter((x) => x.d >= prev).sort((a, b) => a.d - b.d);
      prev = range * range;
      for (const { s } of stars) {
        const sys = this.systemOf(g.idx, s);
        for (const b of sys.bodies) if (match(b)) { const o = this.bodyObj(sys, b); if (ok(o)) found.push(o); }
        if (found.length >= count + 4) return sorted(found);
      }
    }
    return sorted(found);
  }

  /** Object under the reticle: the one with the smallest angular offset, weighted by prominence. */
  pick(from: Loc, dir: V3, t: number, maxAngle: number, stars: { gal: number; list: StarRec[] }): Obj | null {
    let best: Obj | null = null, score = Infinity;
    const consider = (o: Obj, rel: V3, bias: number) => {
      const d = len(rel);
      if (d <= 0) return;
      const ang = Math.acos(Math.min(1, dot(rel, dir) / d));
      const size = o.type === 'belt' ? 0 : Math.asin(Math.min(1, o.radius / Math.max(d, o.radius)));
      if (d < o.radius && (o.dso || o.galaxy)) return;
      const off = Math.max(0, ang - size * 0.9);
      if (off > maxAngle) return;
      const s = off + bias * maxAngle + (ang > size ? 0 : -0.01);
      if (s < score) { score = s; best = o; }
    };
    if (from.sys) {
      const sys = this.system(from.sys);
      if (sys) for (const b of sys.bodies) if (this.isVisible(b) && !b.belt) {
        const o = this.bodyObj(sys, b);
        consider(o, relKm(this, from, this.locOf(o), t), b.parent ? 0.12 : b.key === '0' ? 0.05 : 0);
      }
    }
    if (from.gal >= 0) {
      const g = getGalaxy(from.gal)!, p = galaxyLy(this, from, t);
      for (const s of stars.list) {
        if (stars.gal !== from.gal || `${from.gal}/${s.sid}` === from.sys) continue;
        const rel: V3 = [s.x - p[0], s.y - p[1], s.z - p[2]], d = len(rel);
        if (dot(rel, dir) < d * 0.97) continue;
        const flux = s.lum / (d * d);
        consider(this.starObj(from.gal, s), [rel[0] * KM_PER_LY, rel[1] * KM_PER_LY, rel[2] * KM_PER_LY], 0.35 + Math.min(0.5, Math.max(0, -Math.log10(flux + 1e-9)) * 0.1));
      }
      for (const d of dsosNear(g, p, 9000)) {
        const rel = sub(d.pos, p);
        if (dot(rel, dir) > 0 && (d.real !== undefined || len(rel) < d.radius * 120)) consider(this.dsoObj(d), [rel[0] * KM_PER_LY, rel[1] * KM_PER_LY, rel[2] * KM_PER_LY], d.real !== undefined ? 0.1 : 0.3);
      }
    }
    const u = universeLy(this, from, t);
    for (const g of galaxies()) {
      if (g.idx === from.gal) continue;
      const rel = sub(g.pos, u), d = len(rel);
      if (dot(rel, dir) < d * 0.97) continue;
      if (from.gal >= 0 && g.radius / d < 0.0006 && !g.agn && g.name[0] !== '@') continue;
      consider(this.galaxyObj(g), [rel[0] * KM_PER_LY, rel[1] * KM_PER_LY, rel[2] * KM_PER_LY], g.name[0] === '@' ? 0.15 : 0.45);
    }
    return best;
  }

  /** Stars around a point across all layers, for picking and for finding the nearest system. */
  localStars(gal: number, p: V3, range: number): StarRec[] {
    const g = getGalaxy(gal);
    if (!g) return [];
    const out = starsNear(g, p, range, [0, 1, 2, 3, 4, 5]);
    for (const d of dsosNear(g, p, range)) {
      if (d.type !== 'cluster' && d.type !== 'globular') continue;
      for (const s of clusterStars(d)) if (d2(s, p) < range * range) out.push(s);
    }
    return out;
  }
  realSystems() { return realStarList().map((s) => this.starObj(0, s)); }
}

const STAR_LAYERS: Record<string, number[]> = {
  redDwarf: [0], sunlike: [1], blueStar: [2, 3], redGiant: [3], whiteDwarf: [0, 1], supergiant: [4],
  neutron: [EXOTIC_LAYER], pulsar: [EXOTIC_LAYER], blackHole: [EXOTIC_LAYER],
};
const d2 = (s: { x: number; y: number; z: number }, p: V3) => (s.x - p[0]) ** 2 + (s.y - p[1]) ** 2 + (s.z - p[2]) ** 2;


const OPEN_TYPES: Query[] = [
  'any', 'blackHole', 'superHole', 'pulsar', 'neutron', 'quasar', 'nebula', 'planetaryNebula', 'remnant', 'cluster', 'globular', 'galaxy',
  'supergiant', 'redGiant', 'blueStar', 'sunlike', 'redDwarf', 'whiteDwarf', 'ringed', ...PLANET_TYPES, 'moon', 'belt', 'comet',
];
/** Rare kinds stay unnamed until the player finds the first one. */
export const SECRET_TYPES: ObjType[] = [...MEGA_TYPES, 'wormhole'];
export const secretsFound = (cat: Catalog): ObjType[] => {
  const seen = new Set([...cat.known].map((id) => cat.resolve(id)?.type));
  return SECRET_TYPES.filter((t) => seen.has(t));
};
/** Categories offered by the search at the moment. */
export const searchTypes = (cat: Catalog): Query[] => [...OPEN_TYPES, ...secretsFound(cat)];
