import { add, mul, qAxis, qConj, qMul, qRot, TAU, type Quat, type V3 } from '../core/math';
import { hash, hashStr, Rng } from '../core/rng';
import { KM_PER_AU, KM_PER_LY, ORBIT_COMPRESSION, R_EARTH, R_SUN, SYSTEM_FRAME_LY, YEAR_S } from '../space/units';
import { REAL_PLANETS, REAL_STARS, SOL_BODIES, type RealBody } from './real';
import { megaParams, megaSpin } from './mega';
import { starName } from './stars';
import type { Body, HoleParams, MegaType, ObjType, Orbit, PlanetParams, PlanetType, Ring, StarParams, StarRec, System } from './types';

/** The single setting that controls how often discoveries occur: chance per procedural system. */
export const DISCOVERY_RATE = 1 / 20;
const WORMHOLE_SHARE = 0.4;
const DAY = 86400;
const G_KM = 6.674e-20;
/**
 * Two distances around every body. `clearance` is a wide one: orbits of planets are laid out by it and the computer
 * steers around it; it must never change, or worlds would move. `boundary` is where the ship is really stopped:
 * right above what is seen. Below: boundaries in radii of the body.
 */
export const HULL = { hole: 1.8, neutron: 2.2, whiteDwarf: 1.35, star: 1.22, giant: 1.018, solid: 1.01, comet: 1.25 };

const planetMass = (r: number, giant: boolean) => 5.97e24 * (giant ? Math.pow(r / 71000, 2.2) * 317 : Math.pow(r / R_EARTH, 3.2));

export const isGiant = (k: PlanetType) => k === 'gasGiant' || k === 'iceGiant';

export function starClearance(type: ObjType, radius: number, temp: number, disk: boolean): number {
  if (type === 'blackHole' || type === 'quasar') return radius * (disk ? 16 : 7);
  if (type === 'neutron' || type === 'pulsar') return radius * 10;
  if (type === 'whiteDwarf') return radius * 3;
  return radius * (1.5 + 0.28 * Math.min(temp, 25000) / 5000);
}

export function makeStarBody(sysId: string, key: string, name: string, type: ObjType, temp: number, lum: number, radKm: number, seed: number, disk: boolean, orbit: Orbit | null): Body {
  const clearance = starClearance(type, radKm, temp, disk);
  const hole = type === 'blackHole' || type === 'quasar';
  const compact = type === 'neutron' || type === 'pulsar';
  const boundary = radKm * (hole ? HULL.hole : compact ? HULL.neutron : type === 'whiteDwarf' ? HULL.whiteDwarf : HULL.star);
  const r = new Rng(hash(seed, 41));
  const star: StarParams = { temp, lum, type };
  const h: HoleParams | undefined = hole ? { disk, rs: radKm, diskIn: 3, diskOut: 13, jet: type === 'quasar' } : undefined;
  return {
    id: `${sysId}#${key}`, key, type, name, parent: null, radius: radKm, boundary, clearance,
    arrive: clearance * (compact ? 2.6 : hole ? 1.9 : 2.3), mode: 'blocked', hidden: false, orbit,
    axis: qMul(qAxis([0, 1, 0], r.range(0, TAU)), qAxis([1, 0, 0], r.range(0.1, 0.6))),
    spin: type === 'pulsar' ? TAU / 60 : compact ? TAU / 200 : TAU / (20 * DAY), seed,
    star: hole ? undefined : star, hole: h,
  };
}

