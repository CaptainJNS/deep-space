import { add, dist, mul, type V3 } from '../core/math';
import { Lru } from '../core/lru';
import { hash, Rng, WORLD_SEED } from '../core/rng';
import { density, getGalaxy } from './galaxies';
import { galactic, REAL_DSOS, REAL_STARS, SUN } from './real';
import type { Dso, Galaxy, ObjType, StarRec } from './types';

/**
 * Stars live in a grid of cells per luminosity layer, so bright stars can be found far away without
 * enumerating faint ones. A cell is generated from the seed whenever it is needed.
 */
export interface Layer { cell: number; dens: number; range: number }
export const LAYERS: Layer[] = [
  { cell: 10, dens: 0.003, range: 24 },
  { cell: 20, dens: 0.00085, range: 72 },
  { cell: 50, dens: 0.00013, range: 250 },
  { cell: 150, dens: 6e-6, range: 800 },
  { cell: 800, dens: 1e-8, range: 5200 },
  { cell: 250, dens: 6e-7, range: 500 },
  { cell: 2500, dens: 1.2e-11, range: 5200 },
];
export const EXOTIC_LAYER = 5;
/** Stars that exploded a short while before the player set out: at most a few in a galaxy at a time. */
export const NOVA_LAYER = 6;
const NOVA_DAYS = 60;
export const MAX_DENSITY = 30;
const T_SUN = 5772;
const B36 = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const designation = (prefix: string, seed: number) => {
  let s = '', h = seed;
  for (let i = 0; i < 5; i++) { s += B36[h % 34]; h = Math.floor(h / 34); }
  return `${prefix}-${s}`;
};

function starPhysics(r: Rng, layer: number): Pick<StarRec, 'type' | 'temp' | 'rad' | 'lum' | 'mass'> {
  const mk = (type: ObjType, temp: number, rad: number, mass: number, lum = rad * rad * Math.pow(temp / T_SUN, 4)) =>
    ({ type, temp, rad, mass, lum });
  const f = r.f(), u = r.f();
  switch (layer) {
    case 0: return f < 0.9 ? mk('redDwarf', 2600 + 1100 * u, 0.12 + 0.43 * u, 0.1 + 0.4 * u) : mk('whiteDwarf', 6000 + 19000 * u, 0.013 - 0.004 * u, 0.6);
    case 1: return f < 0.95 ? mk('sunlike', 3850 + 2100 * u, 0.6 + 0.48 * u, 0.6 + 0.45 * u) : mk('whiteDwarf', 9000 + 22000 * u, 0.013 - 0.004 * u, 0.7);
    case 2: return mk('blueStar', 6100 + 3700 * u, 1.15 + 1.1 * u, 1.1 + 1.2 * u);
    case 3: return f < 0.45 ? mk('blueStar', 10500 + 12000 * u, 2.4 + 3.4 * u, 2.6 + 6 * u) : mk('redGiant', 4800 - 1500 * u, 10 + 55 * u * u, 1 + 1.5 * u);
    case 4: return f < 0.5 ? mk('supergiant', 13000 + 26000 * u, 26 - 14 * u, 18 + 30 * u) : mk('supergiant', 4100 - 800 * u, 250 + 750 * u, 10 + 15 * u);
    case NOVA_LAYER: return f < 0.6 ? mk('supergiant', 4100 - 800 * u, 250 + 550 * u, 12 + 18 * u) : mk('blueStar', 14000 + 9000 * u, 3 + 3 * u, 5 + 5 * u);
    default:
      if (f < 0.35) { const m = 4 + 26 * u * u; return mk('blackHole', 0, m * 4.24e-6, m, 0); }
      if (f < 0.55) return mk('neutron', 40000 + 30000 * u, 1.72e-5, 1.4, 0.05);
      return mk('pulsar', 40000 + 40000 * u, 1.72e-5, 1.4, 0.3);
  }
}

const cellCache = new Lru<string, StarRec[]>(24000);
const EMPTY: StarRec[] = [];

export function cellStars(gal: Galaxy, layer: number, ix: number, iy: number, iz: number): StarRec[] {
  const key = `${gal.idx}/${layer}.${ix}.${iy}.${iz}`;
  const hit = cellCache.get(key);
  if (hit) return hit;
  const L = LAYERS[layer], c = L.cell;
  const centre: V3 = [(ix + 0.5) * c, (iy + 0.5) * c, (iz + 0.5) * c];
  const dens = density(gal, centre);
  let out = EMPTY;
  if (dens > 1e-4) {
    const r = new Rng(hash(WORLD_SEED, 21, gal.idx, layer, ix, iy, iz));
    const n = r.poisson(L.dens * c * c * c * (layer === NOVA_LAYER ? Math.min(dens, 0.8) : dens));
    if (n > 0) out = [];
    for (let i = 0; i < n; i++) {
      const x = (ix + r.f()) * c, y = (iy + r.f()) * c, z = (iz + r.f()) * c;
      const seed = r.seed();
      const phys = starPhysics(r, layer);
      // The immediate neighbourhood of the Sun contains only real stars.
      if (gal.idx === 0 && dist([x, y, z], SUN) < 12) continue;
      out.push({ sid: `${layer}.${ix}.${iy}.${iz}.${i}`, x, y, z, seed, ...phys, ...(layer === NOVA_LAYER ? { nova: -86400 * NOVA_DAYS * new Rng(hash(seed, 54)).f() } : {}) });
    }
  }
  cellCache.set(key, out);
  return out;
}

export const starName = (gal: number, s: StarRec) =>
  s.name ?? designation(s.type === 'blackHole' ? 'DSX' : s.type === 'pulsar' ? 'PSR' : s.type === 'neutron' ? 'DSN' : 'DS', hash(gal, s.seed));

let realStars: StarRec[] | null = null;
export function realStarList(): StarRec[] {
  return (realStars ??= REAL_STARS.map((r, i) => {
    const p = add(SUN, galactic(...r.lbd));
    return {
      sid: `r${i}`, x: p[0], y: p[1], z: p[2], type: r.type, temp: r.temp, lum: r.lum, rad: r.rad, mass: r.mass,
      seed: hash(WORLD_SEED, 22, i), name: '@' + r.key, real: i,
    };
  }));
}

/** The supermassive black hole at the centre of a galaxy. */
export function coreStar(g: Galaxy): StarRec {
  return {
    sid: 'c', x: 0, y: 0, z: 0, type: g.agn ? 'quasar' : 'blackHole', temp: g.agn ? 30000 : 0, lum: g.agn ? 1e9 : 50,
    rad: g.coreMass * 4.24e-6, mass: g.coreMass, seed: hash(g.seed, 77),
    name: g.idx === 0 ? '@sgrA' : g.name + (g.name[0] === '@' ? '|*' : '*'),
  };
}

// ---- Nebulae, remnants and clusters ----
export const DSO_CELL = 1500;
const dsoCache = new Lru<string, Dso[]>(6000);
const EMISSION: [V3, V3][] = [
  [[1.0, 0.32, 0.38], [0.25, 0.55, 0.95]], [[0.95, 0.5, 0.25], [0.15, 0.62, 0.62]], [[0.75, 0.3, 0.85], [0.25, 0.65, 1.0]],
  [[0.3, 0.8, 0.65], [1.0, 0.45, 0.35]], [[1.0, 0.62, 0.3], [0.7, 0.2, 0.35]], [[0.4, 0.55, 1.0], [0.85, 0.45, 0.8]],
];
export function cellDsos(gal: Galaxy, ix: number, iy: number, iz: number): Dso[] {
  const key = `${gal.idx}/${ix}.${iy}.${iz}`;
  const hit = dsoCache.get(key);
  if (hit) return hit;
  const c = DSO_CELL, out: Dso[] = [];
  const r = new Rng(hash(WORLD_SEED, 31, gal.idx, ix, iy, iz));
  const x0 = (ix + 0.5) * c, y0 = (iy + 0.5) * c, z0 = (iz + 0.5) * c;
  const d = density(gal, [x0, y0 * 0.5, z0]);
  const halo = Math.hypot(x0, y0, z0) < gal.radius * 0.8;
  const n = (gal.kind === 'elliptical' ? 0 : r.poisson(1.2 * Math.min(d, 2.5))) + (halo && r.chance(0.004) ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const pos: V3 = [(ix + r.f()) * c, (iy + r.f()) * c, (iz + r.f()) * c];
    const seed = r.seed();
    const thin = d > 0.05 && gal.kind !== 'elliptical';
    const type: ObjType = thin
      ? r.weighted<ObjType>([['nebula', 48], ['planetaryNebula', 16], ['remnant', 14], ['cluster', 22]]) : 'globular';
    const u = r.f();
    const radius = type === 'nebula' ? 10 + 60 * u * u : type === 'planetaryNebula' ? 0.6 + 1.4 * u
      : type === 'remnant' ? 5 + 45 * u * u : type === 'cluster' ? 6 + 8 * u : 45 + 45 * u;
    const pal = r.pick(EMISSION);
    if (gal.idx === 0 && dist(pos, SUN) < 300) continue;
    const did = `D.${ix}.${iy}.${iz}.${i}`;
    const prefix = type === 'nebula' ? 'DNB' : type === 'planetaryNebula' ? 'DPN' : type === 'remnant' ? 'DSR' : type === 'cluster' ? 'DOC' : 'DGC';
    out.push({ id: `${gal.idx}/${did}`, did, gal: gal.idx, type, name: designation(prefix, seed), pos, radius, seed, tint: pal[0], tint2: pal[1] });
  }
  dsoCache.set(key, out);
  return out;
}
let realDsos: Dso[] | null = null;
export function realDsoList(): Dso[] {
  return (realDsos ??= REAL_DSOS.map((d, i) => ({
    id: `0/R${i}`, did: `R${i}`, gal: 0, type: d.type, name: '@' + d.key, pos: add(SUN, galactic(...d.lbd)), radius: d.radius,
    seed: hash(WORLD_SEED, 32, i), tint: d.tint, tint2: d.tint2, real: i,
  })));
}
const clusterCache = new Lru<string, StarRec[]>(24);
/** Member stars of a cluster. They are ordinary systems that can be visited. */
export function clusterStars(c: Dso): StarRec[] {
  const hit = clusterCache.get(c.id);
  if (hit) return hit;
  const r = new Rng(hash(c.seed, 5));
  const glob = c.type === 'globular', n = glob ? 2600 : 260, out: StarRec[] = [];
  for (let i = 0; i < n; i++) {
    const rad = c.radius * (glob ? 0.9 * Math.pow(r.f(), 1.9) : 0.9 * Math.pow(r.f(), 0.8));
    const p = add(c.pos, mul(r.dir(), rad));
    const seed = r.seed();
    const layer = glob ? (r.chance(0.12) ? 3 : 1) : r.chance(0.12) ? 3 : r.chance(0.4) ? 2 : 1;
    let phys = starPhysics(r, layer);
    if (glob && phys.type === 'blueStar') phys = starPhysics(new Rng(seed), 1);
    if (!glob && phys.type === 'redGiant') phys = { type: 'blueStar', temp: 14000, rad: 3.2, lum: 350, mass: 4 };
    out.push({ sid: `k${c.did}.${i}`, x: p[0], y: p[1], z: p[2], seed, ...phys });
  }
  clusterCache.set(c.id, out);
  return out;
}