const ATM_BLUE: V3 = [0.26, 0.5, 1.0];
function planetParams(kind: PlanetType, r: Rng, tempK: number, radius: number, look?: string): PlanetParams {
  const seed = r.seed(), u = r.f(), w = r.f();
  const p: PlanetParams = {
    kind, seed, tempK, sea: 0, clouds: 0, atm: null, craters: 0, tint: [0.5, 0.45, 0.4], tint2: [0.3, 0.28, 0.27],
    look: look as PlanetParams['look'],
  };
  const big = radius > 2800;
  switch (kind) {
    case 'rocky':
      p.craters = 0.7 + 0.3 * u; p.tint = [0.42 + 0.16 * u, 0.4 + 0.08 * w, 0.36 + 0.06 * w]; p.tint2 = [0.2 + 0.05 * w, 0.18, 0.17];
      if (big && w > 0.6) p.atm = { h: 0.015, color: [0.6, 0.6, 0.65], dens: 0.35 };
      break;
    case 'desert':
      p.craters = 0.25 * w; p.tint = [0.78, 0.46 + 0.2 * u, 0.26 + 0.16 * u]; p.tint2 = [0.36 + 0.1 * u, 0.2 + 0.06 * w, 0.13];
      p.clouds = 0.1 + 0.25 * w; if (big) p.atm = { h: 0.02, color: [0.85, 0.6, 0.42], dens: 0.6 + 0.5 * w };
      break;
    case 'earthlike':
      p.sea = 0.5 + 0.08 * u; p.clouds = 0.45 + 0.2 * w; p.atm = { h: 0.024, color: ATM_BLUE, dens: 1 };
      p.tint = [0.06 + 0.16 * w * w, 0.14 + 0.04 * u, 0.045]; p.tint2 = [0.34, 0.26, 0.15];
      break;
    case 'ocean':
      p.sea = 0.72 + 0.12 * u; p.clouds = 0.5 + 0.3 * w; p.atm = { h: 0.028, color: [0.22 + 0.2 * u, 0.55, 0.95], dens: 1.25 };
      p.tint = [0.09, 0.17, 0.07]; p.tint2 = [0.36, 0.32, 0.22];
      break;
    case 'ice':
      p.craters = 0.35 * w; p.tint = [0.82, 0.88, 0.95]; p.tint2 = [0.42 + 0.2 * u, 0.5, 0.6 + 0.1 * w];
      if (big) { p.atm = { h: 0.016, color: [0.55, 0.72, 0.95], dens: 0.45 }; p.clouds = 0.2 * w; }
      break;
    case 'lava':
      p.tint = [0.16, 0.12, 0.11]; p.tint2 = [0.06, 0.045, 0.045]; p.atm = big ? { h: 0.02, color: [0.9, 0.36, 0.16], dens: 0.5 } : null;
      break;
    case 'gasGiant': {
      const pal: [V3, V3][] = [
        [[0.86, 0.72, 0.55], [0.56, 0.35, 0.22]], [[0.9, 0.82, 0.64], [0.68, 0.52, 0.34]],
        [[0.55, 0.62, 0.78], [0.25, 0.3, 0.5]], [[0.8, 0.5, 0.4], [0.4, 0.2, 0.24]], [[0.7, 0.76, 0.66], [0.38, 0.46, 0.4]],
      ];
      [p.tint, p.tint2] = tempK > 900 ? [[0.32, 0.2, 0.22], [0.11, 0.08, 0.14]] as [V3, V3] : pal[Math.floor(u * pal.length)];
      p.atm = { h: 0.02, color: [0.7, 0.68, 0.7], dens: 0.6 };
      break;
    }
    case 'iceGiant':
      p.tint = [0.4 + 0.25 * u, 0.7, 0.86]; p.tint2 = [0.16 + 0.1 * w, 0.36 + 0.15 * u, 0.72]; p.atm = { h: 0.022, color: [0.4, 0.66, 0.95], dens: 0.7 };
      break;
  }
  switch (look) {
    case 'earth': p.sea = 0.53; p.clouds = 0.5; p.tint = [0.055, 0.13, 0.035]; p.tint2 = [0.36, 0.27, 0.15]; break;
    case 'mars': p.tint = [0.74, 0.4, 0.22]; p.tint2 = [0.32, 0.17, 0.11]; p.clouds = 0.08; p.atm = { h: 0.018, color: [0.85, 0.58, 0.42], dens: 0.35 }; p.craters = 0.3; break;
    case 'venus': p.tint = [0.92, 0.8, 0.55]; p.tint2 = [0.75, 0.55, 0.3]; p.clouds = 1; p.atm = { h: 0.03, color: [0.95, 0.8, 0.5], dens: 1.5 }; p.craters = 0; break;
    case 'jupiter': p.tint = [0.88, 0.77, 0.62]; p.tint2 = [0.6, 0.38, 0.25]; break;
    case 'saturn': p.tint = [0.9, 0.8, 0.58]; p.tint2 = [0.74, 0.6, 0.4]; break;
    case 'uranus': p.tint = [0.66, 0.87, 0.9]; p.tint2 = [0.55, 0.8, 0.86]; break;
    case 'neptune': p.tint = [0.3, 0.48, 0.92]; p.tint2 = [0.13, 0.25, 0.7]; break;
    case 'moon': p.tint = [0.52, 0.51, 0.49]; p.tint2 = [0.23, 0.23, 0.24]; p.craters = 1; break;
    case 'mercury': p.tint = [0.5, 0.46, 0.42]; p.tint2 = [0.27, 0.24, 0.22]; p.craters = 1; break;
    case 'io': p.tint = [0.86, 0.75, 0.32]; p.tint2 = [0.55, 0.3, 0.12]; break;
    case 'europa': p.tint = [0.88, 0.86, 0.8]; p.tint2 = [0.5, 0.32, 0.22]; p.craters = 0; break;
    case 'titan': p.tint = [0.85, 0.6, 0.26]; p.tint2 = [0.5, 0.32, 0.12]; p.clouds = 1; p.atm = { h: 0.06, color: [0.9, 0.6, 0.28], dens: 1.7 }; break;
    case 'pluto': p.tint = [0.85, 0.76, 0.66]; p.tint2 = [0.4, 0.26, 0.2]; p.craters = 0.4; break;
  }
  return p;
}

export function planetBoundary(radius: number, p: PlanetParams) {
  const giant = isGiant(p.kind);
  return { boundary: radius * (giant ? HULL.giant : HULL.solid), clearance: radius * Math.max(giant ? 1.045 : 1.028, 1 + (p.atm?.h ?? 0) * 1.45) };
}

function planetBody(sysId: string, key: string, name: string, parent: string | null, kind: PlanetType, type: ObjType, radius: number, orbit: Orbit | null, r: Rng, tempK: number, opt: { look?: string; ring?: Ring; tilt?: number; day?: number } = {}): Body {
  const planet = planetParams(kind, r, tempK, radius, opt.look);
  const { boundary, clearance } = planetBoundary(radius, planet);
  const tilt = opt.tilt !== undefined ? (opt.tilt * Math.PI) / 180 : Math.abs(r.gauss()) * 0.35;
  const day = opt.day ?? r.log(0.4, 6);
  return {
    id: `${sysId}#${key}`, key, type, name, parent, radius, boundary, clearance,
    arrive: opt.ring ? opt.ring.outer * 1.45 : radius * 2.7, mode: 'blocked', hidden: false, orbit,
    axis: qMul(qAxis([0, 1, 0], r.range(0, TAU)), qAxis([0, 0, 1], tilt)), spin: TAU / (day * DAY), seed: planet.seed, planet, ring: opt.ring,
  };
}

/** A planet without a star. Most are frozen; in some the heart is still warm. */
export function rogueBody(sysId: string, s: StarRec): Body {
  const r = new Rng(hash(s.seed, 53)), kind = r.weighted<PlanetType>([['ice', 46], ['rocky', 18], ['lava', 20], ['gasGiant', 9], ['iceGiant', 7]]), giant = isGiant(kind), radius = kind === 'lava' ? r.range(3200, 8800) : kindRadius(r, kind);
  const b = planetBody(sysId, '0', s.name!, null, kind, 'rogue', radius, null, r, 40, { ring: r.chance(giant ? 0.4 : 0.06) ? makeRing(r, radius, giant) : undefined }), p = b.planet!;
  // Half of the frozen ones keep a thin air, and polar light plays in it.
  if (kind === 'ice') { p.atm = r.chance(0.5) ? { h: 0.02, color: [0.42, 0.66, 0.95], dens: 0.3 } : null; p.clouds = 0; }
  if (kind === 'lava') { p.tint = [0.10, 0.085, 0.09]; p.tint2 = [0.04, 0.034, 0.04]; p.atm = null; }
  return { ...b, ...planetBoundary(radius, p), hidden: true };
}

const orbitKm = (au: number) => (au * KM_PER_AU) / ORBIT_COMPRESSION;
const mkOrbit = (r: Rng, a: number, period: number, e: number, incl: number): Orbit =>
  ({ a, e, incl, node: r.range(0, TAU), peri: r.range(0, TAU), period, phase: r.f() });

function makeRing(r: Rng, radius: number, dense: boolean): Ring {
  const inner = radius * r.range(1.25, 1.55);
  const warm = r.f();
  return { inner, outer: inner * r.range(1.35, 1.95), opacity: dense ? r.range(0.55, 0.95) : r.range(0.2, 0.5), tint: [0.75 + 0.2 * warm, 0.76, 0.86 - 0.2 * warm], seed: r.seed() };
}