// ---- Queries ----
export function forCells(p: V3, cell: number, range: number, fn: (ix: number, iy: number, iz: number) => void) {
  const lo = (k: number) => Math.floor((p[k] - range) / cell), hi = (k: number) => Math.floor((p[k] + range) / cell);
  const half = cell * 0.5, reach = (range + cell * 0.87) ** 2;
  for (let ix = lo(0); ix <= hi(0); ix++) for (let iy = lo(1); iy <= hi(1); iy++) for (let iz = lo(2); iz <= hi(2); iz++) {
    const dx = ix * cell + half - p[0], dy = iy * cell + half - p[1], dz = iz * cell + half - p[2];
    if (dx * dx + dy * dy + dz * dz <= reach) fn(ix, iy, iz);
  }
}
/** Nebulae and clusters near a point, real ones included. */
export function dsosNear(gal: Galaxy, p: V3, range: number): Dso[] {
  const out: Dso[] = [];
  forCells(p, DSO_CELL, range, (x, y, z) => {
    for (const d of cellDsos(gal, x, y, z)) if (dist(d.pos, p) < range + d.radius) out.push(d);
  });
  if (gal.idx === 0) for (const d of realDsoList()) if (dist(d.pos, p) < range + d.radius) out.push(d);
  return out;
}
export function starsNear(gal: Galaxy, p: V3, range: number, layers: number[]): StarRec[] {
  const out: StarRec[] = [];
  const r2 = range * range;
  const test = (s: StarRec) => {
    const dx = s.x - p[0], dy = s.y - p[1], dz = s.z - p[2];
    if (dx * dx + dy * dy + dz * dz <= r2) out.push(s);
  };
  for (const l of layers) forCells(p, LAYERS[l].cell, range, (x, y, z) => cellStars(gal, l, x, y, z).forEach(test));
  if (gal.idx === 0) realStarList().forEach(test);
  if (Math.hypot(...p) < range) out.push(coreStar(gal));
  return out;
}

/** Finds a star record by its id within a galaxy, or null when no such star exists. */
export function findStar(gal: number, sid: string): StarRec | null {
  const g = getGalaxy(gal);
  if (!g) return null;
  if (sid === 'c') return coreStar(g);
  let m = /^r(\d{1,3})$/.exec(sid);
  if (m) return gal === 0 ? realStarList()[+m[1]] ?? null : null;
  m = /^([0-6])\.(-?\d{1,6})\.(-?\d{1,6})\.(-?\d{1,6})\.\d{1,5}$/.exec(sid);
  if (m) return cellStars(g, +m[1], +m[2], +m[3], +m[4]).find((s) => s.sid === sid) ?? null;
  m = /^k(.+)\.(\d{1,4})$/.exec(sid);
  if (m) {
    const c = findDso(gal, m[1]);
    return c && (c.type === 'cluster' || c.type === 'globular') ? clusterStars(c)[+m[2]] ?? null : null;
  }
  return null;
}
export function findDso(gal: number, did: string): Dso | null {
  const g = getGalaxy(gal);
  if (!g) return null;
  let m = /^R(\d{1,3})$/.exec(did);
  if (m) return gal === 0 ? realDsoList()[+m[1]] ?? null : null;
  m = /^D\.(-?\d{1,6})\.(-?\d{1,6})\.(-?\d{1,6})\.\d{1,3}$/.exec(did);
  return m ? cellDsos(g, +m[1], +m[2], +m[3]).find((d) => d.did === did) ?? null : null;
}