function pickKind(r: Rng, tempK: number, aAu: number, snow: number): PlanetType {
  if (aAu > snow) return r.weighted<PlanetType>([['gasGiant', 38], ['iceGiant', 32], ['ice', 30]]);
  if (tempK > 850) return r.weighted<PlanetType>([['lava', 70], ['gasGiant', 14], ['rocky', 16]]);
  if (tempK > 390) return r.weighted<PlanetType>([['rocky', 50], ['desert', 40], ['lava', 10]]);
  if (tempK > 215) return r.weighted<PlanetType>([['earthlike', 28], ['ocean', 24], ['desert', 30], ['rocky', 18]]);
  return r.weighted<PlanetType>([['ice', 55], ['desert', 20], ['rocky', 25]]);
}

function kindRadius(r: Rng, k: PlanetType): number {
  switch (k) {
    case 'gasGiant': return r.range(42000, 92000);
    case 'iceGiant': return r.range(19000, 33000);
    case 'ice': return r.range(2200, 8000);
    case 'ocean': return r.range(5200, 11000);
    case 'earthlike': return r.range(5000, 8200);
    default: return r.range(2400, 8800);
  }
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function addMoons(bodies: Body[], r: Rng, sysId: string, planet: Body, giant: boolean, maxA: number, tempK: number) {
  const n = giant ? r.int(2, 5) : r.chance(0.45) ? r.int(1, 2) : 0;
  let a = Math.max(planet.ring ? planet.ring.outer * 1.5 : 0, planet.radius * r.range(4, 7));
  const m = planetMass(planet.radius, giant);
  for (let i = 0; i < n && a < maxA; i++) {
    const mr = giant ? r.log(300, 3000) : r.log(150, Math.min(2000, planet.radius * 0.35));
    const kind: PlanetType = tempK < 200 ? (r.chance(0.7) ? 'ice' : 'rocky') : r.chance(0.08) ? 'lava' : 'rocky';
    const period = TAU * Math.sqrt((a * a * a) / (G_KM * m));
    bodies.push(planetBody(sysId, `${planet.key}.${i + 1}`, `${planet.name} ${ROMAN[i]}`, planet.key, kind, 'moon', mr, mkOrbit(r, a, period, r.f() * 0.03, r.gauss() * 0.05), r, tempK));
    a = a * r.range(1.5, 2.1) + mr * 8;
  }
}

function megaBody(sysId: string, type: MegaType, r: Rng, star: Body, host: Body | null): Body {
  const seed = r.seed(), mega = megaParams(seed);
  let radius: number, orbit: Orbit | null = null, parent: string | null = null, arrive: number;
  const near = () => {
    parent = host?.key ?? null;
    const base = host ?? star, a = host ? Math.max(host.radius * r.range(5, 8), host.ring ? host.ring.outer * 2 : 0) : star.clearance * 3.2 + 2e5;
    orbit = mkOrbit(r, a, TAU * Math.sqrt((a * a * a) / (G_KM * (base.planet ? planetMass(base.radius, isGiant(base.planet.kind)) : 2e30))), 0, r.range(0.4, 1.1));
  };
  switch (type) {
    case 'station': radius = r.range(900, 1900); near(); arrive = radius * 3; break;
    case 'gate': radius = r.range(3500, 9000); near(); arrive = radius * 3.2; break;
    case 'ringworld': radius = star.clearance * r.range(4, 5); arrive = radius * 1.75; break;
    case 'engine': radius = star.clearance * 3; arrive = radius * 2.6; break;
    default: radius = star.clearance * r.range(3.4, 4.2); arrive = radius * 2.3;
  }
  return {
    id: `${sysId}#m0`, key: 'm0', type, name: `@type.${type}`, parent, radius, boundary: radius * 1.03, clearance: radius * 1.03, arrive, mode: 'blocked', hidden: true, orbit,
    axis: qMul(qAxis([0, 1, 0], r.range(0, TAU)), qAxis([1, 0, 0], r.range(0.2, 0.9))), spin: megaSpin(mega), seed, mega,
  };
}

export function wormholeBody(sysId: string, key: string, r: Rng, star: Body, host: Body | null, link?: string): Body {
  const radius = host ? Math.min(6000, Math.max(1500, host.radius * 0.6)) : Math.min(9e7, Math.max(2500, star.clearance * 0.06));
  const a = host ? Math.max(host.radius * r.range(6, 9), host.ring ? host.ring.outer * 2.1 : 0) : star.clearance * r.range(3.4, 4.4) + radius * 6;
  return {
    id: `${sysId}#${key}`, key, type: 'wormhole', name: '@type.wormhole', parent: host?.key ?? null, radius, boundary: 0, clearance: 0, arrive: radius * 4.2, mode: 'free', hidden: true,
    orbit: mkOrbit(r, a, 40 * DAY, 0, r.range(-0.4, 0.4)), axis: [0, 0, 0, 1], spin: 0, seed: r.seed(), link,
  };
}

/** Builds a full system from its star. Cheap enough to run thousands of times in a search. */
export function generateSystem(gal: number, star: StarRec): System {
  const id = `${gal}/${star.sid}`;
  const r = new Rng(hash(star.seed, 51));
  const name = starName(gal, star);
  const real = star.real !== undefined ? REAL_STARS[star.real] : null;
  const hole = star.type === 'blackHole' || star.type === 'quasar';
  const disk = real ? !!real.disk : star.sid === 'c' || r.chance(0.72);
  const main = makeStarBody(id, '0', name, star.type, star.temp, star.lum, star.rad * R_SUN, star.seed, hole && disk, null);
  const bodies: Body[] = [main];
  const tilt = qMul(qAxis([0, 1, 0], r.range(0, TAU)), qAxis([1, 0, 0], r.range(0.15, 1.3)));

  real?.companions?.forEach((c, i) => {
    const b = makeStarBody(id, `s${i}`, '@' + c.key, c.type, c.temp, c.lum, c.rad * R_SUN, hashStr(c.key), false, mkOrbit(r, orbitKm(c.au), c.au ** 1.5 * YEAR_S, 0.05, 0.05));
    bodies.push(b);
  });

  if (real?.key === 'sol') addSol(bodies, id, r);
  else if (real && REAL_PLANETS[real.key]) {
    REAL_PLANETS[real.key].forEach(([sfx, re, au, days, kind], i) => {
      const t = 278 * Math.pow(star.lum, 0.25) / Math.sqrt(au);
      const a = Math.max(orbitKm(au), main.clearance * (2.2 + i * 0.9));
      bodies.push(planetBody(id, String(i + 1), `${name}| ${sfx}`, null, kind, kind, re * R_EARTH, mkOrbit(r, a, days * DAY, 0.02, r.gauss() * 0.01), r, t));
    });
  } else if (!real) addProceduralPlanets(bodies, id, r, star, main, name);

  if (!real && star.sid !== 'c') {
    addDiscovery(bodies, id, star, main);
    addMorePlanets(bodies, id, star, main, name);
  }

  const frame = Math.max(SYSTEM_FRAME_LY * KM_PER_LY, main.clearance * 7);
  const sys: System = { id, gal, star, pos: [star.x, star.y, star.z], radius: frame, tilt, bodies, byKey: new Map() };
  for (const b of bodies) {
    if (b.belt) b.axis = tilt;
    sys.byKey.set(b.key, b);
  }
  return sys;
}

function addSol(bodies: Body[], id: string, r: Rng) {
  const mk = (b: RealBody, key: string, parent: string | null, au: number): Body => {
    const t = 278 / Math.sqrt(au);
    const ring: Ring | undefined = b.ring && { inner: b.ring[0], outer: b.ring[1], opacity: b.ring[2], tint: b.ring[3], seed: hashStr(b.key) };
    const orbit = mkOrbit(r, parent ? b.a : orbitKm(b.a), b.p * DAY, b.e ?? 0.01, ((b.i ?? 0.5) * Math.PI) / 180);
    return planetBody(id, key, '@' + b.key, parent, b.kind, parent ? 'moon' : b.key === 'pluto' ? 'ice' : b.kind, b.r, orbit, r, t, { look: b.look, ring, tilt: b.tilt ?? 5, day: b.day ?? b.p });
  };
  SOL_BODIES.forEach((p, i) => {
    const key = String(i + 1);
    bodies.push(mk(p, key, null, p.a));
    p.moons?.forEach((m, j) => bodies.push(mk(m, `${key}.${j + 1}`, key, p.a)));
  });
  bodies.push(beltBody(id, 'b0', '@asteroidBelt', orbitKm(2.75), orbitKm(0.75), false, r));
  bodies.push(beltBody(id, 'b1', '@kuiperBelt', orbitKm(44), orbitKm(9), true, r));
  bodies.push(cometBody(id, 'c0', '@halley', 5.5, { a: orbitKm(17.83), e: 0.967, incl: 2.83, node: 1.0, peri: 1.95, period: 27510 * DAY, phase: 0.997 }, r));
}

function beltBody(id: string, key: string, name: string, a: number, width: number, icy: boolean, r: Rng): Body {
  return {
    id: `${id}#${key}`, key, type: 'belt', name, parent: null, radius: a, boundary: 0, clearance: 0, arrive: 0, mode: 'free', hidden: false, orbit: null,
    axis: [0, 0, 0, 1], spin: 0, seed: r.seed(), belt: { a, width, height: width * 0.09, icy },
  };
}
function cometBody(id: string, key: string, name: string, radius: number, orbit: Orbit, r: Rng): Body {
  return {
    id: `${id}#${key}`, key, type: 'comet', name, parent: null, radius, boundary: radius * HULL.comet, clearance: radius * 1.6, arrive: 26000, mode: 'blocked', hidden: false, orbit,
    axis: qAxis([1, 0, 0], r.range(0, 1)), spin: TAU / (0.5 * DAY), seed: r.seed(),
  };
}

function addProceduralPlanets(bodies: Body[], id: string, r: Rng, star: StarRec, main: Body, name: string) {
  const max: Partial<Record<ObjType, number>> = { redDwarf: 6, sunlike: 9, blueStar: 7, redGiant: 4, supergiant: 2, whiteDwarf: 3, neutron: 2, pulsar: 2, blackHole: 2 };
  const n = star.sid === 'c' ? 0 : r.int(0, max[star.type] ?? 0);
  const lum = Math.max(star.lum, 0.0004), snow = 2.7 * Math.sqrt(lum);
  let au = Math.max(0.12 * Math.sqrt(lum) * r.range(0.6, 1.6), (main.clearance * 2.4 * ORBIT_COMPRESSION) / KM_PER_AU);
  const beltAt = r.chance(0.35) ? r.int(1, Math.max(1, n)) : -1;
  let num = 0, belts = 0;
  for (let i = 0; i < n; i++) {
    const a = orbitKm(au), next = au * r.range(1.45, 2.25);
    if (i === beltAt) {
      bodies.push(beltBody(id, 'b0', '@type.belt', a, a * 0.22, au > snow * 1.5, r));
      belts++;
    } else {
      const t = 278 * Math.pow(lum, 0.25) / Math.sqrt(au);
      const kind = pickKind(r, t, au, snow), giant = isGiant(kind);
      const radius = kindRadius(r, kind);
      const ring = r.chance(giant ? 0.38 : 0.05) ? makeRing(r, radius, giant) : undefined;
      num++;
      const p = planetBody(id, String(num), `${name} ${String.fromCharCode(97 + num)}`, null, kind, kind, radius, mkOrbit(r, a, Math.sqrt(au ** 3 / star.mass) * YEAR_S, r.f() * 0.06, r.gauss() * 0.03), r, t, { ring });
      bodies.push(p);
      addMoons(bodies, r, id, p, giant, Math.min(orbitKm(next - au) * 0.2, giant ? 3e6 : 6e5), t);
    }
    au = next;
  }
  if (n > 1 && r.chance(0.4)) {
    const a = orbitKm(au * r.range(1.1, 2));
    const q = Math.max(main.clearance * 3, a * 0.12), e = 1 - q / a;
    if (e > 0.2) bodies.push(cometBody(id, 'c0', designation2(name), r.range(3, 18), { a, e, incl: r.range(0.2, 2.6), node: r.range(0, TAU), peri: r.range(0, TAU), period: Math.sqrt((au * 1.5) ** 3 / star.mass) * YEAR_S, phase: r.pick([r.range(0, 0.06), r.range(0.94, 1)]) }, r));
  }
}
/** Version 1.1 adds planets on top of those above: [fewest, most] per system that has any, and the limit. */
const EXTRA_PLANETS: Partial<Record<ObjType, [number, number, number]>> = {
  redDwarf: [1, 5, 8], sunlike: [2, 5, 12], blueStar: [1, 3, 8], redGiant: [0, 3, 5], supergiant: [0, 3, 4], whiteDwarf: [0, 2, 4],
};
/**
 * Runs after everything else and with its own random numbers, so that the bodies of version 1.0 keep
 * their places and keys, and old saves stay valid. New planets take the next numbers and free orbits.
 */
function addMorePlanets(bodies: Body[], id: string, star: StarRec, main: Body, name: string) {
  const spec = EXTRA_PLANETS[star.type], planets = bodies.filter((b) => b.planet && !b.parent);
  if (!spec || !planets.length) return; // empty systems stay empty
  const r = new Rng(hash(star.seed, 52)), lum = Math.max(star.lum, 0.0004), snow = 2.7 * Math.sqrt(lum);
  let num = Math.max(...planets.map((b) => +b.key));
  const count = Math.min(r.int(spec[0], spec[1]), spec[2] - planets.length);
  // Ranges of distance from the star that are already taken, with satellites and safety margins.
  const taken: [number, number][] = [[0, main.clearance * 2.3]];
  // The numbers of version 1.1: black holes counted by 2.6 radii.
  const room = (b: Body) => (b.hole ? b.radius * 2.6 : b.clearance);
  const reach = (b: Body) => Math.max(room(b) * 1.5, ...bodies.filter((x) => x.parent === b.key && x.orbit).map((x) => x.orbit!.a * (1 + x.orbit!.e) + Math.max(room(x), x.radius) * 1.5));
  for (const b of bodies) {
    if (b.belt) taken.push([b.belt.a - b.belt.width * 1.1, b.belt.a + b.belt.width * 1.1]);
    else if (b.parent || b.type === 'comet') continue;
    else if (b.orbit) { const e = reach(b); taken.push([b.orbit.a * (1 - b.orbit.e) - e, b.orbit.a * (1 + b.orbit.e) + e]); }
    else if (b.key === 'm0') taken.push([0, b.radius * 1.6]);
  }
  for (let i = 0; i < count; i++) {
    taken.sort((a, b) => a[0] - b[0]);
    const gaps: [number, number][] = [];
    let top = taken[0][1];
    for (const [lo, hi] of taken.slice(1)) { if (lo > top * 1.5) gaps.push([top, lo]); top = Math.max(top, hi); }
    const inside = gaps.length > 0 && r.chance(0.62), u = r.f(), v = r.f();
    const [lo, hi] = inside ? gaps[Math.floor(u * gaps.length)] : [top, top * 3];
    const a = inside ? Math.sqrt(lo * hi) * Math.pow(hi / lo, (v - 0.5) * 0.25) : top * (1.25 + 0.75 * u);
    const au = (a * ORBIT_COMPRESSION) / KM_PER_AU, t = 278 * Math.pow(lum, 0.25) / Math.sqrt(au);
    const kind = pickKind(r, t, au, snow), giant = isGiant(kind), radius = kindRadius(r, kind);
    const room = Math.min(a - lo, hi - a), e = Math.min(r.f() * 0.05, (room / a) * 0.2);
    if (radius * 4 > room) continue; // too tight for this planet
    const ring = r.chance(giant ? 0.38 : 0.05) && radius * 4 < room ? makeRing(r, radius, giant) : undefined;
    num++;
    const p = planetBody(id, String(num), `${name} ${String.fromCharCode(97 + num)}`, null, kind, kind, radius, mkOrbit(r, a, Math.sqrt(au ** 3 / star.mass) * YEAR_S, e, r.gauss() * 0.02), r, t, { ring });
    bodies.push(p);
    addMoons(bodies, r, id, p, giant, Math.min(room * 0.4, giant ? 3e6 : 6e5), t);
    const x = reach(p);
    taken.push([a * (1 - e) - x, a * (1 + e) + x]);
  }
}
const designation2 = (n: string) => `C/${n}`;

/** Whether a system holds something hidden. Much cheaper than building the system. */
export const hasDiscovery = (star: StarRec) => star.real === undefined && star.nova === undefined && star.sid !== 'c' && new Rng(hash(star.seed, 61)).chance(DISCOVERY_RATE);

function addDiscovery(bodies: Body[], id: string, star: StarRec, main: Body) {
  const r = new Rng(hash(star.seed, 61));
  if (star.nova !== undefined || !r.chance(DISCOVERY_RATE)) return;
  const planets = bodies.filter((b) => b.planet && !b.parent);
  const host = planets.length ? r.pick(planets) : null;
  if (r.chance(WORMHOLE_SHARE)) {
    bodies.push(wormholeBody(id, 'w0', r, main, host));
    return;
  }
  const calm = star.type === 'sunlike' || star.type === 'redDwarf' || star.type === 'blueStar';
  const type = calm
    ? r.weighted<MegaType>([['dyson', 1], ['swarm', 1], ['ringworld', 1], ['engine', 1], ['station', 1.2], ['gate', 1.2]])
    : r.pick<MegaType>(['station', 'gate']);
  const m = megaBody(id, type, r, main, host);
  if (!m.orbit) {
    // The structure surrounds the star: planets it would swallow never existed.
    const lim = m.radius * 1.5;
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      const root = b.parent ? bodies.find((x) => x.key === b.parent) : b;
      const a = root?.orbit ? root.orbit.a * (1 - root.orbit.e) : root?.belt ? root.belt.a - root.belt.width : Infinity;
      if (a < lim) bodies.splice(i, 1);
    }
    main.arrive = Math.max(main.arrive, m.arrive);
  }
  bodies.push(m);
}

// ---- Motion ----
export function orbitPos(o: Orbit, t: number): V3 {
  const M = TAU * (((t / o.period + o.phase) % 1) + 1);
  let E = M;
  if (o.e > 0) {
    if (o.e > 0.7) E = M + o.e * Math.sin(M);
    for (let i = 0; i < 12; i++) {
      const d = (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-12) break;
    }
  }
  const x = o.a * (Math.cos(E) - o.e), z = -o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const cw = Math.cos(o.peri), sw = Math.sin(o.peri);
  const x1 = x * cw + z * sw, z1 = -x * sw + z * cw;
  const ci = Math.cos(o.incl), si = Math.sin(o.incl);
  const y2 = -z1 * si, z2 = z1 * ci;
  const cn = Math.cos(o.node), sn = Math.sin(o.node);
  return [x1 * cn + z2 * sn, y2, -x1 * sn + z2 * cn];
}
const posCache = new WeakMap<System, { t: number; n: number; of: Body[]; pos: Map<string, V3> }>();
/** Positions of all bodies relative to the primary star, km. */
export function bodyPositions(sys: System, t: number): Map<string, V3> {
  const c = posCache.get(sys);
  if (c && c.t === t && c.of === sys.bodies && c.n === sys.bodies.length) return c.pos;
  const pos = new Map<string, V3>();
  const place = (b: Body): V3 => {
    const done = pos.get(b.key);
    if (done) return done;
    let p: V3 = b.orbit ? orbitPos(b.orbit, t) : [0, 0, 0];
    const parent = b.parent ? sys.byKey.get(b.parent) : undefined;
    // Planets share the plane of the system; moons of giants follow the equator, like the rings.
    if (b.orbit) p = !parent ? qRot(sys.tilt, p) : parent.planet && isGiant(parent.planet.kind) ? qRot(parent.axis, p) : p;
    if (b.move) p = b.move(t, p, (k) => { const o = sys.byKey.get(k); return o && o !== b ? place(o) : [0, 0, 0]; });
    else if (parent) p = add(p, place(parent));
    pos.set(b.key, p);
    return p;
  };
  sys.bodies.forEach(place);
  posCache.set(sys, { t, n: sys.bodies.length, of: sys.bodies, pos });
  return pos;
}
/** Orientation of a body: axis tilt and rotation. */
export const bodyRotation = (b: Body, t: number): Quat => qMul(b.axis, qAxis([0, 1, 0], (b.spin * t) % TAU));

/** Point of a belt closest to `p` (both relative to the star). */
export function beltPoint(b: Body, p: V3): V3 {
  const q = qRot(qConj(b.axis), p), l = Math.hypot(q[0], q[2]);
  return qRot(b.axis, l > 0 ? mul([q[0], 0, q[2]], b.belt!.a / l) : [b.belt!.a, 0, 0]);
}
/** Distance outside the belt volume, 0 inside. */
export function beltDistance(b: Body, p: V3): number {
  const q = qRot(qConj(b.axis), p), { a, width, height } = b.belt!;
  return Math.max(0, Math.hypot(Math.hypot(q[0], q[2]) - a, q[1] * (width / height)) - width);
}
